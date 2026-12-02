/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
import {planArtFocus,planArtFocusTurn,planDiscardArtFocus,planManualArtUse} from "../mechanics/art-focus.js";
import {readSoulFocus,soulFocusCombat,soulFocusDue} from "../mechanics/soul-focus.js";
import {sceneTurnForActor} from "../mechanics/scene-turn.js";
import {combatMatchesSelection,linkedCombatSceneId} from "../mechanics/group-initiative-combat.js";
import {confirmedAttackDebitWrite,updateResourceFields} from "../mechanics/resource-plans.js";
import {previewArtRequirements,artRequirements} from "../mechanics/art-requirements.js";
import {isActiveGM} from "./mystery-cast.js";
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const same=(a,b)=>a?.ok&&b?.ok&&JSON.stringify(a.updates)===JSON.stringify(b.updates);
async function write(actor,plan,locks){
 if(!isActiveGM()||!plan?.ok)return false;
 const returned=await updateResourceFields(actor,plan.updates);
 return confirmedAttackDebitWrite(actor,plan.updates,returned);
}
const currentCombat=actor=>{
 const id=globalThis.canvas?.scene?.id;
 if(!id)return null;
 const all=[...Array.from(game.combats??[]),game.combat,game.combats?.viewed];
 const tokens=Array.from(globalThis.canvas?.tokens?.placeables??[]).filter(t=>t.actor?.uuid===actor.uuid);
 const candidates=[...new Map(all.filter(c=>c?.started&&(linkedCombatSceneId(c)===id||c===game.combat||c===game.combats?.viewed)&&combatMatchesSelection(c,id,tokens)).map(c=>[c.id,c])).values()];
 return candidates.length===1?candidates[0]:null;
};
const original=(f,c)=>c?.started&&c.id===f.combatId&&c.round===f.round&&c.combatant?.id===f.combatantId&&c.combatant?.actor?.uuid===f.actorUuid;
const focusing=new Set();
export async function focusArt(actor,item,locks){
 if(!actor?.uuid||focusing.has(actor.uuid))return;
 focusing.add(actor.uuid);
 try{return await beginOrRecoverArtFocus(actor,item,locks);}
 catch(error){console.error("HKRPG | Art Focus",error);ui.notifications.warn("Сверьте журнал Фокусировки и ход перед повтором.");}
 finally{focusing.delete(actor.uuid);}
}
async function beginOrRecoverArtFocus(actor,item,locks){
 if(!actor?.isOwner||!isActiveGM())return ui.notifications.warn("Фокусировку и завершение хода подтверждает активный Мастер.");
 const prior=readSoulFocus(actor);
 if(prior?.kind==="art"){
  if(prior.itemId===item?.id&&["waiting","interrupted"].includes(prior.phase)&&soulFocusDue(prior))return resolveArtFocusForTurn(actor,soulFocusCombat(prior),locks);
  if(prior.phase==="waiting"&&prior.itemId===item?.id&&original(prior,soulFocusCombat(prior))){
   if(await Dialog.confirm({title:"Завершить ход",content:"Фокусировка уже записана. Завершить этот ход без повторной выдачи?",defaultYes:false})&&isActiveGM()&&JSON.stringify(readSoulFocus(actor))===JSON.stringify(prior)&&original(prior,soulFocusCombat(prior)))await soulFocusCombat(prior).nextTurn();
   return;
  }
  return ui.notifications.warn("Сначала завершите или отмените прежнюю Фокусировку.");
 }
 const turn=sceneTurnForActor(actor);
 const first=planArtFocus(actor,item,turn?.combat,turn?.token);
 if(!first.ok)return ui.notifications.warn("Фокусировка недоступна: "+first.reason);
 const yes=await Dialog.confirm({title:"Фокусировка Искусства",content:"<p>"+esc(item.name)+". Завершает текущий ход; в начале следующего станет доступно одно ручное применение. Расход Души или Выносливости до начала следующего хода прерывает Фокусировку. Ячейка не занимается.</p>",defaultYes:false});
 if(!yes||!isActiveGM())return;
 const lock=locks.acquireResourceWrite(actor);if(!lock)return ui.notifications.warn("Другая операция с запасами.");
 let saved=false;
 try{
  const liveTurn=sceneTurnForActor(actor,turn.token);
  const live=planArtFocus(actor,item,liveTurn?.combat,liveTurn?.token);
  if(liveTurn?.scope!==turn.scope||!same(first,live))return ui.notifications.warn("Ход или Искусство изменились.");
  saved=await write(actor,live,locks);
  if(!saved)return ui.notifications.warn("Фокусировка не подтверждена; проверьте журнал.");
 }catch(error){console.error("HKRPG | Art Focus",error);return ui.notifications.warn("Результат записи неизвестен; проверьте состояние Фокусировки.");}
 finally{locks.releaseResourceWrite(lock);}
 if(saved&&isActiveGM()&&original(first.focus,soulFocusCombat(first.focus))){
  try{await soulFocusCombat(first.focus).nextTurn();}catch(error){console.error("HKRPG | Art Focus turn advance",error);}
  if(original(first.focus,soulFocusCombat(first.focus)))ui.notifications.warn("Фокусировка записана. Завершите ход в трекере.");
 }
}
export async function resolveArtFocusForTurn(actor,combat,locks){
 if(!isActiveGM())return false;
 const first=planArtFocusTurn(actor,combat);
 if(!first.ok)return false;
 const lock=locks.acquireResourceWrite(actor);if(!lock)return false;
 try{
  const live=planArtFocusTurn(actor,combat);
  if(!same(first,live))return false;
  const ok=await write(actor,live,locks);
  if(ok)ui.notifications.info(live.ready?"Фокусировка Искусства готова.":"Фокусировка Искусства прервана.");
  else ui.notifications.warn("Фокусировка не подтверждена.");
  return ok;
 }finally{locks.releaseResourceWrite(lock);}
}
export async function discardArtFocus(actor,locks){
 if(!isActiveGM())return;
 const first=readSoulFocus(actor);
 if(first?.kind!=="art")return;
 if(!await Dialog.confirm({title:"Отменить Фокусировку",content:"<p>Удалить ожидание или право одного применения, не изменяя подготовку и ресурсы?</p>",defaultYes:false}))return;
 const lock=locks.acquireResourceWrite(actor);if(!lock)return;
 try{if(JSON.stringify(first)===JSON.stringify(readSoulFocus(actor)))await write(actor,planDiscardArtFocus(actor),locks);}
 finally{locks.releaseResourceWrite(lock);}
}
export async function recordManualArt(actor,item,locks){
 if(!actor?.isOwner||!isActiveGM())return ui.notifications.warn("Искусство и его условия разрешает Мастер; ресурсы не списаны.");
 const rules=artRequirements(item);
 if(!rules)return ui.notifications.warn("Тип Искусства не подтверждён; решение вручную.");
 const combat=currentCombat(actor);
 if(!combat)return ui.notifications.warn("Вне однозначного активного боя ведите Искусство вручную; ничего не записано.");
 let reaction=rules.activation==="reaction";
 if(["augmentOrReaction","specialOrReaction"].includes(rules.activation)){
  const choice=await Dialog.prompt({title:"Тип применения",content:"<select id='hkArtMode'><option value='normal'>В свой ход</option><option value='reaction'>Реакция</option></select>",label:"Выбрать",rejectClose:false,callback:h=>h.find("#hkArtMode").val()});
  if(!choice)return;reaction=choice==="reaction";
 }
 const pending=["waiting","preparing"].includes(readSoulFocus(actor)?.phase);
 const focusSpendConfirmed=Boolean(reaction&&pending&&((item.system?.cost?.stam??0)>0||(item.system?.cost?.soul??0)>0));
 const first=planManualArtUse(actor,item,combat,{reaction,triggerConfirmed:reaction,focusSpendConfirmed});
 const turnBefore=combat.id+":"+combat.round+":"+combat.combatant?.id;
 if(!first.ok)return ui.notifications.warn("Учёт Искусства недоступен: "+first.reason);
 const preview=previewArtRequirements(actor,item);
 const yes=await Dialog.confirm({title:"Учесть ручное применение",content:"<p>"+esc(item.name)+". "+esc(preview.summary)+". "+esc(item.system.description)+"</p><p>Подтвердите, что условия, триггер (если Реакция), Налог, особые ограничения, стоимость и эффекты разрешены Мастером. Записывается только факт применения, ресурсы НЕ списываются и атака НЕ выполняется. Для Уникальных/отложенных Усилений и исключений ведите особые правила вручную. "+(first.focused?"Одно право Фокусировки будет погашено.":"")+(first.interruptsFocus?" Подтвердите фактически потраченные вручную Душу/Выносливость: ожидающая Фокусировка будет прервана.":"")+"</p>",defaultYes:false});
 if(!yes||!isActiveGM())return;
 const lock=locks.acquireResourceWrite(actor);if(!lock)return;
 try{
  const current=currentCombat(actor);
  if(!current||current.id+":"+current.round+":"+current.combatant?.id!==turnBefore)return ui.notifications.warn("Ход изменился.");
  const live=planManualArtUse(actor,item,current,{reaction,triggerConfirmed:reaction,focusSpendConfirmed});
  if(!same(first,live)||live.scope!==first.scope||live.focused!==first.focused)return ui.notifications.warn("Ход или право применения изменились.");
  if(!await write(actor,live,locks))return ui.notifications.warn("Запись не подтверждена.");
  ui.notifications.info("Ручное применение учтено: "+item.name+". Ресурсы не списаны.");
 }finally{locks.releaseResourceWrite(lock);}
}
