/*
 * Copyright © 2026 Sergey Kuznetsov. All rights reserved.
 * Licensed under the repository LICENSE; attribution is required for authorized use.
 * Original source: https://github.com/sergey-kznetsov/hk-rpg-foundry
 */
// module/mechanics/effects.js

import { hungerState, satietyRules } from "./rest.js";
import { traitHunger, traitCombatModifiers } from "./trait-rules.js";
import { inspectTraitSelections } from "./trait-selection.js";
import { attributeTraitBase } from "./attribute-traits.js";
import { physiologyTraits } from "./physiology-traits.js";
import { bodyTraits } from "./body-traits.js";
import {movementDefenseTraits} from "./movement-defense-traits.js";
import {pathPoolContribution} from "./path-advancement.js";
import {minorAdvancementEffects} from "./path-minor-advancements.js";
import {milestoneEffects} from "./milestone-progression.js";
import {masteryBonuses} from "./mastery-rules.js";
import {mysticPathPassiveEffects,isReplacedMysticSeedEffect} from "./mystic-path-passives.js";
import {martialPathSupplies,isReplacedMartialSupplySeed} from "./martial-path-bonuses.js";

const ALWAYS_ON_TYPES = new Set(["trait", "path", "condition"]);
const EQUIPPED_FIELD_BY_TYPE = {
  weapon: "equipped",
  shield: "equipped",
  armor: "equipped",
  focus: "attuned",
  charm: "equipped",
  gear: "equipped"
};

const STAT_KEYS = ["pow", "grace", "shell", "insight"];
const SKILL_KEYS = ["soldier", "scout", "lore", "craft", "survival", "social"];
const POOL_KEYS = ["heart", "soul", "stam", "satiety", "supplies", "essence"];
const META_KEYS = ["speed", "hunger", "fright", "appeal", "absorption"];

function n(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function effectLabel(item, effect) {
  return effect?.label || item?.name || "HKRPG effect";
}

// RUS v1.8 pp.96,120. Legacy conditions without a stack field remain
// manually active; duration=0 alone does not establish expiration.
export function isConditionActive(item){
  if(item?.type!=="condition")return false;
  const stacks=item.system?.stacks;
  if(!stacks||!Object.hasOwn(stacks,"value"))return true;
  return Number.isSafeInteger(stacks.value)&&stacks.value>0;
}
export function sumActiveConditionModifier(items,key){
  return Array.from(items??[]).filter(isConditionActive).reduce((sum,item)=>{
    const value=item.system?.modifiers?.[key];
    return sum+(typeof value==="number"&&Number.isFinite(value)?value:0);
  },0);
}
function armorProvidesProtection(item){
  const durability=item?.system?.defense?.durability?.value;
  return item?.type==="armor"&&item.system.equipped===true&&
    typeof durability==="number"&&Number.isFinite(durability)&&durability>0;
}
export function isItemEnabled(item) {
  if (!item) return false;
  if(item.type==="condition")return isConditionActive(item);
  if (ALWAYS_ON_TYPES.has(item.type)) return true;
  const field = EQUIPPED_FIELD_BY_TYPE[item.type];
  if (!field||item.system?.[field]!==true) return false;
  if(item.type==="armor")return armorProvidesProtection(item);
  return true;
}

const EFFECT_KEYS=new Set([
  ...STAT_KEYS.flatMap(k=>["stats."+k+".value","stats."+k+".half"]),
  ...SKILL_KEYS.map(k=>"skills."+k+".rank"),
  ...POOL_KEYS.map(k=>"pools."+k+".max"),
  ...META_KEYS.map(k=>"meta."+k),"meta.marks.max"
]);
const EFFECT_MODES=new Set(["add","override","multiply","mul","min","max"]);
function normalizeEffect(item, effect, warnings) {
  if (!effect || effect.enabled === false) return null;
  const key = effect.key || effect.path;
  const mode=effect.mode??"add";
  if(!EFFECT_KEYS.has(key)||!EFFECT_MODES.has(mode)||
      typeof effect.value!=="number"||!Number.isFinite(effect.value)){
    warnings?.push((item?.name??"Предмет")+": неподдерживаемый модификатор ("+String(key??"без ключа")+", "+String(mode)+").");
    return null;
  }
  return {
    key,
    mode,
    value: effect.value,
    label: effectLabel(item, effect),
    sourceId: item?.id ?? null,
    sourceName: item?.name ?? "",
    sourceType: item?.type ?? ""
  };
}

function legacyEffects(item, actorSystem, selection) {
  const effects = [];
  const system = item.system ?? {};

  if (item.type === "trait") {
    const hunger=selection?selection.hunger:traitHunger(item,actorSystem);
    const fright=selection?selection.fright:n(system.fright),appeal=selection?selection.appeal:n(system.appeal);
    if (hunger !== null && hunger !== 0) effects.push({ key: "meta.hunger", mode: "add", value: hunger, label: `${item.name}: Голод` });
    if (fright !== 0) effects.push({ key: "meta.fright", mode: "add", value: fright, label: `${item.name}: Жуть` });
    if (appeal !== 0) effects.push({ key: "meta.appeal", mode: "add", value: appeal, label: `${item.name}: Привлекательность` });
  }

  if (item.type === "path") {
    const rank = Math.max(0, n(system.rank, 0));
    if (rank > 0) effects.push({ key: "meta.marks.max", mode: "add", value: rank, label: `${item.name}: Метки за Ранг Пути` });
    const poolBonus=pathPoolContribution(item);
    if (system.category === "martial" && poolBonus>0) effects.push({ key: "pools.stam.max", mode: "add", value: poolBonus, label: `${item.name}: воинский Ранг` });
    if (system.category === "mystic" && poolBonus>0) effects.push({ key: "pools.soul.max", mode: "add", value: poolBonus, label: `${item.name}: мистический Ранг` });
    effects.push(...minorAdvancementEffects(actorSystem,item));
    effects.push(...mysticPathPassiveEffects(actorSystem,item));
    effects.push(...martialPathSupplies(actorSystem,item));
  }

  if (item.type === "condition") {
    const speedDelta = sumActiveConditionModifier([item],"speedDelta");
    if (speedDelta !== 0) effects.push({ key: "meta.speed", mode: "add", value: speedDelta, label: `${item.name}: скорость`,sourceType:"condition" });
  }

  return effects;
}

export function collectItemEffects(actor,traitSelections=inspectTraitSelections(actor),warnings=[]) {
  const collected = [];
  let traitIndex=0;

  for (const item of actor?.items ?? []) {
    if (!isItemEnabled(item)) continue;

    const selection=item.type==="trait"?traitSelections.rows[traitIndex++]:null;
    for (const effect of legacyEffects(item, actor.system,selection)) collected.push(effect);

    const explicit = Array.isArray(item.system?.effects) ? item.system.effects : [];
    for (const raw of explicit) {
      if(isReplacedMysticSeedEffect(actor.system,item,raw)||isReplacedMartialSupplySeed(actor.system,item,raw))continue;
      const effect = normalizeEffect(item, raw,warnings);
      if (effect) collected.push(effect);
    }
  }

  return collected;
}

export function applyNumberEffects(base, effects, key) {
  let value = n(base, 0);
  const relevant = effects.filter(e => e.key === key);

  for (const effect of relevant.filter(e => e.mode === "override")) value = n(effect.value, value);
  for (const effect of relevant.filter(e => e.mode === "add")) value += n(effect.value, 0);
  for (const effect of relevant.filter(e => e.mode === "multiply" || e.mode === "mul")) value *= n(effect.value, 1);
  for (const effect of relevant.filter(e => e.mode === "min")) value = Math.min(value, n(effect.value, value));
  for (const effect of relevant.filter(e => e.mode === "max")) value = Math.max(value, n(effect.value, value));

  return value;
}

// Core numerical rules: Russian rulebook v1.8, pp. 5, 7–9.
export function normalizeStat(value, half = 0) {
  const units = Math.max(0, Math.round(n(value) * 2 + n(half)));
  return { value: Math.floor(units / 2), half: units % 2 };
}

// RUS v1.8, p. 7: mortal player characters cannot exceed seven in a
// principal attribute. Apply the limit to the combined whole/half result,
// never to stored base data or a documented NPC/creature statblock.
export function normalizeEffectiveStat(system,value,half=0){
  const normalized=normalizeStat(value,half);
  return system?.kind==="character"&&(normalized.value>7||normalized.value===7&&normalized.half>0)
    ? {value:7,half:0}:normalized;
}

// Soul and Stamina have the same explicit cap. Satiety, Supplies and
// Essence have separate source rules and must not inherit this limit.
function limitPoolMax(system,key,max){
  return system?.kind==="character"&&["soul","stam"].includes(key)
    ? Math.min(7,Math.max(0,max)):max;
}

export function encumbranceFor(carry, weight) {
  const limit = Math.max(0, Math.floor(n(carry)));
  const carried = Math.max(0, n(weight));
  const state = carried > 2 * limit ? "blocked" : carried > limit ? "overloaded" : "ok";
  return { state, penalty: state === "ok" ? 0 : -1, surcharge: state === "ok" ? 0 : 1 };
}

export function checkStatDice(actor, key) {
  const penalty = ["pow", "grace"].includes(key) ? n(actor.system?.derived?.encumbrancePenalty) : 0;
  return Math.max(0, effectiveStat(actor, key) + penalty);
}

export function selectEquippedArmor(items) {
  return Array.from(items ?? []).find(armorProvidesProtection) ?? null;
}

export function damageAfterAbsorption(damage, absorption) {
  const remaining = Math.max(0, n(damage));
  const rating = Math.max(0, n(absorption));
  if (remaining === 0 || rating === 0) return remaining;
  return Math.max(0, remaining - 1 - Math.floor(remaining / rating));
}

export function calculateEffectiveSystem(actor) {
  const system = actor.system ?? {};
  const traitSelections=inspectTraitSelections(actor);
  const attributeTraits=attributeTraitBase(actor);
  const physiology=physiologyTraits(actor.items,system);
  const body=bodyTraits(actor.items,system);
  const movementDefense=movementDefenseTraits(actor);
  const effectWarnings=[];
  const effects = collectItemEffects(actor,traitSelections,effectWarnings);
  effects.push(...milestoneEffects(actor));
  const mastery=masteryBonuses(actor);
  if(mastery.supplies)effects.push({key:"pools.supplies.max",mode:"add",value:mastery.supplies,label:"Мастерство: Выживание",sourceType:"mastery"});
  if(body.softBody)effects.push({key:"pools.heart.max",mode:"add",value:4,label:"Мягкое Тело: +4 Сердца",sourceType:"trait"});
  if(body.legless)effects.push({key:"meta.speed",mode:"add",value:-1,label:"Безногий: −1 Скорость",sourceType:"trait"});
  if(movementDefense.groundSpeedDelta)effects.push({key:"meta.speed",mode:"add",value:movementDefense.groundSpeedDelta,label:"Воздушный: наземная Скорость",sourceType:"trait"});
  if(movementDefense.deployedShellDelta)effects.push({key:"stats.shell.value",mode:"add",value:movementDefense.deployedShellDelta,label:"Надкрылья: раскрытые крылья",sourceType:"trait"});
  const hunger = hungerState(system.pools?.satiety?.value);
  if(hunger.statPenalty)for(const key of STAT_KEYS)effects.push({key:`stats.${key}.value`,mode:"add",value:hunger.statPenalty,label:"Голод",sourceType:"hunger"});
  const effective = {
    stats: {},
    skills: {},
    pools: {},
    meta: {},
    traitSelections,
    attributeTraits,
    physiology,
    body,
    movementDefense,
    mastery,
    effects,
    effectWarnings
  };

  for (const key of STAT_KEYS) {
    const base = attributeTraits.stats[key] ?? system.stats?.[key] ?? {};
    effective.stats[key] = normalizeEffectiveStat(system,
      applyNumberEffects(n(base.value), effects, `stats.${key}.value`),
      applyNumberEffects(n(base.half), effects, `stats.${key}.half`)
    );
  }

  for (const key of SKILL_KEYS) {
    const base = system.skills?.[key] ?? {};
    effective.skills[key] = {
      rank: applyNumberEffects(n(base.rank), effects, `skills.${key}.rank`)
    };
  }

  for (const key of POOL_KEYS) {
    const base = system.pools?.[key] ?? {};
    const modifiedMax = applyNumberEffects(n(base.max), effects, `pools.${key}.max`);
    const max = Math.max(0,limitPoolMax(system,key,modifiedMax));
    if(n(base.value)>max&&key!=="satiety")
      effectWarnings.push("Запас "+key+" превышает эффективный максимум; сохранённое значение не изменено.");
    effective.pools[key] = {
      value: Math.min(n(base.value), max),
      max
    };
  }

  const conditional=traitCombatModifiers(actor.items,{heart:system.pools?.heart?.value,heartMax:effective.pools.heart.max});
  if(conditional.speed)effects.push({key:"meta.speed",mode:"add",value:conditional.speed,label:"Подлый: Скорость",sourceType:"trait"});
  for (const key of META_KEYS) {
    const base=key==="speed"&&attributeTraits.speed!==null?attributeTraits.speed:system.meta?.[key];
    effective.meta[key] = applyNumberEffects(n(base), effects, `meta.${key}`);
  }

  if(traitSelections.hungerComplete){
    const satietyMax = satietyRules(effective.meta.hunger,10,physiology).max;
    effective.pools.satiety.max = satietyMax;
    effective.pools.satiety.value = Math.min(n(system.pools?.satiety?.value),satietyMax);
    if(n(system.pools?.satiety?.value)>satietyMax)effectWarnings.push("Сытость превышает эффективный максимум; сохранённое значение не изменено.");
  }else{
    // Never use an incomplete sum to clamp or consume an existing resource.
    effective.pools.satiety.max=n(system.pools?.satiety?.max);
    effective.pools.satiety.value=n(system.pools?.satiety?.value);
  }

  const marks = system.meta?.marks ?? {};
  effective.meta.marks = {
    value: Math.min(n(marks.value), applyNumberEffects(n(marks.max), effects, "meta.marks.max")),
    max: applyNumberEffects(n(marks.max), effects, "meta.marks.max")
  };

  return effective;
}

// Recompute the maximum from base + explicit effects, never from a previous
// derived snapshot. This also handles a Heart-max trait without double counting.
export function conditionalTraitModifiers(actor){
  const heart=actor?.system?.pools?.heart;
  if(!heart||heart.max===null||heart.max===undefined)return traitCombatModifiers([]);
  const effects=collectItemEffects(actor);
  if(bodyTraits(actor?.items,actor?.system).softBody)effects.push({key:"pools.heart.max",mode:"add",value:4});
  const max=Math.max(0,applyNumberEffects(heart.max,effects,"pools.heart.max"));
  return traitCombatModifiers(actor.items,{heart:heart.value,heartMax:max});
}
function readEffectiveStat(actor,key){
  const system=actor?.system??{};
  // Read the whole/half pair from one snapshot. Do not mix a calculated
  // whole value with an old base half when the calculated half is absent.
  const derived=system.effective?.stats?.[key];
  const pair=derived?.value!==undefined&&derived.value!==null?derived:system.stats?.[key];
  return normalizeEffectiveStat(system,pair?.value,pair?.half);
}
export function effectiveStat(actor,key){
  return readEffectiveStat(actor,key).value;
}

export function effectiveStatHalf(actor,key){
  return readEffectiveStat(actor,key).half;
}

export function effectiveSkill(actor, key) {
  return n(actor.system?.effective?.skills?.[key]?.rank ?? actor.system?.skills?.[key]?.rank, 0);
}

export function effectivePoolMax(actor, key) {
  const system=actor?.system??{};
  return Math.max(0,limitPoolMax(system,key,n(system.effective?.pools?.[key]?.max ?? system.pools?.[key]?.max,0)));
}

export function effectiveMeta(actor, key) {
  return n(actor.system?.effective?.meta?.[key] ?? actor.system?.meta?.[key], 0);
}
