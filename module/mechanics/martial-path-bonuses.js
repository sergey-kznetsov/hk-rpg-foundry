/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// The Unofficial Hollow Knight RPG RUS v1.8 printed pp. 32, 35-36.
// Two martial Paths grant +1 maximum Supplies at each Rank.
// Sling Rank 3 ("В яблочко") doubles natural sixes on attack rolls.
// Pure calculations only; no Actor/Item base writes or extra dice.
const pages=Object.freeze({"Крюк":32,"Склянка":36,"Праща":35});
function sourceMartialPath(item,name){
 const page=pages[name];
 return page!==undefined&&item?.type==="path"&&item.name===name&&
  item.system?.category==="martial"&&
  Number.isSafeInteger(item.system?.rank)&&item.system.rank>=1&&item.system.rank<=3&&
  String(item.system?.sourceLocator??"").includes(
   "The Unofficial Hollow Knight RPG RUS v1.8, с. "+page+", раздел «Пути»");
}
export function martialPathSupplies(actorSystem,item){
 if(actorSystem?.kind!=="character")return [];
 if(!sourceMartialPath(item,"Крюк")&&!sourceMartialPath(item,"Склянка"))return [];
 return [{key:"pools.supplies.max",mode:"add",value:item.system.rank,
  label:item.name+": +1 максимум Припасов за каждый Ранг",sourceType:"path"}];
}
// Original Flask rank-1 card already had exactly this literal seed effect.
// Remove only that single known seed bonus from the derived calculation;
// a custom, differently labeled/valued effect must remain untouched.
export function isReplacedMartialSupplySeed(actorSystem,item,effect){
 return actorSystem?.kind==="character"&&sourceMartialPath(item,"Склянка")&&
  effect?.enabled!==false&&effect?.key==="pools.supplies.max"&&
  effect?.mode==="add"&&effect?.value===1&&
  effect?.label==="Доступ к Припасам";
}
export function slingDoubleSixBonus(actor,values){
 const enabled=actor?.system?.kind==="character"&&
  Array.from(actor?.items??[]).some(item=>sourceMartialPath(item,"Праща")&&
   item.system.rank===3);
 if(!enabled||!Array.isArray(values)||values.length===0||
  !values.every(v=>Number.isSafeInteger(v)&&v>=1&&v<=6))
  return {active:enabled,bonus:0,sixes:0};
 const sixes=values.filter(v=>v===6).length;
 return {active:true,bonus:sixes,sixes};
}
