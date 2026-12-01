/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// Read-only exact Token + Actor match to a scene-linked or viewed Combat.
// A blank generic weapon must not bypass normal turn costs in a real fight.
import {linkedCombatSceneId} from "./group-initiative-combat.js";
export function combatForAttacker({actor,token,sceneId,viewed=null,active=null}={}){
 const id=token?.document?.id??token?.id;
 if(!actor?.uuid||!sceneId||!id)return null;
 for(const combat of [viewed,active]){
  if(!combat?.id)continue;
  const linked=linkedCombatSceneId(combat);
  if(linked&&linked!==sceneId)continue;
  if(Array.from(combat.combatants??[]).some(c=>
    c?.tokenId===id&&c?.actor?.uuid===actor.uuid))return combat;
 }
 return null;
}
export function requiresOrdinaryAttackRules(weapon,combat){
 return weapon?.system?.attack?.documentRules===true||
  (weapon?.type==="weapon"&&Boolean(combat?.started&&combat?.id));
}
