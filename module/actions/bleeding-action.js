/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
import { isActiveGM } from "./mystery-cast.js";
import { previewBleedingTurn } from "../mechanics/delayed-damage.js";
import { resourceWriteConfirmed, updateResourceFields } from "../mechanics/resource-plans.js";

const NS = "hk-rpg";
export const BLEEDING_PATH = "flags.hk-rpg.bleedingTurns";
const inFlight = new Set();
const read = actor => actor.getFlag(NS, "bleedingTurns");
const sourceCondition = (actor, id) => Array.from(actor.items ?? []).find(item =>
  item.id === id && item.type === "condition" && item.getFlag(NS, "contentId") === "condition-0002");

// RUS v1.8 p. 120. Damage and its receipt share an Actor write. The
// embedded condition is reduced only after that write is confirmed.
export async function resolveBleedingTurn(actor, combat, { applyDamage, locks, notify = false } = {}) {
  if (!isActiveGM() || !actor?.isOwner || !combat?.id || inFlight.has(actor.uuid)) return false;
  inFlight.add(actor.uuid);
  const userId = game.user.id;
  const mayWrite = () => isActiveGM() && game.user.id === userId && actor.isOwner === true;
  let lock = null;
  try {
    const prior = read(actor);
    if (prior?.pending) {
      if (!mayWrite()) return false;
      lock = locks.acquireResourceWrite(actor);
      if (!lock) return false;
      return await decay(actor, prior, mayWrite);
    }
    const completed = prior?.combatId === combat.id ? prior.completed : [];
    const snapshot = JSON.stringify(prior);
    const plan = previewBleedingTurn(actor, combat, { processedTurnKeys: completed, standardConfirmed: true });
    if (!plan.allowed) {
      if (notify && !["no-delayed-damage", "already-processed"].includes(plan.reason))
        ui.notifications.warn("Кровотечение требует решения Мастера (" + plan.reason + ").");
      return false;
    }
    const pending = { turnKey: plan.turnKey, itemId: plan.conditionId, before: plan.before, after: plan.after };
    const record = { combatId: combat.id, completed, pending };
    const current = () => {
      if (!mayWrite() || JSON.stringify(read(actor)) !== snapshot) return false;
      const live = game.combats?.get?.(combat.id) ?? game.combat;
      const check = previewBleedingTurn(actor, live, { processedTurnKeys: completed, standardConfirmed: true });
      return check.allowed && check.turnKey === plan.turnKey && check.conditionId === plan.conditionId && check.before === plan.before;
    };
    if (!current()) return false;
    await applyDamage(actor, {
      amount: plan.rawDamage, damageType: "natural", damageSubtype: plan.damageSubtype,
      ignoreDR: Number.MAX_SAFE_INTEGER, sourceName: "Кровотечение"
    }, { beforeWrite: current, bleedingReceipt: record });
    const saved = read(actor);
    if (saved?.pending?.turnKey !== plan.turnKey || !mayWrite()) return false;
    lock = locks.acquireResourceWrite(actor);
    if (!lock) return false;
    return await decay(actor, saved, mayWrite);
  } catch (error) {
    console.error("HKRPG | could not settle bleeding", error);
    ui.notifications.warn("Сверьте урон и значение Кровотечения. Подтверждённый урон повторно не применяется.");
    return false;
  } finally {
    if (lock) locks.releaseResourceWrite(lock);
    inFlight.delete(actor.uuid);
  }
}

async function decay(actor, record, mayWrite) {
  const tick = record.pending;
  const source = sourceCondition(actor, tick.itemId);
  const value = source?.system?.stacks?.value;
  if (!mayWrite() || !Array.isArray(record.completed) || !Number.isSafeInteger(tick.before) ||
      tick.before < 1 || tick.after !== tick.before - 1 || ![tick.before, tick.after].includes(value) ||
      record.completed.includes(tick.turnKey)) {
    ui.notifications.warn("Кровотечение изменилось после урона. Мастер завершает запись вручную.");
    return false;
  }
  if (value === tick.before) await source.update({ "system.stacks.value": tick.after });
  if (!mayWrite() || sourceCondition(actor, tick.itemId)?.system?.stacks?.value !== tick.after ||
      read(actor)?.pending?.turnKey !== tick.turnKey) return false;
  const updates = { [BLEEDING_PATH]: { combatId: record.combatId, completed: [...record.completed, tick.turnKey], pending: null } };
  const updated = await updateResourceFields(actor, updates);
  if (!resourceWriteConfirmed(updated?.uuid === actor.uuid ? updated : actor, updates)) return false;
  ui.notifications.info("Кровотечение " + actor.name + ": " + tick.before + " → " + tick.after + ".");
  return true;
}
