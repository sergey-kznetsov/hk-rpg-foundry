/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// Foundry 13 combat resolution for group initiative. Read-only.
// The tracker may view game.combats.viewed even when game.combat is null.
// A global (scene-unlinked) Combat is valid only when explicitly viewed or
// active AND its combatants match actual controlled scene Token + Actor UUIDs.
const tokenId=token=>token?.document?.id??token?.id??null;
export function linkedCombatSceneId(combat){
 const scene=combat?.scene;
 if(typeof scene==="string"&&scene.length)return scene;
 if(typeof scene?.id==="string"&&scene.id.length)return scene.id;
 return typeof combat?.sceneId==="string"&&combat.sceneId.length?combat.sceneId:null;
}
export function combatMatchesSelection(combat,sceneId,tokens=[]){
 if(!combat?.id||!sceneId)return false;
 const linked=linkedCombatSceneId(combat);
 if(linked&&linked!==sceneId)return false;
 const participants=Array.from(combat.combatants??[]);
 return Array.from(tokens??[]).some(token=>{
  const id=tokenId(token),uuid=token?.actor?.uuid;
  return Boolean(id&&uuid&&participants.some(c=>
   c?.tokenId===id&&c?.actor?.uuid===uuid));
 });
}
export function resolveGroupCombat({sceneId,tokens=[],viewed=null,active=null,sceneCombats=[]}={}){
 if(!sceneId)return {combat:null,source:null,reason:"scene-unavailable"};
 const selected=Array.from(tokens??[]);
 if(selected.length<2)return {combat:null,source:null,reason:"too-few-tokens"};
 const same=(combat)=>combatMatchesSelection(combat,sceneId,selected);
 // The viewed encounter is what the player can actually see in the tracker.
 if(same(viewed))return {combat:viewed,source:"viewed",reason:null};
 if(same(active))return {combat:active,source:"active",reason:null};
 // Scene-bound encounters are safe to discover from Foundry's documented
 // game.combats.combats collection; never silently adopt an unlinked world
 // encounter which the GM has not opened in the tracker.
 const found=new Map();
 for(const combat of Array.from(sceneCombats??[])){
  if(linkedCombatSceneId(combat)===sceneId&&same(combat))
   found.set(combat.id,combat);
 }
 if(found.size===1)return {combat:[...found.values()][0],source:"scene",reason:null};
 return {combat:null,source:null,reason:found.size>1?
  "ambiguous-combat":"no-matching-combat"};
}
