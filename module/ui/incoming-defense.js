/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// MP-07: defender-owned reaction prompt linked to the attack ChatMessage.
// A reply records d6 dice and choice; only active GM can confirm resulting damage.
import {availableDefenseMethods,defenseReactionPreview} from "../mechanics/defense-reactions.js";
import {damageAlreadyApplied} from "../mechanics/damage-transaction.js";
import {actionFromMessage,actionMessageFlag} from "../actions/action-engine.js";
import {renderActionChatCard} from "../actions/action-chat-card.js";
import {defenseResponses,reactionAttackFromMessage,rollDefenseAction} from "../actions/defense-action.js";
import {areaTargetMatches,areaTargetsFromMessage} from "../actions/area-action.js";
import {requestCounterattackApproval} from "./counterattack-approval.js";
import {staminaAvailability} from "../mechanics/glory-stamina.js";
import {chooseGloryStamina} from "./glory-stamina-dialog.js";
const escape=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pending=new Set();
function mustUseGM(actor){
 if(!game.user?.isGM)return false;
 return Array.from(game.users??[]).some(user=>user.active&&!user.isGM&&
   actor.testUserPermission?.(user,"OWNER"));
}
// The attack is rolled BEFORE declaring a recipient. A defender intentionally
// selects their owned scene token after that roll, without rewriting the roll.
export async function openAttackReactionMenu(HK,message){
 const attack=reactionAttackFromMessage(message);
 if(!message?.id||!Number.isSafeInteger(attack?.successes)||attack.successes<1)
  return null;
 const area=attack.area===true?areaTargetsFromMessage(message):null;
 const tokens=Array.from(canvas?.tokens?.placeables??[]).filter(token=>{
  const actor=token?.actor;
  return Boolean(token?.document?.uuid&&actor?.uuid&&actor.isOwner&&!mustUseGM(actor)&&
   (attack.area!==true||areaTargetMatches(area,token,canvas?.scene?.id))&&
   (!attack.restrictedTargetUuid||attack.restrictedTargetUuid===actor.uuid)&&
   (!attack.grapple||attack.attackerUuid!==actor.uuid));
 });
 if(!tokens.length){
  ui.notifications.warn("У вас нет доступного персонажа на сцене для ответа на эту атаку.");
  return null;
 }
 let picked=null;
 const options=tokens.map((token,i)=>{
  const selected=token.controlled||game.user?.targets?.has?.(token)?" selected":"";
  return '<option value="'+i+'"'+selected+'>'+escape(token.name??token.actor.name)+
   ' ('+escape(token.actor.name)+')</option>';
 }).join("");
 await Dialog.prompt({
  title:"Ответ на объявленную атаку",
  content:'<p>Атака набрала <b>'+attack.successes+
   '</b> успехов. '+(area?'Выберите своего жука из числа поражённых обрушением.':
    'Объявите, каким вашим жуком вы отвечаете. Исходный бросок не изменится.')+'</p>'+
   '<div class="form-group"><label>Жук, которому объявлена атака</label>'+
   '<select id="hkReactionTarget">'+options+'</select></div>'+
   '<div class="form-group"><label>Действие</label><select id="hkReactionChoice">'+
   '<option value="defense">Защита — выбрать способ</option>'+
   '<option value="dodge">Уклонение</option>'+
   (attack.area===true?'':'<option value="shield">Парирование щитом</option><option value="weapon">Парирование оружием</option>')+
   '<option value="none">Не защищаться</option>'+
   (attack.grapple||attack.area===true?'':'<option value="attack">Атака в ответ (Мастер разрешает вручную)</option>')+
   '</select></div>'+
   (attack.grapple||attack.area===true?'':'<p>Атака в ответ не отменяет попадание автоматически. Проверки реакции, расход Выносливости и урон подтверждаются отдельно.</p>'),
  label:"Продолжить",rejectClose:false,
  callback:html=>{
   const index=Number(html.find("#hkReactionTarget").val());
   const method=String(html.find("#hkReactionChoice").val()??"");
   picked={index,method};
  }
 });
 if(!picked||!Number.isSafeInteger(picked.index)||picked.index<0||
  picked.index>=tokens.length||!["defense","dodge","shield","weapon","none","attack"].includes(picked.method))
  return null;
 const token=tokens[picked.index];
 if(!token.actor?.isOwner||mustUseGM(token.actor)||
    !Array.from(canvas?.tokens?.placeables??[]).includes(token)){
  ui.notifications.warn("Выбранный жук или права изменились. Повторите выбор.");
  return null;
 }
 if(picked.method==="attack"){
  if(attack.grapple||attack.area===true)return null;
  const requested=await requestCounterattackApproval(message,token.actor);
  return requested?{manual:true,method:"attack",targetUuid:token.actor.uuid,
    requestMessageId:requested.id,privateGMApproval:true}:null;
 }
 return openIncomingDefense(HK,message,{targetToken:token,
  preferredMethod:picked.method==="defense"?null:picked.method});
}

export async function openIncomingDefense(HK,message,{auto=false,targetToken=null,preferredMethod=null}={}){
 const attack=reactionAttackFromMessage(message);
 if(!message?.id||!Number.isSafeInteger(attack?.successes)||attack.successes<1)
  return null;
 // Legacy messages may still carry targetUuid. New ones have no fixed target.
 const resolved=targetToken??(attack.targetUuid?await fromUuid(attack.targetUuid):null);
 const actor=resolved?.actor??resolved;
 if(attack.restrictedTargetUuid&&attack.restrictedTargetUuid!==actor?.uuid){
  ui.notifications.warn("Особый переброс атаки был рассчитан против другой цели.");
  return null;
 }
 if(!actor?.isOwner||mustUseGM(actor)||(attack.grapple&&attack.attackerUuid===actor.uuid))return null;
 const key=message.id+":"+actor.uuid;
 const attackId=actionFromMessage(message)?.id??null;
 const attackSnapshot=JSON.stringify(attack);
 const responseIsOpen=()=>{
  const live=typeof game.messages?.get==="function"?game.messages.get(message.id):message;
  return Boolean(live&&JSON.stringify(reactionAttackFromMessage(live))===attackSnapshot&&
   (attack.area!==true||(canvas?.tokens?.placeables?.includes(targetToken)&&
     areaTargetMatches(areaTargetsFromMessage(live),targetToken,canvas?.scene?.id)))&&
   (actionFromMessage(live)?.id??null)===attackId&&actor.isOwner&&!mustUseGM(actor)&&
   !(attack.grapple?actor.getFlag?.("hk-rpg","appliedGrapples")?.[message.id]:damageAlreadyApplied(actor,message.id))&&
   !defenseResponses(game.messages,message.id,actor.uuid).length);
 };
 if(pending.has(key)||!responseIsOpen())return null;
 const methods=availableDefenseMethods(actor,attack,{allowGlory:true});
 if(!methods.length)return null;
 pending.add(key);
 try{
  const stamina=staminaAvailability(actor).total??0;
  if(preferredMethod&&!methods.some(m=>m.value===preferredMethod)){
  ui.notifications.warn("Выбранная реакция недоступна этому жуку. Выберите другой способ.");
  return null;
 }
 const choices=methods.map(m=>'<option value="'+escape(m.value+":"+(m.shieldId??m.weaponId??"")+":"+(m.artItemId??""))+'"'+
  (preferredMethod===m.value?" selected":"")+'>'+
   escape(m.label+(m.cost? " · "+m.cost+" Выносливость · "+(m.soakBonus?"+"+m.soakBonus+"к6 Впитывания":m.dice+"к6"):""))+'</option>').join("");
  let answer=null;
  await Dialog.prompt({
   title:"Защита: "+actor.name,
   content:'<p><b>'+ (attack.grapple?"Вас пытаются схватить.":"По вам нанесли атаку.")+'</b> Противник набрал '+attack.successes+
    ' успехов.'+(attack.grapple?' Мастер подтвердит результат захвата.':
     ' Возможный урон до защиты: '+attack.amount+'. Мастер учтёт ПУ и Впитывание.')+'</p>'+
    '<div class="form-group"><label>Действие защиты</label><select id="hkDefenseAction">'+choices+'</select></div>'+
    '<div class="form-group"><label>Дополнительно вложить Выносливость</label>'+
    '<input id="hkDefenseInvest" type="number" min="0" step="1" value="0" max="'+Math.max(0,stamina-1)+'"/></div>'+
    '<p>Сейчас Выносливости: '+stamina+'. Защита обычно стоит 1 + налоги + добровольное вложение.</p>'+
    (attack.area===true?'<p>Уклонение от площадной атаки требует перемещения на 1 клетку и Дисбаланса. Согласуйте это с Мастером.</p>':
     '<p class="hk-muted">Уклонение доступно не обездвиженному жуку. Перемещение на 1 клетку и Дисбаланс при уклонении разрешаются с Мастером. Щитом нельзя парировать неподходящую атаку.</p>')+
    '<p class="hk-muted">Выбор здесь ещё не списывает ресурсы и не наносит урон. Закрыть — отменить ответ.</p>',
   label:"Отправить ответ Мастеру",rejectClose:false,
   callback:html=>{
    const selected=String(html.find("#hkDefenseAction").val()??"none");
    const invested=Number(html.find("#hkDefenseInvest").val());
    const [method,equipmentId,artItemId]=selected.split(":");
    answer={method,shieldId:["shield","aspid-shield"].includes(method)?equipmentId:undefined,
     weaponId:["weapon","aspid-weapon"].includes(method)?equipmentId:undefined,artItemId:artItemId||undefined,invested};
   }
  });
  if(!answer)return null;
  if(!responseIsOpen())return null;
  const preview=defenseReactionPreview(actor,attack,{...answer,allowGlory:true});
  if(!preview.allowed){
   ui.notifications.warn("Защита недоступна: "+preview.reason+". Повторите выбор.");
   return null;
  }
  const glorySpend=await chooseGloryStamina(actor,preview.cost);
  if(glorySpend===null||!responseIsOpen())return null;
  answer.glorySpend=glorySpend;
  const rolled=await rollDefenseAction({
   actor,attackMessage:message,attack,request:answer,
   tokenUuid:targetToken?.document?.uuid??(resolved?.actor?resolved.uuid:null),
   evaluate:dice=>(new Roll(dice+"d6")).evaluate()
  });
  if(!rolled.ok){
   ui.notifications.warn("Защита недоступна: "+rolled.reason+". Повторите выбор.");
   return null;
  }
  const {action,rolls,plan,response}=rolled;
  const current=defenseReactionPreview(actor,attack,answer);
  if(!responseIsOpen()||!current.allowed||current.dice!==plan.dice||
     current.cost!==plan.cost||current.rerolls!==plan.rerolls||JSON.stringify(current.art)!==JSON.stringify(plan.art)){
   ui.notifications.warn("Ответ защиты изменился или атака уже разрешена.");
   return null;
  }
  const label=plan.art?.spec.name??{none:"Отказ от защиты",dodge:"Уклонение",weapon:"Парирование оружием",shield:"Парирование щитом"}[response.method];
  const content=renderActionChatCard({action,title:"Защита: "+actor.name,
   bodyHtml:'<p>'+escape(label)+'. Успехи защиты: '+response.successes+
    '. Успехи атаки: '+response.attackSuccesses+'.</p>'+(plan.soakBonus?'<p>+'+plan.soakBonus+' кубиков Впитывания; без парирования и уклонения.</p>':'')+
   (plan.art?.spec.trigger==='ranged-parry'&&response.successes>0?'<p>После подтверждения исходной атаки Мастером доступно перенаправление с исходными успехами.</p><button type="button" class="hk-art-reflection-retry">Мастер: опубликовать / восстановить перенаправление</button>':''),
   notes:response.method==="dodge"?["Перемещение на клетку и Дисбаланс разрешает Мастер."]:[]});
  await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor}),content,rolls,
   flags:{"hk-rpg":{action:actionMessageFlag(action),defenseResponse:response}}});
  ui.notifications.info("Ответ защиты отправлен в чат. Мастер применит результат.");
  return response;
 }finally{pending.delete(key);}
}
// No automatic target binding or popup on the attacker's roll. Defenders
// choose to respond from the chat result (including touch-friendly button).
