/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 pp.48–56, 96, 116–119. Source profiles, no new dice engine.
import {artRequirements} from "./art-requirements.js";
import {planManualArtUse} from "./art-focus.js";
import {effectiveWeaponStats} from "./weapon-modifications.js";
import {normalizeDamageCategory} from "./damage-tags.js";
import {shieldUsable} from "./equipment.js";
const specs=Object.freeze({
 "art-0013":["Хватка Бальдра",1,[],"reaction","incoming-soak","Вместо защиты принять физическую атаку; +3 кубика Впитывания, +1 за дополнительную Выносливость."],
 "art-0018":["Шквал Удачи",2,["paired"],"reaction","provoked","Вместо провоцированной атаки две; доплата за третью наносящую урон атаку."],
 "art-0042":["Всплеск Отчаяния",2,["natural"],"reaction","incoming-melee","Вместо защиты: немедленная ответная ближняя атака −1 кубик, +1 урон; без защиты цели. Исходная атака сохраняется."],
 "art-0046":["Подбивающий Удар",2,["hook"],"augmentOrReaction","provoked","Усилить провоцированную атаку; вместо урона наложить особое замедление."],
 "art-0055":["Олений Удар",1,["shield"],"specialOrReaction","passing","При проходе через свою или смежную клетку: атака щитом с Весом вместо Качества, без парирования и урона; отбрасывание."],
 "art-0056":["Паучий Гамбит",1,["natural","needle","sling"],"reaction","after-dodge","После хотя бы 1 успеха уклонения: атака по нападающему в досягаемости; −1 урон, при попадании 1 Дисбаланс."],
 "art-0057":["Парирование скорпиона",1,["nail","needle","shield"],"reaction","after-parry","После хотя бы 1 успеха парирования: немедленная атака в досягаемости."],
 "art-0058":["Уклонение Аспида",2,["shield","fang"],"reaction","ranged-parry","Парирование дальнобойной атаки без штрафа дальности, +1 кубик, +1 за доплату; при успехе перенаправление с исходными успехами."]
});
const id=i=>i?.getFlag?.("hk-rpg","contentId")??i?.flags?.["hk-rpg"]?.contentId;
export function reactionArtSpec(item){
 const contentId=id(item),v=specs[contentId],r=artRequirements(item);
 if(!v||!r||item.name!==v[0]||r.activation!==v[3]||r.costMode!=="fixed"||
  item.system?.cost?.stam!==v[1]||item.system?.cost?.soul!==0||r.conditionalCost||r.statCost||r.itemCost||
  item.system.manualResolution!==true||!String(item.system.sourceLocator??"").includes("RUS v1.8")||
  JSON.stringify([...r.weaponAlternatives].sort())!==JSON.stringify([...v[2]].sort()))return null;
 return {contentId,name:v[0],stam:v[1],tags:v[2],activation:v[3],trigger:v[4],note:v[5],
  integrated:["incoming-soak","ranged-parry"].includes(v[4])};
}
export function reactionCoverage(items){
 return Array.from(items??[]).filter(i=>/reaction/i.test(i.system?.artRules?.activation??""))
 .map(i=>({id:id(i),name:i.name,trigger:reactionArtSpec(i)?.trigger??"unsupported",integrated:reactionArtSpec(i)?.integrated??false}));
}
const fail=reason=>({allowed:false,reason});
const whole=v=>Number.isSafeInteger(v)&&v>=0;
export function reactionTurn(combat){
 return combat?.started===true&&typeof combat.id==="string"&&whole(combat.round)&&combat.round>0&&combat.combatant?.id
  ?{combatId:combat.id,round:combat.round,combatantId:combat.combatant.id}:null;
}
export function combatForReaction(attack,game=globalThis.game){
 const id=attack?.reactionTurn?.combatId;
 return id?(game?.combats?.get?.(id)??[game?.combat,game?.combats?.viewed].find(c=>c?.id===id)??null):null;
}
export function sameReactionTurn(a,b){
 return Boolean(a&&b&&a.combatId===b.combatId&&a.round===b.round&&a.combatantId===b.combatantId);
}
export function reactionEquipmentMatches(spec,equipment){
 if(!spec||!equipment)return false;
 if(equipment.type==="shield")return spec.tags.includes("shield")&&shieldUsable(equipment.system);
 if(equipment.type!=="weapon"||equipment.system?.equipped!==true)return false;
 const e=effectiveWeaponStats(equipment.system);
 return e.valid&&spec.tags.some(t=>e.weaponTypes.includes(t));
}
export function defenseArtPlan(actor,attack,request,{combat=combatForReaction(attack),armorTax=0,loadTax=0}={}){
 const method=request.method;
 if(!["baldur","aspid-weapon","aspid-shield"].includes(method))return fail("unknown-defense-art");
 const items=Array.from(actor?.items??[]),item=items.find(i=>i.id===request.artItemId),spec=reactionArtSpec(item);
 if(!spec||!spec.integrated||spec.contentId!==(method==="baldur"?"art-0013":"art-0058"))return fail("reaction-art-unavailable");
 if(!whole(request.invested)||!whole(armorTax)||!whole(loadTax))return fail("invalid-investment");
 if(!sameReactionTurn(attack.reactionTurn,reactionTurn(combat))||!attack.attackerUuid||attack.attackerUuid===actor?.uuid||
  !Array.from(combat?.combatants??[]).some(c=>c.actor?.uuid===attack.attackerUuid))return fail("reaction-trigger-stale");
 if(!whole(attack.successes)||attack.successes<1||!whole(attack.amount)||attack.amount<1||attack.grapple===true||
  attack.area===true||normalizeDamageCategory(attack.damageType)!=="physical")return fail("unsupported-incoming-attack");
 if(attack.restrictedTargetUuid&&attack.restrictedTargetUuid!==actor.uuid)return fail("wrong-target");
 if(method!=="baldur"){
  if(attack.ranged!==true||attack.parryable!==true)return fail("ranged-parry-required");
  const e=items.find(i=>i.id===(method==="aspid-shield"?request.shieldId:request.weaponId));
  if(e?.type!==(method==="aspid-shield"?"shield":"weapon")||!reactionEquipmentMatches(spec,e))return fail("wrong-parry-equipment");
 }
 const use=planManualArtUse(actor,item,combat,{reaction:true,triggerConfirmed:true,focusSpendConfirmed:true});
 if(!use.ok)return fail(use.reason);
 // Baldur replaces dodge/parry, so heavy-armor dodge/parry tax is not due.
 // Aspid is a parry; overload adds to both actions. Additional Art stamina
 // gives one die, not two weapon-parry dice and not ordinary attack tax.
 const cost=spec.stam+request.invested+loadTax+(method==="baldur"?0:armorTax);
 if(!whole(cost))return fail("invalid-cost");
 return {allowed:true,spec,cost,scope:reactionTurn(combat),updates:use.updates,
  soakBonus:method==="baldur"?3+request.invested:0,parryBonus:method==="baldur"?0:1+request.invested};
}
// Only a GM-confirmed, verified defense may supply a reflection receipt.
// Persist original successes and all known attack flags, not residual damage.
export const ART_REFLECTION_PATH="flags.hk-rpg.artReflections";
export function reflectionReceipt(actor,attack,sourceMessageId,replyId,reflectionId,successes){
 const safe=v=>typeof v==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(v)&&!["__proto__","constructor","prototype"].includes(v)&&!v.startsWith("-=");
 if(!actor?.uuid||!attack?.attackerUuid||attack.attackerUuid===actor.uuid||!safe(sourceMessageId)||!safe(replyId)||
  !/^[A-Za-z0-9]{16}$/.test(reflectionId??"")||reflectionId===sourceMessageId||reflectionId===replyId||
  !whole(successes)||successes<1||!whole(attack.successes)||attack.successes<1||!whole(attack.amount))return null;
 const payload={};
 for(const k of ["amount","baseDamage","successes","invested","ranged","parryable","nonadjacentParryPenalty",
  "soakPenalty","absorbThreshold","damageCapBonus","cruel","hookShellReduction","damageType","damageSubtype","ignoreDR",
  "ignoreArmorAbsorb","degradeArmor","attackSixes","attackWeaponWeight","declaredRange","measuredDistance","rangePenalty","reactionTurn","attackKind"])
  if(Object.hasOwn(attack,k))payload[k]=attack[k];
 Object.assign(payload,{sourceName:"Уклонение Аспида — "+String(attack.sourceName??"атака"),attackerUuid:actor.uuid,
  targetUuid:attack.attackerUuid,restrictedTargetUuid:attack.attackerUuid,reflectionOrigin:{actorUuid:actor.uuid,sourceMessageId,replyId,reflectionId}});
 return {version:1,sourceMessageId,replyId,reflectionId,actorUuid:actor.uuid,targetUuid:attack.attackerUuid,payload};
}
export function readReflection(actor,sourceMessageId){
 const all=actor?.getFlag?.("hk-rpg","artReflections")??actor?.flags?.["hk-rpg"]?.artReflections;
 return all&&Object.hasOwn(all,sourceMessageId)?all[sourceMessageId]:null;
}
const equal=(a,b)=>a===b||Boolean(a&&b&&typeof a==="object"&&typeof b==="object"&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&equal(a[k],b[k])));
export function validReflectionMessage(actor,message){
 const a=message?.getFlag?.("hk-rpg","attackDamage"),origin=a?.reflectionOrigin;
 if(!origin||origin.actorUuid!==actor?.uuid||origin.reflectionId!==message.id)return false;
 const receipt=readReflection(actor,origin.sourceMessageId);
 return Boolean(receipt?.version===1&&receipt.actorUuid===actor.uuid&&receipt.reflectionId===message.id&&
  receipt.replyId===origin.replyId&&equal(receipt.payload,a)&&
  actor.getFlag?.("hk-rpg","appliedDamage")?.[origin.sourceMessageId]===true);
}
