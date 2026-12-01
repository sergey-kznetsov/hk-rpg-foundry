/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
/* Core RUS v1.8: shield modifications printed p.95; armor modifications p.97.
 * Pure rules only; never rewrite purchased base stats or current wear. */
import {matchesDamageTag} from "./damage-tags.js";
const n=(value,fallback=0)=>Number.isFinite(Number(value))?Number(value):fallback;
const nonnegative=value=>Math.max(0,n(value));
const mod=(id,name,price,description)=>Object.freeze({id,name,price,description});
export const SHIELD_MODIFICATIONS=Object.freeze([
  mod("shield-worn","Изношенный","½ цены щита","Качество −1; восстановление стандартного Качества требует ½ цены щита и снимает модификацию."),
  mod("shield-lightweight","Облегчённый","100 + ½ базовой цены","Вес −1, Качество +1."),
  mod("shield-reinforced","Укреплённый","50 + ½ базовой цены","Вес +1, Качество +1."),
  mod("shield-spiked","Шипованный","50 + ½ базовой цены","Контратака шипами при успешном парировании атаки; разрешает мастер."),
  mod("shield-trick","Обманка","50 + базовая цена","Превращение в оружие и обратно за 1 Выносливость; параметры второй формы задаются отдельно."),
  mod("shield-practical","Практичный","50 + ½ базовой цены","Также инструмент выбранного вида с Качеством щита, минимум 1."),
  mod("shield-balanced","Сбалансированный","50 + ½ базовой цены","Удар щитом: 2/3/4 урона в зависимости от веса; Качество оружия 1."),
  mod("shield-reflective","Отражающий","100 + ½ базовой цены","Можно парировать заклинания; +1 переброс при таком парировании или сопротивлении магии Проницательностью.")
]);
export const ARMOR_MODIFICATIONS=Object.freeze([
  mod("armor-broken","Разбитая","−50 от базовой цены","Вес −1; максимальная Прочность −2."),
  mod("armor-saddled","С седлом","25","Вес одного переносимого жука считается на 2 меньше."),
  mod("armor-reliable","Надёжная","50","Вес +1; максимальная Прочность +2."),
  mod("armor-padded","Стёганая","70","Впитывание +1; несовместима с Утяжелённой и Шипованной."),
  mod("armor-weighted","Утяжелённая","100","Вес +1; даёт черту Удар с Качеством 1 (0 для разбитой брони)."),
  mod("armor-spiked","Шипованная","150","Даёт черту Шипастый с Качеством 1 (0 для разбитой брони)."),
  mod("armor-resistant","Устойчивая к…","100 + базовая цена","Сопротивление выбранному виду урона; для потери Прочности от него нужны две шестёрки."),
  mod("armor-shiny","Блестящая","300 + базовая цена","Защита от магии с СУ+1; расчёт СУ требует решения мастера.")
]);
const byType=Object.freeze({shield:SHIELD_MODIFICATIONS,armor:ARMOR_MODIFICATIONS});
export function modificationOptions(type){return byType[type]??[];}
const triples=["armor-padded","armor-weighted","armor-spiked"];
export function validateEquipmentModifications(type,mods=[],parameters={}){
  const valid=new Set(modificationOptions(type).map(x=>x.id)),errors=[];
  if(!Array.isArray(mods))return {valid:false,errors:["Модификации должны быть списком ID."]};
  const seen=new Set();
  for(const id of mods){
    if(!valid.has(id))errors.push("Неизвестная модификация: "+String(id));
    if(seen.has(id))errors.push("Повтор модификации: "+String(id));
    seen.add(id);
  }
  if(type==="shield"&&mods.length>1)errors.push("На щите допускается только одна модификация.");
  if(type==="armor"&&triples.filter(id=>seen.has(id)).length>1)
    errors.push("Стёганая, Утяжелённая и Шипованная броня несовместимы.");
  if(type==="armor"&&seen.has("armor-resistant")&&!String(parameters?.resistantDamageType??"").trim())
    errors.push("Для Устойчивой брони укажите вид урона.");
  return {valid:errors.length===0,errors};
}
export function equipmentModificationCost(type,id,basePrice=0){
  const price=nonnegative(basePrice);
  if(!modificationOptions(type).some(x=>x.id===id))return null;
  if(type==="shield"){
    if(id==="shield-worn")return price/2;
    if(id==="shield-lightweight"||id==="shield-reflective")return 100+price/2;
    if(id==="shield-trick")return 50+price;
    return 50+price/2;
  }
  return {"armor-broken":-50,"armor-saddled":25,"armor-reliable":50,"armor-padded":70,
    "armor-weighted":100,"armor-spiked":150,"armor-resistant":100+price,
    "armor-shiny":300+price}[id];
}
function selected(system,type){
  const mods=system?.modifications??[];
  const p=system?.modificationParameters??{};
  const check=validateEquipmentModifications(type,mods,p);
  // Invalid legacy data never silently confer incompatible bonuses.
  return check.valid?new Set(mods):new Set();
}
const weightNumber=s=>["light","л","легкий","лёгкий"].includes(String(s?.weight??"").trim().toLowerCase())?0:nonnegative(s?.weight);
export function modifiedArmorStats(armor={}){
  const mods=selected(armor,"armor"),base=armor.defense??{};
  const broken=mods.has("armor-broken"),damaged=nonnegative(base.durability?.value)<=0;
  const resistantDamageType=mods.has("armor-resistant")?String(armor.modificationParameters?.resistantDamageType??"").trim():null;
  return {
    weight:Math.max(0,weightNumber(armor)-(broken?1:0)+(mods.has("armor-reliable")?1:0)+(mods.has("armor-weighted")?1:0)),
    durabilityMax:Math.max(0,nonnegative(base.durability?.max)-(broken?2:0)+(mods.has("armor-reliable")?2:0)),
    dr:nonnegative(base.dr),
    absorbBonus:nonnegative(base.absorbBonus)+(mods.has("armor-padded")?1:0),
    absorbRerolls:nonnegative(base.absorbRerolls),
    carryCreatureReduction:mods.has("armor-saddled")?2:0,
    bashTraitQuality:mods.has("armor-weighted")?(broken||damaged?0:1):null,
    spikedTraitQuality:mods.has("armor-spiked")?(broken||damaged?0:1):null,
    resistantDamageType,
    shiny:mods.has("armor-shiny"),
    modifications:[...mods]
  };
}
export function modifiedShieldStats(shield={}){
  const mods=selected(shield,"shield"),d=shield.defense??{};
  const worn=mods.has("shield-worn"),light=mods.has("shield-lightweight"),heavy=mods.has("shield-reinforced");
  const quality=Math.max(0,nonnegative(shield.quality)-(worn?1:0)+(light||heavy?1:0));
  const weight=Math.max(0,weightNumber(shield)-(light?1:0)+(heavy?1:0));
  const balanced=mods.has("shield-balanced");
  return {
    quality,weight,modifications:[...mods],
    magicParry:mods.has("shield-reflective"),
    magicParryRerolls:mods.has("shield-reflective")?1:0,
    spikedCounter:mods.has("shield-spiked"),
    trickWeapon:mods.has("shield-trick"),
    transformStam:mods.has("shield-trick")?1:0,
    practicalToolQuality:mods.has("shield-practical")?Math.max(1,quality):null,
    bashDamage:balanced?(weight>=2?4:weight>=1?3:2):2,
    bashQuality:balanced?1:0,
    bashExtraDamageAllowed:balanced,
    wallMode:d.wallMode===true
  };
}
export function modifiedArmorWear({armor,damageType,damageSubtype="",attackSixes=0}={}){
  const stats=modifiedArmorStats(armor);
  const resisted=Boolean(stats.resistantDamageType)&&
    matchesDamageTag(stats.resistantDamageType,{category:damageType,subtype:damageSubtype});
  const required=resisted?2:1;
  return {required,sixes:Math.max(0,Math.floor(n(attackSixes))),wear:Math.floor(n(attackSixes))>=required&&nonnegative(armor?.defense?.durability?.value)>0};
}
export function carriedCreatureWeight(baseWeight,armor){
  return Math.max(0,nonnegative(baseWeight)-modifiedArmorStats(armor).carryCreatureReduction);
}
