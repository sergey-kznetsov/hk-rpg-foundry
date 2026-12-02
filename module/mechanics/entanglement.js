/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// Reads only the source-linked roots created by the prepared Bloom spell.
export function entanglementIsCurrent(effect, state = globalThis.game) {
  if (!effect?.combatId || !effect?.casterCombatantId || !Number.isSafeInteger(effect.expiresRound)) return false;
  const combat = state?.combats?.get?.(effect.combatId) ??
    [state?.combat, state?.combats?.viewed].find(c => c?.id === effect.combatId);
  if (!combat?.started || !Number.isSafeInteger(combat.round) || combat.round > effect.expiresRound) return false;
  if (combat.round < effect.expiresRound) return true;
  const casterTurn = combat.turns?.findIndex?.(c => c.id === effect.casterCombatantId) ?? -1;
  return casterTurn >= 0 && Number.isSafeInteger(combat.turn) && combat.turn < casterTurn;
}

export function activeEntanglement(actor, tokenUuid = null) {
  const effect = actor?.getFlag?.("hk-rpg", "entangledByBloom");
  if (!effect?.messageId || effect.targetUuid !== actor?.uuid ||
      (tokenUuid !== null && effect.tokenUuid !== tokenUuid) ||
      ![2, 3].includes(effect.escapeSuccesses) ||
      !entanglementIsCurrent(effect)) return null;
  return effect;
}

export function preventEntangledMovement(token, movement) {
  // The GM retains control of forced movement and adjudication.
  if (!token?.uuid || globalThis.game?.user?.isGM || !activeEntanglement(token.actor, token.uuid)) return;
  const origin = movement?.origin;
  const destination = movement?.destination;
  const displacement = origin && destination && ["x", "y", "elevation"].some(key => origin[key] !== destination[key]);
  if (!displacement && !(movement?.pending?.distance > 0)) return;
  ui.notifications.warn("Жук запутан в лозах. Сообщите Мастеру, если хотите освободиться.");
  return false;
}
