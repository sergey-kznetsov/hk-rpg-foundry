/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// MP-03: armor changes during combat cost Stamina (RUS v1.8 p.96).
// Armor Stamina requires a confirmed GM operation. Weapon/sheath small actions
// cost Speed (p.118). combatManualSpeed retains its historical shape; the
// action layer now confirms context and debits the shared turn ledger.
const supported=new Set(["weapon","shield","armor","focus","charm","gear"]);
const speedCost=raw=>{
 if(["л","легкий","лёгкий","light"].includes(String(raw??"").trim().toLowerCase()))return 1;
 return typeof raw==="number"&&Number.isSafeInteger(raw)&&raw>=0
  ?Math.max(1,2*raw):null;
};
export function planEquipmentToggle(item,actor,{combat=null}={}){
  if(!item||!actor?.uuid||actor.isOwner!==true||item.parent!==actor||item.isOwner===false)
    return {ok:false,reason:"not-owned-embedded-item"};
  if(!supported.has(item.type))return {ok:false,reason:"unsupported-equipment"};
  const field=item.type==="focus"?"attuned":"equipped",stored=item.system?.[field];
  // Hand-made / legacy Foundry Items may store a form boolean as a string,
  // number, null or omit the field. Normalize only explicit true/false values;
  // never infer "equipped" from a nonempty string (e.g. "no").
  // Focus attunement and armor must stay strictly typed; coercion is safe
  // only for ordinary equipment switched via an explicit user action.
  const normalized=["focus","armor"].includes(item.type)?stored:
   stored===true||stored===1||stored==="true"?true:
   stored===false||stored===0||stored==="false"||stored===undefined||
   stored===null||stored===""?false:null;
  if(typeof normalized!=="boolean")return {ok:false,reason:"invalid-equipment-state"};
  const before=normalized;
  const inCombat=Boolean(combat?.started&&Array.from(combat.combatants??[]).some(c=>c.actor?.uuid===actor.uuid));
  if(item.type==="armor"&&inCombat)
    return {ok:false,reason:"combat-armor-requires-gm",cost:item.system?.defense?.equipStamCost??null};
  if(item.type==="armor"&&!before&&Array.from(actor.items??[]).some(other=>
    other!==item&&other.type==="armor"&&other.system?.equipped===true))
    return {ok:false,reason:"other-armor-equipped"};
  const combatManualSpeed=inCombat&&["weapon","shield","gear"].includes(item.type)
   ?{cost:speedCost(item.system?.weight),requiresGMAccounting:true}:null;
  return {ok:true,field,before,after:!before,combatManualSpeed,
   patch:{["system."+field]:!before}};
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
