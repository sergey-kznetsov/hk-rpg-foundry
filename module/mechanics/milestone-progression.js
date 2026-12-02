/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 pp. 28, 45–47. Managed progression starts at a GM-confirmed baseline.
export const MILESTONE_PATH="flags.hk-rpg.milestoneProgression";
export const PROFICIENCY_PATH="flags.hk-rpg.proficiencies";
const nat=v=>Number.isSafeInteger(v)&&v>=0;
const txt=v=>typeof v==="string"?v.trim():"";
const norm=v=>txt(v).toLocaleLowerCase("ru-RU").replaceAll("ё","е");
const stats={pow:"Мощь",grace:"Грация",shell:"Панцирь",insight:"Проницательность"};
const fail=reason=>({ok:false,reason});
const flag=(actor,key)=>actor?.getFlag?.("hk-rpg",key)??actor?.flags?.["hk-rpg"]?.[key];
const validMinor=a=>a&&(["speed","carry","tech"].includes(a.kind)&&Object.keys(a).length===1||a.kind==="stat"&&Object.hasOwn(stats,a.stat)&&Object.keys(a).length===2);
const validProf=p=>p&&txt(p.name)&&[1,2,3].includes(p.rank)&&Array.isArray(p.skills)&&p.skills.length===4&&p.skills.every(txt)&&new Set(p.skills.map(norm)).size===4&&(!p.mastery||p.rank===3&&p.skills.some(s=>norm(s)===norm(p.mastery)));
export function readMilestone(actor){
 const value=flag(actor,"milestoneProgression");
 if(value==null)return {ok:true,managed:false};
 if(!nat(value.base)||!nat(value.last)||value.base>value.last||!Array.isArray(value.awards)||value.awards.length!==value.last-value.base)return fail("invalid-milestone-ledger");
 for(const [i,row] of value.awards.entries()){
  const n=value.base+i+1;
  if(row?.milestone!==n||!(n%2===1?validMinor(row.award):row.award?.kind==="proficiency"&&txt(row.award.name)&&[1,2,3].includes(row.award.rank)))return fail("invalid-milestone-award");
 }
 const pathClaims=value.pathClaims??[];
 if(!Array.isArray(pathClaims)||new Set(pathClaims.map(c=>c?.milestone)).size!==pathClaims.length||pathClaims.some(c=>!c||![2,4].includes(c.milestone)||!value.awards.some(r=>r.milestone===c.milestone)||!txt(c.pathId)||![1,2].includes(c.fromRank)||c.toRank!==c.fromRank+1||!["pool","minor-manual"].includes(c.mode)||typeof c.done!=="boolean"))return fail("invalid-path-claims");
 return {ok:true,managed:true,base:value.base,last:value.last,awards:value.awards,pathClaims};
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
const stateData=s=>({base:s.base,last:s.last,awards:s.awards,pathClaims:s.pathClaims});
export function planMilestonePathClaim(actor,path,mode){
 const s=milestonePathCredit(actor);
 if(actor?.isOwner!==true||actor.system?.kind!=="character"||!s.ok||!s.managed||s.credit===null||s.pending||!txt(path?.id)||path.type!=="path"||!Array.from(actor.items??[]).includes(path)||![1,2].includes(path.system?.rank)||!["pool","minor-manual"].includes(mode))return fail("invalid-path-claim");
 const claim={milestone:s.credit,pathId:path.id,fromRank:path.system.rank,toRank:path.system.rank+1,mode,done:false};
 return {ok:true,claim,updates:{[MILESTONE_PATH]:{...stateData(s),pathClaims:[...s.pathClaims,claim]}}};
}
export function planMilestonePathCompletion(actor,path){
 const s=milestonePathCredit(actor),c=s.pending;
 if(actor?.isOwner!==true||!s.ok||!s.managed||!c||!Array.from(actor.items??[]).includes(path)||path?.id!==c.pathId||path.system?.rank!==c.toRank)return fail("path-claim-not-confirmed");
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
 return options;
}
export function planMilestone(actor,number,choice){
 const s=readMilestone(actor);
 if(actor?.isOwner!==true||actor.system?.kind!=="character"||!s.ok||!s.managed||!nat(number)||number!==s.last+1)return fail("not-next-milestone");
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
