/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
export function shortCombatWindow(combat, duration) {
  const expiresRound = combat?.round + duration;
  if (!combat?.id || !combat.combatant?.id || !Number.isSafeInteger(combat.round) ||
      !Number.isSafeInteger(duration) || duration < 1 || !Number.isSafeInteger(expiresRound)) return null;
  return { combatId: combat.id, casterCombatantId: combat.combatant.id, expiresRound };
}

export function combatWindowIsCurrent(window, state = globalThis.game) {
  if (!window?.combatId || !window.casterCombatantId || !Number.isSafeInteger(window.expiresRound)) return false;
  const combat = state?.combats?.get?.(window.combatId) ??
    [state?.combat, state?.combats?.viewed].find(c => c?.id === window.combatId);
  if (!combat?.started || !Number.isSafeInteger(combat.round) || combat.round > window.expiresRound) return false;
  const casterTurn = combat.turns?.findIndex?.(c => c.id === window.casterCombatantId) ?? -1;
  if (casterTurn < 0) return false;
  return combat.round < window.expiresRound || (Number.isSafeInteger(combat.turn) && combat.turn < casterTurn);
}
