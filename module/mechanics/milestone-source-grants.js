/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 pp. 28, 46–48. Source-backed choice + durable receipt.
// D&D donor item-grant/item-choice use source identity per advancement;
// KEEP HK's own staged Actor/Item writes, with a preallocated embedded ID.
import {MILESTONE_PATH,milestonePathCredit,milestoneStateData,planMilestonePathCompletion} from "./milestone-progression.js";
import {isStandaloneTechnique,campTechniqueClaimed} from "./technique-kind.js";
import {isBookMysticPath,isBookMysticSecret} from "./mystic-secret-awards.js";
const namespace="hk-rpg",book="The Unofficial Hollow Knight RPG RUS v1.8 — core rules seed";
const txt=v=>typeof v==="string"?v.trim():"";
const norm=v=>txt(v).toLocaleLowerCase("ru-RU").replaceAll("ё","е");
const itemId=v=>typeof v==="string"&&/^[A-Za-z0-9]{16}$/.test(v);
const sourceId=i=>i?.flags?.[namespace]?.contentId;
const items=a=>Array.from(a?.items??[]);
const owner=a=>a?.isOwner===true&&a.system?.kind==="character";
const fail=reason=>({ok:false,reason});
const ledger=(s,patch)=>({ok:true,updates:{[MILESTONE_PATH]:{...milestoneStateData(s),...patch}}});
const expectedKey=i=>i.type+":"+book+":"+i.name;
function canonical(i,type){
 const id=sourceId(i),f=i?.flags?.[namespace];
 return i?.type===type&&typeof id==="string"&&new RegExp("^"+type+"-[0-9]{4,}$").test(id)&&i.id==="source-"+id&&
  f?.sourceSynced===true&&f.sourceKey===expectedKey(i)&&txt(i.system?.description)&&txt(i.system?.sourceLocator)&&
  ["PARTIAL","DATA_READY","VERIFIED","DONE"].includes(f.contentState);
}
const known=(a,source)=>items(a).some(i=>i.type===source.type&&(sourceId(i)===sourceId(source)||norm(i.name)===norm(source.name)))||(isStandaloneTechnique(source)&&campTechniqueClaimed(a,source));
function profRows(a){
 const rows=a.getFlag?.(namespace,"proficiencies")??a.flags?.[namespace]?.proficiencies??[];
 if(!Array.isArray(rows)||rows.some(p=>!txt(p?.name)||![1,2,3].includes(p.rank)||!Array.isArray(p.skills)||p.skills.length!==4||!p.skills.every(txt)||new Set(p.skills.map(norm)).size!==4)||new Set(rows.map(p=>norm(p.name))).size!==rows.length)return [];
 return rows.filter(p=>p.rank===1);
}
export function techniqueAllowed(a,i){
 if(!isStandaloneTechnique(i)||!["art","spell"].includes(i.type)||!canonical(i,i.type)||![1,2,3].includes(i.system.rank))return false;
 if(i.type==="art")return i.system.manualResolution===true;
 return isBookMysticSecret(i)&&items(a).some(p=>isBookMysticPath(p)&&p.name===i.system.mystery);
}
const techniqueHistory=s=>s.awards.filter(row=>row.award.kind==="technique").map(row=>row.award);
const nextEven=s=>s.ok&&s.managed&&(s.last+1)%2===0&&s.credit===null&&!s.pendingTechnique;
export function previewMilestoneTechniques(a,catalog=[]){
 const s=milestonePathCredit(a);
 if(!owner(a)||!nextEven(s))return {ok:false,reason:"no-eligible-even-milestone",proficiencies:[],options:[]};
 const proficiencies=profRows(a).map(p=>p.name);
 const prior=techniqueHistory(s);
 const options=Array.from(catalog).filter(i=>techniqueAllowed(a,i)&&!known(a,i)&&!prior.some(p=>p.contentId===sourceId(i)||p.type===i.type&&norm(p.name)===norm(i.name)))
  .map(i=>({contentId:sourceId(i),name:i.name,type:i.type,label:i.name+" — "+(i.type==="art"?i.system.path:i.system.mystery+", Сложность "+i.system.cost.soul),minimumRank:i.system.rank}))
  .filter((i,n,all)=>all.findIndex(j=>j.contentId===i.contentId)===n);
 return {ok:proficiencies.length>0&&options.length>0,reason:!proficiencies.length?"no-rank-one-proficiency":!options.length?"no-new-techniques":null,number:s.last+1,proficiencies,options};
}
export function planTechniqueReservation(a,number,choice,catalog,id){
 const s=milestonePathCredit(a),p=previewMilestoneTechniques(a,catalog);
 const prof=p.proficiencies.find(n=>norm(n)===norm(choice?.proficiency)),option=p.options.find(o=>o.contentId===choice?.contentId);
 if(!p.ok||number!==p.number||!prof||!option||!itemId(id)||items(a).some(i=>i.id===id)||s.pathClaims.some(c=>c.pathId===id)||techniqueHistory(s).some(c=>c.itemId===id))return fail("invalid-technique-reservation");
 const award={kind:"technique",type:option.type,contentId:option.contentId,name:option.name,proficiency:prof,itemId:id};
 return {...ledger(s,{pendingTechnique:{milestone:number,award}}),award};
}
const sameSource=(i,type,id,name)=>i?.type===type&&sourceId(i)===id&&i.name===name&&i.flags?.[namespace]?.sourceKey===expectedKey(i);
function stampedTechnique(i,p,actor){
 const a=p.award,mark=i?.flags?.[namespace]?.milestoneTechniqueAward;
 return i?.id===a.itemId&&sameSource(i,a.type,a.contentId,a.name)&&i.flags?.[namespace]?.sourceSynced===true&&isStandaloneTechnique(i)&&i.system?.prepared===false&&
  (i.type==="art"?i.system?.manualResolution===true&&txt(i.system?.sourceLocator):isBookMysticSecret(i)&&items(actor).some(path=>isBookMysticPath(path)&&path.name===i.system.mystery))&&
  mark?.milestone===p.milestone&&mark?.contentId===a.contentId&&mark?.proficiency===a.proficiency;
}
function copySource(i,id,flag,stamp){
 // Canonical source loader returns plain objects, not arbitrary Item docs.
 const data={_id:id,name:i.name,type:i.type,img:i.img||"icons/svg/item-bag.svg",system:structuredClone(i.system),flags:structuredClone(i.flags)};
 data.flags[namespace][flag]=stamp;
 return data;
}
export function planTechniqueRecovery(a,catalog=[]){
 const s=milestonePathCredit(a),p=s.pendingTechnique;
 if(!owner(a)||!s.ok||!s.managed||!p||s.credit!==null)return fail("no-reserved-technique");
 const award=p.award,marked=items(a).filter(i=>i.id===award.itemId||i.flags?.[namespace]?.milestoneTechniqueAward?.milestone===p.milestone);
 if(marked.length){
  if(marked.length!==1||!stampedTechnique(marked[0],p,a)||campTechniqueClaimed(a,marked[0])||items(a).some(i=>i!==marked[0]&&i.type===award.type&&(sourceId(i)===award.contentId||norm(i.name)===norm(award.name))))return fail("reserved-technique-conflict");
  // If the original choice was changed while a grant was in flight, stop.
  if(!profRows(a).some(x=>norm(x.name)===norm(award.proficiency)))return fail("proficiency-changed");
  return {ok:true,stage:"complete",award,item:marked[0],...ledger(s,{last:p.milestone,awards:[...s.awards,p],pendingTechnique:null})};
 }
 if(!profRows(a).some(x=>norm(x.name)===norm(award.proficiency)))return fail("proficiency-changed");
 const candidates=Array.from(catalog).filter(i=>techniqueAllowed(a,i)&&sameSource(i,award.type,award.contentId,award.name));
 if(candidates.length!==1||known(a,candidates[0]))return fail("reserved-technique-source-or-duplicate");
 const copy=copySource(candidates[0],award.itemId,"milestoneTechniqueAward",{milestone:p.milestone,contentId:award.contentId,proficiency:award.proficiency});
 copy.system.prepared=false;
 return {ok:true,stage:"create",award,copy};
}
function pathAllowed(i){
 return canonical(i,"path")&&i.system.rank===1&&["martial","mystic"].includes(i.system.category)&&
  (i.system.category!=="mystic"||isBookMysticPath(i));
}
const poolFor=category=>category==="martial"?"stam":"soul";
const poolMax=(a,category)=>a.system?.effective?.pools?.[poolFor(category)]?.max;
const poolChoices=(a,i)=>{
 const max=poolMax(a,i.system.category);
 if(!Number.isFinite(max)||max<0)return [];
 return [...(max<=6?[{value:"pool",label:"+1 максимум "+(i.system.category==="martial"?"Выносливости":"Души")}]:[]),{value:"minor-manual",label:"Малое Продвижение вместо запаса"}];
};
const newPathHistory=s=>s.pathClaims.filter(c=>c.fromRank===0);
export function previewNewPaths(a,catalog=[]){
 const s=milestonePathCredit(a);
 if(!owner(a)||!s.ok||!s.managed||s.credit===null||s.pending||s.pendingTechnique)return {ok:false,reason:"no-path-credit",options:[]};
 const options=Array.from(catalog).filter(i=>pathAllowed(i)&&!known(a,i)&&!newPathHistory(s).some(c=>c.sourceId===sourceId(i)||norm(c.name)===norm(i.name)))
  .map(i=>({sourceId:sourceId(i),name:i.name,category:i.system.category,options:poolChoices(a,i)})).filter(o=>o.options.length);
 return {ok:options.length>0,reason:options.length?null:"no-new-path-options",milestone:s.credit,options};
}
export function planNewPathReservation(a,source,mode,catalog,id){
 const s=milestonePathCredit(a),p=previewNewPaths(a,catalog),option=p.options.find(i=>i.sourceId===source);
 if(!p.ok||!option||!option.options.some(o=>o.value===mode)||!itemId(id)||items(a).some(i=>i.id===id)||s.pathClaims.some(c=>c.pathId===id)||techniqueHistory(s).some(c=>c.itemId===id))return fail("invalid-new-path-reservation");
 const claim={milestone:s.credit,pathId:id,fromRank:0,toRank:1,mode,done:false,sourceId:option.sourceId,name:option.name,category:option.category};
 return {...ledger(s,{pathClaims:[...s.pathClaims,claim]}),claim};
}
export function planNewPathRecovery(a,catalog=[]){
 const s=milestonePathCredit(a),c=s.pending;
 if(!owner(a)||!s.ok||!s.managed||!c||c.fromRank!==0||s.pendingTechnique)return fail("no-reserved-new-path");
 const marked=items(a).filter(i=>i.id===c.pathId||i.flags?.[namespace]?.milestonePathAward?.milestone===c.milestone);
 if(marked.length){
  const i=marked[0];
  if(marked.length!==1||i.id!==c.pathId||!sameSource(i,"path",c.sourceId,c.name)||items(a).some(j=>j!==i&&j.type==="path"&&(sourceId(j)===c.sourceId||norm(j.name)===norm(c.name))))return fail("reserved-new-path-conflict");
  const plan=planMilestonePathCompletion(a,i);
  return plan.ok?{...plan,stage:"complete",item:i,claim:c}:plan;
 }
 const source=Array.from(catalog).filter(i=>pathAllowed(i)&&sameSource(i,"path",c.sourceId,c.name)&&i.system.category===c.category);
 if(source.length!==1||known(a,source[0])||!poolChoices(a,source[0]).some(o=>o.value===c.mode))return fail("reserved-new-path-source-or-pool-changed");
 const copy=copySource(source[0],c.pathId,"milestonePathAward",{milestone:c.milestone,sourceId:c.sourceId});
 const pool=poolMax(a,c.category),minor=c.mode==="minor-manual";
 copy.system.rank=1;
 copy.flags[namespace].pathAdvancement={waivedPoolRanks:minor?1:0,pendingMinorAdvancements:minor?1:0,pendingMysticSecrets:c.category==="mystic"?1:0,history:[{milestone:c.milestone,fromRank:0,toRank:1,mode:c.mode,fromPoolMax:pool,toPoolMax:pool+(minor?0:1),minorManual:minor}]};
 return {ok:true,stage:"create",claim:c,copy};
}
