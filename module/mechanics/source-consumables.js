/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
/* Core RUS v1.8 pp.99-100: food consumption. All ambiguous effects stay manual.
 * This pure preview performs no Foundry writes. */
import { dietaryRestriction } from "./physiology-traits.js";
const integer=n=>Number.isSafeInteger(n)&&n>=0;
export function previewFoodUse(item,actor,{inCombat=false,satietyMax=null}={}){
  if(item?.type!=="consumable"||item?.system?.kind!=="food")
    return {ok:false,reason:"not-food"};
  if(!actor||item.parent!==actor)return {ok:false,reason:"not-embedded-in-actor"};
  if(item.system.manualResolution||item.system.foodRules?.manualResolution)
    return {ok:false,reason:"manual-food-resolution"};
  const restriction=dietaryRestriction(actor,item.system.foodRules?.dietCategory);
  if(restriction)return {ok:false,reason:restriction};
  const quantity=item.system.quantity;
  if(!integer(quantity)||quantity===0)return {ok:false,reason:"no-valid-portions"};
  if(item.system.reusable===true)return {ok:false,reason:"invalid-reusable-food"};
  const satiety=item.system.satiety;
  const pools=actor.system?.pools;
  const satietyNow=pools?.satiety?.value;
  const satietyLimit=satietyMax??pools?.satiety?.max;
  const staminaNow=pools?.stam?.value;
  if(!integer(satiety)||!Number.isSafeInteger(satietyNow)||!integer(satietyLimit)||
    satietyLimit<satietyNow||!integer(staminaNow))
    return {ok:false,reason:"invalid-resource-state"};
  // RUS v1.8 pp.8,99: negative Satiety is legitimate; below -100 the bug is dead.
  if(satietyNow< -100)return {ok:false,reason:"dead-from-starvation"};
  const staminaCost=inCombat?1:0;
  if(staminaNow<staminaCost)return {ok:false,reason:"insufficient-stamina"};
  return {ok:true,portionUsed:1,quantityBefore:quantity,quantityAfter:quantity-1,
    satietyBefore:satietyNow,satietyAfter:Math.min(satietyLimit,satietyNow+satiety),
    staminaBefore:staminaNow,staminaAfter:staminaNow-staminaCost,
    staminaCost,foodSatiety:satiety,
    manualNotes:item.system.foodRules?.spoilAfterCamps? "spoilage-after-five-camps":null};
}
export function foodUseInActiveCombat(actor,combat){
  if(!combat?.started||!actor)return false;
  return Array.from(combat.combatants??[]).some(c=>c.actor&&
    (actor.uuid&&c.actor.uuid?c.actor.uuid===actor.uuid:c.actor.id===actor.id));
}
