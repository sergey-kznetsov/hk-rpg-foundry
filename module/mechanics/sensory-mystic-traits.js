/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 pp. 22–23. Preview source-keyed traits without changing source stats.
// Environmental perception, shared Soul and disputed Absorption are MANUAL.
export function sensoryMysticTraits(items, system = {}) {
 const keys = new Set(["npc", "creature"].includes(system.kind) ? [] :
   Array.from(items ?? []).filter(i => i.type === "trait" &&
     ["senses", "mystic"].includes(i.system?.traitSpec?.section)).map(i => i.system?.traitRuleKey));
 return {
  blind: keys.has("blind"),
  facetedVision: keys.has("faceted-vision"),
  darkVision: keys.has("dark-vision"),
  nearSighted: keys.has("near-sighted"),
  scentSense: keys.has("scent-sense"),
  vibrationSense: keys.has("vibration-sense"),
  paleFuzz: keys.has("pale-fuzz"),
  incorporeal: keys.has("incorporeal-shell"),
  kindredSouls: keys.has("kindred-souls"),
  spiralMark: keys.has("spiral-mark")
 };
}
export function facetedRange(actor, range, kind) {
 const n = Number(range);
 return Number.isFinite(n) && kind === "ranged" &&
   sensoryMysticTraits(actor?.items, actor?.system).facetedVision ? n + 1 : range;
}
