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
export async function openIncomingDefense(HK,message,{auto=false}={}){
 const attack=message?.getFlag?.("hk-rpg","attackDamage");
 if(!message?.id||!attack?.targetUuid||!Number.isSafeInteger(attack.successes)||attack.successes<1)
  return null; // No target: GM picks receiver manually; never guess.
 const resolved=await fromUuid(attack.targetUuid);
 const actor=resolved?.actor??resolved;
 if(!actor?.isOwner||mustUseGM(actor))return null;
 if(pending.has(message.id)||responseFor(message,actor.uuid))return null;
 const methods=availableDefenseMethods(actor,attack);
 if(!methods.length)return null;
 pending.add(message.id);
 try{
  const stamina=Math.max(0,Number(actor.system?.pools?.stam?.value)||0);
  const choices=methods.map(m=>'<option value="'+escape(m.value+(m.shieldId?":"+m.shieldId:""))+'">'+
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
    const [method,shieldId]=selected.split(":");
    answer={method,shieldId,invested};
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
   invested:answer.method==="none"?0:answer.invested,
   cost:plan.cost,dice:plan.dice,rerollIndices,successes,
   attackSuccesses:attack.successes};
  const content='<div class="hk-chat-card"><h3>Защита: '+escape(actor.name)+'</h3>'+
   '<p>'+escape(answer.method==="none"?"Отказывается от реакции":answer.method==="dodge"?"Уклонение":"Парирование щитом")+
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
Hooks.on("createChatMessage",message=>{
 if(message?.getFlag?.("hk-rpg","attackDamage")?.targetUuid)
   void Promise.resolve().then(()=>game.hk?.respondToAttackFromChat?.(message,{auto:true}))
    .catch(error=>console.error("HKRPG | incoming defense prompt",error));
});
