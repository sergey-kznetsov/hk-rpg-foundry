/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
import { GLORY_STAMINA_PATH } from "./glory-stamina.js";
import { resourceWriteConfirmed } from "./resource-plans.js";
import { CRITICAL_STATE_PATH } from "./damage-pools.js";
import { SOUL_FOCUS_PATH } from "./soul-focus.js";
import { STANDARD_OD_PATH } from "./standard-delayed-state.js";
import {ART_REFLECTION_PATH} from "./art-reactions.js";
// MP-03: client-side write guards, NOT a server transaction or distributed lock.
const whole=v=>Number.isSafeInteger(v)&&v>=0;
export function validDamageMessageId(id){
  // Foundry IDs are flat document keys, never update-path fragments.
  return id===undefined||id===null||(typeof id==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(id)&&!["__proto__","constructor","prototype"].includes(id)&&!id.startsWith("-="));
}
export function validateDamageInput(payload={}){
  return validDamageMessageId(payload.messageId)&&whole(payload.amount)&&
    (payload.defenseCost===undefined||whole(payload.defenseCost))&&
    (payload.defenseGlory===undefined||(whole(payload.defenseGlory)&&payload.defenseGlory<=(payload.defenseCost??0)));
}
export function damageAuthority(game,actor,messageId,context=null){
  const user=game?.user,world=game?.world?.id,uuid=actor?.uuid;
  if(!user?.id||!world||!uuid||!validDamageMessageId(messageId))return false;
  if(context&&(context.userId!==user.id||context.world!==world||context.actorUuid!==uuid))return false;
  // Chat operations (and manual GM operations) use one active GM client.
  // Non-GM owners keep the legacy explicit manual, unstamped self-damage API.
  if(messageId||user.isGM===true)return user.isGM===true&&game.users?.activeGM?.id===user.id;
  return actor.isOwner===true;
}
export function damageOperationContext(game,actor){
  return {userId:game?.user?.id,world:game?.world?.id,actorUuid:actor?.uuid};
}
export function damageAlreadyApplied(actor,messageId){
  if(!messageId)return false;
  const stamps=actor?.getFlag?.("hk-rpg","appliedDamage");
  // Do not interpret inherited property names as recorded operations.
  return Boolean(stamps&&Object.hasOwn(stamps,messageId)&&stamps[messageId]);
}
export function sameDamageDefense(a,b){
  // Inputs are explicit scalar/array snapshots produced by the caller, not
  // references to Foundry Documents which may change during an awaited roll.
  return Boolean(a&&b&&JSON.stringify(a)===JSON.stringify(b));
}
export function confirmedDamageWrite(actor,update,messageId){
  if(messageId&&!damageAlreadyApplied(actor,messageId))return false;
  const resources=Object.fromEntries(Object.entries(update).filter(([path])=>
    path.startsWith("system.pools.")||[GLORY_STAMINA_PATH,CRITICAL_STATE_PATH,SOUL_FOCUS_PATH,"flags.hk-rpg.bleedingTurns",STANDARD_OD_PATH,"flags.hk-rpg.artReaction"].includes(path)||path.startsWith(ART_REFLECTION_PATH+".")));
  return resourceWriteConfirmed(actor,resources);
}
