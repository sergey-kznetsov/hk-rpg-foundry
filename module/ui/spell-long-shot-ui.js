/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// Preview only: never cast Bloom Charge, never roll, spend Soul, or apply status.
// RUS v1.8 pp.35, 57-59, 67. User's one controlled token and 1-2
// explicitly targeted scene tokens are required; remeasure after confirmation.
import {previewBloomChargeLongShot} from "../mechanics/spell-long-shot.js";
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({
 "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const inFlight=new Set();

function measured(actor){
 const tokens=Array.from(canvas?.tokens?.controlled??[]).filter(t=>t?.actor?.uuid===actor?.uuid);
 if(tokens.length!==1)return {ok:false,reason:"Выберите ровно один управляемый токен заклинателя."};
 const caster=tokens[0];
 const targets=Array.from(game.user?.targets??[]);
 if(targets.length<1||targets.length>2)
  return {ok:false,reason:"Назначьте одну или две Target-цели на той же сцене."};
 const ids=new Set(),rows=[];
 for(const target of targets){
  if(!target?.id||ids.has(target.id)||target?.document?.parent?.id!==canvas?.scene?.id)
   return {ok:false,reason:"Target-цели должны быть разными токенами текущей сцены."};
  ids.add(target.id);
  const distance=game.hk?.HK?.getSquaresBetween?.(caster,target);
  if(typeof distance!=="number"||!Number.isFinite(distance)||distance<0)
   return {ok:false,reason:"Не удалось измерить расстояние до Target-цели."};
  rows.push({id:target.id,name:target.name??target.actor?.name??"Жук",distance});
 }
 rows.sort((a,b)=>a.id.localeCompare(b.id));
 return {ok:true,sceneId:canvas?.scene?.id??null,casterId:caster.id,targets:rows};
}
function previewFor(actor,spell){
 const measuredNow=measured(actor);
 if(!measuredNow.ok)return {...measuredNow,plan:null};
 const plan=previewBloomChargeLongShot(actor,spell,measuredNow.targets);
 return {...measuredNow,plan,ok:plan.allowed,reason:plan.reason};
}
export async function openBloomChargeLongShot(actor,spell){
 if(!actor?.isOwner||!spell||spell.parent?.uuid!==actor?.uuid){
  ui.notifications.warn("Предпросмотр Длинного выстрела доступен владельцу вложенной Тайны.");
  return null;
 }
 const key=actor.uuid+"/"+spell.id;
 if(inFlight.has(key))return null;
 inFlight.add(key);
 try{
  const first=previewFor(actor,spell);
  if(!first.ok){
   ui.notifications.warn("Длинный выстрел для Тайны: "+first.reason+
    ". Заклинание не применено, Душа не потрачена.");
   return null;
  }
  const p=first.plan;
  const details=p.targets.map(t=>'<li>'+esc(t.name)+
   ': '+t.distance+' клеток; дополнительный штраф −'+t.penalty+
   ' куб. (+'+t.extraSquares+' кл. к исходной дальности)</li>').join("");
  const approved=await Dialog.confirm({
   title:"Праща: Длинный выстрел — предпросмотр Тайны «Заряд»",
   content:'<p><b>Только расчёт для Мастера, НЕ сотворение заклинания.</b></p>'+
    '<p>RUS v1.8, с. 35, 57–59, 67. «Заряд»: исходная дальность «Близко» '+
    p.baseRange+' кл., при «Длинном выстреле» до '+p.extendedRange+' кл.</p>'+
    '<ul>'+details+'</ul><p>'+esc(p.targetChoiceNote)+'</p>'+
    '<p>Тайна '+(p.prepared?"подготовлена":"не подготовлена; базовый ритуал 20 раундов")+
    '. Затрата при применении: 2 Души. Отдельно согласуйте с Мастером '+
    'встречную проверку Панциря против Проницательности у сопротивляющейся цели.</p>'+
    '<p>Опубликовать проверенный расчёт в чат? Душа, Сердца, Сытость и Выносливость не изменятся.</p>',
   defaultYes:false
  });
  if(!approved||!actor.isOwner||spell.parent?.uuid!==actor.uuid)return null;
  const second=previewFor(actor,spell);
  if(!second.ok||first.sceneId!==second.sceneId||
   first.casterId!==second.casterId||
   JSON.stringify(first.plan)!==JSON.stringify(second.plan)||
   JSON.stringify(first.targets)!==JSON.stringify(second.targets)){
   ui.notifications.warn("Дальность, цели или данные Тайны изменились. Нужен новый предпросмотр.");
   return null;
  }
  await ChatMessage.create({
   speaker:ChatMessage.getSpeaker({actor}),
   content:'<div class="hk-chat-card">'+
    '<h3>Праща — Длинный выстрел (Тайна «Заряд»)</h3>'+
    '<p><b>ТОЛЬКО РАСЧЁТ ДЛЯ МАСТЕРА. Заклинание НЕ СОТВОРЕНО.</b></p>'+
    '<p>Исходная дальность '+p.baseRange+
    ', удвоенная '+p.extendedRange+' клеток.</p>'+
    '<ul>'+details+'</ul>'+
    '<p>'+esc(p.targetChoiceNote)+'</p>'+
    '<p>Тайна '+(p.prepared?"подготовлена":"не подготовлена (ритуал 20 раундов)")+
    '. Для применения нужно отдельно разрешить две цели, затратить 2 Души, '+
    'провести встречную проверку первой сопротивляющейся цели и применить последствия.</p>'+
    '<p>Штраф за дальность показан отдельно для каждой цели. '+
    'Автоматических кубиков, расходов ресурсов или эффектов нет.</p>'+
    '</div>'
  });
  return p;
 }catch(error){
  console.error("HKRPG | Bloom Charge Long Shot preview failed",error);
  ui.notifications.error("Не удалось опубликовать предпросмотр Длинного выстрела. Заклинание не применено.");
  return null;
 }finally{inFlight.delete(key);}
}
