/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
import { combatWindowIsCurrent } from "./combat-expiry.js";
import { canActIndependently } from "./damage-pools.js";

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
  if (!token?.uuid || globalThis.game?.user?.isGM || !token.actor) return;
  const caught = activeEntanglement(token.actor, token.uuid);
  const statuses = token.actor.system?.combat?.statuses;
  if (!caught && !statuses?.grappled && !statuses?.immobilized && canActIndependently(token.actor)) return;
  const origin = movement?.origin;
  const destination = movement?.destination;
  const displacement = origin && destination && ["x", "y", "elevation"].some(key => origin[key] !== destination[key]);
  if (!displacement && !(movement?.pending?.distance > 0)) return;
  ui.notifications.warn(caught ? "Жук запутан в лозах. Сообщите Мастеру, если хотите освободиться." :
    "Жук не может двигаться самостоятельно. Перемещение разрешает Мастер.");
  return false;
}
