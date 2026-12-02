/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
import { combatWindowIsCurrent } from "./combat-expiry.js";

const NS = "hk-rpg";
export const GLORY_STAMINA_PATH = "flags.hk-rpg.gloryStamina";
const whole = value => Number.isSafeInteger(value) && value >= 0;

// RUS v1.8 pp. 9, 59, 67. Timed grants are kept apart from the normal pool.
export function activeGloryStamina(actor) {
  const saved = actor?.getFlag?.(NS, "gloryStamina");
  if (!Array.isArray(saved)) return [];
  return saved.filter(grant => grant?.sourceId && whole(grant.value) &&
    grant.value > 0 && combatWindowIsCurrent(grant.window));
}

export function staminaAvailability(actor) {
  const normal = actor?.system?.pools?.stam?.value;
  const grants = activeGloryStamina(actor);
  const glory = grants.reduce((sum, grant) => sum + grant.value, 0);
  const total = whole(normal) ? normal + glory : null;
  return { normal, glory, total: whole(total) ? total : null, grants };
}

export function planGloryStaminaSpend(actor, amount) {
  if (!whole(amount)) return null;
  const before = activeGloryStamina(actor);
  const ordered = [...before].sort((a, b) => a.window.expiresRound - b.window.expiresRound);
  let left = amount;
  const after = [];
  for (const grant of ordered) {
    const spent = Math.min(left, grant.value);
    left -= spent;
    if (spent < grant.value) after.push({ ...grant, value: grant.value - spent });
  }
  return left ? null : { before, after };
}
