/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
export const SOUL_FOCUS_PATH = "flags.hk-rpg.soulFocus";
export const readSoulFocus = actor => actor?.getFlag?.("hk-rpg", "soulFocus") ?? actor?.flags?.["hk-rpg"]?.soulFocus;

export function soulFocusCombat(focus) {
  const state = globalThis.game;
  return state?.combats?.get?.(focus?.combatId) ??
    [state?.combat, state?.combats?.viewed].find(combat => combat?.id && combat.id === focus?.combatId);
}

export function soulFocusDue(focus, combat = soulFocusCombat(focus)) {
  return Boolean(focus && combat?.started && combat.id === focus.combatId && combat.round === focus.round + 1 &&
    combat.combatant?.id === focus.combatantId && combat.combatant?.actor?.uuid === focus.actorUuid);
}

// RUS v1.8 p. 121: spending before the next own turn cancels Focus.
// Losing resources through damage is a separate operation.
export function interruptSoulFocus(actor) {
  const focus = readSoulFocus(actor);
  if (!["preparing", "waiting"].includes(focus?.phase) || soulFocusDue(focus)) return null;
  return { ...focus, phase: "interrupted" };
}
