/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// MP-04: RUS v1.8 printed p. 27. Read-only defense/status previews.
// The GM chooses scene context, rolls, target and status duration.
// Never create an ActiveEffect, change an Actor/Item or spend a resource.
import {inspectTraitSelections} from "./trait-selection.js";
import {resilientSoakPreview} from "./movement-defense-traits.js";

const fixed=actor=>["npc","creature"].includes(actor?.system?.kind);
const rows=actor=>fixed(actor)?[]:inspectTraitSelections(actor??{}).rows;
const has=(data,id)=>data.some(row=>row.sourceId===id);
const positiveInteger=value=>Number.isSafeInteger(value)&&value>=0;
const norm=value=>String(value??"").trim().toLocaleLowerCase("ru-RU").replaceAll("ё","е");

export function outerLayerDefensePreview(actor={}, {damageKind=""}={}) {
 const active=has(rows(actor),"trait-src-127");
 const kind=["magic","environment"].includes(damageKind)?damageKind:null;
 return {
  hasOuterLayer:active,damageKind:kind,
  canAttemptSoak:active&&kind!==null,
  // The book explicitly gives one die against magic. It does NOT specify
  // a separate numeric environmental pool: do not invent one.
  magicSoakDice:active&&kind==="magic"?1:0,
  environmentalSoakPermitted:active&&kind==="environment",
  environmentalSoakDice:null,
  rollsPerformed:0,writeOperations:0,gmResolvesContext:true
 };
}

// "Устойчивый" can roll 4d6 against a related negative status. The GM
// provides confirmed dice successes and *either* status reserve or duration.
// An unknown association must never be silently treated as a confirmed one.
export function resilientStatusPreview(actor={},{
 damageType="",statusLinked=null,successes=null,quantity=null,quantityKind=""
}={}) {
 const data=rows(actor);
 const trait=Array.from(actor?.items??[]).find(item=>item?.type==="trait"&&
   item.system?.traitSpec?.sourceId==="trait-src-131");
 const chosen=fixed(actor)?null:trait?.system?.traitSelection?.choice;
 const matched=has(data,"trait-src-131")&&Boolean(norm(chosen))&&Boolean(norm(damageType))&&
   norm(chosen)===norm(damageType);
 const linked=statusLinked===true?true:statusLinked===false?false:null;
 const eligible=!matched?false:linked;
 const kind=["reserve","duration"].includes(quantityKind)?quantityKind:null;
 const validQuantity=positiveInteger(quantity);
 const validSuccesses=positiveInteger(successes);
 const available=eligible===true;
 const reduction=available&&kind!==null&&validQuantity&&validSuccesses?
   Math.min(successes,quantity):null;
 return {
  hasResilience:has(data,"trait-src-131"),
  chosenDamageType:chosen??null,matchingDamageType:Boolean(matched),
  associatedNegativeStatusConfirmed:linked,eligible,
  // Existing resilientSoakPreview remains the canonical damage-soak calculation.
  damageSoakDice:resilientSoakPreview(actor,damageType),
  statusResistanceDice:available?4:0,
  statusQuantityKind:kind,quantityBefore:validQuantity?quantity:null,
  confirmedSuccesses:validSuccesses?successes:null,
  suggestedReduction:reduction,
  suggestedQuantityAfter:reduction===null?null:quantity-reduction,
  rollsPerformed:0,writeOperations:0,gmResolvesContext:true
 };
}

// "Ядовитый": a damaging bite creates a status on the biting bug with
// stacks equal to damage received. "Токсичная Кровь" needs a valid Poisonous
// parent and damage from an attack; the GM selects the closest adjacent
// square and confirms whether a bug is actually splashed. No grid is read.
export function poisonDefensePreview(actor={},{
 damageTaken=null,biteDamageConfirmed=false,attackDamageConfirmed=false,
 splashedBugConfirmed=false
}={}) {
 const data=rows(actor);
 const poisonous=has(data,"trait-src-129");
 const toxicBlood=data.some(row=>row.sourceId==="trait-src-130"&&
   data.some(parent=>parent.id===row.parentId&&parent.sourceId==="trait-src-129"));
 const validDamage=positiveInteger(damageTaken);
 const damaged=validDamage&&damageTaken>0;
 const bitten=poisonous&&damaged&&biteDamageConfirmed===true;
 const sprayed=toxicBlood&&damaged&&attackDamageConfirmed===true;
 return {
  hasPoisonous:poisonous,hasValidToxicBlood:toxicBlood,
  receivedDamage:validDamage?damageTaken:null,
  biteRetaliationTriggered:Boolean(bitten),
  bitingBugStatusStacks:bitten?damageTaken:null,
  // One environmental damage PER TURN; stacks are recorded separately.
  bitingBugEnvironmentalDamagePerTurn:bitten?1:0,
  toxicSprayTriggered:Boolean(sprayed),
  closestAdjacentSquareMustBeSelectedByGM:Boolean(sprayed),
  toxicSprayPotentialStacks:sprayed?damageTaken:null,
  splashedBugConfirmed:splashedBugConfirmed===true,
  splashedBugStatusStacks:sprayed&&splashedBugConfirmed===true?damageTaken:null,
  splashedBugEnvironmentalDamagePerTurn:sprayed&&splashedBugConfirmed===true?1:0,
  // "Poisonous" meat: one damage per 10 Satiety restored; no rounding
  // convention or eating event is inferred from a damage reaction.
  poisonedMeatDamagePerTenSatiety:poisonous?1:null,
  targetsChanged:0,statusesApplied:0,rollsPerformed:0,writeOperations:0,
  gmResolvesContext:true
 };
}
