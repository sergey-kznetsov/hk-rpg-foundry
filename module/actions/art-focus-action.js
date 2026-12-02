/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
import {planArtFocus,planArtFocusTurn,planDiscardArtFocus,planManualArtUse} from "../mechanics/art-focus.js";
import {readSoulFocus,soulFocusCombat,soulFocusDue} from "../mechanics/soul-focus.js";
import {sceneTurnForActor} from "../mechanics/scene-turn.js";
import {combatMatchesSelection,linkedCombatSceneId} from "../mechanics/group-initiative-combat.js";
import {confirmedAttackDebitWrite,updateResourceFields} from "../mechanics/resource-plans.js";
import {previewArtRequirements,artRequirements} from "../mechanics/art-requirements.js";
import {isActiveGM} from "./mystery-cast.js";
import {fixedArtPaymentSpec,planFixedArtPayment,planBreatherActivation,exceptionalArtManualReason} from "../mechanics/art-payment.js";
import {chooseGloryStamina} from "../ui/glory-stamina-dialog.js";
import {augmentSpec,planAugmentActivation,planAugmentSetupRecovery,planCloseAugment} from "../mechanics/art-augments.js";
import {augmentState,readAugment,augmentCombat} from "../mechanics/art-augment-state.js";
import {reactionArtSpec} from "../mechanics/art-reactions.js";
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
// GM-only, separate from the record-only route. The payment and use ledger
// are written together; never roll an ordinary attack again to resolve them.
async function usePaidOrBreather(actor,item,combat,locks,spec){
 const turnBefore=combat.id+":"+combat.round+":"+combat.combatant?.id;
 const glorySpend=spec.breather?0:await chooseGloryStamina(actor,spec.stam);
 if(glorySpend===null||!isActiveGM())return;
 const build=c=>spec.breather?planBreatherActivation(actor,item,c):planFixedArtPayment(actor,item,c,{glorySpend,gmConfirmed:true});
 const first=build(combat);
 if(!first.ok)return ui.notifications.warn("Искусство недоступно: "+first.reason);
 const preview=previewArtRequirements(actor,item);
 const itemSnapshot=JSON.stringify(item.system),requirementSnapshot=JSON.stringify(preview);
 const content="<p><b>"+esc(item.name)+"</b>. "+esc(preview.summary)+". "+esc(item.system.description)+"</p>"+
  (spec.breather?"<p>Подтвердите: в этом ходу ещё не было атак, включая ручные. Следующая обычная атака оружием в этом ходу стоит на 1 Выносливость меньше; больше одной атаки и Усиления недопустимы. Если действие переносится или особый маршрут — решает Мастер.</p>":
  "<p>Списать только подтверждённую базовую стоимость: "+spec.stam+" Выносливости (из них "+glorySpend+" Славы), "+spec.soul+" Души. Подтвердите подходящее оружие, условия и что базовая цена ещё не оплачена. Дополнительные затраты, броски, цели, Налог для особых случаев и последствия разрешаются Мастером отдельно; обычную кнопку атаки для этого Искусства повторно не используйте. Обычное Искусство не меняет счётчик Налога.</p>");
 if(!await Dialog.confirm({title:spec.breather?"Передышка":"Оплатить базовую стоимость Искусства",content,defaultYes:false})||!isActiveGM())return;
 const lock=locks.acquireResourceWrite(actor);if(!lock)return ui.notifications.warn("Другая операция с запасами.");
 try{
  const c=currentCombat(actor);
  if(!c||c.id+":"+c.round+":"+c.combatant?.id!==turnBefore)return ui.notifications.warn("Ход изменился.");
  if(JSON.stringify(item.system)!==itemSnapshot||JSON.stringify(previewArtRequirements(actor,item))!==requirementSnapshot)return ui.notifications.warn("Карточка или доступное оружие изменились.");
  const live=build(c);
  if(!same(first,live)||JSON.stringify(first.before)!==JSON.stringify(live.before)||JSON.stringify(first.gloryBefore)!==JSON.stringify(live.gloryBefore))return ui.notifications.warn("Состояние Искусства или запасов изменилось.");
  if(!await write(actor,live,locks))return ui.notifications.warn("Запись не подтверждена; перед повтором проверьте журнал и запасы.");
  try{await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor}),content:"<p><b>"+esc(actor.name)+"</b>: "+esc(item.name)+". "+(spec.breather?"Передышка готова для одной обычной атаки в этом ходу.":"Базовая стоимость списана: "+spec.stam+" Выносливости (из них "+glorySpend+" Славы), "+spec.soul+" Души. Эффекты не разрешены автоматически.")+"</p>"});}
  catch(error){console.error("HKRPG | Art chat after confirmed write",error);}
  ui.notifications.info(spec.breather?"Передышка записана.":"Базовая стоимость и применение записаны; эффекты разрешает Мастер.");
  return true;
 }catch(error){console.error("HKRPG | Art payment uncertain",error);ui.notifications.warn("Результат неизвестен; проверьте журнал и запасы перед повтором.");}
 finally{locks.releaseResourceWrite(lock);}
}
// One activation/finish route for the entire Augment family.
async function finishAugmentSetup(actor,locks){
 const plan=planAugmentSetupRecovery(actor);
 if(!plan.ok||!isActiveGM())return false;
 if(plan.needsWrite)await plan.condition.update({"system.stacks.value":plan.operation.after});
 const live=planAugmentSetupRecovery(actor);
 if(!live.ok||live.needsWrite||JSON.stringify(live.record)!==JSON.stringify(plan.record))return false;
 return write(actor,live,locks);
}
async function activateAugment(actor,item,combat,locks,spec){
 const current=augmentState(actor,combat);
 if(current.status==="waiting"&&current.record.itemId===item.id&&current.record.imbalanceRemoval){
  const lock=locks.acquireResourceWrite(actor);if(!lock)return;
  try{if(!await finishAugmentSetup(actor,locks))ui.notifications.warn("Оплата уже записана. Проверьте незавершённое снятие Дисбаланса; повторного расхода нет.");}
  catch(error){console.error("HKRPG | augment setup recovery",error);ui.notifications.warn("Проверьте Дисбаланс и журнал; не платите повторно.");}
  finally{locks.releaseResourceWrite(lock);}
  return;
 }
 const stamp=combat.id+":"+combat.round+":"+combat.combatant?.id;
 const glorySpend=spec.externalCost?0:await chooseGloryStamina(actor,spec.stam);
 if(glorySpend===null||!isActiveGM())return;
 const build=c=>planAugmentActivation(actor,item,c,{gmConfirmed:true,externalPaid:Boolean(spec.externalCost),glorySpend});
 const first=build(combat);
 if(!first.ok)return ui.notifications.warn("Усиление недоступно: "+first.reason);
 const snapshot=JSON.stringify(item.system),req=JSON.stringify(previewArtRequirements(actor,item));
 const content="<p><b>"+esc(item.name)+"</b>. "+esc(previewArtRequirements(actor,item).summary)+". "+esc(item.system.description)+"</p>"+
  "<p>"+(spec.externalCost?"Подтвердите, что ВСЯ особая цена уже разрешена и оплачена вручную, включая Душу, Панцирь или предмет по книге. Система повторно не списывает.":"Списать базовую цену: "+spec.stam+" Выносливости (Слава "+glorySpend+"), "+spec.soul+" Души. Эта цена не является вложением в бросок.")+"</p>"+
  "<p>Подтвердите условия и подходящее оружие. Пока Усиление ожидает подходящей атаки, −2 кубика к проверкам кроме Впитывания; в новом ходу занимает лимит Искусства. "+
  (spec.route==="manual"?"Следующую подходящую атаку и эффект разрешите вручную, затем завершите запись на листе. Не используйте для неё обычный бросок.":
   spec.route==="hybrid"?"Штатный бросок получает подключённые параметры; отдельные последствия: "+esc(spec.note):"Следующая подходящая штатная атака получит эффект.")+
  (first.record.imbalanceRemoval?" Система также снимет 1 подтверждённый Дисбаланс.":"")+"</p>";
 if(!await Dialog.confirm({title:"Подготовить Усиление",content,defaultYes:false})||!isActiveGM())return;
 const lock=locks.acquireResourceWrite(actor);if(!lock)return ui.notifications.warn("Запасы заняты.");
 try{
  const c=currentCombat(actor);
  if(!c||c.id+":"+c.round+":"+c.combatant?.id!==stamp||JSON.stringify(item.system)!==snapshot||JSON.stringify(previewArtRequirements(actor,item))!==req)return ui.notifications.warn("Ход, карточка или оружие изменились.");
  const live=build(c);
  if(!same(first,live)||JSON.stringify(first.before)!==JSON.stringify(live.before)||JSON.stringify(first.gloryBefore)!==JSON.stringify(live.gloryBefore))return ui.notifications.warn("Состояние изменилось.");
  if(!await write(actor,live,locks))return ui.notifications.warn("Запись не подтверждена; сверить запасы и журнал.");
  if(live.record.imbalanceRemoval&&!await finishAugmentSetup(actor,locks))return ui.notifications.warn("Усиление оплачено; повторно откройте его для завершения снятия Дисбаланса.");
  try{await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor}),content:"<p><b>"+esc(actor.name)+"</b>: ожидает Усиление «"+esc(item.name)+"». "+(spec.externalCost?"Цена подтверждена Мастером.":"Базовая цена списана.")+" −2 к проверкам ожидания, кроме Впитывания.</p>"});}catch(error){console.error("HKRPG | augment chat",error);}
  return true;
 }catch(error){console.error("HKRPG | augment activation",error);ui.notifications.warn("Результат неизвестен: сверить журнал и запасы перед повтором.");}
 finally{locks.releaseResourceWrite(lock);}
}
export async function closeArtAugment(actor,locks){
 if(!isActiveGM()||!actor?.isOwner)return;
 const first=readAugment(actor);
 if(!first)return;
 const startCombat=augmentCombat(first),startStamp=startCombat?.id+":"+startCombat?.round+":"+startCombat?.combatant?.id;
 if(first.imbalanceRemoval){
  if(!await Dialog.confirm({title:"Завершить снятие Дисбаланса",content:"<p>Оплата уже записана. Завершить снятие без нового расхода?</p>",defaultYes:false})||!isActiveGM())return;
  const lock=locks.acquireResourceWrite(actor);if(!lock)return;
  try{if(!await finishAugmentSetup(actor,locks))ui.notifications.warn("Дисбаланс изменился; сверить запись вручную.");}
  catch(error){console.error("HKRPG | setup recovery",error);ui.notifications.warn("Сверить Дисбаланс перед повтором.");}
  finally{locks.releaseResourceWrite(lock);}
  return;
 }
 const choice=await Dialog.prompt({title:"Журнал Усиления",content:"<p>Завершить подтверждённое ручное применение или исправить ошибочную запись. Ресурсы не возвращаются; штраф и ожидание прекращаются. Если это ручная атака, Мастер учитывает дополнительные расходы, Налог, бросок и последствия.</p><select id='hkAugClose'><option value='resolved'>Ручная атака и последствия уже разрешены</option><option value='correction'>Исправить/закрыть запись по решению Мастера</option></select>",label:"Выбрать",rejectClose:false,callback:h=>h.find("#hkAugClose").val()});
 if(!["resolved","correction"].includes(choice)||!isActiveGM())return;
 const resolved=choice==="resolved";
 let manualAttackCount=null;
 if(resolved){
  const entered=await Dialog.prompt({title:"Налог ручной атаки",content:"<p>Сколько реально выполненных обычных атак ещё НЕ отражено в счётчике текущего хода? 0 — если уже учтены или книга не требует увеличения счётчика. Цену и эффекты Мастер уже разрешил; повторной оплаты нет.</p><input id='hkAugCount' type='number' min='0' step='1' value=''>",label:"Подтвердить",rejectClose:false,callback:h=>h.find("#hkAugCount").val()});
  if(entered==null||entered==="")return;
  manualAttackCount=Number(entered);
  if(!Number.isSafeInteger(manualAttackCount)||manualAttackCount<0)return ui.notifications.warn("Укажите подтверждённое число атак.");
 }
 if(!await Dialog.confirm({title:"Закрыть Усиление",content:"<p>Подтвердите "+(resolved?"фактическое разрешение подходящей атаки без повторной оплаты":"исправление записи без возврата ресурсов")+".</p>",defaultYes:false})||!isActiveGM())return;
 const lock=locks.acquireResourceWrite(actor);if(!lock)return;
 try{
  if(JSON.stringify(first)!==JSON.stringify(readAugment(actor)))return ui.notifications.warn("Запись изменилась.");
  const combat=augmentCombat(first);
  if(resolved&&combat?.id+":"+combat?.round+":"+combat?.combatant?.id!==startStamp)return ui.notifications.warn("Ход изменился; сверить вручную.");
  const live=planCloseAugment(actor,combat,{gmConfirmed:true,resolved,manualAttackCount});
  if(!live.ok||!await write(actor,live,locks))return ui.notifications.warn("Закрытие не подтверждено: "+(live.reason??"readback"));
  return true;
 }catch(error){console.error("HKRPG | close augment",error);ui.notifications.warn("Проверьте журнал перед повтором.");}
 finally{locks.releaseResourceWrite(lock);}
}
export async function recordManualArt(actor,item,locks){
 if(!actor?.isOwner||!isActiveGM())return ui.notifications.warn("Искусство и его условия разрешает Мастер; ресурсы не списаны.");
 const rules=artRequirements(item);
 if(!rules)return ui.notifications.warn("Тип Искусства не подтверждён; решение вручную.");
 const combat=currentCombat(actor);
 if(!combat)return ui.notifications.warn("Вне однозначного активного боя ведите Искусство вручную; ничего не записано.");
 const aug=augmentSpec(item);
 if(aug){
  if(aug.reaction){
   const mode=await Dialog.prompt({title:"Подбивающий Удар",content:"<select id='hkAugMode'><option value='augment'>Подготовить Усиление</option><option value='reaction'>Реакция (ручное разрешение)</option></select>",label:"Выбрать",rejectClose:false,callback:h=>h.find("#hkAugMode").val()});
   if(!mode)return;
   if(mode==="augment")return activateAugment(actor,item,combat,locks,aug);
   if(mode!=="reaction")return;
  }else return activateAugment(actor,item,combat,locks,aug);
 }
 const spec=fixedArtPaymentSpec(item);
 if(spec?.breather)return usePaidOrBreather(actor,item,combat,locks,spec);
 const exception=exceptionalArtManualReason(item);
 if(exception)return ui.notifications.warn("Особое правило Искусства: "+exception+" Ведите вручную; обычный лимит и ресурсы не изменены.");
 if(spec){
  const mode=await Dialog.prompt({title:"Как учитывать Искусство",content:"<p>Выберите ровно один маршрут.</p><select id='hkArtPayment'><option value='record'>Только учесть уже разрешённое вручную</option><option value='pay'>Списать ещё не оплаченную базовую стоимость и учесть</option></select>",label:"Выбрать",rejectClose:false,callback:h=>h.find("#hkArtPayment").val()});
  if(!mode)return;
  if(mode==="pay")return usePaidOrBreather(actor,item,combat,locks,spec);
  if(mode!=="record")return;
 }
 let reaction=rules.activation==="reaction"||Boolean(aug?.reaction);
 if(!aug&&["augmentOrReaction","specialOrReaction"].includes(rules.activation)){
  const choice=await Dialog.prompt({title:"Тип применения",content:"<select id='hkArtMode'><option value='normal'>В свой ход</option><option value='reaction'>Реакция</option></select>",label:"Выбрать",rejectClose:false,callback:h=>h.find("#hkArtMode").val()});
  if(!choice)return;reaction=choice==="reaction";
 }
 const reactionProfile=reaction?reactionArtSpec(item):null;
 if(reactionProfile?.integrated)return ui.notifications.warn("Для документированной физической атаки в текущем бою выберите "+reactionProfile.name+" в ответе защиты на карточке атаки. В иных случаях разрешите Искусство вручную без автоматической записи/оплаты.");
 const pending=["waiting","preparing"].includes(readSoulFocus(actor)?.phase);
 const focusSpendConfirmed=Boolean(reaction&&pending&&((item.system?.cost?.stam??0)>0||(item.system?.cost?.soul??0)>0));
 const first=planManualArtUse(actor,item,combat,{reaction,triggerConfirmed:reaction,focusSpendConfirmed});
 const turnBefore=combat.id+":"+combat.round+":"+combat.combatant?.id;
 if(!first.ok)return ui.notifications.warn("Учёт Искусства недоступен: "+first.reason);
 const preview=previewArtRequirements(actor,item);
 const yes=await Dialog.confirm({title:"Учесть ручное применение",content:"<p>"+esc(item.name)+". "+esc(preview.summary)+". "+esc(item.system.description)+"</p>"+(reactionProfile?"<p><b>Точный триггер:</b> "+esc(reactionProfile.note)+"</p>":"")+"<p>Подтвердите, что условия, триггер (если Реакция), Налог, особые ограничения, стоимость и эффекты разрешены Мастером. Записывается только факт применения, ресурсы НЕ списываются и атака НЕ выполняется. Для Уникальных/отложенных Усилений и исключений ведите особые правила вручную. "+(first.focused?"Одно право Фокусировки будет погашено.":"")+(first.interruptsFocus?" Подтвердите фактически потраченные вручную Душу/Выносливость: ожидающая Фокусировка будет прервана.":"")+"</p>",defaultYes:false});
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
