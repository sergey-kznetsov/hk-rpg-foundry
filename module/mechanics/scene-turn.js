/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
import { combatForAttacker } from "./attack-combat-context.js";
import { attackTurnScope } from "./attack-turn-tax.js";

export function sceneTurnForActor(actor, token = null) {
  const sceneId = globalThis.canvas?.scene?.id;
  const candidates = (globalThis.canvas?.tokens?.placeables ?? []).filter(row => row.actor?.uuid === actor?.uuid);
  const selected = candidates.filter(row => row.controlled);
  const source = token && candidates.includes(token) ? token :
    selected.length === 1 ? selected[0] : candidates.length === 1 ? candidates[0] : null;
  if (!sceneId || !source || (token && source !== token)) return null;
  const combat = combatForAttacker({
    actor, token: source, sceneId, viewed: globalThis.game?.combats?.viewed, active: globalThis.game?.combat
  });
  if (!combat?.started) return null;
  const turn = attackTurnScope(actor, combat, source);
  return turn.allowed ? { token: source, sceneId, combat, scope: turn.scope } : null;
}
