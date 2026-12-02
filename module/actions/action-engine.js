/*
 * Copyright © 2026 Sergey Kuznetsov. All rights reserved.
 * Licensed under the repository LICENSE; attribution is required for authorized use.
 * Original source: https://github.com/sergey-kznetsov/hk-rpg-foundry
 */
// Shared HKRPG action lifecycle. The structure follows the useful separation of
// configuration, consumption, resolution, and chat follow-ups seen in the MIT-
// licensed dnd5e 5.3.3 Activities, without importing D&D rules or data models.

import { canActIndependently } from "../mechanics/damage-pools.js";

export const ACTION_SCHEMA_VERSION = 1;
const AREA_OUTCOMES = {
  "area-attack": "damage-applied",
  heal: "healing-applied",
  entangle: "entangle-applied",
  charge: "charge-applied"
};
export const areaOutcomeForAction = kind => Object.hasOwn(AREA_OUTCOMES, kind) ? AREA_OUTCOMES[kind] : null;

const COST_PHASE = "cost-committed";
const ACTION_PHASES = new Set([
  "prepared", "configured", COST_PHASE, "resolved", "awaiting-resolution",
  "completed", "applied", "cancelled", "failed"
]);
const costLocks = new Set();
const resolutionWrites = new Map();

const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
const now = () => new Date().toISOString();

function makeId() {
  const randomID = globalThis.foundry?.utils?.randomID;
  if (typeof randomID === "function") return randomID(16);
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID().replaceAll("-", "").slice(0, 16);
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`.slice(0, 16);
}

function fail(reason, details = {}) {
  return { ok: false, reason, ...details };
}

function transition(action, from, to) {
  if (!action || action.schemaVersion !== ACTION_SCHEMA_VERSION) return fail("invalid-action");
  if (!ACTION_PHASES.has(action.status) || !ACTION_PHASES.has(to)) return fail("invalid-status");
  const accepted = Array.isArray(from) ? from : [from];
  if (!accepted.includes(action.status)) return fail("invalid-transition", { from: action.status, to });
  action.status = to;
  action.updatedAt = now();
  return { ok: true, action };
}

function normalizeCosts(costs = {}) {
  const result = {};
  for (const [pool, amount] of Object.entries(costs ?? {})) {
    if (!Number.isSafeInteger(amount) || amount < 0) return null;
    result[String(pool)] = amount;
  }
  return result;
}

/**
 * Begin an action without changing any Document. Only the active GM can use
 * a standalone Item as the source of an environmental attack.
 */
export function beginAction({ kind, actor, item = null, user = null, target = {}, context = {} } = {}) {
  if (!kind || typeof kind !== "string") return fail("invalid-kind");
  const game = globalThis.game;
  const gmItem = kind === "area-attack" && !actor && item?.uuid && item.isOwner === true &&
    game?.user?.isGM === true && game.users?.activeGM?.id === game.user.id;
  if (!gmItem && (!actor?.uuid || actor.isOwner !== true)) return fail("actor-unavailable");
  if (actor && !canActIndependently(actor)) return fail("actor-cannot-act");
  if (item?.actor?.uuid && item.actor.uuid !== actor?.uuid) return fail("item-actor-mismatch");
  if (item && item.isOwner === false) return fail("item-unavailable");

  const action = {
    schemaVersion: ACTION_SCHEMA_VERSION,
    id: makeId(),
    kind,
    status: "prepared",
    actorUuid: actor?.uuid ?? null,
    itemUuid: item?.uuid ?? null,
    source: {
      actorName: actor?.name ?? "",
      itemName: item?.name ?? "",
      itemImg: item?.img ?? null
    },
    requestedBy: user?.id ?? globalThis.game?.user?.id ?? null,
    target: {
      mode: String(target.mode ?? "none"),
      sceneId: target.sceneId ?? null,
      referenceTokenUuid: target.referenceTokenUuid ?? null,
      selectedUuid: target.selectedUuid ?? null,
      ...(target.mode === "area" ? { recipients: clone(target.recipients) ?? [] } : {})
    },
    costs: { values: {}, committed: false },
    parameters: {},
    context: clone(context) ?? {},
    result: null,
    resolutions: [],
    createdAt: now(),
    updatedAt: now()
  };
  return { ok: true, action };
}

/**
 * Store the confirmed dialog choices and calculated HKRPG costs.
 */
export function configureAction(action, { costs = {}, parameters = {}, context = {}, deferCost = false } = {}) {
  const normalized = normalizeCosts(costs);
  if (!normalized) return fail("invalid-cost");
  const moved = transition(action, "prepared", "configured");
  if (!moved.ok) return moved;
  action.costs = { values: normalized, committed: false, ...(deferCost ? { deferred: true } : {}) };
  action.parameters = clone(parameters) ?? {};
  action.context = { ...(action.context ?? {}), ...(clone(context) ?? {}) };
  return { ok: true, action };
}

/**
 * Commit a prevalidated resource write once. The caller supplies the existing
 * HKRPG-specific write and readback functions; the engine only coordinates the
 * shared phase, lock, and fail-closed confirmation contract.
 */
export async function commitActionCost(action, { perform, confirm, lockKey = null } = {}) {
  if (action?.status !== "configured") return fail("action-not-configured");
  if (action.costs?.deferred) return fail("cost-is-deferred");
  if (typeof perform !== "function" || typeof confirm !== "function") return fail("invalid-commit-adapter");
  const key = lockKey ?? `${action.actorUuid}:${action.kind}`;
  if (!key || costLocks.has(key)) return fail("action-in-progress");
  costLocks.add(key);
  try {
    let value;
    try {
      value = await perform();
    } catch (error) {
      action.status = "failed";
      action.failure = "cost-write-uncertain";
      action.updatedAt = now();
      return fail("cost-write-uncertain", { error });
    }
    let confirmed = false;
    try {
      confirmed = (await confirm(value)) === true;
    } catch (error) {
      action.status = "failed";
      action.failure = "cost-readback-uncertain";
      action.updatedAt = now();
      return fail("cost-readback-uncertain", { error });
    }
    if (!confirmed) {
      action.status = "failed";
      action.failure = "cost-write-unconfirmed";
      action.updatedAt = now();
      return fail("cost-write-unconfirmed");
    }
    action.costs.committed = true;
    const moved = transition(action, "configured", COST_PHASE);
    return moved.ok ? { ok: true, action, value } : moved;
  } finally {
    costLocks.delete(key);
  }
}

/** Store resolved dice/result data without applying consequences. */
export function resolveAction(action, result = {}) {
  const expected = action?.costs?.deferred ? "configured" : COST_PHASE;
  const moved = transition(action, expected, "resolved");
  if (!moved.ok) return moved;
  action.result = clone(result) ?? {};
  return { ok: true, action };
}

/** Mark whether the resulting chat card still awaits another participant/GM. */
export function publishAction(action, { awaitingResolution = false, messageId = null } = {}) {
  const moved = transition(action, "resolved", awaitingResolution ? "awaiting-resolution" : "completed");
  if (!moved.ok) return moved;
  action.messageId = messageId;
  return { ok: true, action };
}

export function actionMessageFlag(action) {
  if (!action || action.schemaVersion !== ACTION_SCHEMA_VERSION) return null;
  return clone(action);
}

export function actionFromMessage(message) {
  const action = message?.getFlag?.("hk-rpg", "action");
  return action?.schemaVersion === ACTION_SCHEMA_VERSION && typeof action.id === "string" ? action : null;
}

/**
 * Persist a consequence receipt on the originating action card. Actor flags
 * remain authoritative for damage idempotency; this receipt is chat state and
 * deliberately never substitutes for the Actor readback guard.
 */
export async function recordActionResolution(message, {
  targetUuid, outcome, userId = null, details = {}, settleDeferredCost = false
} = {}) {
  const initial = actionFromMessage(message);
  if (!initial) return { ok: true, legacy: true };
  if (!message.id || !targetUuid || !outcome) return fail("invalid-resolution");
  const key = message.id;
  const previous = resolutionWrites.get(key);
  const write = async () => {
    const messages = globalThis.game?.messages;
    const liveMessage = typeof messages?.get === "function" ? messages.get(message.id) : message;
    const current = actionFromMessage(liveMessage);
    if (current?.id !== initial.id) return fail("action-changed");
    const existing = Array.isArray(current.resolutions) ? current.resolutions : [];
    if (existing.some(row => row?.targetUuid === targetUuid && row?.outcome === outcome)) {
      return { ok: true, duplicate: true, action: current };
    }
    if (!["awaiting-resolution", "applied"].includes(current.status)) return fail("action-not-awaiting-resolution");
    if (Boolean(current.costs?.deferred) !== settleDeferredCost) return fail("cost-settlement-mismatch");
    const next = clone(current);
    next.resolutions = [...existing, {
      targetUuid,
      outcome,
      userId: userId ?? globalThis.game?.user?.id ?? null,
      details: clone(details) ?? {},
      at: now()
    }];
    if (settleDeferredCost) next.costs.committed = true;
    const recipients = current.target?.mode === "area" ? current.target.recipients : null;
    const areaOutcome = areaOutcomeForAction(current.kind);
    const allResolved = !Array.isArray(recipients) || recipients.every(({ actorUuid }) =>
      next.resolutions.some(row => row?.targetUuid === actorUuid && row.outcome === areaOutcome));
    next.status = allResolved ? "applied" : "awaiting-resolution";
    next.updatedAt = now();
    await liveMessage.setFlag("hk-rpg", "action", next);
    const saved = actionFromMessage(liveMessage);
    const confirmed = saved?.id === initial.id && saved.resolutions?.some(row =>
      row?.targetUuid === targetUuid && row?.outcome === outcome
    ) && (!settleDeferredCost || saved.costs?.committed === true);
    return confirmed ? { ok: true, action: saved } : fail("resolution-write-unconfirmed");
  };
  const pending = Promise.resolve(previous).then(write, write);
  resolutionWrites.set(key, pending);
  try {
    return await pending;
  } catch (error) {
    return fail("resolution-write-uncertain", { error });
  } finally {
    if (resolutionWrites.get(key) === pending) resolutionWrites.delete(key);
  }
}

