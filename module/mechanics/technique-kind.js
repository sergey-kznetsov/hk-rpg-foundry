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

// Full preparation selection during a confirmed Rest. Unprepare first, then
// prepare using the existing individual slot validator. No Actor pool writes.
export function planRestPreparation(actor,selectedIds,{duringCombat=false,restConfirmed=false}={}){
 const fail=reason=>({ok:false,reason});
 if(actor?.isOwner!==true||actor.system?.kind!=="character")return fail("not-owned-character");
 if(duringCombat||!restConfirmed)return fail("rest-required");
 const max=actor.system?.derived?.techSlots;
 if(!Number.isSafeInteger(max)||max<0)return fail("invalid-slot-limit");
 const rows=Array.from(actor.items??[]).filter(isStandaloneTechnique);
 if(rows.some(i=>i.parent!==actor||i.isOwner===false||typeof i.id!=="string"||!i.id||typeof i.system?.prepared!=="boolean")||new Set(rows.map(i=>i.id)).size!==rows.length)return fail("invalid-technique-list");
 if(!Array.isArray(selectedIds)||selectedIds.some(id=>typeof id!=="string"||!rows.some(i=>i.id===id))||new Set(selectedIds).size!==selectedIds.length||selectedIds.length>max)return fail("invalid-selection");
 const chosen=new Set(selectedIds),before=rows.map(i=>({id:i.id,prepared:i.system.prepared})),updates=[
  ...rows.filter(i=>i.system.prepared&&!chosen.has(i.id)).map(i=>({id:i.id,prepared:false})),
  ...rows.filter(i=>!i.system.prepared&&chosen.has(i.id)).map(i=>({id:i.id,prepared:true}))
 ];
 return {ok:true,max,before,selectedIds:[...chosen].sort(),updates};
}
export function actorInStartedCombat(actor,combats=[]){
 return Array.from(combats??[]).some(c=>c?.started&&Array.from(c.combatants??[]).some(row=>row.actor?.uuid===actor?.uuid));
}

// Prevent a Camp-reserved or historically awarded technique being issued
// again through a milestone or Path, even if its Item has been removed.
export function campTechniqueClaimed(actor,item){
 const s=actor?.getFlag?.("hk-rpg","campLearning")??actor?.flags?.["hk-rpg"]?.campLearning;
 if(s==null)return false;
 if(s.version!==1||!Array.isArray(s.learned)||!Object.hasOwn(s,"pending"))return true;
 const norm=v=>typeof v==="string"?v.trim().toLocaleLowerCase("ru-RU").replaceAll("ё","е"):"";
 const cid=item?.flags?.["hk-rpg"]?.contentId;
 return [...s.learned,...(s.pending?[s.pending]:[])].some(g=>!g||typeof g.contentId!=="string"||
  (cid&&g.contentId===cid)||g.type===item?.type&&norm(g.name)&&norm(g.name)===norm(item?.name));
}
