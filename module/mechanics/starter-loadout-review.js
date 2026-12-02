/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// Advisory review only: RUS v1.8 pp.7,11,15–16,23–24,28,47–56,84–87,94–98.
// Starting equipment supplement p.1. No new balance bans or automatic grants.
import {effectiveWeaponStats} from "./weapon-modifications.js";
import {modifiedArmorStats,modifiedShieldStats,validateEquipmentModifications} from "./equipment-modifications.js";
import {previewArtRequirements} from "./art-requirements.js";
const finite=v=>typeof v==="number"&&Number.isFinite(v);
const cid=i=>i?.flags?.["hk-rpg"]?.contentId;
export function reviewStarterLoadout({primary,secondary,path,traits=[],charms=[],technique,policy,effective,carry,weight}={}){
 const findings=[],add=(code,detail,source)=>findings.push({code,detail,source});
 const key=k=>traits.some(t=>t.system?.traitRuleKey===k);
 const pow=(effective?.stats?.pow?.value??0)+(effective?.stats?.pow?.half??0)/2;
 const arms=key("armless")?0:key("one-arm")?1:2;
 const ambiguousArms=(key("extra-arms")&&(key("armless")||key("one-arm")))||traits.some(t=>t.system?.traitSpec?.sourceId==="trait-src-018");
 const handsAvailable=ambiguousArms?null:arms+(key("extra-arms")?2:0);
 let handsRequired=0,unknownHands=false;
 const selected=[primary,secondary].filter(i=>["weapon","focus","shield","armor"].includes(i?.type));
 const equipment=selected.map(item=>{
  const s=item.system??{},price=finite(s.price)&&s.price>=0?s.price:null;
  if(price===null)add("price-unknown",item.name+": самостоятельная цена не подтверждена; проверьте способ получения.","Дополнение, с.1; RUS v1.8, с.87–98");
  if(policy?.key==="campaign"&&item.type!=="weapon"&&price!==null&&price>policy.weaponPriceMax)
   add("expensive-option",item.name+": "+price+" Гео — выше ориентира простого оружия ("+policy.weaponPriceMax+" Гео). Это НЕ ограничение для данного типа; обсудите с Мастером.","Правило кампании; дополнение, с.1");
  if(s.flags?.scissorAssembled||s.flags?.notPurchasable)add("assembled-equipment",item.name+": составной предмет; проверьте наличие частей и способ получения, не выдавайте дополнительные части автоматически.","RUS v1.8, с.90");
  if(s.upgradeStage||(Array.isArray(s.modifications)&&s.modifications.length))add("modified-equipment",item.name+": проверьте происхождение и оплату модификаций/улучшений отдельно от базового комплекта.","RUS v1.8, с.91–98");
  let summary="";
  if(item.type==="weapon"){
   const w=effectiveWeaponStats(s);
   if(!w.valid)add("invalid-modifiers",item.name+": "+w.errors.join("; "),"RUS v1.8, с.91–93");
   if(finite(s.hands)){
    let h=w.hands;
    if(h===2&&s.flags?.strictTwoHanded!==true&&(key("hauler")||pow>=5))h=1;
    handsRequired+=h;
    summary="Урон "+w.damageBase+"; Качество "+w.quality+"; хватка "+h+"; дальность "+w.range+(w.rangedRange?" / "+w.rangedRange:"");
   }else unknownHands=true;
   if(w.weight>=2)add("heavy-weapon",item.name+": тяжёлое оружие вызывает Дисбаланс при атаке. Учитывайте его, оценивая высокий урон.","RUS v1.8, с.87");
   if(path?.name==="Клык"&&path.system?.category==="martial"&&(w.weight>=2||w.weaponTypes.includes("fang")))
    add("fang-synergy","Путь Клыка и "+item.name+": при вложении не менее 3 Выносливости в атаку/Искусство действует усиленная Силовая атака; это законная комбинация, не бесплатный урон.","RUS v1.8, с.31");
  }else if(item.type==="armor"||item.type==="shield"){
   const check=validateEquipmentModifications(item.type,s.modifications??[],s.modificationParameters??{});
   if(!check.valid)add("invalid-modifiers",item.name+": "+check.errors.join("; "),"RUS v1.8, с.95–97");
   if(item.type==="armor"){
    const a=modifiedArmorStats(s);summary="ПУ "+a.dr+"; Впитывание +"+a.absorbBonus+"; перебросы "+a.absorbRerolls+"; налог реакции "+(s.defense?.reactionStamTax??0);
   }else{
    const sh=modifiedShieldStats(s);summary="Качество "+sh.quality+(sh.wallMode?"; защитная стойка":"");
    if(finite(s.hands))handsRequired+=s.hands;else unknownHands=true;
   }
  }else{
   if(finite(s.hands))handsRequired+=s.hands;else unknownHands=true;
   summary="Качество "+(s.quality??"не указано")+"; настройка при Отдыхе";
   add("focus-attunement",item.name+": стартовая фокусировка не настроена. Хранение техники и особые эффекты настройки не предоставляются автоматически.","RUS v1.8, с.98");
  }
  return {name:item.name,type:item.type,price,summary};
 });
 if(ambiguousArms||unknownHands)add("hands-review","Число функциональных рук или хватка требуют уточнения Мастером; одновременное применение не подтверждено.","RUS v1.8, с.11,23–24,87,98");
 else if(handsRequired>handsAvailable)add("hands-conflict","Для одновременно удерживаемых предметов нужно "+handsRequired+" рук, доступно "+handsAvailable+". Предметы можно иметь, но нельзя считать их одновременно готовыми к действию.","RUS v1.8, с.11,23–24,87,98");
 if(finite(carry)&&finite(weight)&&weight>carry)add("load","Нагрузка "+weight+" / "+carry+": перегруз даёт −1 кубик к проверкам Мощи/Грации и +1 Выносливость к действиям; выше удвоенного предела перенос невозможен.","RUS v1.8, с.7");
 for(const msg of effective?.attributeTraits?.warnings??[])add("trait-exchange",msg,"RUS v1.8, с.15–16");
 for(const msg of effective?.effectWarnings??[])add("effect-review",msg,"Проверка движка эффектов");
 if(technique?.type==="art"){
  const req=previewArtRequirements({items:selected.map(i=>({...i,system:{...i.system,equipped:true}}))},technique);
  if(["manual","contextual","no-equipped-match"].includes(req.status))
   add("art-context",technique.name+": "+req.summary+". Изучение не означает, что Искусство можно применить с текущим оружием; проверьте природное оружие, хватку и фокусировку.","RUS v1.8, с.48–56,98");
 }
 if(technique){
  const cost=technique.system?.cost??{},resource=technique.type==="spell"?"soul":"stam",limit=effective?.pools?.[resource]?.max;
  if(finite(cost[resource])&&finite(limit)&&cost[resource]>limit)
   add("technique-cost",technique.name+": базовая стоимость "+cost[resource]+" выше максимума "+limit+"; нужны предусмотренные правилами дополнительные ресурсы или иной выбор.","RUS v1.8, с.9,48,57–59");
  if(technique.system?.manualResolution===true)add("technique-manual",technique.name+": отдельное разрешение Мастером; выбор не совершает бросок и не применяет эффект.","RUS v1.8, с.48–70");
 }
 for(const charm of charms.filter(i=>i?.type==="charm")){
  const req=charm.system?.charmRules?.requirements;
  if(req&&Array.isArray(req.paths)&&req.paths.length){
   const matched=req.paths.map(p=>!!cid(path)&&p.contentId===cid(path)&&finite(req.minRank)&&req.minRank<=1);
   const satisfied=req.mode==="all"?matched.every(Boolean):req.mode==="any"?matched.some(Boolean):false;
   if(!satisfied)add("charm-path",charm.name+": требования Пути не подтверждены стартовым Рангом 1 ("+(charm.system.charmRules.requirementLabel??"см. карточку")+"). Не считать эффект доступным без решения Мастера.","RUS v1.8, с.84–86");
  }
 }
 const prices=equipment.map(i=>i.price);
 return {findings,equipment,handsRequired,handsAvailable,knownEquipmentValue:prices.every(finite)?prices.reduce((a,b)=>a+b,0):null};
}
