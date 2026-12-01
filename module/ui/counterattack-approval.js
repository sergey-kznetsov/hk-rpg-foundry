/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// MP-03: private GM approval for a declared counterattack. A decision is not a
// fabricated extra turn: it never changes initiative, stamina, or HP.
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const inFlight=new Set();
export function counterattackGMRecipients(users=[],requesterId=null){
 const ids=new Set();
 for(const user of Array.from(users??[]))if(user?.isGM&&user.active!==false&&user.id)ids.add(user.id);
 if(requesterId)ids.add(requesterId);
 return [...ids];
}
export function checkCounterattackRequest({attackMessage,actor,user,users=[],messages=[]}={}){
 const attack=attackMessage?.getFlag?.("hk-rpg","attackDamage");
 const actionId=attackMessage?.getFlag?.("hk-rpg","action")?.id??null;
 if(!attackMessage?.id||!Number.isSafeInteger(attack?.successes)||attack.successes<1)
  return {ok:false,reason:"attack-unavailable"};
 if(!user?.id||!actor?.uuid||!actor.isOwner)return {ok:false,reason:"no-actor-permission"};
 const gm=Array.from(users??[]).some(u=>u?.isGM&&u.active!==false);
 if(!gm)return {ok:false,reason:"no-gm"};
 const existing=Array.from(messages??[]).some(m=>{
  const r=m?.getFlag?.("hk-rpg","counterattackRequest");
  return r?.attackMessageId===attackMessage.id&&r?.actorUuid===actor.uuid&&
   ["pending","approved"].includes(r.status);
 });
 if(existing)return {ok:false,reason:"already-requested"};
 return {ok:true,reason:null,actionId,recipients:counterattackGMRecipients(users,user.id)};
}
export async function requestCounterattackApproval(attackMessage,actor){
 const check=checkCounterattackRequest({attackMessage,actor,user:game.user,users:game.users,messages:game.messages});
 if(!check.ok){
  ui.notifications.warn("Запрос ответной атаки недоступен: "+check.reason+".");
  return null;
 }
 const key=attackMessage.id+":"+actor.uuid;
 if(inFlight.has(key))return null;
 inFlight.add(key);
 try{
  const fresh=checkCounterattackRequest({attackMessage,actor,user:game.user,users:game.users,messages:game.messages});
  if(!fresh.ok)return null;
  const request={attackMessageId:attackMessage.id,actorUuid:actor.uuid,
   actionId:fresh.actionId,requesterId:game.user.id,status:"pending"};
  const created=await ChatMessage.create({
   speaker:ChatMessage.getSpeaker({actor}),whisper:fresh.recipients,
   flags:{"hk-rpg":{counterattackRequest:request}},
   content:'<div class="hk-chat-card"><h3>Личный запрос Мастеру: ответная атака</h3>'+
    '<p><b>'+esc(actor.name)+'</b> просит разрешить ответную атаку на сообщение <b>'+
    esc(attackMessage.id)+'</b>. До решения Мастера атаковать вне своего хода нельзя.</p>'+
    '<p>Условия, стоимость и порядок Мастер может объяснить устно. Разрешение не списывает ресурсы и не наносит урон.</p>'+
    '<div class="hk-chat-actions"><button type="button" class="hk-counterattack-decision" data-decision="approve">Разрешить</button>'+
    '<button type="button" class="hk-counterattack-decision" data-decision="deny">Отказать</button></div></div>'
  });
  return created;
 }finally{inFlight.delete(key);}
}
export async function decideCounterattackApproval(message,{allow=false}={}){
 const active=game.users?.activeGM;
 if(!game.user?.isGM||(active&&active.id!==game.user.id))
  return {ok:false,reason:"gm-only"};
 const key=message?.id;
 if(!key||inFlight.has(key))return {ok:false,reason:"in-progress"};
 const req=message?.getFlag?.("hk-rpg","counterattackRequest");
 if(!req||req.status!=="pending"||!req.attackMessageId||!req.actorUuid||!req.requesterId)
  return {ok:false,reason:"not-pending"};
 // The message author must be the requester, and the original attack must
 // still exist. Fail closed if provenance is missing.
 const author=message.author?.id??message.user?.id??message.user;
 const source=game.messages?.get?.(req.attackMessageId);
 if(author!==req.requesterId||!source?.getFlag?.("hk-rpg","attackDamage")||
    (req.actionId&&source.getFlag?.("hk-rpg","action")?.id!==req.actionId))
  return {ok:false,reason:"invalid-origin"};
 inFlight.add(key);
 try{
  const now=message.getFlag("hk-rpg","counterattackRequest");
  if(now?.status!=="pending")return {ok:false,reason:"already-decided"};
  const status=allow?"approved":"denied";
  await message.setFlag("hk-rpg","counterattackRequest",{...now,status,
   decidedBy:game.user.id});
  const readback=message.getFlag("hk-rpg","counterattackRequest");
  if(readback?.status!==status||readback.decidedBy!==game.user.id)
   return {ok:false,reason:"write-unconfirmed"};
  const users=Array.from(game.users??[]);
  const recipients=counterattackGMRecipients(users,req.requesterId);
  await ChatMessage.create({speaker:ChatMessage.getSpeaker(),whisper:recipients,
   flags:{"hk-rpg":{counterattackDecision:{
    requestMessageId:key,attackMessageId:req.attackMessageId,actionId:req.actionId??null,actorUuid:req.actorUuid,
    status,decidedBy:game.user.id}}},
   content:'<div class="hk-chat-card"><h3>Решение Мастера: ответная атака</h3><p>'+
    (allow?'<b>Разрешено</b> при условиях Мастера. Расход Выносливости и очередность остаются под его контролем.':
      '<b>Отказано.</b> Внеочередная атака не производится.')+
    '</p><p>Это уведомление само по себе не запускает бросок или урон.</p></div>'});
  return {ok:true,status};
 }finally{inFlight.delete(key);}
}
export function bindCounterattackApproval(message,root){
 for(const button of root?.querySelectorAll?.(".hk-counterattack-decision")??[]){
  if(!game.user?.isGM){button.hidden=true;continue;}
  if(button.dataset.hkBound==="yes")continue;
  button.dataset.hkBound="yes";
  button.addEventListener("click",async ev=>{
   ev.preventDefault();button.disabled=true;
   try{
    const result=await decideCounterattackApproval(message,{
     allow:button.dataset.decision==="approve"});
    if(!result.ok)ui.notifications.warn("Решение по ответной атаке не сохранено: "+result.reason);
   }finally{button.disabled=false;}
  });
 }
}
