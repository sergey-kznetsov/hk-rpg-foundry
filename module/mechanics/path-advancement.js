/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 pp. 28 and 47: rank <=3, every rank adds one Charm Notch;
// martial rank improves Stamina, mystic rank improves Soul, never beyond 7.
// A player may choose a Minor Advancement instead of a pool increase.
// A Minor Advancement is NOT silently granted: the GM must resolve it.
import {milestonePathCredit} from "./milestone-progression.js";
const nat=v=>Number.isSafeInteger(v)&&v>=0?v:null;
const text=v=>String(v??"").trim();
const poolOf=type=>type==="martial"?"stam":type==="mystic"?"soul":null;
export function pathWaivedPoolRanks(path){
 const value=path?.flags?.["hk-rpg"]?.pathAdvancement?.waivedPoolRanks??0;
 const n=nat(value);
 if(n===null)return null;
 const rank=nat(path?.system?.rank);
 return rank===null||n>rank?null:n;
}
export function pathPoolContribution(path){
 if(path?.type!=="path"||!poolOf(path.system?.category))return 0;
 const rank=nat(path.system?.rank);
 const waived=pathWaivedPoolRanks(path);
 if(rank===null||waived===null)return 0; // corrupt path data does not earn effects
 return Math.max(0,Math.min(rank,3)-waived);
}
export function previewPathAdvancement(actor,path){
 const state=actor?.system??{},rank=nat(path?.system?.rank);
 const pool=poolOf(path?.system?.category);
 const waived=pathWaivedPoolRanks(path);
 const base={allowed:false,reason:null,pathId:path?.id??null,
  pathName:text(path?.name),rank, nextRank:rank===null?null:rank+1,pool,
  poolLabel:pool==="stam"?"Выносливость":pool==="soul"?"Душа":"",
  poolMax:null,marksBonusNextRank:1,options:[],waivedPoolRanks:waived};
 if(path?.type!=="path"||!pool||!actor?.items?.some?.(i=>i===path))
  return {...base,reason:"path-not-embedded-in-actor"};
 if(rank===null||rank<1||rank>3||waived===null)
  return {...base,reason:"invalid-source-rank-or-progression"};
 if(rank===3)return {...base,reason:"max-rank-3"};
 const milestone=milestonePathCredit(actor);
 if(!milestone.ok)return {...base,reason:"invalid-milestone-ledger"};
 if(milestone.managed&&(milestone.credit===null||milestone.pending&&(milestone.pending.pathId!==path.id||milestone.pending.fromRank!==rank)))return {...base,reason:"no-available-milestone-path-credit"};
 if(!text(path.system?.sourceLocator))return {...base,reason:"missing-source-locator"};
 const poolMax=state.effective?.pools?.[pool]?.max;
 if(!Number.isFinite(poolMax)||poolMax<0)
  return {...base,reason:"derived-pool-unavailable"};
 if(state.kind!=="character")return {...base,reason:"not-player-character",poolMax};
 const hasCap=poolMax>=7;
 const options=[
  ...(!hasCap?[{value:"pool",label:"Повысить максимум "+base.poolLabel+" на 1",poolIncrease:1,minorManual:false}]:[]),
  {value:"minor-manual",label:"Вместо повышения запаса — Малое Продвижение (разрешает Мастер)",
   poolIncrease:0,minorManual:true}
 ];
 return {...base,allowed:true,reason:null,poolMax,options,milestone:milestone.managed?milestone.credit:null,
  reservedMode:milestone.pending?.mode??null,
  warning:hasCap?"Достигнут предел запаса 7: повысить запас нельзя.":null,
  mysticReminder:pool==="soul"?"При повышении Ранга Мистического Пути жук также изучает одну Тайну этого Пути. Выбор и выдача Тайны осуществляются с Мастером.":null};
}
export function planPathAdvancement(actor,path,mode){
 const preview=previewPathAdvancement(actor,path);
 if(!preview.allowed)return {...preview,allowed:false,mode,reason:preview.reason??"unavailable"};
 const option=preview.options.find(o=>o.value===mode);
 if(!option||preview.reservedMode&&preview.reservedMode!==mode)return {...preview,allowed:false,mode,reason:"invalid-advancement-choice"};
 const prev=path.flags?.["hk-rpg"]?.pathAdvancement??{};
 const history=Array.isArray(prev.history)?prev.history:[];
 if(history.length>30)return {...preview,allowed:false,mode,reason:"progression-history-full"};
 const newWaived=preview.waivedPoolRanks+(option.minorManual?1:0);
 const pending=nat(prev.pendingMinorAdvancements??0);
 if(pending===null)return {...preview,allowed:false,mode,reason:"invalid-pending-minor"};
 const pendingMystic=nat(prev.pendingMysticSecrets??0);
 if(pendingMystic===null)return {...preview,allowed:false,mode,reason:"invalid-pending-mystic"};
 const update={
  "system.rank":preview.nextRank,
  "flags.hk-rpg.pathAdvancement":{
   ...prev,waivedPoolRanks:newWaived,
   pendingMinorAdvancements:pending+(option.minorManual?1:0),
   pendingMysticSecrets:pendingMystic+(preview.pool==="soul"?1:0),
   history:[...history,{...(preview.milestone!==null?{milestone:preview.milestone}:{}),fromRank:preview.rank,toRank:preview.nextRank,
    mode,fromPoolMax:preview.poolMax,toPoolMax:Math.min(7,preview.poolMax+option.poolIncrease),
    minorManual:option.minorManual}]
  }
 };
 return {...preview,allowed:true,mode,option,update,
  cost:"Новая Веха подтверждается Мастером, без автоматических затрат ресурсов."};
}
