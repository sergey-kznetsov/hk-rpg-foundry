/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
/* The Unofficial Hollow Knight RPG, RUS v1.8 printed pp. 9, 118, 119–120.
 * Zero-remainder recovery is derived from maximum - verified Imbalance N.
 * Nonzero residual resources and undocumented exceptions stay GM-managed.
 * Embedded Item decay uses a resumable staged operation, never a fake atomic write. */
import {resourceWriteConfirmed,updateResourceFields} from "./resource-plans.js";
const finite=v=>typeof v==="number"&&Number.isFinite(v);
const integer=v=>finite(v)&&Number.isInteger(v);
const itemId=i=>i?.flags?.["hk-rpg"]?.contentId??null;
const conditions=actor=>Array.from(actor?.items??[]).filter(i=>i?.type==="condition");
export function imbalanceState(actor){
 const relevant=conditions(actor).filter(i=>itemId(i)==="condition-0001"||i?.name==="Дисбаланс");
 if(relevant.length>1)return {known:false,value:null,reason:"duplicate-imbalance"};
 if(!relevant.length){
  const loose=actor?.system?.combat?.statuses?.imbalance;
  if(loose!==undefined&&loose!==null&&loose!==0)return {known:false,value:null,reason:"unverified-imbalance"};
  return {known:true,value:0,condition:null};
 }
 const row=relevant[0];
 if(itemId(row)!=="condition-0001")
  return {known:false,value:null,reason:"unverified-imbalance"};
 const value=row.system?.stacks?.value;
 if(!integer(value)||value<0||value>3)return {known:false,value:null,reason:"invalid-imbalance"};
 return {known:true,value,condition:row};
}
function criticalStatus(actor){
 if(!finite(actor?.system?.pools?.heart?.value)||actor.system.pools.heart.value<=0)
  return "zero-hearts-or-unknown";
 const statuses=actor.system?.combat?.statuses??{};
 if(statuses.unconscious===true||statuses.deathsDoor===true||statuses.deathDoor===true
  ||statuses.delayedTurn===true)return "critical-or-deferred";
 if(conditions(actor).some(i=>itemId(i)==="condition-0010"||i.name==="Врата Смерти"))
  return "deaths-door";
 if(conditions(actor).some(i=>i.name==="Потеря сознания"||i.name==="Без сознания"))
  return "unconscious";
 return null;
}
export function previewTurnStamina(actor,combat){
 const manual=(reason,extra={})=>({allowed:false,mode:"manual",reason,...extra});
 if(!actor?.uuid||!actor.isOwner)return manual("actor-unavailable");
 if(!combat?.id||combat.started===false||!integer(combat.round)||combat.round<1||!integer(combat.turn)||combat.turn<0)
  return manual("no-active-turn");
 const combatant=combat.combatant;
 if(!combatant?.id||!combatant.actor?.uuid||combatant.actor.uuid!==actor.uuid)
  return manual("not-own-turn");
 if(combatant.defeated===true||combatant.isOwner===false)return manual("combatant-not-usable");
 const stamp=String(combat.id)+":"+String(combat.round)+":"+String(actor.uuid);
 const recorded=actor.flags?.["hk-rpg"]??{};
 if(recorded.paidImbalanceRemoval)return manual("paid-imbalance-removal-pending",{stamp});
 const pending=recorded.turnStaminaImbalance;
 if(pending){
  if(pending.stamp!==stamp||recorded.turnStaminaRecovery!==stamp)
    return manual("unsettled-imbalance",{stamp});
  return manual("imbalance-decay-pending",{stamp,pending});
 }
 if(recorded.turnStaminaRecovery===stamp)
  return manual("already-processed",{stamp});
 const critical=criticalStatus(actor);
 if(critical)return manual(critical,{stamp});
 const max=actor.system?.effective?.pools?.stam?.max??actor.system?.pools?.stam?.max;
 const current=actor.system?.pools?.stam?.value;
 if(!integer(max)||max<0||!integer(current)||current<0||current>max)
  return manual("invalid-stamina",{stamp});
 const imbalance=imbalanceState(actor);
 if(!imbalance.known)return manual(imbalance.reason,{stamp,maximum:max,current});
 if(imbalance.value>0){
  // With a nonzero remainder, the book's refill boundary is unresolved.
  // If the effective maximum is not larger than N, even the timing of
  // the one-stack decay needs GM adjudication (no positive recovery).
  if(current!==0||max<=imbalance.value)
    return manual("imbalance-needs-gm",{stamp,maximum:max,current,
      imbalance:imbalance.value,zeroStartExample:Math.max(0,max-imbalance.value),decay:1});
  const item=imbalance.condition;
  if(!item?.id||item.isOwner===false)
    return manual("imbalance-item-unavailable",{stamp,maximum:max,current});
  const recoveredTo=max-imbalance.value,after=imbalance.value-1;
  const pendingOperation={stamp,itemId:item.id,before:imbalance.value,after,recoveredTo};
  return {allowed:true,mode:"imbalance-recover",reason:null,stamp,
   maximum:max,current,imbalance:imbalance.value,recoveredTo,conditionId:item.id,
   afterImbalance:after,
   update:{"system.pools.stam.value":recoveredTo,
    "system.combat.reactionAvailable":true,
    "flags.hk-rpg.turnStaminaRecovery":stamp,
    "flags.hk-rpg.turnStaminaImbalance":pendingOperation},
   writeOperations:3};
 }
 if(current>0&&current<max)return manual("nonzero-remainder-needs-gm",{stamp,maximum:max,current});
 if(max===0)return manual("zero-maximum",{stamp,maximum:max,current});
 const mode=current===max?"mark":"recover";
 const update={"flags.hk-rpg.turnStaminaRecovery":stamp,
  "system.combat.reactionAvailable":true};
 if(mode==="recover")update["system.pools.stam.value"]=max;
 return {allowed:true,mode,reason:null,stamp,maximum:max,current,imbalance:0,
  update,writeOperations:1};
}
export function sameTurnStaminaPreview(a,b){
 if(!a?.allowed||!b?.allowed)return false;
 return a.stamp===b.stamp&&a.mode===b.mode&&a.maximum===b.maximum&&
  a.current===b.current&&a.imbalance===b.imbalance&&
  JSON.stringify(a.update)===JSON.stringify(b.update);
}

/* Recovery and condition decay are different Foundry documents. Persist the
 * recovery stamp and an exact pending operation on Actor BEFORE touching the
 * embedded condition. If a later write fails, a GM can safely retry without
 * another stamina refill or another imbalance decrement. */
export async function completePendingImbalanceTurn(actor,combat,{canContinue=()=>true,currentCombat=()=>combat}={}){
 if(!canContinue())return {ok:false,reason:"turn-authority-changed"};
 const snapshot=previewTurnStamina(actor,currentCombat());
 if(snapshot.reason!=="imbalance-decay-pending")
  return {ok:false,reason:snapshot.reason??"no-pending-imbalance"};
 const pending=snapshot.pending;
 const good=pending&&typeof pending.stamp==="string"&&
  typeof pending.itemId==="string"&&pending.itemId.length>0&&
  integer(pending.before)&&pending.before>=1&&pending.before<=3&&
  integer(pending.after)&&pending.after===pending.before-1&&
  integer(pending.recoveredTo)&&pending.recoveredTo>0;
 if(!good)return {ok:false,reason:"invalid-pending-imbalance"};
 if(actor.system?.pools?.stam?.value!==pending.recoveredTo)
  return {ok:false,reason:"stamina-changed-during-decay"};
 const rows=conditions(actor).filter(i=>i.id===pending.itemId);
 if(rows.length!==1)return {ok:false,reason:"pending-condition-missing"};
 const item=rows[0];
 if(itemId(item)!=="condition-0001"||item.isOwner===false)
  return {ok:false,reason:"pending-source-mismatch"};
 const critical=criticalStatus(actor);
 if(critical)return {ok:false,reason:"critical-status-during-decay"};
 const current=item.system?.stacks?.value;
 if(current!==pending.before&&current!==pending.after)
  return {ok:false,reason:"imbalance-changed-during-decay"};
 // The item may already have been updated before an interrupted final write.
 if(!canContinue())return {ok:false,reason:"turn-authority-changed"};
 if(current===pending.before)
  await item.update({"system.stacks.value":pending.after});
 // Verify actual embedded state before marking the operation complete.
 if(item.system?.stacks?.value!==pending.after)
  return {ok:false,reason:"imbalance-decay-not-confirmed"};
 if(!canContinue()||previewTurnStamina(actor,currentCombat()).reason!=="imbalance-decay-pending"||
    actor.system?.pools?.stam?.value!==pending.recoveredTo||
    actor.flags?.["hk-rpg"]?.turnStaminaRecovery!==pending.stamp||
    actor.flags?.["hk-rpg"]?.turnStaminaImbalance?.stamp!==pending.stamp)
  return {ok:false,reason:"pending-stamp-changed"};
 await actor.update({"flags.hk-rpg.turnStaminaImbalance":null});
 if(actor.flags?.["hk-rpg"]?.turnStaminaImbalance!=null||
    actor.flags?.["hk-rpg"]?.turnStaminaRecovery!==pending.stamp)
  return {ok:false,reason:"pending-clear-not-confirmed"};
 return {ok:true,mode:"imbalance-recovered",stamp:pending.stamp,
  recoveredTo:pending.recoveredTo,imbalanceBefore:pending.before,
  imbalanceAfter:pending.after,finalized:true};
}
export async function beginImbalanceTurn(actor,combat,expected,{canContinue=()=>true,currentCombat=()=>combat}={}){
 if(!canContinue())return {ok:false,reason:"turn-authority-changed"};
 const actual=previewTurnStamina(actor,currentCombat());
 if(expected?.mode!=="imbalance-recover"||
    !sameTurnStaminaPreview(expected,actual))
  return {ok:false,reason:"changed-before-imbalance-recovery"};
 await updateResourceFields(actor,actual.update);
 if(!resourceWriteConfirmed(actor,actual.update))return {ok:false,reason:"recovery-write-not-confirmed"};
 return completePendingImbalanceTurn(actor,combat,{canContinue,currentCombat});
}
