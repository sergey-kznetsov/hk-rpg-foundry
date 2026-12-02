/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 pp. 28, 45–47. Managed progression starts at a GM-confirmed baseline.
import {validSpecialMinorAward,specialMinorOptions} from "./special-minor-advancements.js";
export const MILESTONE_PATH="flags.hk-rpg.milestoneProgression";
export const PROFICIENCY_PATH="flags.hk-rpg.proficiencies";
const nat=v=>Number.isSafeInteger(v)&&v>=0;
const txt=v=>typeof v==="string"?v.trim():"";
const norm=v=>txt(v).toLocaleLowerCase("ru-RU").replaceAll("ё","е");
const stats={pow:"Мощь",grace:"Грация",shell:"Панцирь",insight:"Проницательность"};
const fail=reason=>({ok:false,reason});
const flag=(actor,key)=>actor?.getFlag?.("hk-rpg",key)??actor?.flags?.["hk-rpg"]?.[key];
const validMinor=a=>a&&(["speed","carry","tech"].includes(a.kind)&&Object.keys(a).length===1||a.kind==="stat"&&Object.hasOwn(stats,a.stat)&&Object.keys(a).length===2||validSpecialMinorAward(a));
const validProf=p=>p&&txt(p.name)&&[1,2,3].includes(p.rank)&&Array.isArray(p.skills)&&p.skills.length===4&&p.skills.every(txt)&&new Set(p.skills.map(norm)).size===4&&(!p.mastery||p.rank===3&&p.skills.some(s=>norm(s)===norm(p.mastery)));
const itemId=v=>typeof v==="string"&&/^[A-Za-z0-9]{16}$/.test(v);
const validSource=(id,type)=>typeof id==="string"&&new RegExp("^"+type+"-[0-9]{4,}$").test(id);
const validTechnique=a=>a?.kind==="technique"&&["art","spell"].includes(a.type)&&validSource(a.contentId,a.type)&&txt(a.name)&&txt(a.proficiency)&&itemId(a.itemId)&&Object.keys(a).every(k=>["kind","type","contentId","name","proficiency","itemId"].includes(k));
const validPathClaim=c=>c&&[2,4].includes(c.milestone)&&txt(c.pathId)&&[0,1,2].includes(c.fromRank)&&c.toRank===c.fromRank+1&&["pool","minor-manual"].includes(c.mode)&&typeof c.done==="boolean"&&(c.fromRank!==0||itemId(c.pathId)&&validSource(c.sourceId,"path")&&txt(c.name)&&["martial","mystic"].includes(c.category));
export function readMilestone(actor){
 const value=flag(actor,"milestoneProgression");
 if(value==null)return {ok:true,managed:false};
 if(!nat(value.base)||!nat(value.last)||value.base>value.last||!Array.isArray(value.awards)||value.awards.length!==value.last-value.base)return fail("invalid-milestone-ledger");
 for(const [i,row] of value.awards.entries()){
  const n=value.base+i+1;
  if(row?.milestone!==n||!(n%2===1?validMinor(row.award):(row.award?.kind==="proficiency"&&txt(row.award.name)&&[1,2,3].includes(row.award.rank)||validTechnique(row.award))))return fail("invalid-milestone-award");
 }
 const pathClaims=value.pathClaims??[];
 if(!Array.isArray(pathClaims)||new Set(pathClaims.map(c=>c?.milestone)).size!==pathClaims.length||pathClaims.some(c=>!validPathClaim(c)||!value.awards.some(r=>r.milestone===c.milestone)))return fail("invalid-path-claims");
 const techniques=value.awards.filter(r=>r.award.kind==="technique").map(r=>r.award);
 const newPaths=pathClaims.filter(c=>c.fromRank===0);
 const uniqueBy=(rows,key)=>new Set(rows.map(r=>r[key])).size===rows.length;
 if(!uniqueBy(techniques,"contentId")||!uniqueBy(techniques,"itemId")||!uniqueBy(newPaths,"sourceId")||!uniqueBy(newPaths,"pathId")||pathClaims.filter(c=>!c.done).length>1)return fail("duplicate-grant-history");
 const pendingTechnique=value.pendingTechnique??null;
 if(pendingTechnique!==null&&(!pendingTechnique||pendingTechnique.milestone!==value.last+1||pendingTechnique.milestone%2!==0||!validTechnique(pendingTechnique.award)||techniques.some(a=>a.contentId===pendingTechnique.award.contentId||a.itemId===pendingTechnique.award.itemId)||value.awards.some(r=>[2,4].includes(r.milestone)&&!pathClaims.some(c=>c.milestone===r.milestone&&c.done))))return fail("invalid-pending-technique");
 return {ok:true,managed:true,base:value.base,last:value.last,awards:value.awards,pathClaims,pendingTechnique};
}
export function milestoneBaseline(actor,base){
 const s=readMilestone(actor);
 if(actor?.isOwner!==true||actor.system?.kind!=="character"||!s.ok||s.managed||!nat(base))return fail("invalid-baseline");
 return {ok:true,updates:{[MILESTONE_PATH]:{base,last:base,awards:[],pathClaims:[]}}};
}
export function milestonePathCredit(actor){
 const s=readMilestone(actor);
 if(!s.ok||!s.managed)return s;
 const pending=s.pathClaims.find(c=>!c.done)??null;
 const used=new Set(s.pathClaims.map(c=>c.milestone));
 return {...s,pending,credit:pending?.milestone??s.awards.find(row=>[2,4].includes(row.milestone)&&!used.has(row.milestone))?.milestone??null};
}
export const isUnconfirmedNewPath=(actor,path)=>{const s=milestonePathCredit(actor);return s.ok&&s.managed&&s.pending?.fromRank===0&&s.pending.pathId===path?.id;};
export const milestoneStateData=s=>({base:s.base,last:s.last,awards:s.awards,pathClaims:s.pathClaims,pendingTechnique:s.pendingTechnique??null});
const stateData=milestoneStateData;
export function planMilestonePathClaim(actor,path,mode){
 const s=milestonePathCredit(actor);
 if(actor?.isOwner!==true||actor.system?.kind!=="character"||!s.ok||!s.managed||s.credit===null||s.pending||s.pendingTechnique||!txt(path?.id)||path.type!=="path"||!Array.from(actor.items??[]).includes(path)||![1,2].includes(path.system?.rank)||!["pool","minor-manual"].includes(mode))return fail("invalid-path-claim");
 const claim={milestone:s.credit,pathId:path.id,fromRank:path.system.rank,toRank:path.system.rank+1,mode,done:false};
 return {ok:true,claim,updates:{[MILESTONE_PATH]:{...stateData(s),pathClaims:[...s.pathClaims,claim]}}};
}
export function planMilestonePathCompletion(actor,path){
 const s=milestonePathCredit(actor),c=s.pending;
 if(actor?.isOwner!==true||actor.system?.kind!=="character"||!s.ok||!s.managed||!c||!Array.from(actor.items??[]).includes(path)||path?.id!==c.pathId||path.type!=="path"||path.system?.rank!==c.toRank)return fail("path-claim-not-confirmed");
 if(c.fromRank===0){
  const f=path.flags?.["hk-rpg"]??{},stamp=f.milestonePathAward,record=f.pathAdvancement,minor=c.mode==="minor-manual";
  if(f.contentId!==c.sourceId||f.sourceKey!=="path:The Unofficial Hollow Knight RPG RUS v1.8 — core rules seed:"+c.name||path.name!==c.name||path.system?.category!==c.category||
   stamp?.milestone!==c.milestone||stamp?.sourceId!==c.sourceId||f.sourceSynced!==true||
   record?.waivedPoolRanks!==(minor?1:0)||record?.pendingMinorAdvancements!==(minor?1:0)||record?.pendingMysticSecrets!==(c.category==="mystic"?1:0)||
   (record.minorAwards??[]).length!==0||(record.secretAwards??[]).length!==0)return fail("new-path-identity-not-confirmed");
 }
 const history=path.flags?.["hk-rpg"]?.pathAdvancement?.history;
 if(!Array.isArray(history)||!history.some(h=>h.milestone===c.milestone&&h.fromRank===c.fromRank&&h.toRank===c.toRank&&h.mode===c.mode))return fail("path-history-not-confirmed");
 return {ok:true,updates:{[MILESTONE_PATH]:{...stateData(s),pathClaims:s.pathClaims.map(x=>x.milestone===c.milestone?{...x,done:true}:x)}}};
}
export function milestoneMinorOptions(actor){
 const e=actor?.system?.effective;
 if(!e?.stats||!e.meta)return [];
 const options=[];
 for(const [stat,label] of Object.entries(stats)){
  const v=e.stats[stat];const total=v?.value+v?.half/2;
  // Temporary starvation/condition penalties cannot conceal a permanent cap.
  const temporary=e.effects?.some(x=>x.key?.startsWith("stats."+stat+".")&&["condition","hunger"].includes(x.sourceType));
  if(!temporary&&Number.isFinite(total)&&[0,1].includes(v?.half)&&total>=0&&total<7)options.push({key:"stat:"+stat,label:"+0,5 "+label,award:{kind:"stat",stat}});
 }
 if(!e.effects?.some(x=>x.key==="meta.speed"&&x.sourceType==="condition")&&Number.isFinite(e.meta.speed)&&Number.isFinite(actor.system.meta?.speed)&&Math.max(e.meta.speed,actor.system.meta.speed)<7&&e.meta.speed>=0)options.push({key:"speed",label:"+1 Скорость",award:{kind:"speed"}});
 options.push({key:"carry",label:"+1 Нагрузка",award:{kind:"carry"}},{key:"tech",label:"+1 Ячейка Техники",award:{kind:"tech"}});
 options.push(...specialMinorOptions(actor));
 return options;
}
export function planMilestone(actor,number,choice){
 const s=readMilestone(actor);
 if(actor?.isOwner!==true||actor.system?.kind!=="character"||!s.ok||!s.managed||!nat(number)||number!==s.last+1)return fail("not-next-milestone");
 if(s.pendingTechnique)return fail("resolve-pending-technique-first");
 if(milestonePathCredit(actor).credit!==null)return fail("resolve-pending-path-first");
 const updates={};let award;
 if(number%2===1){
  const option=milestoneMinorOptions(actor).find(o=>o.key===choice?.key);
  if(!option)return fail("invalid-minor-choice");
  award=option.award;
 }else{
  const existing=flag(actor,"proficiencies")??[];
  if(!Array.isArray(existing)||!existing.every(validProf)||new Set(existing.map(p=>norm(p.name))).size!==existing.length)return fail("invalid-proficiencies");
  const rows=structuredClone(existing);
  if(choice?.kind==="rank"){
   const p=rows.find(p=>norm(p.name)===norm(choice.name));
   if(!p||p.rank>=3)return fail("invalid-proficiency-rank");
   p.rank++;
   if(p.rank===3){
    const mastery=p.skills.find(skill=>norm(skill)===norm(choice.mastery));
    if(!mastery)return fail("mastery-required");
    p.mastery=mastery;
   }
   award={kind:"proficiency",name:p.name,rank:p.rank};
  }else if(choice?.kind==="new"){
   const p={name:txt(choice.name),rank:1,skills:Array.isArray(choice.skills)?choice.skills.map(txt):[]};
   if(!validProf(p)||rows.some(row=>norm(row.name)===norm(p.name)))return fail("invalid-new-proficiency");
   rows.push(p);award={kind:"proficiency",name:p.name,rank:1};
  }else return fail("invalid-proficiency-choice");
  updates[PROFICIENCY_PATH]=rows;
 }
 updates[MILESTONE_PATH]={...stateData(s),last:number,awards:[...s.awards,{milestone:number,award}]};
 return {ok:true,award,updates};
}
export function milestoneEffects(actor){
 if(actor?.system?.kind!=="character")return [];
 const s=readMilestone(actor);if(!s.ok||!s.managed)return [];
 return s.awards.flatMap(({award:a})=>a.kind==="stat"?[{key:"stats."+a.stat+".half",mode:"add",value:1,label:"Веха: +0,5 "+stats[a.stat]}]:a.kind==="speed"?[{key:"meta.speed",mode:"add",value:1,label:"Веха: +1 Скорость"}]:[]);
}
export function milestoneDerived(actor){
 const s=readMilestone(actor);const a=actor?.system?.kind==="character"&&s.ok&&s.managed?s.awards:[];
 return {carry:a.filter(r=>r.award.kind==="carry").length,techSlots:a.filter(r=>r.award.kind==="tech").length};
}
