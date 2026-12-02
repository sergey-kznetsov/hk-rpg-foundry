/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
import { combatWindowIsCurrent } from "./combat-expiry.js";

// Reads only the source-linked roots created by the prepared Bloom spell.
export function activeEntanglement(actor, tokenUuid = null) {
  const effect = actor?.getFlag?.("hk-rpg", "entangledByBloom");
  if (!effect?.messageId || effect.targetUuid !== actor?.uuid ||
      (tokenUuid !== null && effect.tokenUuid !== tokenUuid) ||
      ![2, 3].includes(effect.escapeSuccesses) ||
      !combatWindowIsCurrent(effect)) return null;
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
