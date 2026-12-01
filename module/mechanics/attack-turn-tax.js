/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
/* RUS v1.8, printed pp. 116-117: successive ordinary attacks cost +0/+1/+2...
 * Stamina tax is NOT invested, contributes neither dice nor damage cap.
 * This module never rolls or writes documents. */
const whole=v=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;
const blocked=(reason,details={})=>({allowed:false,reason,...details});
const flagged=actor=>actor?.flags?.["hk-rpg"]?.turnAttackTax;
const sourceTokenId=token=>token?.document?.id??token?.id??null;
export function attackTurnScope(actor,combat,sourceToken=null){
 if(!actor?.uuid||actor.isOwner!==true)return blocked("actor-unavailable");
 if(!combat)return {allowed:true,mode:"outside-combat",scope:null,reason:null};
 if(!combat.id||!whole(combat.round)||combat.round<1||!whole(combat.turn))
   return blocked("combat-unready");
 const c=combat.combatant;
 if(!c?.id||!c.actor?.uuid||c.actor.uuid!==actor.uuid)return blocked("not-own-turn");
 if(c.isOwner===false||c.defeated===true)return blocked("combatant-unavailable");
 const id=sourceTokenId(sourceToken);
 if(id!==null&&String(c.tokenId??"")!==String(id))return blocked("token-mismatch");
 const matches=Array.from(combat.combatants??[]).filter(other=>other?.actor?.uuid===actor.uuid);
 if(id===null&&matches.length>1)return blocked("ambiguous-combatant");
 if(matches.length&&!matches.some(other=>other.id===c.id))return blocked("combatant-changed");
 return {allowed:true,mode:"own-turn",scope:String(combat.id)+":"+
   String(combat.round)+":"+String(c.id),reason:null};
}
export function previewAttackTurnTax(actor,combat,sourceToken=null){
 const context=attackTurnScope(actor,combat,sourceToken);
 if(!context.allowed)return context;
 const stamp=context.scope;
 const record=flagged(actor);
 if(stamp===null)return {allowed:true,mode:"outside-combat",scope:null,count:0,tax:0,
  nextCount:null,reason:null,writeCounter:false};
 const existing=record?.scope===stamp;
 if(existing&&(!whole(record.count)||record.count>=10000))
   return blocked("invalid-attack-count",{scope:stamp});
 const count=existing?record.count:0;
 return {allowed:true,mode:"own-turn",scope:stamp,count,tax:count,
  nextCount:count+1,reason:null,writeCounter:true,
  record:{scope:stamp,count:count+1}};
}
export function sameAttackTurnTax(a,b){
 return Boolean(a?.allowed&&b?.allowed&&a.mode===b.mode&&a.scope===b.scope
   &&a.tax===b.tax&&a.count===b.count&&a.nextCount===b.nextCount);
}
export function attackStaminaSpend({invested=1,turnTax=0,surcharge=0}={}){
 if(!whole(invested)||!whole(turnTax)||!whole(surcharge))return null;
 const total=invested+turnTax+surcharge;
 return Number.isSafeInteger(total)?total:null;
}
export function endedAttackTurnRecords(combat){
 if(!combat?.id)return [];
 const currentUuid=combat.combatant?.actor?.uuid??null;
 const found=new Set(),result=[];
 for(const c of Array.from(combat.combatants??[])){
  const actor=c?.actor,uuid=actor?.uuid;
  if(!uuid||found.has(uuid)||uuid===currentUuid||actor.isOwner!==true)continue;
  found.add(uuid);
  const record=flagged(actor);
  if(typeof record?.scope!=="string"||!record.scope.startsWith(String(combat.id)+":"))
    continue;
  result.push({actor,scope:record.scope});
 }
 return result;
}
