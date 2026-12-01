/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 pp. 47, 57-58, 67: GM chooses a real Bloom Secret.
// First write creates a stamped embedded Spell, second acknowledges the grant.
// If the second write fails, an explicit recovery action finalizes the first.
import {previewBloomSecretAward,previewBloomSecretRecovery,
 planBloomSecretAward,planBloomSecretCompletion,buildBloomSpellItem}
 from "../mechanics/mystic-secret-awards.js";
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({
 "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const activeGM=()=>game.user?.isGM===true&&
 (!game.users?.activeGM||game.users.activeGM.id===game.user.id);
const busy=new Set();
const owns=(actor,path)=>activeGM()&&actor?.isOwner===true&&
 path?.parent?.uuid===actor?.uuid;

async function finishGrant(actor,path,spell){
 if(!owns(actor,path))return null;
 const plan=planBloomSecretCompletion(actor,path,spell);
 if(!plan.allowed){
  ui.notifications.error("Тайна уже создана, но оформление требует проверки Мастера: "+plan.reason+
   ". Не создавайте вторую копию.");
  return null;
 }
 try{
  await path.update(plan.update);
  ui.notifications.info("Тайна «"+spell.name+"» изучена. Ожидающих Тайн: "+(plan.pending-1)+
   ". Подготовка в Ячейке Техники выполняется отдельно.");
  actor.sheet?.render(false);
  return plan;
 }catch(err){
  console.error("HKRPG | Bloom Secret confirmation failed",err);
  ui.notifications.error("Тайна создана, но запись Пути не завершена. "+
   "Повторно откройте выдачу и выберите «Завершить оформление». Вторую копию не создавайте.");
  return null;
 }
}
export async function openBloomSecretAward(actor,path){
 if(!owns(actor,path)){
  ui.notifications.warn("Выдавать Тайны может только активный Мастер для вложенного Пути персонажа.");
  return null;
 }
 const key=actor.uuid+"/"+path.id;
 if(busy.has(key))return null;
 busy.add(key);
 try{
  const sources=Array.from(game.items??[]);
  const preview=previewBloomSecretAward(actor,path,sources);
  if(preview.reason==="incomplete-grant-recover-first"){
   const recovery=previewBloomSecretRecovery(actor,path);
   if(!recovery.allowed){
    ui.notifications.error("Не удалось восстановить выдачу: "+recovery.reason);
    return null;
   }
   const confirmed=await Dialog.confirm({
    title:"Завершить ранее созданную Тайну",
    content:'<p>Тайна «'+esc(recovery.recoveryItem.name)+
     '» уже находится у жука. Требуется только отметить её в истории Пути '+esc(path.name)+
     ', не создавая новую копию.</p>',
    defaultYes:false
   });
   if(!confirmed||!owns(actor,path))return null;
   const again=previewBloomSecretRecovery(actor,path);
   if(!again.allowed||again.recoveryItem?.id!==recovery.recoveryItem.id||
    JSON.stringify(again.recoveryPlan.update)!==JSON.stringify(recovery.recoveryPlan.update)){
    ui.notifications.warn("Данные выдачи изменились. Повторите подтверждение.");
    return null;
   }
   return finishGrant(actor,path,again.recoveryItem);
  }
  if(!preview.allowed){
   ui.notifications.warn("Нет доступных проверенных Тайн для выдачи: "+preview.reason+
    ". Другие Пути требуют отдельного наполнения каталога.");
   return null;
  }
  const options=preview.options.map(x=>'<option value="'+esc(x.value)+'">'+esc(x.name)+'</option>').join("");
  const choice=await Dialog.prompt({
   title:"Изучить Тайну Цветения",
   content:'<p>Книга RUS v1.8, с. 47, 57–58, 67. Ожидающих Тайн: <b>'+preview.pending+
    '</b>. Доступны только три самостоятельные Тайны Цветения из подтверждённого каталога.</p>'+
    '<label>Тайна:<select id="hk-mystic-secret-choice">'+options+'</select></label>'+
    '<p>Новая Тайна будет создана в листе персонажа как неподготовленная. '+
    'Ячейки Техник и Душа не расходуются при изучении.</p>',
   label:"Проверить выбор",rejectClose:false,
   callback:html=>String(html.find("#hk-mystic-secret-choice").val()??"")
  });
  if(!choice)return null;
  const planned=planBloomSecretAward(actor,path,sources,choice);
  if(!planned.allowed){ui.notifications.warn("Выбор Тайны отклонён: "+planned.reason);return null;}
  const confirmed=await Dialog.confirm({
   title:"Подтвердить изучение Тайны",
   content:'<p>Изучить Тайну «'+esc(planned.choice.name)+'» на Пути Цветения?</p>'+
    '<p>Она будет добавлена как неподготовленная и останется у персонажа. '+
    'Это создаёт ровно одну карточку Тайны и уменьшает счётчик ожидающих наград на один.</p>',
   defaultYes:false
  });
  if(!confirmed||!owns(actor,path))return null;
  const current=planBloomSecretAward(actor,path,Array.from(game.items??[]),choice);
  if(!current.allowed||current.snapshotId!==planned.snapshotId||
   current.sourceItem?.id!==planned.sourceItem?.id){
   ui.notifications.warn("Персонаж или источник изменились; ничего не создано.");
   return null;
  }
  const copy=buildBloomSpellItem(current.sourceItem,path);
  if(!copy){ui.notifications.error("Данные подтверждённой Тайны недоступны.");return null;}
  let created;
  try{
   created=await actor.createEmbeddedDocuments("Item",[copy]);
  }catch(error){
   console.error("HKRPG | Creating learned Bloom Secret failed",error);
   ui.notifications.error("Запись Тайны прервана. Проверьте лист, прежде чем повторять.");
   return null;
  }
  if(created?.length!==1){
   ui.notifications.error("Невозможно подтвердить создание одной Тайны. Проверьте лист.");
   return null;
  }
  return await finishGrant(actor,path,created[0]);
 }finally{busy.delete(key);}
}
