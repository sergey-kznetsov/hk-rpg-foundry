/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
/* MP-07/04, RUS v1.8 pp. 106–107, 120. Pure advisory plans only.
 * Callers must persist resource, condition and operation records safely before
 * enabling automatic resolution. No Foundry document writes or dice rolls. */
const whole=v=>Number.isSafeInteger(v)&&v>=0;
const key=v=>typeof v==="string"&&v.trim().length>0;
const block=reason=>({allowed:false,reason,writeOperations:0});
const sourceId=i=>i?.flags?.["hk-rpg"]?.contentId??null;
const uniqueKeys=rows=>Array.isArray(rows)&&rows.every(key)&&new Set(rows).size===rows.length;
const poisonCatalog={
  "consumable-0044": {
    "doses": 3,
    "duration": "delayed-damage",
    "blunt": false
  },
  "consumable-0045": {
    "doses": 3,
    "duration": "scene",
    "blunt": false
  },
  "consumable-0046": {
    "doses": 2,
    "duration": "scene",
    "blunt": true
  },
  "consumable-0047": {
    "doses": 2,
    "duration": "paralytic-manual",
    "blunt": false
  },
  "consumable-0048": {
    "doses": 1,
    "duration": "status-and-rest-manual",
    "blunt": false
  },
  "consumable-0049": {
    "doses": 2,
    "duration": "one-round",
    "blunt": true
  },
  "consumable-0050": {
    "doses": 1,
    "duration": "two-turns",
    "blunt": false
  },
  "consumable-0051": {
    "doses": 2,
    "duration": "status-five",
    "blunt": false
  },
  "consumable-0052": {
    "doses": 2,
    "duration": "rest-and-round-manual",
    "blunt": false
  },
  "consumable-0053": {
    "doses": 1,
    "duration": "status-five-no-stamina",
    "blunt": false
  },
  "consumable-0054": {
    "doses": 2,
    "duration": "death-mark-manual",
    "blunt": false
  },
  "consumable-0055": {
    "doses": 2,
    "duration": "growing-delayed-damage-manual",
    "blunt": false
  }
};
export function previewDelayedDamageMerge(current,incoming,{standardSameType=false}={}){
 if(!whole(current)||!whole(incoming))return block("invalid-stacks");
 if(standardSameType!==true)return block("different-type-or-exception-needs-gm");
 return {allowed:true,before:current,incoming,after:Math.max(current,incoming),writeOperations:0};
}

export function previewOrdinaryStatusMerge(current,incoming,{ordinaryConfirmed=false}={}){
 if(!whole(current)||!whole(incoming)||current>10)return block("invalid-or-exceptional-status");
 if(ordinaryConfirmed!==true)return block("status-exception-needs-gm");
 return {allowed:true,before:current,incoming,after:current+Math.min(incoming,10-current),changesIntensity:false,decayPhase:"end-own-turn",writeOperations:0};
}

export function previewDelayedDamageBurn(current,spent,available,{ownTurn=false,standardConfirmed=false}={}){
 if(ownTurn!==true||standardConfirmed!==true)return block("own-turn-standard-rule-required");
 if(!whole(current)||!whole(spent)||!whole(available)||spent===0||spent>current||spent>available)
  return block("invalid-stamina-spend");
 return {allowed:true,before:current,after:current-spent,staminaBefore:available,staminaAfter:available-spent,writeOperations:0};
}

export function previewDelayedDamageTick({stacks,turnKey,processedTurnKeys=[],standardConfirmed=false}={}){
 if(!whole(stacks)||!key(turnKey)||!uniqueKeys(processedTurnKeys))return block("invalid-tick-state");
 if(standardConfirmed!==true)return block("standard-rule-confirmation-required");
 if(processedTurnKeys.includes(turnKey))return block("already-processed");
 if(stacks===0)return block("no-delayed-damage");
 return {allowed:true,turnKey,before:stacks,rawDamage:stacks,damageCategory:"natural",after:stacks-1,
  ordinaryDamageReductionIgnored:true,processedTurnKeysAfter:[...processedTurnKeys,turnKey],
  writeOperations:0,requiresPersistentCommit:true};
}

export function previewBleedingTurn(actor,combat,{processedTurnKeys=[],standardConfirmed=false}={}){
 if(!actor?.uuid||actor.isOwner!==true)return block("actor-unavailable");
 if(!combat?.started||!key(combat.id)||!whole(combat.round)||combat.round<1||!whole(combat.turn)||
    combat.combatant?.actor?.uuid!==actor.uuid||!key(combat.combatant?.id)||combat.combatant?.defeated===true)
  return block("not-active-own-turn");
 const matches=Array.from(actor.items??[]).filter(i=>i?.type==="condition"&&(sourceId(i)==="condition-0002"||i.name==="Кровотечение"));
 if(matches.length!==1||sourceId(matches[0])!=="condition-0002"||!key(matches[0].id))
  return block("unverified-or-duplicate-bleeding");
 // One Actor/round in a combat, not a mutable initiative index. Shared
 // linked Actors have ambiguous personal turns; do not assume one.
 if(Array.from(combat.combatants??[]).filter(c=>c.actor?.uuid===actor.uuid).length>1)
  return block("multiple-combatants-share-actor");
 const turnKey=JSON.stringify([combat.id,combat.round,actor.uuid,"bleeding"]);
 const result=previewDelayedDamageTick({stacks:matches[0].system?.stacks?.value,turnKey,processedTurnKeys,standardConfirmed});
 return result.allowed?{...result,conditionId:matches[0].id,damageSubtype:"кровотечение",manualDamageResolution:true}:result;
}

export function previewPoisonCoating(poison,weapon,actor,{delivery="",existingCoatingConfirmedAbsent=false}={}){
 if(!actor||!poison||!weapon||poison.parent!==actor||weapon.parent!==actor||poison.type!=="consumable"||
   poison.system?.kind!=="poison"||weapon.type!=="weapon")return block("embedded-poison-and-weapon-required");
 const rule=Object.hasOwn(poisonCatalog,sourceId(poison))?poisonCatalog[sourceId(poison)]:null;
 const data=poison.system.poisonRules;
 if(!rule||data?.doses!==rule.doses||data?.applicationStamina!==1||
    Boolean(data?.allowBlunt) !== rule.blunt)return block("unverified-poison-data");
 if(existingCoatingConfirmedAbsent!==true)return block("existing-coating-needs-gm");
 if(!["cutting","piercing","blunt"].includes(delivery)||(delivery==="blunt"&&!rule.blunt))
  return block("incompatible-or-unconfirmed-delivery");
 const quantity=poison.system.quantity,stamina=actor.system?.pools?.stam?.value;
 if(!whole(quantity)||quantity===0||!whole(stamina)||stamina<1)return block("insufficient-or-invalid-resources");
 return {allowed:true,poisonId:sourceId(poison),weaponId:weapon.id,staminaBefore:stamina,staminaAfter:stamina-1,
  applicationStamina:1,coatingDoses:rule.doses,inventoryQuantity:quantity,
  targetDuration:rule.duration,manualInventoryConsumption:true,writeOperations:0};
}

export function previewPoisonHit({remainingDoses,hit,hitKey,processedHitKeys=[]}={}){
 if(!whole(remainingDoses)||typeof hit!=="boolean"||!key(hitKey)||!uniqueKeys(processedHitKeys))
  return block("invalid-hit-state");
 if(processedHitKeys.includes(hitKey))return block("already-processed");
 if(remainingDoses===0)return block("coating-exhausted");
 return {allowed:true,hit,spentDoses:hit?1:0,remainingDosesAfter:remainingDoses-(hit?1:0),
  processedHitKeysAfter:[...processedHitKeys,hitKey],writeOperations:0,requiresPersistentCommit:true};
}

export function previewPoisonSceneEnd(poisonId,{sceneEnded=false}={}){
 if(!Object.hasOwn(poisonCatalog,poisonId)||sceneEnded!==true)return block("unconfirmed-scene-or-poison");
 if(poisonCatalog[poisonId].duration!=="scene")return block("specific-duration-needs-gm");
 return {allowed:true,expireTargetEffect:true,expireWeaponCoating:false,writeOperations:0};
}
