/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 printed p.116. Read-only selection preflight for the GM's group initiative.
const tokenId=t=>String(t?.document?.id??t?.id??"");
const rolled=c=>c?.initiative!==null&&c?.initiative!==undefined&&Number.isFinite(Number(c.initiative));
const recorded=c=>rolled(c)?Number(c.initiative):null;
export function planGroupInitiative(tokens=[],combatants=[],{overwrite=false}={}){
 const selected=Array.from(tokens??[]),participants=Array.from(combatants??[]);
 const eligible=[],skipped=[],seen=new Set();
 for(const token of selected){
  const id=tokenId(token),actor=token?.actor,label=String(actor?.name??token?.name??id??"Токен");
  const skip=reason=>skipped.push({tokenId:id,label,reason});
  if(!id||seen.has(id)){skip("duplicate-or-missing-token");continue;}
  seen.add(id);
  if(!actor?.uuid){skip("missing-actor");continue;}
  const matches=participants.filter(c=>String(c?.tokenId??"")===id);
  if(matches.length!==1){skip(matches.length?"ambiguous-combatant":"not-in-combat");continue;}
  const combatant=matches[0];
  if(combatant.actor?.uuid!==actor.uuid){skip("actor-mismatch");continue;}
  if(!actor.isOwner||!combatant.isOwner){skip("not-owned");continue;}
  if(rolled(combatant)&&overwrite!==true){skip("already-rolled");continue;}
  eligible.push({token,actor,combatant,tokenId:id,combatantId:String(combatant.id??""),
   actorUuid:actor.uuid,label,previousInitiative:recorded(combatant)});
 }
 return {selectedCount:selected.length,eligible,skipped,overwrite:overwrite===true};
}
export function groupInitiativeFingerprint(tokens=[],plan={}){
 return JSON.stringify({
  selected:Array.from(tokens??[]).map(t=>[tokenId(t),t?.actor?.uuid??null]),
  eligible:Array.from(plan.eligible??[]).map(e=>[e.tokenId,e.actorUuid,e.combatantId,e.previousInitiative]),
  skipped:Array.from(plan.skipped??[]).map(e=>[e.tokenId,e.reason])
 });
}
export function initiativeTieRuleText(){
 return "Равная инициатива по книге: сначала жук игрока, затем союзник, затем враг. Порядок внутри категории решает Мастер.";
}
