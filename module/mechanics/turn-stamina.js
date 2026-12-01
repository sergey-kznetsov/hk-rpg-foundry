/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
/* The Unofficial Hollow Knight RPG, RUS v1.8 printed pp. 9, 118, 119–120.
 * Only unambiguous start-of-own-turn stamina cases are automatically written.
 * Other cases return an explicit GM decision; no invented recovery algorithm. */
const finite=v=>typeof v==="number"&&Number.isFinite(v);
const integer=v=>finite(v)&&Number.isInteger(v);
const itemId=i=>i?.flags?.["hk-rpg"]?.contentId??null;
const conditions=actor=>Array.from(actor?.items??[]).filter(i=>i?.type==="condition");
function imbalanceState(actor){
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
 if(!combat?.id||!integer(combat.round)||combat.round<1||!integer(combat.turn)||combat.turn<0)
  return manual("no-active-turn");
 const combatant=combat.combatant;
 if(!combatant?.id||!combatant.actor?.uuid||combatant.actor.uuid!==actor.uuid)
  return manual("not-own-turn");
 if(combatant.defeated===true||combatant.isOwner===false)return manual("combatant-not-usable");
 const stamp=String(combat.id)+":"+String(combat.round)+":"+String(actor.uuid);
 if(actor.flags?.["hk-rpg"]?.turnStaminaRecovery===stamp)
  return manual("already-processed",{stamp});
 const critical=criticalStatus(actor);
 if(critical)return manual(critical,{stamp});
 const max=actor.system?.effective?.pools?.stam?.max??actor.system?.pools?.stam?.max;
 const current=actor.system?.pools?.stam?.value;
 if(!integer(max)||max<0||!integer(current)||current<0||current>max)
  return manual("invalid-stamina",{stamp});
 const imbalance=imbalanceState(actor);
 if(!imbalance.known)return manual(imbalance.reason,{stamp,maximum:max,current});
 if(imbalance.value>0)return manual("imbalance-needs-gm",{stamp,maximum:max,current,
  imbalance:imbalance.value,zeroStartExample:Math.max(0,max-imbalance.value),decay:1});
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
