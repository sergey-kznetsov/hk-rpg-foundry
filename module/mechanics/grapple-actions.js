/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
/* Safe Foundry-document mutations for explicitly confirmed grapples.
 * No global Foundry references at module evaluation time, to allow tests. */
import {grappleStatus,escapeCheck,opposedEscapeResult,holderResistanceDice} from "./grapple.js";
import {commitResourcePlan,planResourceDebit,resourceWriteConfirmed,updateResourceFields} from "./resource-plans.js";
import {staminaAvailability} from "./glory-stamina.js";
const NS="hk-rpg";
const idOk=id=>typeof id==="string"&&/^[A-Za-z0-9_-]+$/.test(id);
function current(actor){return actor?.system?.combat?.statuses?.grappled??null;}
export async function confirmGrapple({target,attackMessageId,payload,defenseSuccesses=0,defenseCost=0,defenseGlory=0}={}){
  if(!target||!idOk(attackMessageId)||!payload||payload.targetUuid!==target.uuid)
    return {ok:false,reason:"missing-or-unbound-target"};
  if(target.getFlag(NS,"appliedGrapples")?.[attackMessageId])
    return {ok:false,reason:"already-resolved"};
  if(current(target))return {ok:false,reason:"already-grappled"};
  if(!Number.isInteger(defenseSuccesses)||defenseSuccesses<0||
    defenseSuccesses>payload.attackSuccesses)
    return {ok:false,reason:"invalid-defender-successes"};
  const debit=defenseCost===0&&defenseGlory===0?{ok:true,updates:{}}:
    planResourceDebit(target,{stam:defenseCost},{gloryStamina:defenseGlory});
  if(!debit.ok)
    return {ok:false,reason:"insufficient-defense-stamina"};
  const status=grappleStatus({
    attackerUuid:payload.attackerUuid,targetUuid:payload.targetUuid,
    weaponUuid:payload.weaponUuid,weaponName:payload.weaponName,
    messageId:attackMessageId,attackSuccesses:payload.attackSuccesses,
    defenseSuccesses,escapeRequired:payload.escapeRequired,cruelEscape:payload.cruelEscape
  });
  const patch={...debit.updates};
  patch["flags.hk-rpg.appliedGrapples."+attackMessageId]=true;
  if(status)patch["system.combat.statuses.grappled"]=status;
  try{
    const updated=await target.update(patch);
    const live=updated?.uuid===target.uuid?updated:target;
    const saved=current(live);
    if(live.getFlag(NS,"appliedGrapples")?.[attackMessageId]!==true||
      (status?(saved?.attackMessageId!==attackMessageId||saved.remaining!==status.remaining):Boolean(saved))||
      !resourceWriteConfirmed(live,debit.updates))
      return {ok:false,reason:"write-unconfirmed"};
  }catch(error){return {ok:false,reason:"write-uncertain",error};}
  return {ok:true,caught:Boolean(status),status,remaining:status?.remaining??0};
}
export function previewEscape(actor,{stat="pow",extraStamina=0}={}){
  const status=current(actor);
  if(!status)return {valid:false,reason:"not-grappled"};
  const integer=Number(extraStamina);
  if(!Number.isInteger(integer)||integer<0)return {valid:false,reason:"invalid-extra-stamina"};
  const st=staminaAvailability(actor).total;
  const check=escapeCheck({stat,statDice:0,extraStamina,required:status.escapeRequired});
  if(!check.valid)return check;
  if(st===null||st<check.cost)return {...check,valid:false,reason:"not-enough-stamina"};
  return {...check,status};
}
export async function spendEscapeStamina(actor,preview,{glorySpend=0}={}){
  if(!preview?.valid||JSON.stringify(current(actor))!==JSON.stringify(preview.status))
    return {ok:false,reason:"grapple-changed"};
  const plan=planResourceDebit(actor,{stam:preview.cost},{gloryStamina:glorySpend});
  if(!plan.ok)return plan;
  const result=await commitResourcePlan(actor,plan);
  return result.ok?{...result,spent:preview.cost}:result;
}
export async function finishEscape(actor,{status,successes}={}){
  const active=current(actor);
  if(!status||!active||active.attackMessageId!==status.attackMessageId)
    return {ok:false,reason:"grapple-changed"};
  const check=escapeCheck({stat:"pow",successes,required:active.escapeRequired});
  if(!check.valid)return {ok:false,reason:check.reason};
  if(check.opposed)return {ok:true,escaped:null,opposed:true,successes:check.successes};
  if(check.escaped){
    const updated=await actor.update({"system.combat.statuses.grappled":null});
    if(current(updated?.uuid===actor.uuid?updated:actor))return {ok:false,reason:"write-unconfirmed"};
    return {ok:true,escaped:true,opposed:false,successes:check.successes};
  }
  return {ok:true,escaped:false,opposed:false,successes:check.successes};
}
export async function releaseGrapple(actor){
  const active=current(actor);
  if(!active)return {ok:false,reason:"not-grappled"};
  await actor.update({"system.combat.statuses.grappled":null});
  return {ok:true,old:active};
}

/* A ChatMessage-bound opposed escape is settled once, regardless of outcome.
 * A tie is durable but leaves the status for explicit GM adjudication. */
export async function resolveOpposedEscape({target,attemptMessageId,attempt,
  holderSuccesses=0,resist=false}={}){
  if(!target||!idOk(attemptMessageId)||!attempt||attempt.targetUuid!==target.uuid||
    !Number.isInteger(attempt.escapeSuccesses)||attempt.escapeSuccesses<0)
    return {ok:false,reason:"invalid-or-unbound-attempt"};
  const status=current(target);
  if(!status||status.escapeRequired!==null||status.attackMessageId!==attempt.attackMessageId||
    status.attackerUuid!==attempt.attackerUuid)
    return {ok:false,reason:"grapple-changed"};
  if(target.getFlag(NS,"resolvedEscapeAttempts")?.[attemptMessageId])
    return {ok:false,reason:"already-resolved"};
  const result=opposedEscapeResult({escapeSuccesses:attempt.escapeSuccesses,resist,holderSuccesses});
  if(!result.valid)return {ok:false,reason:result.reason};
  const patch={["flags.hk-rpg.resolvedEscapeAttempts."+attemptMessageId]:true};
  if(result.escaped===true)patch["system.combat.statuses.grappled"]=null;
  const updated=await target.update(patch);
  const saved=updated?.uuid===target.uuid?updated:target;
  if(saved.getFlag(NS,"resolvedEscapeAttempts")?.[attemptMessageId]!==true||
    (result.escaped===true&&current(saved)))return {ok:false,reason:"write-unconfirmed"};
  return {ok:true,...result};
}
export function prepareHolderResistance(actor,{powDice=0,naturalWeaponBonus=0,
  appendageBonus=0,investedStamina=0}={}){
  const availableStamina=staminaAvailability(actor).total??0;
  return holderResistanceDice({powDice,naturalWeaponBonus,appendageBonus,
    investedStamina,availableStamina});
}
export async function spendHolderResistance(actor,preview,{glorySpend=0,attemptMessageId=null}={}){
  if(!actor||!preview?.valid)return {ok:false,reason:"invalid-resistance"};
  const plan=planResourceDebit(actor,{stam:preview.cost},{gloryStamina:glorySpend});
  if(!plan.ok)return plan;
  if(attemptMessageId===null){
    const result=await commitResourcePlan(actor,plan);
    return result.ok?{...result,spent:preview.cost}:result;
  }
  if(!idOk(attemptMessageId)||actor.getFlag(NS,"paidGrappleResistance")?.[attemptMessageId])
    return {ok:false,reason:"resistance-already-paid"};
  const updates={...plan.updates,["flags.hk-rpg.paidGrappleResistance."+attemptMessageId]:{
    cost:preview.cost,glorySpend
  }};
  const updated=await updateResourceFields(actor,updates);
  const saved=updated?.uuid===actor.uuid?updated:actor;
  return resourceWriteConfirmed(saved,updates)?{ok:true,spent:preview.cost}:{ok:false,reason:"write-unconfirmed"};
}
