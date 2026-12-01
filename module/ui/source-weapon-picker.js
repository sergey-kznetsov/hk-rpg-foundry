/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// Select actual, source-verified weapon rather than creating a blank "Оружие".
// Adding gear is a manual GM award/purchase, NOT a purchase automation.
import {verifiedWizardSourceItems} from "../mechanics/character-wizard-source-catalog.js";
import {effectiveWeaponStats} from "../mechanics/weapon-modifications.js";
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export function verifiedWeaponPickerCatalog(items=[]){
 return Array.from(items??[]).filter(i=>i.type==="weapon"&&
  i.flags?.["hk-rpg"]?.contentId&&i.flags?.["hk-rpg"]?.sourceKey&&
  typeof i.system?.description==="string"&&i.system.description.trim()&&
  i.system?.attack?.documentRules===true&&
  effectiveWeaponStats(i.system).valid);
}
export function weaponPickerEmbeddedData(item){
 if(!verifiedWeaponPickerCatalog([item]).length)
  throw Error("HKRPG: unverified weapon source");
 const src=item.toObject?item.toObject(true):structuredClone(item);
 delete src.id;delete src._id;delete src.folder;delete src.sort;delete src.ownership;
 src.system={...src.system,equipped:false};
 return src;
}
export async function chooseWeaponFromSourceCatalog(actor){
 if(!game.user?.isGM||(game.users?.activeGM&&game.users.activeGM.id!==game.user.id)||
  !actor?.isOwner||actor.type!=="bug")return ui.notifications.warn(
   "Выдачу оружия из каталога подтверждает активный Мастер.");
 let registry,items,rules;
 try{
  const fetched=await Promise.all(["content-registry.json","items-core.json","rules-core.json"]
   .map(file=>fetch("systems/hk-rpg/data/"+file,{cache:"no-cache"})));
  if(fetched.some(r=>!r.ok))throw Error("source-not-loaded");
  [registry,items,rules]=await Promise.all(fetched.map(r=>r.json()));
 }catch(error){
  ui.notifications.error("Каталог исходников недоступен. Никаких предметов не добавлено.");
  return null;
 }
 const source=verifiedWizardSourceItems({registry,books:[
  {seed:"items-core",data:items},{seed:"rules-core",data:rules}],worldItems:[]});
 const weapons=verifiedWeaponPickerCatalog(source);
 if(!weapons.length)return ui.notifications.warn("В подтверждённом каталоге нет оружия.");
 let picked=null;
 await Dialog.prompt({title:"Выбрать оружие из каталога",
  content:'<p>Выдача оружия не списывает Гео автоматически. Сначала подтвердите покупку, награду или разрешение Мастера.</p>'+
   '<div class="form-group"><label>Оружие</label><select id="hkSourceWeapon">'+
   weapons.map((item,i)=>'<option value="'+i+'">'+esc(item.name)+
    ' (Цена '+esc(item.system.price??"неизвестна")+' Гео, базовый урон '+
    esc(item.system.attack.damageBase)+', Качество '+esc(item.system.quality)+
    ')</option>').join("")+'</select></div>'+
   '<p>Предмет появится на листе <b>неэкипированным</b>. Надевание и атака — отдельные действия.</p>',
  label:"Выдать предмет",rejectClose:false,
  callback:html=>{const index=Number(html.find("#hkSourceWeapon").val());
   if(Number.isSafeInteger(index)&&index>=0&&index<weapons.length)picked=index;}
 });
 if(picked===null)return null;
 if(!game.user?.isGM||(game.users?.activeGM&&game.users.activeGM.id!==game.user.id)||
  !actor.isOwner)return ui.notifications.warn("Права Мастера изменились; предмет не добавлен.");
 const weapon=weapons[picked];
 const confirmed=await Dialog.confirm({title:"Подтвердить выдачу оружия",
  content:'<p>Добавить <b>'+esc(weapon.name)+'</b> персонажу <b>'+
   esc(actor.name)+'</b>? Стоимость покупки Мастер учитывает отдельно. Это НЕ бесплатное стартовое снаряжение.</p>',
  defaultYes:false});
 if(!confirmed)return null;
 if(!game.user?.isGM||!actor.isOwner||
  (game.users?.activeGM&&game.users.activeGM.id!==game.user.id))return null;
 const created=await actor.createEmbeddedDocuments("Item",[weaponPickerEmbeddedData(weapon)]);
 if(!Array.isArray(created)||created.length!==1||created[0]?.parent?.uuid!==actor.uuid){
  ui.notifications.warn("Сохранение предмета не подтверждено. Проверьте лист перед повтором.");
  return null;
 }
 ui.notifications.info("Из каталога добавлено: "+weapon.name+". Наденьте оружие перед атакой.");
 return created[0];
}
