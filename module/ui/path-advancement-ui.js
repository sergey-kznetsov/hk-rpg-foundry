/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 pp. 28, 47. The GM confirms a milestone and the rank choice;
// changes go to ONE embedded Path Item only, never to base Actor pools.
import {previewPathAdvancement,planPathAdvancement} from "../mechanics/path-advancement.js";
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function activeGM(){
 return game.user?.isGM===true&&(!game.users?.activeGM||game.users.activeGM.id===game.user.id);
}
export async function openPathAdvancement(actor,path){
 if(!activeGM()||!actor?.isOwner||!path||path.parent?.uuid!==actor.uuid){
  ui.notifications.warn("Повышение Пути доступно только активному Мастеру для вложенного Item персонажа.");
  return null;
 }
 const snapshot=previewPathAdvancement(actor,path);
 if(!snapshot.allowed){
  ui.notifications.warn("Этот Путь нельзя повысить: "+snapshot.reason);
  return null;
 }
 const options=snapshot.options.map(o=>'<option value="'+esc(o.value)+'">'+esc(o.label)+'</option>').join("");
 const mode=await Dialog.prompt({
  title:"Повысить Путь: "+snapshot.pathName,
  content:'<p><b>Веха подтверждается Мастером.</b> '+
   esc(snapshot.pathName)+': Ранг '+snapshot.rank+' → '+snapshot.nextRank+
   '. Каждый новый Ранг даёт +1 Метку.</p>'+
   '<p>Текущий эффективный максимум «'+esc(snapshot.poolLabel)+'»: <b>'+
   snapshot.poolMax+'/7</b>. Изменение не восстанавливает текущие ресурсы.</p>'+
   (snapshot.warning?'<p>'+esc(snapshot.warning)+'</p>':"")+
   '<label>Какой бонус получает персонаж?<select id="hk-path-rank-choice">'+options+'</select></label>'+
   '<p>Малое Продвижение оформляется Мастером отдельно и записывается как ожидающее, а не как уже полученный бонус.</p>'+
   (snapshot.mysticReminder?'<p>'+esc(snapshot.mysticReminder)+'</p>':""),
  label:"Проверить и подтвердить",rejectClose:false,
  callback:html=>String(html.find("#hk-path-rank-choice").val()??"")
 });
 if(!mode)return null;
 const before=planPathAdvancement(actor,path,mode);
 if(!before.allowed){
  ui.notifications.warn("Повышение отклонено: "+before.reason);
  return null;
 }
 const confirmed=await Dialog.confirm({
  title:"Веха и изменение Ранга",
  content:'<p>Подтвердить Ранг <b>'+before.rank+' → '+before.nextRank+
   '</b> для «'+esc(before.pathName)+'»?</p><p>'+
   esc(before.option.label)+'. Ранг и выбранный способ повышения сохранятся в истории этого Пути. Старые ресурсы и другие предметы не изменятся.</p>',
  defaultYes:false
 });
 if(!confirmed)return null;
 if(!activeGM()||!actor.isOwner||path.parent?.uuid!==actor.uuid)return null;
 const current=planPathAdvancement(actor,path,mode);
 if(!current.allowed||current.rank!==before.rank||current.poolMax!==before.poolMax||
   current.waivedPoolRanks!==before.waivedPoolRanks){
  ui.notifications.warn("Данные персонажа изменились после подтверждения. Повторите просмотр, ничего не записано.");
  return null;
 }
 try{
  await path.update(current.update);
  ui.notifications.info("Путь "+path.name+" повышен до Ранга "+current.nextRank+
   (current.option.minorManual?". Малое Продвижение ожидает разрешения Мастером.":"."));
  actor.sheet?.render(false);
  return current;
 }catch(error){
  console.error("HKRPG | Path rank advancement failed",error);
  ui.notifications.error("Не удалось записать повышение Пути. Ресурсы вручную не менялись.");
  return null;
 }
}
