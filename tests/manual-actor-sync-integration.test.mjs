/* MP-03: Foundry-shaped integration, not real Foundry 13 E2E.
 * Uses source-backed first-party NPC fixture from manual-actors-core.json. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {buildManualActorBackup,registerManualActorBackups,MANUAL_ACTOR_BACKUP_KEY}
  from "../module/content/manual-actor-backup.js";
import {newManagedData,sourceKey} from "../module/content/sync-plan.js";

const oldHooks=globalThis.Hooks;
globalThis.Hooks={once(){}};
const {syncManualActors}=await import("../module/content/actor-enrichment.js");
if(oldHooks===undefined)delete globalThis.Hooks;
else globalThis.Hooks=oldHooks;
const fixture=JSON.parse(readFileSync(new URL("../data/manual-actors-core.json",import.meta.url),"utf8"));
const npc=structuredClone(fixture.actors[0]);
npc.type="bug";
const source=npc.system.source;
function embeddedSeed(seed){return {...seed,system:{...seed.system,source:seed.system?.source||source}};}
const embedded=npc.items.map(embeddedSeed);
const clone=x=>structuredClone(x);
function set(obj,path,value){
  let keys=path.split("."),last=keys.pop(),cur=obj;
  for(const key of keys){cur[key]??={};cur=cur[key];}
  cur[last]=clone(value);
}
class ItemDoc{
  constructor(raw){this.raw=clone(raw);this.updates=[];}
  get id(){return this.raw._id;}
  getFlag(ns,key){return this.raw.flags?.[ns]?.[key];}
  toObject(){return clone(this.raw);}
  async update(patch){
    this.updates.push(clone(patch));
    for(const [path,value]of Object.entries(patch))set(this.raw,path,value);
    return this;
  }
}
class Collection extends Array{
  static get [Symbol.species](){return Array;}
  get(id){return this.find(item=>item.id===id)??null;}
}
let counter=0;
class ActorDoc extends ItemDoc{
  constructor(raw){
    super(raw);this.items=Collection.from(raw.items??[],x=>new ItemDoc({
      ...x,_id:x._id??"created-item-"+(++counter)
    }));
    delete this.raw.items;this.embeddedCreates=[];this.embeddedUpdates=[];
  }
  toObject(){return {...clone(this.raw),items:Array.from(this.items,i=>i.toObject())};}
  async createEmbeddedDocuments(type,entries){
    assert.equal(type,"Item");
    if(this.failEmbeddedCreate)throw Error("simulated embedded create failure");
    const docs=entries.map(e=>new ItemDoc({...clone(e),_id:"it"+(++counter)}));
    this.embeddedCreates.push(...docs);
    this.items.push(...docs);
    return docs;
  }
  async updateEmbeddedDocuments(type,entries){
    assert.equal(type,"Item");
    if(this.failEmbeddedUpdate)throw Error("simulated embedded update failure");
    for(const entry of entries){
      const item=this.items.get(entry._id);assert(item);
      const patch={...entry};delete patch._id;
      await item.update(patch);this.embeddedUpdates.push(clone(entry));
    }
  }
}
function initialActor({itemCount=npc.items.length,legacy=false,unknown=false}={}){
  const actor=newManagedData(npc);
  actor._id="a-legacy";
  actor.system.pools.heart.value=4; // preserve current health
  actor.system.meta.notes="Текущая заметка мастера: не трогать";
  actor.items=embedded.slice(0,itemCount).map((seed,i)=>({
    ...newManagedData(seed),_id:"old-item-"+i
  }));
  actor.flags["hk-rpg"].syncEmbeddedKeys=JSON.stringify(embedded.slice(0,itemCount).map(sourceKey));
  if(unknown){delete actor.flags["hk-rpg"];actor.name=npc.name;}
  if(legacy){actor.flags["hk-rpg"].sourceSynced=false;actor.flags["hk-rpg"].importedAt="old";}
  return actor;
}
function environment({actors=[],failBackup=false,invalidBackup=false,onPersist=null,activeGM=true,sourceData=fixture}={}){
  const previous={game:globalThis.game,ui:globalThis.ui,fetch:globalThis.fetch,Actor:globalThis.Actor};
  const actorDocs=Collection.from(actors,a=>new ActorDoc(a));
  const history=new Map(),registrations=new Map(),events=[];
  const gm={id:"gm",isGM:true};
  const game={
    actors:actorDocs,user:activeGM?gm:{id:"player",isGM:false},
    users:{activeGM:gm},world:{id:"test-manual-npc-world"},
    system:{version:"0.4.42"},
    settings:{
      register(ns,key,cfg){const id=ns+"."+key;registrations.set(id,cfg);
        history.set(id,clone(cfg.default));},
      get(ns,key){const id=ns+"."+key;assert(registrations.has(id));return clone(history.get(id));},
      async set(ns,key,value){
        if(failBackup)throw Error("simulated durable backup failure");
        const id=ns+"."+key;history.set(id,clone(value));events.push(id);
        if(onPersist)onPersist({actors:actorDocs,history});
        return clone(value);
      }
    }
  };
  globalThis.game=game;
  globalThis.ui={notifications:{warn(){},info(){},error(){}}};
  globalThis.Actor={async create(data){
    const doc=new ActorDoc({...clone(data),_id:"new-"+(++counter)});
    actorDocs.push(doc);return doc;
  }};
  globalThis.fetch=async url=>{
    assert.equal(url,"systems/hk-rpg/data/manual-actors-core.json");
    return {ok:true,json:async()=>clone(sourceData)};
  };
  registerManualActorBackups();
  const id="hk-rpg."+MANUAL_ACTOR_BACKUP_KEY;
  if(invalidBackup)history.set(id,{invalid:true});
  return {actorDocs,history,events,game,restore(){
    for(const [name,value]of Object.entries(previous)){
      if(value===undefined)delete globalThis[name];else globalThis[name]=value;
    }
  }};
}
test("manual actor backup journal stores only written fields and creation intentions",()=>{
  const plan=[
    {key:"bug:source:A",seed:{name:"A"},create:{name:"A"}},
    {key:"bug:source:B",id:"a1",before:{_id:"a1",system:{stats:{pow:{value:2}}},privateNotes:"GM secret"},
      patch:{"system.stats.pow.value":3,"system.unset":2},
      items:[
        {key:"weapon:book:New",create:{name:"New"}},
        {key:"weapon:book:Old",id:"w1",before:{_id:"w1",system:{quality:1}},
          patch:{"system.quality":2}}
      ]}
  ];
  const back=buildManualActorBackup(plan,{world:"w",systemVersion:"0.4.42",createdAt:"now"});
  assert.deepEqual(back.changes.map(c=>c.kind),[
    "create-actor","update-actor","create-embedded","update-embedded"]);
  assert.deepEqual(back.changes[1].previous["system.stats.pow.value"],{exists:true,value:2});
  assert.deepEqual(back.changes[1].previous["system.unset"],{exists:false,value:null});
  assert.equal(JSON.stringify(back).includes("GM secret"),false);
});
test("dry-run previews actor and equipment creation but performs zero writes",async()=>{
  const e=environment();
  try{
    const report=await syncManualActors({apply:false});
    assert.equal(report.dryRun,true);
    assert.equal(report.sourceActors,fixture.actors.length);
    assert.equal(report.createdActors,0);
    assert.equal(e.actorDocs.length,0);
    assert.equal(e.events.length,0);
    assert.equal(report.preview.filter(p=>p.create).length,fixture.actors.length);
  }finally{e.restore();}
});
test("one apply imports four source NPCs and embedded equipment; repeat is idempotent",async()=>{
  const e=environment();
  try{
    const one=await syncManualActors({apply:true});
    assert.equal(one.createdActors,fixture.actors.length);
    assert.equal(one.embeddedCreated,fixture.actors.reduce((s,a)=>s+(a.items??[]).length,0));
    assert.equal(e.events.length,1,"durable journal before first creation");
    const record=e.history.get("hk-rpg."+MANUAL_ACTOR_BACKUP_KEY)[0];
    assert.equal(record.changes.length,fixture.actors.length);
    assert(record.changes.every(c=>c.kind==="create-actor"));
    const first=e.actorDocs.map(a=>a.toObject());
    const second=await syncManualActors({apply:true});
    assert.equal(second.createdActors,0);
    assert.equal(second.updatedActors,0);
    assert.equal(second.embeddedCreated,0);
    assert.equal(second.embeddedUpdated,0);
    assert.equal(second.conflicts,0);
    assert.equal(e.events.length,1,"idempotent repeat makes no backup");
    assert.deepEqual(e.actorDocs.map(a=>a.toObject()),first);
  }finally{e.restore();}
});
test("failed backup prevents both Actor.create and any embedded or actor updates",async()=>{
  const e=environment({failBackup:true});
  try{
    await assert.rejects(syncManualActors({apply:true}),/simulated durable backup failure/);
    assert.equal(e.actorDocs.length,0);assert.equal(e.events.length,0);
  }finally{e.restore();}
});
test("corrupt backup history rejects all planned writes before mutation",async()=>{
  const e=environment({actors:[initialActor()],invalidBackup:true});
  try{
    const original=e.actorDocs[0].toObject();
    await assert.rejects(syncManualActors({apply:true}),/invalid manual actor backup history/);
    assert.equal(e.actorDocs.length,1);
    assert.deepEqual(e.actorDocs[0].toObject(),original);
  }finally{e.restore();}
});
test("old NPC fields update conservatively while combat resources and user notes survive",async()=>{
  const old=initialActor();
  old.system.meta.speed=2;
  const previous=JSON.parse(old.flags["hk-rpg"].syncBaseline);
  previous["system.meta.speed"]=2;
  old.flags["hk-rpg"].syncBaseline=JSON.stringify(previous);
  old.system.profile.history="Player-written backstory";
  old.img="worlds/owned-portrait.webp";
  const e=environment({actors:[old],sourceData:{actors:[fixture.actors[0]]}});
  try{
    const before=e.actorDocs[0].toObject();
    const result=await syncManualActors({apply:true});
    assert.equal(result.updatedActors,1);
    assert.equal(e.actorDocs[0].raw.system.meta.speed,npc.system.meta.speed);
    assert.equal(e.actorDocs[0].raw.system.pools.heart.value,4);
    assert.equal(e.actorDocs[0].raw.system.meta.notes,before.system.meta.notes);
    assert.equal(e.actorDocs[0].raw.system.profile.history,"Player-written backstory");
    assert.equal(e.actorDocs[0].raw.img,"worlds/owned-portrait.webp");
    assert.equal(e.actorDocs[0].items.length,embedded.length);
    const journal=e.history.get("hk-rpg."+MANUAL_ACTOR_BACKUP_KEY)[0];
    assert.equal(journal.changes[0].kind,"update-actor");
    assert.equal(journal.changes[0].previous["system.meta.speed"].value,2);
    const repeat=await syncManualActors({apply:true});
    assert.equal(repeat.updatedActors,0);
    assert.equal(repeat.conflicts,0);
    assert.equal(e.events.length,1);
  }finally{e.restore();}
});
test("foreign same-named NPC is never adopted or duplicated",async()=>{
  const e=environment({actors:[initialActor({unknown:true})],
    sourceData:{actors:[fixture.actors[0]]}});
  try{
    const before=e.actorDocs[0].toObject();
    const result=await syncManualActors({apply:true});
    assert.equal(result.createdActors,0);
    assert(result.conflicts>0);
    assert.equal(e.actorDocs.length,1);
    assert.deepEqual(e.actorDocs[0].toObject(),before);
    assert.equal(e.events.length,0);
  }finally{e.restore();}
});
test("concurrent actor modification after backup is skipped, not overwritten",async()=>{
  const old=initialActor();
  old.system.meta.speed=2;
  const previous=JSON.parse(old.flags["hk-rpg"].syncBaseline);
  previous["system.meta.speed"]=2;
  old.flags["hk-rpg"].syncBaseline=JSON.stringify(previous);
  const e=environment({actors:[old],sourceData:{actors:[fixture.actors[0]]},
    onPersist:({actors})=>{actors[0].raw.system.meta.notes="Other GM edited this";}});
  try{
    const report=await syncManualActors({apply:true});
    assert.equal(report.updatedActors,0);
    assert.equal(report.embeddedUpdated,0);
    assert(report.issues.some(x=>x.reason==="actor-changed-during-sync"));
    assert.equal(e.actorDocs[0].raw.system.meta.notes,"Other GM edited this");
    assert.equal(e.events.length,1);
  }finally{e.restore();}
});
test("failed embedded creation leaves roster unchanged so next apply can retry",async()=>{
  const old=initialActor({itemCount:embedded.length-1});
  const e=environment({actors:[old],sourceData:{actors:[fixture.actors[0]]}});
  try{
    const actor=e.actorDocs[0],roster=actor.getFlag("hk-rpg","syncEmbeddedKeys");
    actor.failEmbeddedCreate=true;
    const failure=await syncManualActors({apply:true});
    assert.equal(failure.embeddedCreated,0);
    assert(failure.issues.some(x=>x.reason==="embedded-create-failed"));
    assert.equal(actor.getFlag("hk-rpg","syncEmbeddedKeys"),roster);
    actor.failEmbeddedCreate=false;
    const success=await syncManualActors({apply:true});
    assert.equal(success.embeddedCreated,1);
    assert.equal(actor.items.length,embedded.length);
    assert.notEqual(actor.getFlag("hk-rpg","syncEmbeddedKeys"),roster);
    const repeat=await syncManualActors({apply:true});
    assert.equal(repeat.embeddedCreated,0);
  }finally{e.restore();}
});
test("malformed embedded roster blocks actor but not unrelated sourced actor",async()=>{
  const old=initialActor();
  old.flags["hk-rpg"].syncEmbeddedKeys="{bad";
  const e=environment({actors:[old],sourceData:{actors:[fixture.actors[0],fixture.actors[1]]}});
  try{
    const result=await syncManualActors({apply:true});
    assert.equal(result.createdActors,1);
    assert(result.issues.some(x=>x.reason==="invalid-source-or-sync-metadata"));
    assert.equal(e.actorDocs[0].raw.flags["hk-rpg"].syncEmbeddedKeys,"{bad");
  }finally{e.restore();}
});
test("player and nonactive GM cannot write or create backup history",async()=>{
  const e=environment({activeGM:false});
  try{
    const result=await syncManualActors({apply:true});
    assert.equal(result.skipped,"not-active-gm");
    assert.equal(e.actorDocs.length,0);
    assert.equal(e.events.length,0);
  }finally{e.restore();}
});
test("manual actor setting is registered before game ready",()=>{
  const s=readFileSync(new URL("../module/hk.js",import.meta.url),"utf8");
  assert.match(s,/registerManualActorBackups\(\)/);
  assert.match(readFileSync(new URL("../module/content/actor-enrichment.js",import.meta.url),"utf8"),/await persistManualActorBackup/);
});

test("manual backup readback mismatch aborts every create/update",async()=>{
 const e=environment({onPersist:({history})=>history.set("hk-rpg."+MANUAL_ACTOR_BACKUP_KEY,[])});
 try{
  await assert.rejects(syncManualActors({apply:true}),/backup readback mismatch/);
  assert.equal(e.actorDocs.length,0);assert.equal(e.events.length,1);
 }finally{e.restore();}
});
test("manual actor sync requires a known active GM and refuses string apply",async()=>{
 const e=environment();
 try{
  assert.equal((await syncManualActors({apply:"false"})).skipped,"invalid-apply");
  e.game.users.activeGM=null;
  assert.equal((await syncManualActors({apply:true})).skipped,"not-active-gm");
  assert.equal(e.events.length,0);assert.equal(e.actorDocs.length,0);
 }finally{e.restore();}
});
test("GM handover or world change while backup persists stops all creates",async()=>{
 for(const mode of ["gm","world"]){
  const e=environment({onPersist:()=>{if(mode==="gm")game.users.activeGM={id:"different",isGM:true};
    else game.world.id="other-world";}});
  try{
   const r=await syncManualActors({apply:true});
   assert.equal(r.createdActors,0);assert.equal(r.stopped,true);
   assert(r.issues.some(x=>x.reason==="manual-sync-authority-or-backup-changed"));
   assert.equal(e.actorDocs.length,0);
  }finally{e.restore();}
 }
});
test("resolved Actor.create without world registration is not counted",async()=>{
 const e=environment({sourceData:{actors:[fixture.actors[0]]}});
 try{
  globalThis.Actor.create=async data=>new ActorDoc({...clone(data),_id:"ghost"});
  const r=await syncManualActors({apply:true});
  assert.equal(r.createdActors,0);assert.equal(r.stopped,true);
  assert(r.issues.some(x=>x.reason==="actor-create-not-confirmed"));
  assert.equal(e.actorDocs.length,0);
 }finally{e.restore();}
});
test("Actor.create exception after write stops and does not create duplicates",async()=>{
 const e=environment({sourceData:{actors:[fixture.actors[0]]}});
 try{
  globalThis.Actor.create=async data=>{const a=new ActorDoc({...clone(data),_id:"uncertain-created"});
    e.actorDocs.push(a);throw Error("response was lost");};
  const r=await syncManualActors({apply:true});
  assert.equal(r.createdActors,0);assert.equal(r.stopped,true);
  const after=await syncManualActors({apply:false});
  assert.equal(after.preview[0].create,false);
  assert.equal(e.actorDocs.length,1);
 }finally{e.restore();}
});
test("no-op Actor.update is not reported as successfully synced",async()=>{
 const old=initialActor();old.system.meta.speed=2;
 const baseline=JSON.parse(old.flags["hk-rpg"].syncBaseline);baseline["system.meta.speed"]=2;
 old.flags["hk-rpg"].syncBaseline=JSON.stringify(baseline);
 const e=environment({actors:[old],sourceData:{actors:[fixture.actors[0]]}});
 try{
  const actor=e.actorDocs[0];actor.update=async()=>actor;
  const r=await syncManualActors({apply:true});
  assert.equal(r.updatedActors,0);assert.equal(r.stopped,true);
  assert(r.issues.some(x=>x.reason==="actor-update-not-confirmed"));
  assert.equal(actor.raw.system.meta.speed,2);
 }finally{e.restore();}
});
test("no-op embedded update is not counted and does not advance parent roster",async()=>{
 const old=initialActor(),item=old.items[0],baseline=JSON.parse(item.flags["hk-rpg"].syncBaseline);
 item.system.description="OLDER";baseline["system.description"]="OLDER";
 item.flags["hk-rpg"].syncBaseline=JSON.stringify(baseline);
 const e=environment({actors:[old],sourceData:{actors:[fixture.actors[0]]}});
 try{
  e.actorDocs[0].updateEmbeddedDocuments=async()=>[];
  const r=await syncManualActors({apply:true});
  assert.equal(r.embeddedUpdated,0);assert.equal(r.stopped,true);
  assert(r.issues.some(x=>x.reason==="embedded-update-not-confirmed"));
  assert.equal(e.actorDocs[0].items[0].raw.system.description,"OLDER");
 }finally{e.restore();}
});
test("no-op embedded create stops without marking roster synced",async()=>{
 const old=initialActor({itemCount:embedded.length-1});
 const e=environment({actors:[old],sourceData:{actors:[fixture.actors[0]]}});
 try{
  const actor=e.actorDocs[0],before=actor.getFlag("hk-rpg","syncEmbeddedKeys");
  actor.createEmbeddedDocuments=async()=>[];
  const r=await syncManualActors({apply:true});
  assert.equal(r.embeddedCreated,0);assert.equal(r.stopped,true);
  assert(r.issues.some(x=>x.reason==="embedded-create-not-confirmed"));
  assert.equal(actor.getFlag("hk-rpg","syncEmbeddedKeys"),before);
 }finally{e.restore();}
});
