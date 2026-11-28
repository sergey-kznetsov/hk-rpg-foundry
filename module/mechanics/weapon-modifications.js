/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
/* Core RUS v1.8: weapon modifications pp. 91-93, weapon upgrades p.93.
 * Pure rules: leave source stats, world equipment state and currencies intact. */
const n=(x,def=0)=>Number.isFinite(Number(x))?Number(x):def;
const nat=x=>Math.max(0,Math.floor(n(x)));
const l=x=>typeof x==="string"&&["light","л","легкий","лёгкий","легкое","лёгкое"].includes(x.trim().toLowerCase());
const mod=(id,name,price,note)=>Object.freeze({id,name,price,note});
export const WEAPON_MODIFICATIONS=Object.freeze([
  mod("weapon-worn","Изношенное","½ цены","Качество −1. Снятие модификации при восстановлении оплачивается отдельно."),
  mod("weapon-threaded","Нитяное","25","Нить для возврата оружия за 1 Скорость; нить покупается отдельно. Совместима с другой модификацией."),
  mod("weapon-extended","Удлинённое","50 + ½ цены","Даёт Досягаемость, +1 руку и +1 Вес. Не применяется к оружию с Досягаемостью."),
  mod("weapon-heavy","Тяжёлое","50 + ½ цены","Атака −1 кубик, базовый урон +1, Вес +1."),
  mod("weapon-lightweight","Облегчённое","50 + ½ цены","Атака +1 кубик, базовый урон −1, Вес −1."),
  mod("weapon-elegant","Изящное","100 + ½ цены","Предел успехов, добавляющих урон, повышается на один."),
  mod("weapon-trick","Обманка","50 + ½ цены","Превращение в другую форму: первое за раунд бесплатно, далее Скорость равна Весу. Формы требует выбрать мастер."),
  mod("weapon-universal","Универсальное","50 + ½ цены","Добавляет один неприродный тип для совместимости Боевых искусств."),
  mod("weapon-pipette","Пипетка","50 + ½ цены","Вмещает склянку, используемую при попадании или на себе. Расход подтверждает мастер."),
  mod("weapon-arcane","Чародейское","100 + ½ цены","Позволяет наложить заклинание на первую цель; потраченная Душа добавляется к атаке."),
  mod("weapon-blade","Лезвие","50 + ½ цены","Цель получает штраф −1 к Впитыванию от оружия."),
  mod("weapon-balanced","Сбалансированное","50 + ½ цены","Дальность от 3 клеток повышается на 1; добавляет тип Праща."),
  mod("weapon-dreamforged","Выкованное в Грёзах","100 + ½ цены","Обычный урон полуматериальным существам; отдельные метатели получают три Снаряда Грёз."),
  mod("weapon-beastslayer","Убийца зверей","100 + ½ цены","+2 к урону Зверям, Вес +1."),
  mod("weapon-cruel","Жестокое","50 + ½ цены","+1 к урону против цели, вложившей Выносливость в защиту; захваченная цель получает 2 впитываемого урона при попытке освобождения."),
  mod("weapon-butcher","Мясницкое","50 + ½ цены","+1 базового урона; от такого оружия кости Впитывания успешны уже при результате 4+.")
]);
export const WEAPON_UPGRADES=Object.freeze([
  Object.freeze({id:"weapon-sharpened",name:"Заточенное",qualityBonus:1,geoExtra:100,paleOre:1,prerequisite:null}),
  Object.freeze({id:"weapon-grooved",name:"Изборожденное",qualityBonus:2,geoExtra:200,paleOre:2,prerequisite:"weapon-sharpened"}),
  Object.freeze({id:"weapon-coiled",name:"Витое",qualityBonus:3,geoExtra:400,paleOre:3,prerequisite:"weapon-grooved"}),
  Object.freeze({id:"weapon-pure",name:"Чистое",qualityBonus:4,geoExtra:800,paleOre:4,prerequisite:"weapon-coiled"})
]);
export const WEAPON_TYPES=Object.freeze(["nail","needle","hook","fang","sling"]);
const approved=new Set(WEAPON_MODIFICATIONS.map(x=>x.id));
const upgrades=new Map(WEAPON_UPGRADES.map(x=>[x.id,x]));
const getMods=weapon=>weapon?.modifications??[];
const baseWeight=weapon=>l(weapon?.weight)?0:Math.max(0,n(weapon?.weight));
export function weaponUpgradeCost(id,basePrice){
  const tier=upgrades.get(id);
  return tier?{geo:tier.geoExtra+Math.max(0,n(basePrice)),paleOre:tier.paleOre,requires:tier.prerequisite}:null;
}
export function weaponModificationCost(id,basePrice=0,originalWeight=1,otherFormPrice=null){
  if(!approved.has(id))return null;
  let base=Math.max(0,n(basePrice));
  if(id==="weapon-trick"&&Number.isFinite(Number(otherFormPrice))&&otherFormPrice!==null)
    base=Math.max(base,Math.max(0,n(otherFormPrice)));
  if(id==="weapon-worn")return base/2;
  const price=id==="weapon-threaded"?25:base/2+(["weapon-elegant","weapon-arcane","weapon-dreamforged","weapon-beastslayer"].includes(id)?100:50);
  // Book gives a 50% discount on modifications of initially light weapons,
  // but no rounding policy; report fractional Geo rather than invent one.
  return l(originalWeight)?price/2:price;
}
export function validateWeaponModifiers(weapon={}){
  const mods=getMods(weapon),errors=[];
  if(!Array.isArray(mods))return {valid:false,errors:["Модификации оружия должны быть списком ID."]};
  const seen=new Set(),other=mods.filter(id=>id!=="weapon-threaded");
  for(const id of mods){
    if(!approved.has(id))errors.push("Неизвестная модификация: "+String(id));
    if(seen.has(id))errors.push("Повтор модификации: "+String(id));
    seen.add(id);
  }
  if(other.length>1)errors.push("Допускается одна обычная модификация оружия; Нитяное совместимо с ней.");
  if(seen.has("weapon-extended")&&weapon.attack?.kind==="melee"&&n(weapon.attack?.range,1)>1)
    errors.push("Удлинённое нельзя применять к оружию с уже имеющейся Досягаемостью.");
  if(seen.has("weapon-universal")){
    const type=weapon.modificationParameters?.universalType??"";
    if(!WEAPON_TYPES.includes(type)||weapon.attack?.weaponTypes?.includes(type))
      errors.push("Универсальное требует выбрать один новый неприродный тип оружия.");
  }
  if(seen.has("weapon-trick")&&!String(weapon.modificationParameters?.trickWeaponName??"").trim())
    errors.push("Для Обманки укажите вторую форму оружия (превращение разрешает мастер).");
  if(seen.has("weapon-trick")&&(!String(weapon.modificationParameters?.trickWeaponPrice??"").trim()||
      !Number.isFinite(Number(weapon.modificationParameters.trickWeaponPrice))||
      Number(weapon.modificationParameters.trickWeaponPrice)<0))
    errors.push("Для Обманки укажите исходную цену второй формы, чтобы выбрать более дорогую.");
  const stage=weapon.upgradeStage??"";
  if(stage&&!upgrades.has(stage))errors.push("Неизвестная степень улучшения.");
  if(stage&&seen.has("weapon-worn"))errors.push("Изношенное оружие нельзя улучшить, пока износ не устранён.");
  if(weapon.flags?.scissorDirectModificationForbidden===true&&mods.length)
    errors.push("Ножницы получают модификации половинок, не самого соединённого оружия.");
  return {valid:!errors.length,errors};
}
export function effectiveWeaponStats(weapon={}){
  const valid=validateWeaponModifiers(weapon);
  // Invalid combinations never grant bonuses; base source fields stay intact.
  const mods=new Set(valid.valid?getMods(weapon):[]);
  // Invalid combinations must not keep an upgrade bonus (e.g. Worn + Pure).
  const tier=valid.valid?upgrades.get(weapon.upgradeStage??""):null;
  const quality=Math.max(0,nat(weapon.quality)+(tier?.qualityBonus??0)-(mods.has("weapon-worn")?1:0));
  const attack=weapon.attack??{},types=new Set(attack.weaponTypes??[]);
  let range=Math.max(0,n(attack.range,1)),rangedRange=Math.max(0,n(attack.rangedRange));
  if(mods.has("weapon-extended")&&attack.kind==="melee")range=Math.max(range,2);
  if(mods.has("weapon-balanced")){
    if(range>=3)range+=1;
    if(rangedRange>=3)rangedRange+=1;
    types.add("sling");
  }
  if(mods.has("weapon-universal"))types.add(weapon.modificationParameters?.universalType);
  const added=mods.has("weapon-heavy")||mods.has("weapon-beastslayer")?1:0;
  const weight=Math.max(0,baseWeight(weapon)+added+(mods.has("weapon-extended")?1:0)-(mods.has("weapon-lightweight")?1:0));
  return {
    valid:valid.valid,errors:valid.errors,modifications:[...mods],
    upgradeStage:tier?.id??"",
    quality,weight,hands:nat(weapon.hands)+(mods.has("weapon-extended")?1:0),
    range,rangedRange,reach:mods.has("weapon-extended")||attack.kind==="melee"&&range>1,weaponTypes:[...types],
    damageBase:Math.max(0,n(attack.damageBase)+(mods.has("weapon-heavy")?1:0)
      -(mods.has("weapon-lightweight")?1:0)+(mods.has("weapon-butcher")?1:0)),
    attackDiceModifier:(mods.has("weapon-lightweight")?1:0)-(mods.has("weapon-heavy")?1:0),
    soakPenalty:nat(attack.soakPenalty)+(mods.has("weapon-blade")?1:0),
    damageCapBonus:mods.has("weapon-elegant")?1:0,
    beastDamageBonus:mods.has("weapon-beastslayer")?2:0,
    absorbThreshold:mods.has("weapon-butcher")?4:5,
    threadRetrievalSpeed:mods.has("weapon-threaded")?1:null,
    dreamforged:mods.has("weapon-dreamforged"),
    pipette:mods.has("weapon-pipette"),
    arcane:mods.has("weapon-arcane"),
    cruel:mods.has("weapon-cruel"),
    trick:mods.has("weapon-trick")
  };
}

/* Preview a paid, sequential upgrade (RUS v1.8 p.93).
 * Balances are explicit inputs: this helper never mutates a world or assumes
 * a storage convention for Geo or Pale Ore. The sheet's manual stage editor
 * remains separate from a paid upgrade. */
export function previewWeaponUpgrade(weapon={},nextStage,{geo,paleOre}={}){
  const current=weapon.upgradeStage??"";
  const tier=upgrades.get(nextStage);
  if(!tier)return {ok:false,reason:"unknown-stage"};
  if(!validateWeaponModifiers(weapon).valid)return {ok:false,reason:"invalid-weapon"};
  if(getMods(weapon).includes("weapon-worn"))return {ok:false,reason:"worn-weapon"};
  if((tier.prerequisite??"")!==current)return {ok:false,reason:"wrong-prerequisite"};
  if(typeof weapon.price!=="number"||!Number.isFinite(weapon.price)||weapon.price<0||
    typeof geo!=="number"||!Number.isFinite(geo)||geo<0||
    !Number.isSafeInteger(paleOre)||paleOre<0)return {ok:false,reason:"invalid-resources"};
  const cost=weaponUpgradeCost(nextStage,weapon.price);
  if(geo<cost.geo||paleOre<cost.paleOre)return {ok:false,reason:"insufficient-resources",cost};
  return {ok:true,cost,nextStage,remaining:{geo:geo-cost.geo,paleOre:paleOre-cost.paleOre}};
}
