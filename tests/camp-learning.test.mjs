import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {CAMP_PATH,readCamp,planCampRest,planCloseCamp,planManualCampAction,previewCampLearning,planCampAttempt,planCampGrant} from "../module/mechanics/camp-learning.js";
import {previewMilestoneTechniques} from "../module/mechanics/milestone-source-grants.js";
import {previewMysticSecretAward} from "../module/mechanics/mystic-secret-awards.js";
import {campTechniqueClaimed,preparedTechniques} from "../module/mechanics/technique-kind.js";
const ns="hk-rpg",raw=p=>JSON.parse(readFileSync(new URL("../data/"+p+".json",import.meta.url),"utf8")),book=raw("rules-core"),registry=raw("content-registry");
const catalog=["art","spell","path"].flatMap(type=>book.items[type].flatMap(i=>{
 const record=registry.records.find(r=>r.type===type&&r.legacyKey===type+":"+book.source+":"+i.name);
 if(!record)return [];
 return [{...structuredClone(i),type,id:"source-"+record.id,flags:{[ns]:{sourceSynced:true,sourceKey:record.legacyKey,contentId:record.id,contentState:record.state}}}];
}));
const source=(name,type="art")=>catalog.find(i=>i.type===type&&i.name===name);
const cid=i=>i.flags[ns].contentId;
const ids=Array.from({length:20},(_,i)=>"rest"+String(i).padStart(12,"0"));
const grantId="newArt0000000001",grantId2="newArt0000000002";
function fixture(){
 const a={uuid:"Actor.camp",isOwner:true,items:[],flags:{[ns]:{}},system:{kind:"character",derived:{techSlots:1},pools:{heart:{value:5,max:7},stam:{value:4,max:4},soul:{value:3,max:3}},combat:{statuses:{}}},getFlag(n,k){return this.flags[n]?.[k];}};
 const save=p=>{assert(p.ok,p.reason);a.flags[ns].campLearning=structuredClone(p.updates[CAMP_PATH]);return p;};
 const rest=(n,opts={})=>save(planCampRest(a,{long:false,sleepActions:0,id:ids[n],confirmed:true,...opts}));
 const choice=(name="Передышка",student=1,extra={})=>({kind:"practice",contentId:cid(source(name)),threshold:3,student,note:"Проверка подходящего навыка; подтверждено Мастером",...extra});
 const attempt=(n,ch,id=grantId)=>save(planCampAttempt(a,ids[n],ch,catalog,id));
 const add=(i,id)=>{const copy={...structuredClone(i),id:id??i.id,parent:a,isOwner:true};a.items.push(copy);return copy;};
 const create=p=>{assert.equal(p.stage,"create");const copy=structuredClone(p.copy);return add(copy,copy._id);};
 return {a,save,rest,choice,attempt,add,create};
}
test("short rest 1 action, long rest 2; sleep uses capacity, no implicit technique grant",()=>{
 const f=fixture();assert.equal(readCamp(f.a).managed,false);
 f.rest(0,{sleepActions:1});assert.equal(readCamp(f.a).remaining,0);
 f.rest(1,{long:true,sleepActions:1});assert.equal(readCamp(f.a).remaining,1);
 assert.equal(f.a.items.length,0);assert.equal(readCamp(f.a).projects.length,0);
 assert.equal(planCampRest(f.a,{long:true,sleepActions:3,id:ids[2],confirmed:true}).ok,false);
 assert.equal(planCampRest(f.a,{long:false,sleepActions:0,id:ids[2]}).ok,false);
 assert.equal(planCampRest(f.a,{long:false,sleepActions:0,id:ids[1],confirmed:true,discardRemaining:true}).ok,false);
});
test("unused old actions must be closed explicitly; new rest cannot replay prior ID",()=>{
 const f=fixture();f.rest(0);
 assert.equal(planCampRest(f.a,{long:false,sleepActions:0,id:ids[1],confirmed:true}).reason,"previous-camp-actions-remain");
 f.save(planCloseCamp(f.a,ids[0]));assert.equal(readCamp(f.a).remaining,0);assert.equal(planManualCampAction(f.a,ids[0],"care","old").ok,false);
 f.rest(1);assert.equal(readCamp(f.a).ledger.rests[0].closed,true);
 assert.equal(planCampRest(f.a,{long:false,sleepActions:0,id:ids[0],confirmed:true,discardRemaining:true}).ok,false);
});
test("practice requires exactly three cumulative successes; zero still consumes action",()=>{
 const f=fixture();f.rest(0);f.attempt(0,f.choice("Передышка",0));
 assert.equal(readCamp(f.a).remaining,0);assert.equal(readCamp(f.a).projects[0].successes,0);
 assert.equal(planCampAttempt(f.a,ids[0],f.choice(),catalog,grantId).ok,false);
 f.rest(1);f.attempt(1,f.choice("Передышка",2));assert.equal(readCamp(f.a).projects[0].successes,2);assert.equal(readCamp(f.a).pending,null);
 f.rest(2);const p=f.attempt(2,f.choice("Передышка",1));assert.equal(p.total,3);assert.equal(readCamp(f.a).pending.itemId,grantId);
 assert.equal(f.a.items.length,0);assert.equal(readCamp(f.a).remaining,0);
});
test("completed attempt reserves ID before creation; recovery neither charges action nor prepares",()=>{
 const f=fixture();f.rest(0,{long:true});f.attempt(0,f.choice("Передышка",3));
 assert.equal(readCamp(f.a).remaining,1);assert.equal(planCampRest(f.a,{long:false,sleepActions:0,id:ids[1],confirmed:true,discardRemaining:true}).reason,"finish-pending-camp-grant");
 assert.equal(planCloseCamp(f.a,ids[0]).ok,false);
 const first=planCampGrant(f.a,catalog),again=planCampGrant(f.a,catalog);assert.deepEqual(first,again);
 const card=f.create(first);assert.equal(card.id,grantId);assert.equal(card.system.prepared,false);
 const completed=planCampGrant(f.a,[]);assert.equal(completed.stage,"complete");f.save(completed);
 assert.equal(readCamp(f.a).remaining,1);assert.equal(readCamp(f.a).ledger.learned.length,1);assert.equal(planCampGrant(f.a,catalog).ok,false);assert.equal(preparedTechniques(f.a.items).length,0);
 f.a.items=[];assert.equal(previewCampLearning(f.a,catalog).options.some(x=>x.contentId===cid(source("Передышка"))),false);
});
test("interrupted creation conflict cannot silently issue new item or mark unrelated document",()=>{
 const f=fixture();f.rest(0);f.attempt(0,f.choice("Передышка",3));
 f.add(source("Великий Удар"),grantId);
 assert.equal(planCampGrant(f.a,catalog).reason,"reserved-camp-technique-conflict");
 assert.equal(readCamp(f.a).pending.itemId,grantId);assert.equal(readCamp(f.a).remaining,0);
});
test("research only for eligible school; difficulty is fixed across rests and not casting permission",()=>{
 const f=fixture(),spell=source("Целебная Пыльца","spell"),path=source("Цветение","path");
 f.rest(0);assert(!previewCampLearning(f.a,catalog).options.some(o=>o.type==="spell"));
 f.add(path,"bloomPath");const draft={contentId:cid(spell),kind:"research",threshold:4,student:2,note:"Проверка Ритуалов"};
 assert(previewCampLearning(f.a,catalog).options.some(o=>o.contentId===cid(spell)));
 f.attempt(0,draft);f.rest(1);
 assert.equal(planCampAttempt(f.a,ids[1],{...draft,threshold:3},catalog,grantId).ok,false);
 f.attempt(1,draft);assert.equal(readCamp(f.a).pending.type,"spell");const p=planCampGrant(f.a,catalog);assert.equal(p.copy.system.prepared,false);
});
test("training sums both checks and requires explicit mentor confirmation and note",()=>{
 const f=fixture();f.rest(0);const draft=f.choice("Передышка",1,{kind:"training",threshold:2,teacher:1,mentor:"Мастер НИП",mentorConfirmed:false});
 assert.equal(planCampAttempt(f.a,ids[0],draft,catalog,grantId).ok,false);
 assert.equal(planCampAttempt(f.a,ids[0],{...draft,mentorConfirmed:true,mentor:""},catalog,grantId).ok,false);
 f.attempt(0,{...draft,mentorConfirmed:true});assert.equal(readCamp(f.a).projects[0].successes,2);assert.equal(readCamp(f.a).remaining,0);assert.equal(readCamp(f.a).pending.name,"Передышка");
});
test("manual camp actions compete with learning and closure preserves unfinished projects",()=>{
 const f=fixture();f.rest(0,{long:true});f.attempt(0,f.choice());
 f.save(planManualCampAction(f.a,ids[0],"craft","Мастер разрешил ремесло"));
 assert.equal(readCamp(f.a).remaining,0);assert.equal(planManualCampAction(f.a,ids[0],"care","уход").ok,false);
 f.save(planCloseCamp(f.a,ids[0]));f.rest(1);
 assert.equal(readCamp(f.a).projects[0].successes,1);assert.equal(readCamp(f.a).remaining,1);
});
test("reject noninteger/negative successes, invalid method, fabricated source, stale rest, NPC and dead",()=>{
 const f=fixture();f.rest(0);
 for(const d of [{student:-1},{student:0.5},{student:"2"},{threshold:2},{teacher:1},{kind:"research"},{contentId:"art-9999"},{note:""}])assert.equal(planCampAttempt(f.a,ids[0],f.choice("Передышка",1,d),catalog,grantId).ok,false,JSON.stringify(d));
 assert.equal(planCampAttempt(f.a,ids[1],f.choice(),catalog,grantId).ok,false);
 f.a.system.kind="npc";assert.equal(previewCampLearning(f.a,catalog).ok,false);f.a.system.kind="character";f.a.flags[ns].criticalState={mode:"dead"};assert.equal(previewCampLearning(f.a,catalog).ok,false);
});
test("camp claimed techniques cannot be reissued through milestone or mystic Path",()=>{
 const f=fixture();f.rest(0,{long:true});f.attempt(0,f.choice("Передышка",3));const art=source("Передышка");
 assert(campTechniqueClaimed(f.a,art));f.a.flags[ns].milestoneProgression={base:5,last:5,awards:[],pathClaims:[]};
 f.a.flags[ns].proficiencies=[{name:"Солдат",rank:1,skills:["А","Б","В","Г"]}];
 assert(!previewMilestoneTechniques(f.a,catalog).options.some(o=>o.contentId===cid(art)));
 f.create(planCampGrant(f.a,catalog));f.save(planCampGrant(f.a,[]));
 const path=f.add(source("Цветение","path"),"pathBloom");path.flags[ns].pathAdvancement={pendingMysticSecrets:1};
 const spell=source("Целебная Пыльца","spell");f.attempt(0,{kind:"research",contentId:cid(spell),threshold:3,student:3,note:"Исследование"},grantId2);
 assert(campTechniqueClaimed(f.a,spell));assert(!previewMysticSecretAward(f.a,path,catalog).options.some(o=>o.value===cid(spell)));
});
test("camp excludes current, pending and historical milestone/Path awards",()=>{
 const f=fixture(),art=source("Передышка"),other=source("Великий Удар"),spell=source("Целебная Пыльца","spell");
 f.rest(0);const path=f.add(source("Цветение","path"),"pathBloom");
 path.flags[ns].pathAdvancement={secretAwards:[{contentId:cid(spell),name:spell.name,itemId:"old"}]};
 f.a.flags[ns].milestoneProgression={awards:[{award:{kind:"technique",type:"art",contentId:cid(art),name:art.name}}],pendingTechnique:{award:{type:"art",contentId:cid(other),name:other.name}}};
 const available=previewCampLearning(f.a,catalog).options;for(const x of [art,other,spell])assert(!available.some(o=>o.contentId===cid(x)));
});
test("invalid ledger over budget, missing grant or duplicate rest fails closed",()=>{
 const f=fixture();f.rest(0);f.attempt(0,f.choice("Передышка",3));const good=structuredClone(f.a.flags[ns].campLearning);
 f.a.flags[ns].campLearning.pending=null;assert.equal(readCamp(f.a).ok,false);
 f.a.flags[ns].campLearning=structuredClone(good);f.a.flags[ns].campLearning.rests[0].sleep=1;assert.equal(readCamp(f.a).ok,false);
 f.a.flags[ns].campLearning=structuredClone(good);f.a.flags[ns].campLearning.rests.push(structuredClone(good.rests[0]));assert.equal(readCamp(f.a).ok,false);
});
