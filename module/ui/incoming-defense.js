/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// MP-07: defender-owned reaction prompt linked to the attack ChatMessage.
// A reply records d6 dice and choice; only active GM can confirm resulting damage.
import {availableDefenseMethods,defenseReactionPreview} from "../mechanics/defense-reactions.js";
const escape=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pending=new Set();
const responseFor=(msg,id)=>Array.from(game.messages??[]).some(m=>{
 const v=m.getFlag?.("hk-rpg","defenseResponse");
 return v?.attackMessageId===msg.id&&v?.targetUuid===id;
});
function mustUseGM(actor){
 if(!game.user?.isGM)return false;
 return Array.from(game.users??[]).some(user=>user.active&&!user.isGM&&
   actor.testUserPermission?.(user,"OWNER"));
}
// The attack is rolled BEFORE declaring a recipient. A defender intentionally
// selects their owned scene token after that roll, without rewriting the roll.
export async function openAttackReactionMenu(HK,message){
 const attack=message?.getFlag?.("hk-rpg","attackDamage");
 if(!message?.id||!Number.isSafeInteger(attack?.successes)||attack.successes<1)
  return null;
 const tokens=Array.from(canvas?.tokens?.placeables??[]).filter(token=>{
  const actor=token?.actor;
  return Boolean(token?.document?.uuid&&actor?.uuid&&actor.isOwner&&!mustUseGM(actor));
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
   '</b> успехов. Объявите, каким вашим жуком вы отвечаете. Исходный бросок не изменится.</p>'+
   '<div class="form-group"><label>Жук, которому объявлена атака</label>'+
   '<select id="hkReactionTarget">'+options+'</select></div>'+
   '<div class="form-group"><label>Действие</label><select id="hkReactionChoice">'+
   '<option value="defense">Защита — выбрать способ</option>'+
   '<option value="dodge">Уклонение</option>'+
   '<option value="shield">Парирование щитом</option>'+
   '<option value="weapon">Парирование оружием</option>'+
   '<option value="none">Не защищаться</option>'+
   '<option value="attack">Атака в ответ (Мастер разрешает вручную)</option>'+
   '</select></div>'+
   '<p>Атака в ответ не отменяет попадание автоматически. Проверки реакции, расход Выносливости и урон подтверждаются отдельно.</p>',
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
  await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:token.actor}),
   content:'<div class="hk-chat-card"><h3>Заявлена ответная атака</h3>'+
    '<p><b>'+escape(token.actor.name)+'</b> объявляет ответную атаку на бросок из сообщения '+escape(message.id)+
    '. Возможность ответного действия, стоимость и порядок разрешает Мастер. Исходный урон ещё не применён.</p></div>'});
  return {manual:true,method:"attack",targetUuid:token.actor.uuid};
 }
 return openIncomingDefense(HK,message,{targetToken:token,
  preferredMethod:picked.method==="defense"?null:picked.method});
}

export async function openIncomingDefense(HK,message,{auto=false,targetToken=null,preferredMethod=null}={}){
 const attack=message?.getFlag?.("hk-rpg","attackDamage");
 if(!message?.id||!Number.isSafeInteger(attack?.successes)||attack.successes<1)
  return null;
 // Legacy messages may still carry targetUuid. New ones have no fixed target.
 const resolved=targetToken??(attack.targetUuid?await fromUuid(attack.targetUuid):null);
 const actor=resolved?.actor??resolved;
 if(attack.restrictedTargetUuid&&attack.restrictedTargetUuid!==actor?.uuid){
  ui.notifications.warn("Особый переброс атаки был рассчитан против другой цели.");
  return null;
 }
 if(!actor?.isOwner||mustUseGM(actor))return null;
 if(pending.has(message.id)||responseFor(message,actor.uuid))return null;
 const methods=availableDefenseMethods(actor,attack);
 if(!methods.length)return null;
 pending.add(message.id);
 try{
  const stamina=Math.max(0,Number(actor.system?.pools?.stam?.value)||0);
  if(preferredMethod&&!methods.some(m=>m.value===preferredMethod)){
  ui.notifications.warn("Выбранная реакция недоступна этому жуку. Выберите другой способ.");
  return null;
 }
 const choices=methods.map(m=>'<option value="'+escape(m.value+(m.shieldId?":"+m.shieldId:"")+(m.weaponId?":"+m.weaponId:""))+'"'+
  (preferredMethod===m.value?" selected":"")+'>'+
   escape(m.label+(m.cost? " · "+m.cost+" Выносливость · "+m.dice+"к6":""))+'</option>').join("");
  let answer=null;
  await Dialog.prompt({
   title:"Защита: "+actor.name,
   content:'<p><b>По вам нанесли атаку.</b> Противник набрал '+attack.successes+
    ' успехов. Возможный урон до защиты: '+attack.amount+
    '.</p><p>Выберите ответ, после чего Мастер подтвердит результат и применит ПУ, Впитывание и урон.</p>'+
    '<div class="form-group"><label>Действие защиты</label><select id="hkDefenseAction">'+choices+'</select></div>'+
    '<div class="form-group"><label>Дополнительно вложить Выносливость</label>'+
    '<input id="hkDefenseInvest" type="number" min="0" step="1" value="0" max="'+Math.max(0,stamina-1)+'"/></div>'+
    '<p>Сейчас Выносливости: '+stamina+'. Защита обычно стоит 1 + налоги + добровольное вложение.</p>'+
    '<p class="hk-muted">Уклонение доступно не обездвиженному жуку. Перемещение на 1 клетку и Дисбаланс при уклонении разрешаются с Мастером. Щитом нельзя парировать неподходящую атаку.</p>'+
    '<p class="hk-muted">Выбор здесь ещё не списывает ресурсы и не наносит урон. Закрыть — отменить ответ.</p>',
   label:"Отправить ответ Мастеру",rejectClose:false,
   callback:html=>{
    const selected=String(html.find("#hkDefenseAction").val()??"none");
    const invested=Number(html.find("#hkDefenseInvest").val());
    const [method,equipmentId]=selected.split(":");
    answer={method,shieldId:method==="shield"?equipmentId:undefined,
     weaponId:method==="weapon"?equipmentId:undefined,invested};
   }
  });
  if(!answer)return null;
  const latest=actor.system?.pools?.stam?.value;
  const plan=defenseReactionPreview(actor,attack,answer);
  if(!plan.allowed||!Number.isSafeInteger(answer.invested)||answer.invested<0||
      plan.cost>latest){
   ui.notifications.warn("Защита недоступна: "+(plan.reason??"изменилось состояние жука")+". Повторите выбор.");
   return null;
  }
  if(responseFor(message,actor.uuid))return null;
  const rolls=[],rerollIndices=[];
  if(answer.method!=="none"&&plan.dice>0){
   const roll=await(new Roll(plan.dice>0?plan.dice+"d6":"0")).evaluate();
   rolls.push(roll);
   const values=HK._resultsFromRoll(roll);
   const failures=values.map((v,i)=>({v,i})).filter(x=>x.v<5).sort((a,b)=>a.v-b.v||a.i-b.i);
   for(const {i}of failures.slice(0,plan.rerolls)){
    rolls.push(await(new Roll("1d6")).evaluate());
    rerollIndices.push(i);
   }
  }
  const results=rolls[0]?HK._resultsFromRoll(rolls[0]):[];
  const final=[...results];
  rerollIndices.forEach((idx,j)=>{final[idx]=Math.max(final[idx],HK._resultsFromRoll(rolls[j+1])[0]);});
  const successes=final.filter(v=>v>=5).length;
  const response={attackMessageId:message.id,targetUuid:actor.uuid,method:answer.method,
   shieldId:answer.method==="shield"?answer.shieldId:null,
   weaponId:answer.method==="weapon"?answer.weaponId:null,
   invested:answer.method==="none"?0:answer.invested,
   cost:plan.cost,dice:plan.dice,rerollIndices,successes,
   attackSuccesses:attack.successes};
  const content='<div class="hk-chat-card"><h3>Защита: '+escape(actor.name)+'</h3>'+
   '<p>'+escape(answer.method==="none"?"Отказывается от реакции":answer.method==="dodge"?"Уклонение":answer.method==="weapon"?"Парирование оружием":"Парирование щитом")+
   '. Защита '+successes+' успех(ов) против '+attack.successes+' успехов атаки.</p>'+
   '<p>Выносливость к списанию при подтверждении Мастером: '+plan.cost+
   '. Урон и состояние пока не изменены.</p>'+
   (answer.method==="dodge"?'<p>При движении на клетку учитывайте Дисбаланс; это действие подтверждается Мастером отдельно.</p>':"")+'</div>';
  await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor}),content,rolls,
   flags:{"hk-rpg":{defenseResponse:response}}});
  ui.notifications.info("Ответ защиты отправлен в чат. Мастер применит результат.");
  return response;
 }finally{pending.delete(message.id);}
}
// No automatic target binding or popup on the attacker's roll. Defenders
// choose to respond from the chat result (including touch-friendly button).
