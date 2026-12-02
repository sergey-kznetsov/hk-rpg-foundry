/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
import { actionFromMessage, recordActionResolution } from "./action-engine.js";
import { resolveDamage } from "../mechanics/combat.js";
import { previewDamagePools, sameDamagePoolSnapshot } from "../mechanics/damage-pools.js";
import { damageAfterVulnerability } from "../mechanics/damage-resistances.js";

// Each target keeps its own defenses, pool snapshot and application stamp.
export function planDamageConsequence(actor, { beforePool, requestedPool, amount, defense, successes, absorption, resistance }) {
  const reduced = resolveDamage({ amount, dr: defense.dr, successes, absorption });
  const damage = damageAfterVulnerability(reduced.finalDamage, resistance);
  if (damage === null) return { ok: false, reason: "invalid-damage" };
  const plan = previewDamagePools(actor, {
    damage, defenseCost: beforePool.defenseCost, defenseGlory: beforePool.defenseGlory, requestedPool
  });
  if (!plan.allowed || !sameDamagePoolSnapshot(beforePool, plan)) {
    return { ok: false, reason: plan.reason ?? "stale-pool-snapshot" };
  }
  return {
    ok: true, plan, damage, afterDR: reduced.afterDR, absorbed: reduced.absorbed,
    vulnerabilityExtra: damage - reduced.finalDamage
  };
}

// Only called after the target's resource and damage stamp readback.
export async function publishDamageReceipts({ attackMessage, defenseReply, actor, attackMessageId, damage, plan, armorWear }) {
  const failures = [];
  if (attackMessage && actionFromMessage(attackMessage)?.kind !== "escape") {
    const receipt = await recordActionResolution(attackMessage, {
      targetUuid: actor.uuid,
      outcome: "damage-applied",
      details: {
        targetName: actor.name, damage, pool: plan.pool, previous: plan.previous, next: plan.next,
        defenseCost: plan.defenseCost, defenseGlory: plan.defenseGlory, armorWear
      }
    });
    if (!receipt.ok) failures.push({ card: "attack", reason: receipt.reason });
  }
  if (defenseReply) {
    const receipt = await recordActionResolution(defenseReply, {
      targetUuid: actor.uuid,
      outcome: "defense-applied",
      settleDeferredCost: true,
      details: { attackMessageId, staminaSpent: plan.defenseCost, glorySpent: plan.defenseGlory }
    });
    if (!receipt.ok) failures.push({ card: "defense", reason: receipt.reason });
  }
  return failures;
}

export async function applyDamageBatch(actors, resolveTarget) {
  const outcomes = [];
  for (const actor of actors) {
    try {
      outcomes.push({ actor, ...await resolveTarget(actor) });
    } catch (error) {
      // Other recipients may still be resolved independently. This one must
      // be checked against its Actor stamp before attempting any retry.
      outcomes.push({ actor, status: "unconfirmed", error });
    }
  }
  return outcomes;
}
