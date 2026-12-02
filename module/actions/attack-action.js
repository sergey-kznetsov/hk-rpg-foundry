/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
import { beginAction, configureAction, resolveAction, publishAction } from "./action-engine.js";

export function beginWeaponAttackAction({
  actor, weapon, attackerToken = null, referenceTarget = null, combat = null, grapple = false
} = {}) {
  return beginAction({
    kind: grapple ? "grapple" : "attack",
    actor,
    item: weapon,
    target: {
      mode: "post-roll",
      sceneId: globalThis.canvas?.scene?.id ?? null,
      referenceTokenUuid: referenceTarget?.document?.uuid ?? null
    },
    context: {
      combatId: combat?.id ?? null,
      attackerTokenUuid: attackerToken?.document?.uuid ?? null,
      targetReferenceOnly: true
    }
  });
}

export function configureWeaponAttackAction(action, {
  staminaCost, glorySpend = 0, invested, turnTax, surcharge, attackKind, statKey, range,
  measuredDistance, rangePenalty, combatId, grappleOptions, artDiscount = 0, augment = null
} = {}) {
  return configureAction(action, {
    costs: { stam: staminaCost - glorySpend, ...(glorySpend > 0 ? { gloryStam: glorySpend } : {}) },
    parameters: { invested, turnTax, surcharge, attackKind, statKey, range, rangePenalty, ...grappleOptions, ...(artDiscount?{artDiscount}:{}), ...(augment?{augment}:{}) },
    context: { combatId, measuredDistance }
  });
}

export function resolveWeaponAttackAction(action, {
  dice, successes, damage, damageType, damageSubtype, attackSixes, missed = false
} = {}) {
  return resolveAction(action, {
    dice, successes, damage, damageType, damageSubtype, attackSixes, missed
  });
}

export function publishWeaponAttackAction(action, { awaitingResolution } = {}) {
  return publishAction(action, { awaitingResolution });
}

