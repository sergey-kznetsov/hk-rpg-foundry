/*
 * Copyright © 2026 Sergey Kuznetsov. All rights reserved.
 * Licensed under the repository LICENSE; attribution is required for authorized use.
 * Original source: https://github.com/sergey-kznetsov/hk-rpg-foundry
 */
// Shared HKRPG action lifecycle. The structure follows the useful separation of
// configuration, consumption, resolution, and chat follow-ups seen in the MIT-
// licensed dnd5e 5.3.3 Activities, without importing D&D rules or data models.

export const ACTION_SCHEMA_VERSION = 1;

const COST_PHASE = "cost-committed";
const ACTION_PHASES = new Set([
  "prepared", "configured", COST_PHASE, "resolved", "awaiting-resolution",
  "completed", "applied", "cancelled", "failed"
]);
const costLocks = new Set();
const resolutionLocks = new Set();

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
 * Begin one actor-owned action without changing any Document.
 */
export function beginAction({ kind, actor, item = null, user = null, target = {}, context = {} } = {}) {
  if (!kind || typeof kind !== "string") return fail("invalid-kind");
  if (!actor?.uuid || actor.isOwner !== true) return fail("actor-unavailable");
  if (item?.actor?.uuid && item.actor.uuid !== actor.uuid) return fail("item-actor-mismatch");
  if (item && item.isOwner === false) return fail("item-unavailable");

  const action = {
    schemaVersion: ACTION_SCHEMA_VERSION,
    id: makeId(),
    kind,
    status: "prepared",
    actorUuid: actor.uuid,
    itemUuid: item?.uuid ?? null,
    source: {
      actorName: actor.name ?? "",
      itemName: item?.name ?? "",
      itemImg: item?.img ?? null
    },
    requestedBy: user?.id ?? globalThis.game?.user?.id ?? null,
    target: {
      mode: String(target.mode ?? "none"),
      sceneId: target.sceneId ?? null,
      referenceTokenUuid: target.referenceTokenUuid ?? null,
      selectedUuid: null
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
export function configureAction(action, { costs = {}, parameters = {}, context = {} } = {}) {
  const normalized = normalizeCosts(costs);
  if (!normalized) return fail("invalid-cost");
  const moved = transition(action, "prepared", "configured");
  if (!moved.ok) return moved;
  action.costs = { values: normalized, committed: false };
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
  const moved = transition(action, COST_PHASE, "resolved");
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
export async function recordActionResolution(message, { targetUuid, outcome, userId = null, details = {} } = {}) {
  const current = actionFromMessage(message);
  if (!current) return { ok: true, legacy: true };
  if (!targetUuid || !outcome) return fail("invalid-resolution");
  const key = `${message.id}:${current.id}:${targetUuid}:${outcome}`;
  if (resolutionLocks.has(key)) return fail("resolution-in-progress");
  const existing = Array.isArray(current.resolutions) ? current.resolutions : [];
  if (existing.some(row => row?.targetUuid === targetUuid && row?.outcome === outcome)) {
    return { ok: true, duplicate: true, action: current };
  }
  resolutionLocks.add(key);
  try {
    const next = clone(current);
    next.resolutions = [...existing, {
      targetUuid,
      outcome,
      userId: userId ?? globalThis.game?.user?.id ?? null,
      details: clone(details) ?? {},
      at: now()
    }];
    next.status = "applied";
    next.updatedAt = now();
    await message.setFlag("hk-rpg", "action", next);
    const saved = actionFromMessage(message);
    const confirmed = saved?.resolutions?.some(row =>
      row?.targetUuid === targetUuid && row?.outcome === outcome
    );
    return confirmed ? { ok: true, action: saved } : fail("resolution-write-unconfirmed");
  } catch (error) {
    return fail("resolution-write-uncertain", { error });
  } finally {
    resolutionLocks.delete(key);
  }
}

