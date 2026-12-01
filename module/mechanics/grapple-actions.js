/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
/* Safe Foundry-document mutations for explicitly confirmed grapples.
 * No global Foundry references at module evaluation time, to allow tests. */
import {grappleStatus,escapeCheck,opposedEscapeResult,holderResistanceDice} from "./grapple.js";
const NS="hk-rpg";
const idOk=id=>typeof id==="string"&&/^[A-Za-z0-9_-]+$/.test(id);
function current(actor){return actor?.system?.combat?.statuses?.grappled??null;}
export async function confirmGrapple({target,attackMessageId,payload,defenseSuccesses=0,defenseCost=0}={}){
  if(!target||!idOk(attackMessageId)||!payload||payload.targetUuid!==target.uuid)
    return {ok:false,reason:"missing-or-unbound-target"};
  if(target.getFlag(NS,"appliedGrapples")?.[attackMessageId])
    return {ok:false,reason:"already-resolved"};
  if(current(target))return {ok:false,reason:"already-grappled"};
  if(!Number.isInteger(defenseSuccesses)||defenseSuccesses<0||
    defenseSuccesses>payload.attackSuccesses)
    return {ok:false,reason:"invalid-defender-successes"};
  const stamina=target.system?.pools?.stam?.value;
  if(!Number.isSafeInteger(defenseCost)||defenseCost<0||
    (defenseCost>0&&(!Number.isSafeInteger(stamina)||stamina<defenseCost)))
    return {ok:false,reason:"insufficient-defense-stamina"};
  const status=grappleStatus({
    attackerUuid:payload.attackerUuid,targetUuid:payload.targetUuid,
    weaponUuid:payload.weaponUuid,weaponName:payload.weaponName,
    messageId:attackMessageId,attackSuccesses:payload.attackSuccesses,
    defenseSuccesses,escapeRequired:payload.escapeRequired,cruelEscape:payload.cruelEscape
  });
  const patch={};
  patch["flags.hk-rpg.appliedGrapples."+attackMessageId]=true;
  if(status)patch["system.combat.statuses.grappled"]=status;
  if(defenseCost>0)patch["system.pools.stam.value"]=stamina-defenseCost;
  try{
    const updated=await target.update(patch);
    const live=updated?.uuid===target.uuid?updated:target;
    const saved=current(live);
    if(live.getFlag(NS,"appliedGrapples")?.[attackMessageId]!==true||
      (status?(saved?.attackMessageId!==attackMessageId||saved.remaining!==status.remaining):Boolean(saved))||
      (defenseCost>0&&live.system?.pools?.stam?.value!==stamina-defenseCost))
      return {ok:false,reason:"write-unconfirmed"};
  }catch(error){return {ok:false,reason:"write-uncertain",error};}
  return {ok:true,caught:Boolean(status),status,remaining:status?.remaining??0};
}
export function previewEscape(actor,{stat="pow",extraStamina=0}={}){
  const status=current(actor);
  if(!status)return {valid:false,reason:"not-grappled"};
  const integer=Number(extraStamina);
  if(!Number.isInteger(integer)||integer<0)return {valid:false,reason:"invalid-extra-stamina"};
  const st=Number(actor.system?.pools?.stam?.value??0);
  const check=escapeCheck({stat,statDice:0,extraStamina,required:status.escapeRequired});
  if(!check.valid)return check;
  if(st<check.cost)return {...check,valid:false,reason:"not-enough-stamina"};
  return {...check,status};
}
export async function spendEscapeStamina(actor,preview){
  if(!preview?.valid||!current(actor)||current(actor)?.attackMessageId!==preview.status.attackMessageId)
    return {ok:false,reason:"grapple-changed"};
  const available=Number(actor.system?.pools?.stam?.value??0);
  if(!Number.isFinite(available)||available<preview.cost)
    return {ok:false,reason:"not-enough-stamina"};
  await actor.update({"system.pools.stam.value":available-preview.cost});
  return {ok:true,spent:preview.cost};
}
export async function finishEscape(actor,{status,successes}={}){
  const active=current(actor);
  if(!status||!active||active.attackMessageId!==status.attackMessageId)
    return {ok:false,reason:"grapple-changed"};
  const check=escapeCheck({stat:"pow",successes,required:active.escapeRequired});
  if(!check.valid)return {ok:false,reason:check.reason};
  if(check.opposed)return {ok:true,escaped:null,opposed:true,successes:check.successes};
  if(check.escaped){
    await actor.update({"system.combat.statuses.grappled":null});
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
  await target.update(patch);
  return {ok:true,...result};
}
export function prepareHolderResistance(actor,{powDice=0,naturalWeaponBonus=0,
  appendageBonus=0,investedStamina=0}={}){
  const availableStamina=Number(actor?.system?.pools?.stam?.value??0);
  return holderResistanceDice({powDice,naturalWeaponBonus,appendageBonus,
    investedStamina,availableStamina});
}
export async function spendHolderResistance(actor,preview){
  if(!actor||!preview?.valid)return {ok:false,reason:"invalid-resistance"};
  const currentStamina=Number(actor.system?.pools?.stam?.value);
  if(!Number.isFinite(currentStamina)||currentStamina<preview.cost)
    return {ok:false,reason:"not-enough-stamina"};
  if(preview.cost)await actor.update({"system.pools.stam.value":currentStamina-preview.cost});
  return {ok:true,spent:preview.cost};
}
