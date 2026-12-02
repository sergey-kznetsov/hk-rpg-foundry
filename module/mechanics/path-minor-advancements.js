/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 p.47 (Minor Advancement); p.7 (7-point main-stat ceiling).
// Shared source-linked awards; natural profiles and limited uses remain GM context.
// The source Path Item owns a durable, auditable record; no base Actor writes.
import {pathWaivedPoolRanks} from "./path-advancement.js";
import {isUnconfirmedNewPath} from "./milestone-progression.js";
import {validSpecialMinorAward,specialMinorOptions,describeSpecialMinor} from "./special-minor-advancements.js";

const nat=value=>Number.isSafeInteger(value)&&value>=0?value:null;
const stats=Object.freeze({
 pow:"Мощь",grace:"Грация",shell:"Панцирь",insight:"Проницательность"
});
const knownAward=a=>a&&typeof a==="object"&&(
 a.kind==="stat"&&Object.hasOwn(stats,a.stat)&&Object.keys(a).every(k=>["kind","stat","atRank"].includes(k))||
 ["speed","carry","tech"].includes(a.kind)&&Object.keys(a).every(k=>["kind","atRank"].includes(k))||
 validSpecialMinorAward(Object.fromEntries(Object.entries(a).filter(([k])=>k!=="atRank")))
) && (a.atRank===undefined||nat(a.atRank)!==null&&a.atRank>=1&&a.atRank<=3);

export function minorAdvancementState(path){
 const record=path?.flags?.["hk-rpg"]?.pathAdvancement??{};
 const waived=pathWaivedPoolRanks(path);
 const pending=nat(record.pendingMinorAdvancements??0);
 const awards=record.minorAwards??[];
 const rank=nat(path?.system?.rank);
 const source=String(path?.system?.sourceLocator??"");
 const valid=path?.type==="path"&&["martial","mystic"].includes(path.system?.category)&&
  rank!==null&&rank>=1&&rank<=3&&source.includes("RUS v1.8")&&
  waived!==null&&pending!==null&&Array.isArray(awards)&&
  awards.length<=waived&&awards.length+pending===waived&&
  awards.every(knownAward);
 return {valid:valid===true,rank,waived,pending,awards:valid?awards:[],
  reason:valid?null:"invalid-minor-advancement-record"};
}

export function minorAdvancementEffects(actorSystem,path){
 if(actorSystem?.kind!=="character")return [];
 const state=minorAdvancementState(path);
 if(!state.valid)return [];
 return state.awards.flatMap(award=>{
  if(award.kind==="stat")return [{key:"stats."+award.stat+".half",
   mode:"add",value:1,label:"Малое Продвижение: +0,5 "+stats[award.stat]}];
  if(award.kind==="speed")return [{key:"meta.speed",mode:"add",value:1,
   label:"Малое Продвижение: +1 Скорость"}];
  return [];
 });
}

export function describeMinorAward(award){
  if(award?.kind==="stat"&&Object.hasOwn(stats,award.stat))
   return "+0,5 к характеристике «"+stats[award.stat]+"»";
  if(award?.kind==="speed")return "+1 Скорость";
  if(award?.kind==="carry")return "+1 Нагрузка";
  if(award?.kind==="tech")return "+1 Ячейка Техники";
  return describeSpecialMinor(Object.fromEntries(Object.entries(award??{}).filter(([k])=>k!=="atRank")))??"Неизвестное продвижение";
}

export function minorAdvancementDerivedBonuses(actor){
 if(actor?.system?.kind!=="character")return {carry:0,techSlots:0};
 let carry=0,techSlots=0;
 for(const item of actor?.items??[]){
  const state=minorAdvancementState(item);
  if(!state.valid)continue;
  for(const award of state.awards){
   if(award.kind==="carry")carry++;
   if(award.kind==="tech")techSlots++;
  }
 }
 return {carry,techSlots};
}

export function previewMinorAdvancement(actor,path){
 const base={allowed:false,reason:null,pathId:path?.id??null,rank:path?.system?.rank??null,
  options:[],pending:0,awardsCount:0,snapshotId:null};
 if(!actor?.items?.some?.(item=>item===path))
  return {...base,reason:"path-not-embedded-in-actor"};
 if(actor?.system?.kind!=="character")
  return {...base,reason:"not-player-character"};
 if(isUnconfirmedNewPath(actor,path))return {...base,reason:"finish-new-path-first"};
 const state=minorAdvancementState(path);
 if(!state.valid)return {...base,reason:state.reason};
 if(state.pending===0)return {...base,reason:"no-pending-minor-advancement",pending:0,awardsCount:state.awards.length};
 const effective=actor.system?.effective;
 if(!effective?.stats||!effective?.meta)
  return {...base,reason:"derived-attributes-unavailable",pending:state.pending};
 const options=[];
 const snapshot={rank:state.rank,waived:state.waived,pending:state.pending,
  awards:state.awards.map(a=>({...a})),values:{},speed:null,baseSpeed:null};
 for(const [key,label] of Object.entries(stats)){
  const entry=effective.stats[key];
  const value=entry?.value,half=entry?.half;
  if(!Number.isFinite(value)||half!==0&&half!==1)continue;
  const total=value+half/2;
  snapshot.values[key]=total;
  if(total>=0&&total<7&&!effective.effects?.some(e=>e.key?.startsWith("stats."+key+".")&&["condition","hunger"].includes(e.sourceType)))options.push({value:"stat:"+key,label:"+0,5 к характеристике «"+label+"»"});
 }
 const speed=effective.meta.speed;
 const baseSpeed=actor.system?.meta?.speed;
 snapshot.speed=speed;snapshot.baseSpeed=baseSpeed;
 // A temporary speed condition could conceal a permanent +1 beyond the book cap.
 const speedCondition=effective.effects?.some?.(e=>e.key==="meta.speed"&&e.sourceType==="condition")??false;
 snapshot.speedCondition=speedCondition;
 if(Number.isFinite(speed)&&Number.isFinite(baseSpeed)&&!speedCondition&&
    speed>=0&&Math.max(speed,baseSpeed)<7)
  options.push({value:"speed",label:"+1 Скорость (максимум 7)"});
 options.push({value:"carry",label:"+1 Нагрузка"});
 options.push({value:"tech",label:"+1 Ячейка Техники"});
 const special=specialMinorOptions(actor).map(o=>({value:o.key,label:o.label,award:o.award}));
 options.push(...special);snapshot.special=special;
 return {...base,allowed:true,pending:state.pending,awardsCount:state.awards.length,
  options,snapshotId:JSON.stringify(snapshot)};
}

export function planMinorAdvancement(actor,path,choice){
 const preview=previewMinorAdvancement(actor,path);
 if(!preview.allowed)return {...preview,allowed:false,choice};
 const option=preview.options.find(o=>o.value===choice);
 if(!option)return {...preview,allowed:false,choice,reason:"invalid-minor-choice"};
 const state=minorAdvancementState(path);
 const previous=path.flags?.["hk-rpg"]?.pathAdvancement??{};
 const award=option.award?{...option.award,atRank:state.rank}:choice.startsWith("stat:")?
  {kind:"stat",stat:choice.slice(5),atRank:state.rank}:
  {kind:choice,atRank:state.rank};
 return {...preview,allowed:true,choice,option,award,
  update:{"flags.hk-rpg.pathAdvancement":{
   ...previous,pendingMinorAdvancements:state.pending-1,
   minorAwards:[...state.awards,award]
  }}};
}
