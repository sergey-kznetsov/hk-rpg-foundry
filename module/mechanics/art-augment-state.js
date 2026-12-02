/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 p.48: one waiting Augment, scoped to the combat participant.
// Independent of the Item schema and resource planners to avoid import cycles.
export const AUGMENT_PATH="flags.hk-rpg.artAugment";
export const readAugment=actor=>actor?.getFlag?.("hk-rpg","artAugment")??actor?.flags?.["hk-rpg"]?.artAugment;
export function augmentCombat(record,game=globalThis.game){
 return game?.combats?.get?.(record?.combatId)??[game?.combat,game?.combats?.viewed].find(c=>c?.id&&c.id===record?.combatId)??null;
}
export function augmentState(actor,combat=undefined){
 const record=readAugment(actor);
 if(record==null)return {status:"none"};
 if(!record||record.version!==1||!["waiting","used","closed"].includes(record.phase)||
  !["actorUuid","itemId","contentId","name","combatId","combatantId"].every(k=>typeof record[k]==="string"&&record[k])||
  record.actorUuid!==actor?.uuid||!Number.isSafeInteger(record.round)||record.round<1)
  return {status:"invalid",record};
 if(record.phase!=="waiting")return {status:"finished",record};
 const c=combat===undefined?augmentCombat(record):combat;
 if(!c||!c.started||c.id!==record.combatId){
  const original=augmentCombat(record);
  return {status:original?.started&&original.id===record.combatId?"invalid":"stale",record};
 }
 const cs=Array.from(c.combatants??[]).filter(row=>row.actor?.uuid===actor.uuid);
 if(cs.length!==1||cs[0].id!==record.combatantId||cs[0].defeated===true||!Number.isSafeInteger(c.round)||c.round<record.round)
  return {status:"invalid",record};
 return {status:"waiting",record,scope:c.id+":"+c.round+":"+cs[0].id,ownTurn:c.combatant?.id===cs[0].id};
}
export function artWaitingPenalty(actor,combat=undefined,{soak=false}={}){
 return !soak&&augmentState(actor,combat).status==="waiting"?-2:0;
}
