/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// MP-03: armor changes during combat cost Stamina (RUS v1.8 p.96).
// Until the two-document debit is resumable, use GM resolution.
const supported=new Set(["weapon","shield","armor","focus","charm","gear"]);
export function planEquipmentToggle(item,actor,{combat=null}={}){
  if(!item||!actor?.uuid||actor.isOwner!==true||item.parent!==actor||item.isOwner===false)
    return {ok:false,reason:"not-owned-embedded-item"};
  if(!supported.has(item.type))return {ok:false,reason:"unsupported-equipment"};
  const field=item.type==="focus"?"attuned":"equipped",before=item.system?.[field];
  if(typeof before!=="boolean")return {ok:false,reason:"invalid-equipment-state"};
  const inCombat=Boolean(combat?.started&&Array.from(combat.combatants??[]).some(c=>c.actor?.uuid===actor.uuid));
  if(item.type==="armor"&&inCombat)
    return {ok:false,reason:"combat-armor-requires-gm",cost:item.system?.defense?.equipStamCost??null};
  if(item.type==="armor"&&!before&&Array.from(actor.items??[]).some(other=>
    other!==item&&other.type==="armor"&&other.system?.equipped===true))
    return {ok:false,reason:"other-armor-equipped"};
  return {ok:true,field,before,after:!before,patch:{["system."+field]:!before}};
}

// Foundry may return a refreshed embedded Document rather than mutating the
// original reference immediately. Confirm using the Actor collection or the
// Document returned by the awaited update; never trust a success notification
// or a stale item reference alone.
export function confirmedEquipmentToggle(item,actor,plan,updated){
 if(!plan?.ok||!item?.id||!actor||!["equipped","attuned"].includes(plan.field)||
    typeof plan.after!=="boolean")return false;
 const matches=doc=>doc?.id===item.id&&doc.parent===actor&&
   doc.system?.[plan.field]===plan.after;
 return matches(actor.items?.get?.(item.id))||matches(updated);
}
