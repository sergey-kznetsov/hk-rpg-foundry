/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 pp.46, 122–123. One camp action per attempt, cumulative
// successes, no free grant on merely resting. GM-confirmed actual checks.
// Reuse the canonical milestone technique gate and fixed-ID grant pattern.
import {techniqueAllowed} from "./milestone-source-grants.js";
import {isStandaloneTechnique} from "./technique-kind.js";
import {canActIndependently} from "./damage-pools.js";
export const CAMP_PATH="flags.hk-rpg.campLearning";
const ns="hk-rpg",nat=v=>Number.isSafeInteger(v)&&v>=0;
const txt=v=>typeof v==="string"&&v.trim().length>0;
const norm=v=>txt(v)?v.trim().toLocaleLowerCase("ru-RU").replaceAll("ё","е"):"";
const validId=v=>typeof v==="string"&&/^[A-Za-z0-9]{16}$/.test(v);
const cid=i=>i?.flags?.[ns]?.contentId;
const flag=(a,k)=>a?.getFlag?.(ns,k)??a?.flags?.[ns]?.[k];
const owned=a=>a?.isOwner===true&&a.system?.kind==="character";
const fail=reason=>({ok:false,reason});
const sameSource=(a,b)=>a?.contentId===b?.contentId||a?.type===b?.type&&norm(a?.name)===norm(b?.name);
const sourceIdentity=i=>({type:i.type,contentId:cid(i),name:i.name});
const identity=x=>x&&["art","spell"].includes(x.type)&&typeof x.contentId==="string"&&new RegExp("^"+x.type+"-[0-9]{4,}$").test(x.contentId)&&txt(x.name);
const kinds=["practice","research","training"];
const manualKinds=["care","repair","craft","other","teaching"];
const validStep=s=>s&&(
 s.kind==="manual"&&manualKinds.includes(s.action)&&txt(s.note)||
 kinds.includes(s.kind)&&identity(s)&&nat(s.threshold)&&s.threshold>=(s.kind==="training"?1:3)&&nat(s.student)&&nat(s.teacher)&&
 Number.isSafeInteger(s.student+s.teacher)&&txt(s.note)&&
 (s.kind==="training"?txt(s.mentor):s.teacher===0&&s.mentor===null)&&
 (s.kind==="practice"?s.type==="art"&&s.threshold===3:s.kind==="research"?s.type==="spell":true)
);
const validGrant=g=>identity(g)&&validId(g.itemId)&&validId(g.restId);
const blank=()=>({version:1,rests:[],learned:[],pending:null});
export function readCamp(a){
 const raw=flag(a,"campLearning");
 const s=raw==null?blank():raw;
 if(s?.version!==1||!Array.isArray(s.rests)||!Array.isArray(s.learned)||!Object.hasOwn(s,"pending")||
 s.rests.some((r,index)=>index<s.rests.length-1&&!r?.closed||!validId(r?.id)||typeof r.long!=="boolean"||typeof r.dead!=="boolean"||typeof r.closed!=="boolean"||!nat(r.sleep)||r.sleep>(r.long?2:1)||!Array.isArray(r.actions)||r.actions.length+r.sleep>(r.long?2:1)||r.dead&&r.actions.length||r.actions.some(x=>!validStep(x)))||
 new Set(s.rests.map(r=>r.id)).size!==s.rests.length||s.learned.some(g=>!validGrant(g))||
 new Set(s.learned.map(g=>g.contentId)).size!==s.learned.length||new Set(s.learned.map(g=>g.itemId)).size!==s.learned.length||
 s.pending!==null&&!validGrant(s.pending))return fail("invalid-camp-ledger");
 const projects=new Map();
 for(const r of s.rests){
  for(const x of r.actions.filter(x=>x.kind!=="manual")){
   const p=projects.get(x.contentId);
   if(p&&(p.threshold!==x.threshold||!sameSource(p,x)||p.name!==x.name||p.type!==x.type||p.successes>=p.threshold))return fail("invalid-camp-project-history");
   const successes=(p?.successes??0)+x.student+x.teacher;
   if(!nat(successes))return fail("invalid-camp-success-total");
   projects.set(x.contentId,{type:x.type,contentId:x.contentId,name:x.name,threshold:x.threshold,successes,lastRest:r.id});
  }
 }
 const grants=[...s.learned,...(s.pending?[s.pending]:[])];
 if(new Set(grants.map(g=>g.contentId)).size!==grants.length||new Set(grants.map(g=>g.itemId)).size!==grants.length||
 grants.some(g=>{const p=projects.get(g.contentId);return !p||p.successes<p.threshold||p.lastRest!==g.restId||p.type!==g.type||p.name!==g.name;})||
 [...projects.values()].some(p=>p.successes>=p.threshold&&!grants.some(g=>g.contentId===p.contentId)))return fail("invalid-camp-grant-history");
 const rest=s.rests.at(-1)??null;
 if(s.pending&&(s.pending.restId!==rest?.id||rest.closed))return fail("pending-grant-not-current");
 return {ok:true,managed:raw!=null,ledger:structuredClone(s),rest,remaining:rest&&!rest.dead&&!rest.closed?(rest.long?2:1)-rest.sleep-rest.actions.length:0,projects:[...projects.values()],pending:s.pending};
}
const update=s=>({ok:true,updates:{[CAMP_PATH]:s}});
export function planCampRest(a,{long,sleepActions,dead=false,id,confirmed=false,discardRemaining=false}={}){
 const p=readCamp(a);
 if(!owned(a)||!p.ok||!confirmed||typeof long!=="boolean"||typeof dead!=="boolean"||!nat(sleepActions)||sleepActions>(long?2:1)||!validId(id)||p.ledger.rests.some(r=>r.id===id))return fail("invalid-camp-rest");
 if(p.pending)return fail("finish-pending-camp-grant");
 if(p.remaining&&!discardRemaining)return fail("previous-camp-actions-remain");
 return update({...p.ledger,rests:[...p.ledger.rests.map(r=>({...r,closed:true})),{id,long,sleep:sleepActions,dead,closed:dead,actions:[]}]});
}
export function planCloseCamp(a,restId){
 const p=readCamp(a);
 if(!owned(a)||!p.ok||!p.rest||p.rest.closed||p.rest.id!==restId||p.pending)return fail("camp-close-unavailable");
 return update({...p.ledger,rests:p.ledger.rests.map(r=>r.id===restId?{...r,closed:true}:r)});
}
const validCamp=(a,p,restId)=>owned(a)&&canActIndependently(a)&&p.ok&&!p.pending&&p.rest?.id===restId&&p.remaining>0;
const append=(p,step)=>({...p.ledger,rests:p.ledger.rests.map(r=>r.id===p.rest.id?{...r,actions:[...r.actions,step]}:r)});
export function planManualCampAction(a,restId,action,note){
 const p=readCamp(a),step={kind:"manual",action,note:txt(note)?note.trim():""};
 if(!validCamp(a,p,restId)||!validStep(step))return fail("camp-action-unavailable");
 return update(append(p,step));
}
function known(a,i,p){
 const identity=sourceIdentity(i);
 const milestones=flag(a,"milestoneProgression");
 const history=Array.isArray(milestones?.awards)?milestones.awards.map(r=>r.award).filter(x=>x?.kind==="technique"):[];
 const otherPending=milestones?.pendingTechnique?.award;
 const paths=Array.from(a.items??[]).filter(i=>i.type==="path");
 const secrets=paths.flatMap(i=>Array.isArray(i.flags?.[ns]?.pathAdvancement?.secretAwards)?i.flags[ns].pathAdvancement.secretAwards:[]);
 return Array.from(a.items??[]).some(j=>sameSource(sourceIdentity(j),identity))||
 p.ledger.learned.some(x=>sameSource(x,identity))||history.some(x=>sameSource(x,identity))||
 (otherPending&&sameSource(otherPending,identity))||secrets.some(x=>x.contentId===identity.contentId);
}
export function previewCampLearning(a,catalog=[]){
 const p=readCamp(a);
 if(!p.ok||!validCamp(a,p,p.rest?.id))return {ok:false,reason:p.reason??"no-camp-action",options:[]};
 const options=Array.from(catalog).filter(i=>techniqueAllowed(a,i)&&!known(a,i,p)).map(i=>{
  const project=p.projects.find(x=>x.contentId===cid(i));
  return {...sourceIdentity(i),threshold:project?.threshold??null,successes:project?.successes??0,minimumRank:i.system.rank,label:i.name+" — "+(i.type==="art"?"Искусство":"Тайна "+i.system.mystery)};
 }).filter((o,n,all)=>all.findIndex(x=>x.contentId===o.contentId)===n);
 return {ok:options.length>0,reason:options.length?null:"no-new-techniques",restId:p.rest.id,remaining:p.remaining,options};
}
export function planCampAttempt(a,restId,choice,catalog,id){
 const p=readCamp(a),v=previewCampLearning(a,catalog),o=v.options.find(x=>x.contentId===choice?.contentId);
 if(!v.ok||restId!==v.restId||!o||!validCamp(a,p,restId))return fail("camp-learning-unavailable");
 const step={kind:choice.kind,type:o.type,contentId:o.contentId,name:o.name,threshold:choice.threshold,student:choice.student,teacher:choice.teacher??0,mentor:choice.mentor??null,note:txt(choice.note)?choice.note.trim():""};
 // External mentor is adjudicated, never fabricated as an automated teacher.
 if(!validStep(step)||step.kind==="training"&&choice.mentorConfirmed!==true||
 o.threshold!==null&&o.threshold!==step.threshold)return fail("invalid-training-attempt");
 const total=o.successes+step.student+step.teacher;
 if(!nat(total))return fail("invalid-success-total");
 const s=append(p,step);
 if(total>=step.threshold){
  if(!validId(id)||Array.from(a.items??[]).some(i=>i.id===id)||s.learned.some(g=>g.itemId===id))return fail("invalid-grant-id");
  s.pending={type:o.type,contentId:o.contentId,name:o.name,itemId:id,restId};
 }
 return {...update(s),total,threshold:step.threshold,pending:s.pending};
}
export function planCampGrant(a,catalog=[]){
 const p=readCamp(a);
 if(!owned(a)||!p.ok||!p.pending)return fail("no-reserved-camp-technique");
 const g=p.pending,items=Array.from(a.items??[]);
 const mark=i=>i?.flags?.[ns]?.campTechniqueAward;
 const stamped=items.filter(i=>i.id===g.itemId||mark(i)?.contentId===g.contentId);
 if(stamped.length){
  const i=stamped[0],m=mark(i);
  if(stamped.length!==1||i.id!==g.itemId||i.type!==g.type||i.name!==g.name||cid(i)!==g.contentId||
    i.flags?.[ns]?.sourceSynced!==true||i.flags[ns].sourceKey!==g.type+":The Unofficial Hollow Knight RPG RUS v1.8 — core rules seed:"+g.name||
    !isStandaloneTechnique(i)||i.system?.prepared!==false||m?.restId!==g.restId||m.contentId!==g.contentId||
    items.some(j=>j!==i&&sameSource(sourceIdentity(j),g)))return fail("reserved-camp-technique-conflict");
  return {...update({...p.ledger,learned:[...p.ledger.learned,g],pending:null}),stage:"complete",name:g.name};
 }
 const sources=Array.from(catalog).filter(i=>techniqueAllowed(a,i)&&i.type===g.type&&cid(i)===g.contentId&&i.name===g.name);
 if(sources.length!==1||known(a,sources[0],p))return fail("reserved-camp-source-or-duplicate");
 const i=sources[0],copy={_id:g.itemId,name:i.name,type:i.type,img:i.img||"icons/svg/item-bag.svg",system:structuredClone(i.system),flags:structuredClone(i.flags)};
 copy.system.prepared=false;copy.flags[ns].campTechniqueAward={restId:g.restId,contentId:g.contentId};
 return {ok:true,stage:"create",copy,name:g.name};
}
