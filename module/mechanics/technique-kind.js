/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// Preserve historical art/spell document types while separating path/NPC
// abilities from actually learnable, preparable Arts and Mysteries.
export function isStandaloneTechnique(item){
  return (item?.type==="art"||item?.type==="spell")&&
    !["pathAbility","npcAbility"].includes(item.system?.techniqueKind);
}
export function preparedTechniques(items){
  return Array.from(items??[]).filter(i=>isStandaloneTechnique(i)&&i.system?.prepared===true);
}
export function techniqueKindLabel(item){
  if(item?.system?.techniqueKind==="pathAbility")return "Способность Пути";
  if(item?.system?.techniqueKind==="npcAbility")return "Способность НИПа";
  return item?.type==="spell"?"Тайна":"Искусство";
}

/** Shared slots; a Path/NPC ability never consumes one. Existing overfull sheets can unprepare. */
export function planTechniquePreparation(actor,item,{duringCombat=false,gmConfirmed=false}={}){
 if(actor?.isOwner!==true||item?.parent!==actor||item.isOwner===false||!isStandaloneTechnique(item)||typeof item.system?.prepared!=="boolean")return {ok:false,reason:"invalid-technique"};
 const before=item.system.prepared,used=preparedTechniques(actor.items).length,max=actor.system?.derived?.techSlots;
 if(!before&&(!Number.isSafeInteger(max)||max<0||used>=max))return {ok:false,reason:"no-free-technique-slot"};
 if(duringCombat&&!gmConfirmed)return {ok:false,reason:"combat-preparation-needs-gm"};
 return {ok:true,before,after:!before,used,max,update:{"system.prepared":!before}};
}
