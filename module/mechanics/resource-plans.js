/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
import { activeGloryStamina, GLORY_STAMINA_PATH, planGloryStaminaSpend } from "./glory-stamina.js";
import { CRITICAL_STATE_PATH, deathAtZeroStamina } from "./damage-pools.js";
import { interruptSoulFocus, SOUL_FOCUS_PATH } from "./soul-focus.js";
// MP-03: pure resource plans and verified same-document writes.
// Local serialization only; never claim server atomicity or replay safety.
const whole=v=>Number.isSafeInteger(v)&&v>=0;
const keys=["heart","soul","stam","satiety","supplies","essence"];
const blocked=reason=>({ok:false,reason,updates:null});
export function planResourceDebit(actor,costs={}, {gloryStamina=0}={}){
  if(!actor?.uuid||actor.isOwner!==true)return blocked("actor-unavailable");
  if(!costs||typeof costs!=="object"||Array.isArray(costs))return blocked("invalid-cost");
  const staminaCost=Object.hasOwn(costs,"stam")?costs.stam:0;
  if(!whole(gloryStamina)||gloryStamina>staminaCost)return blocked("invalid-glory-cost");
  const before={},updates={};
  for(const [key,cost]of Object.entries(costs)){
    if(!["soul","stam"].includes(key)||!whole(cost))return blocked("invalid-cost");
    if(cost===0)continue;
    const value=actor.system?.pools?.[key]?.value;
    const normalCost=key==="stam"?cost-gloryStamina:cost;
    if(!whole(value))return blocked("invalid-resource");
    if(value<normalCost)return blocked("insufficient-"+key);
    before[key]=value;
    if(key==="stam"){
      Object.assign(updates,planAttackDebitWrite(value,normalCost));
      if(normalCost>0&&deathAtZeroStamina(actor.getFlag?.("hk-rpg","criticalState")?.mode,value-normalCost))
        updates[CRITICAL_STATE_PATH]={mode:"dead"};
    }
    else updates["system.pools."+key+".value"]=value-normalCost;
  }
  if(before.stam!==undefined||before.soul!==undefined){
    const interrupted=interruptSoulFocus(actor);
    if(interrupted)updates[SOUL_FOCUS_PATH]=interrupted;
  }
  if(gloryStamina===0)return {ok:true,reason:null,before,updates};
  const glory=planGloryStaminaSpend(actor,gloryStamina);
  if(!glory)return blocked("insufficient-glory-stamina");
  updates[GLORY_STAMINA_PATH]=glory.after;
  return {ok:true,reason:null,before,updates,gloryBefore:glory.before};
}
// A zero-cost custom weapon may roll without writing unchanged actor data.
export function planAttackDebitWrite(current,amount,{turnRecord=null}={}){
  if(!whole(current)||!whole(amount)||amount>current||
    (turnRecord!==null&&(!turnRecord||typeof turnRecord!=="object"||Array.isArray(turnRecord))))
    return null;
  const updates={};
  if(amount>0)updates["system.pools.stam.value"]=current-amount;
  if(turnRecord!==null)updates["flags.hk-rpg.turnAttackTax"]=turnRecord;
  return updates;
}
export function planPoolReconciliation(actor){
  if(!actor?.uuid||actor.isOwner!==true)return blocked("actor-unavailable");
  const before={},maxima={},updates={};
  for(const key of keys){
    const value=actor.system?.pools?.[key]?.value;
    const max=actor.system?.effective?.pools?.[key]?.max;
    if(!Number.isSafeInteger(value)||(key!=="satiety"&&value<0)||!whole(max))
      return blocked("invalid-resource-"+key);
    before[key]=value;maxima[key]=max;
    if(value>max)updates["system.pools."+key+".value"]=max;
  }
  return {ok:true,reason:null,before,maxima,updates};
}
export function resourcePlanCurrent(actor,plan){
  if(!plan?.ok||actor?.isOwner!==true)return false;
  return Object.entries(plan.before).every(([key,v])=>actor.system?.pools?.[key]?.value===v)
    &&Object.entries(plan.maxima??{}).every(([key,v])=>actor.system?.effective?.pools?.[key]?.max===v)
    &&(!plan.gloryBefore||sameValue(activeGloryStamina(actor),plan.gloryBefore));
}
function sameValue(a,b){
  if(a===b)return true;
  if(!a||!b||typeof a!=="object"||typeof b!=="object"||Array.isArray(a)!==Array.isArray(b))return false;
  return Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&sameValue(a[k],b[k]));
}
export function resourceWriteConfirmed(actor,updates){
  return Object.entries(updates).every(([path,v])=>sameValue(path.split(".").reduce((o,k)=>o?.[k],actor),v));
}
// Foundry 13 expands dotted paths in-place in the update payload. Keep the
// caller's exact plan intact for readback and subsequent consequences.
export function updateResourceFields(actor, updates) {
  return actor.update(structuredClone(updates));
}
// Foundry 13 may return a refreshed Actor from update() while a sheet holds
// an older reference. Accept readback only from the same Actor UUID, never
// from a success notification or just the existence of an update return value.
export function confirmedAttackDebitWrite(actor,updates,updated=null){
 if(!updates||typeof updates!=="object"||Array.isArray(updates))return false;
 const matches=document=>{
  if(!document)return false;
  return Object.entries(updates).every(([path,expected])=>{
   if(path.startsWith("flags.hk-rpg.")){
    const key=path.slice("flags.hk-rpg.".length);
    if(!key||key.includes("."))return false;
    const value=document.getFlag?.("hk-rpg",key) ??
      document.flags?.["hk-rpg"]?.[key];
    return sameValue(value,expected);
   }
   if(!path.startsWith("system.pools."))return false;
   return sameValue(path.split(".").reduce((o,k)=>o?.[k],document),expected);
  });
 };
 if(matches(actor))return true;
 return Boolean(actor?.uuid&&updated?.uuid===actor.uuid&&matches(updated));
}
export function resourceWriteBusy(uuid,...locks){
  return !uuid||locks.some(lock=>lock.has(uuid));
}
export function validRestResources({long,sleepActions,satiety,hunger,minimum,heart,heartMax,soul,soulMax}){
  return typeof long==="boolean"&&whole(sleepActions)&&sleepActions<=(long?2:1)&&
    Number.isSafeInteger(satiety)&&Number.isSafeInteger(hunger)&&whole(minimum)&&
    whole(heart)&&whole(heartMax)&&whole(soul)&&whole(soulMax);
}
export async function commitResourcePlan(actor,plan){
  if(!resourcePlanCurrent(actor,plan))return {ok:false,reason:"stale-resource-plan"};
  if(!Object.keys(plan.updates).length)return {ok:true,reason:null};
  try{
    const returned=await updateResourceFields(actor,plan.updates);
    if(!confirmedAttackDebitWrite(actor,plan.updates,returned))return {ok:false,reason:"write-not-confirmed"};
    return {ok:true,reason:null};
  }catch(error){return {ok:false,reason:"write-uncertain",error};}
}
