/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 pp. 7,47. One GM-confirmed, durable Path-only update per pending award.
import {previewMinorAdvancement,planMinorAdvancement}
 from "../mechanics/path-minor-advancements.js";
const esc=value=>String(value??"").replace(/[&<>"']/g,char=>
 ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
const activeGM=()=>game.user?.isGM===true&&
 (!game.users?.activeGM||game.users.activeGM.id===game.user.id);

export async function openMinorAdvancement(actor,path){
 if(!activeGM()||!actor?.isOwner||!path||path.parent?.uuid!==actor.uuid){
  ui.notifications.warn("Малое Продвижение может оформить только активный Мастер для Пути этого персонажа.");
  return null;
 }
 const snapshot=previewMinorAdvancement(actor,path);
 if(!snapshot.allowed){
  ui.notifications.warn("Малое Продвижение недоступно: "+snapshot.reason);
  return null;
 }
 const options=snapshot.options.map(option=>'<option value="'+esc(option.value)+'">'+
  esc(option.label)+'</option>').join("");
 const choice=await Dialog.prompt({
  title:"Оформить Малое Продвижение: "+path.name,
  content:'<p>По книге RUS v1.8, с. 47. Ожидающих Малых Продвижений: <b>'+
   snapshot.pending+'</b>. Сохраняется только выбранное конкретное преимущество.</p>'+
   '<label>Какой бонус выбрать?<select id="hk-minor-award-choice">'+options+'</select></label>'+
   '<p>Четыре числовых варианта поддерживаются автоматически. Улучшение природного оружия, '+
   'его модификации и дополнительные применения ограниченных способностей '+
   'ещё требуют ручного оформления и здесь недоступны.</p>',
  label:"Проверить выбор",rejectClose:false,
  callback:html=>String(html.find("#hk-minor-award-choice").val()??"")
 });
 if(!choice)return null;
 const before=planMinorAdvancement(actor,path,choice);
 if(!before.allowed){
  ui.notifications.warn("Недопустимое Малое Продвижение: "+before.reason);
  return null;
 }
 const confirmed=await Dialog.confirm({
  title:"Подтверждение Малого Продвижения",
  content:'<p>Выдать жуку «'+esc(actor.name)+'» Малое Продвижение: <b>'+
   esc(before.option.label)+'</b>?</p>'+
   '<p>Ожидающих после оформления: '+(before.pending-1)+
   '. Базовые характеристики, текущие ресурсы и остальные предметы не перезаписываются.</p>',
  defaultYes:false
 });
 if(!confirmed)return null;
 if(!activeGM()||!actor.isOwner||path.parent?.uuid!==actor.uuid)return null;
 const current=planMinorAdvancement(actor,path,choice);
 if(!current.allowed||current.snapshotId!==before.snapshotId||
    JSON.stringify(current.update)!==JSON.stringify(before.update)){
  ui.notifications.warn("Данные персонажа или Пути изменились: повторите просмотр, ничего не записано.");
  return null;
 }
 try{
  await path.update(current.update);
  ui.notifications.info("Малое Продвижение оформлено: "+current.option.label+
   ". Ожидающих осталось: "+(current.pending-1)+".");
  actor.sheet?.render(false);
  return current;
 }catch(error){
  console.error("HKRPG | Minor Advancement failed",error);
  ui.notifications.error("Не удалось записать Малое Продвижение. Ресурсы не изменялись.");
  return null;
 }
}
