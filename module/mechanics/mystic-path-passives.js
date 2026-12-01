/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// The Unofficial Hollow Knight RPG RUS v1.8, printed pp. 39-42.
// Passive effects of four Mystic Paths; no item migration or resource writes.
const SOURCE="The Unofficial Hollow Knight RPG RUS v1.8, с. ";
const pages=Object.freeze({"Грёзы":39,"Кошмары":40,"Цветение":41,"Шип":42});
export function isSourceMysticPath(item,name){
 const page=pages[name];
 return page!==undefined&&item?.type==="path"&&item?.name===name&&
  item.system?.category==="mystic"&&Number.isSafeInteger(item.system.rank)&&
  item.system.rank>=1&&item.system.rank<=3&&
  String(item.system.sourceLocator??"").includes(SOURCE+page+",");
}
const effect=(key,mode,value,label)=>({key,mode,value,label,sourceType:"path"});
const essence=()=>effect("pools.essence.max","max",5,"Грёзы/Кошмары: Запас Сущности 5");
export function mysticPathPassiveEffects(actorSystem,item){
 if(actorSystem?.kind!=="character")return [];
 if(isSourceMysticPath(item,"Грёзы"))return [essence()];
 if(isSourceMysticPath(item,"Кошмары")){
  const effects=[essence()];
  if(item.flags?.["hk-rpg"]?.nightmareFlameVisible===true&&
    Number(actorSystem.pools?.essence?.value)>=1){
   effects.push(effect("meta.fright","add",item.system.rank/2,
    "Кошмары: видимое пламя (+0,5 Жуть за Ранг)"));
  }
  return effects;
 }
 if(isSourceMysticPath(item,"Цветение"))
  return [effect("meta.appeal","add",0.5,"Цветение: Жизнецвет")];
 if(isSourceMysticPath(item,"Шип"))
  return [effect("pools.supplies.max","add",item.system.rank,
   "Шип: +1 максимум Припасов за Ранг")];
 return [];
}
// Earlier source seed already included these two Rank-1 effects as literal
// system.effects. Replace only the exactly matching source seed, never any
// user-added custom bonus with a different value/label.
export function isReplacedMysticSeedEffect(actorSystem,item,raw){
 if(actorSystem?.kind!=="character"||!raw||raw.enabled===false)return false;
 if(isSourceMysticPath(item,"Грёзы"))
  return raw.key==="pools.essence.max"&&raw.mode==="max"&&raw.value===5&&
   raw.label==="Запас Сущности";
 if(isSourceMysticPath(item,"Шип"))
  return raw.key==="pools.supplies.max"&&raw.mode==="add"&&raw.value===1&&
   raw.label==="Ведьмин отвар";
 return false;
}
export function nightmareFlameState(actor,path){
 const eligible=actor?.system?.kind==="character"&&
  actor?.items?.some?.(item=>item===path)&&isSourceMysticPath(path,"Кошмары");
 if(!eligible)return {available:false,visible:false,requested:false,essence:0,
  reason:"not-a-source-nightmare-path"};
 const requested=path.flags?.["hk-rpg"]?.nightmareFlameVisible===true;
 const essence=actor.system.effective?.pools?.essence?.value;
 const validEssence=typeof essence==="number"&&Number.isFinite(essence)&&essence>=0;
 const hasEssence=validEssence&&essence>=1;
 return {available:true,visible:requested&&hasEssence,requested,
  essence:validEssence?essence:null,hasEssence,
  frightBonus:requested&&hasEssence?path.system.rank/2:0,
  canShow:hasEssence&&!requested,canHide:requested,
  reason:validEssence?null:"essence-unavailable"};
}
export function planNightmareFlameToggle(actor,path){
 const state=nightmareFlameState(actor,path);
 if(!state.available)return {allowed:false,reason:state.reason??"unavailable"};
 if(state.essence===null)return {allowed:false,reason:"essence-unavailable"};
 if(!state.requested&&!state.hasEssence)return {allowed:false,reason:"no-essence"};
 const nextRequested=!state.requested;
 return {...state,allowed:true,nextRequested,
  update:{"flags.hk-rpg.nightmareFlameVisible":nextRequested}};
}
