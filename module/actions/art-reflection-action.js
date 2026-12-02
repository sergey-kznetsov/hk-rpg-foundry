/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
import {readReflection,validReflectionMessage} from "../mechanics/art-reactions.js";
import {isActiveGM} from "./mystery-cast.js";
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pending=new Set();
// The incoming damage and the immutable reflection receipt were saved in the
// same Actor.update. Re-opening the original defense card retries publication
// only; no repeated defense cost, dice or original damage.
export async function publishArtReflection(actor,sourceMessageId,replyId){
 if(!isActiveGM()||!actor?.isOwner)return {ok:false,reason:"gm-only"};
 const r=readReflection(actor,sourceMessageId);
 if(!r||r.replyId!==replyId||r.actorUuid!==actor.uuid||!actor.getFlag("hk-rpg","appliedDamage")?.[sourceMessageId]||
  !/^[A-Za-z0-9]{16}$/.test(r.reflectionId??""))return {ok:false,reason:"no-confirmed-reflection"};
 if(pending.has(r.reflectionId))return {ok:false,reason:"in-progress"};
 pending.add(r.reflectionId);
 try{
  const existing=game.messages?.get?.(r.reflectionId);
  if(existing)return validReflectionMessage(actor,existing)?{ok:true,duplicate:true}:{ok:false,reason:"id-conflict"};
  const matching=Array.from(game.messages??[]).filter(m=>m.getFlag?.("hk-rpg","attackDamage")?.reflectionOrigin?.reflectionId===r.reflectionId);
  if(matching.length)return {ok:false,reason:"publication-id-mismatch"};
  const message=await ChatMessage.create({_id:r.reflectionId,speaker:ChatMessage.getSpeaker({actor}),
   flags:{"hk-rpg":{attackDamage:r.payload}},
   content:'<div class="hk-chat-card"><h3>Уклонение Аспида — перенаправленная атака</h3><p>'+esc(actor.name)+
   ': исходные успехи '+r.payload.successes+', вероятный урон '+r.payload.amount+'. Цель — первоначальный нападающий. Исходная атака уже учтена. Особые эффекты исходного оружия, не автоматизированные системой, разрешает Мастер.</p>'+
   '<button type="button" class="hk-chat-defend">Ответить на перенаправление</button> <button type="button" class="hk-chat-apply-damage" data-mode="stored">Мастер: применить</button></div>'},
   {keepId:true});
  if(!validReflectionMessage(actor,message))return {ok:false,reason:"publication-unconfirmed"};
  return {ok:true,message};
 }catch(error){console.error("HKRPG | reflection publication",error);return {ok:false,reason:"publication-uncertain"};}
 finally{pending.delete(r.reflectionId);}
}
