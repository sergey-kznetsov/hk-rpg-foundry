/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
/* Safe Foundry-document mutations for explicitly confirmed grapples.
 * No global Foundry references at module evaluation time, to allow tests. */
import {grappleStatus,escapeCheck} from "./grapple.js";
const NS="hk-rpg";
const idOk=id=>typeof id==="string"&&/^[A-Za-z0-9_-]+$/.test(id);
function current(actor){return actor?.system?.combat?.statuses?.grappled??null;}
export async function confirmGrapple({target,attackMessageId,payload,defenseSuccesses=0}={}){
  if(!target||!idOk(attackMessageId)||!payload||payload.targetUuid!==target.uuid)
    return {ok:false,reason:"missing-or-unbound-target"};
  if(target.getFlag(NS,"appliedGrapples")?.[attackMessageId])
    return {ok:false,reason:"already-resolved"};
  if(current(target))return {ok:false,reason:"already-grappled"};
  if(!Number.isInteger(defenseSuccesses)||defenseSuccesses<0||
    defenseSuccesses>payload.attackSuccesses)
    return {ok:false,reason:"invalid-defender-successes"};
  const status=grappleStatus({
    attackerUuid:payload.attackerUuid,targetUuid:payload.targetUuid,
    weaponUuid:payload.weaponUuid,weaponName:payload.weaponName,
    messageId:attackMessageId,attackSuccesses:payload.attackSuccesses,
    defenseSuccesses,escapeRequired:payload.escapeRequired
  });
  const patch={};
  patch["flags.hk-rpg.appliedGrapples."+attackMessageId]=true;
  if(status)patch["system.combat.statuses.grappled"]=status;
  await target.update(patch);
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
