/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// MP-04: RUS v1.8, pp. 23–25. Only unambiguous, source-keyed passive
// modifiers are calculated automatically. Other body mechanics require a GM.
// No actor, embedded Item or world document is modified here.
export function bodyTraits(items, system = {}) {
 const fixed = ["npc", "creature"].includes(system.kind);
 const active = fixed ? [] : Array.from(items ?? []).filter(i =>
   i?.type === "trait" && i.system?.traitSpec?.section === "body");
 const has = key => active.some(i => i.system?.traitRuleKey === key);
 const incorporeal = Array.from(items ?? []).some(i => i?.type === "trait" &&
   i.system?.traitRuleKey === "incorporeal-shell");
 const softBody = has("soft-body") && !incorporeal;
 return {
  extraLegs: has("extra-legs"),
  legless: has("legless"),
  softBody,
  conflictingSoftBody: has("soft-body") && incorporeal,
  externalShell: has("external-shell"),
  regeneration: has("regeneration"),
  naturalSaddle: has("natural-saddle"),
  tiny: has("tiny")
 };
}
