/* MP-03: Foundry-shaped integration fixture for legacy worlds.
 * Uses the real public migration functions and the real content registry.
 * NOT a claim that the actual Foundry VTT 13 user interface was tested. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {syncApprovedIcons,registerApprovedIconBackups} from "../module/content/approved-icon-sync.js";
import {syncDocumentedEquipment,registerDocumentedEquipmentBackups} from "../module/content/documented-equipment-sync.js";

const load=name=>JSON.parse(readFileSync(new URL("../data/"+name+".json",import.meta.url),"utf8"));
const names=["content-registry","legacy-item-baseline-0.4.12",
 "items-core","rules-core","actors-npcs","actors-creatures","manual-actors-core"];
const sources=Object.fromEntries(names.map(name=>[name,load(name)]));
const records=sources["content-registry"].records;
const baseline=sources["legacy-item-baseline-0.4.12"];
const approved=sources["content-registry"].assets;
const record=id=>{
 const r=records.find(r=>r.id===id);
 assert(r,"record "+id);
 return r;
};
const clone=value=>structuredClone(value);
function setPath(obj,path,value){
 const keys=path.split("."),last=keys.pop();
 let at=obj;
 for(const key of keys){
   if(!at[key]||typeof at[key]!=="object")at[key]={};
   at=at[key];
 }
 at[last]=clone(value);
}
function getPath(obj,path){
 return path.split(".").reduce((o,k)=>o?.[k],obj);
}
class Doc{
 constructor(raw){
   this.raw=clone(raw);this.updates=[];
 }
 get id(){return this.raw._id;}
 get name(){return this.raw.name;}
 get type(){return this.raw.type;}
 get img(){return this.raw.img;}
 get uuid(){return this.raw.uuid;}
 get system(){return this.raw.system;}
 getFlag(namespace,key){return this.raw.flags?.[namespace]?.[key];}
 toObject(){return clone(this.raw);}
 async update(patch){
   this.updates.push(clone(patch));
   for(const [path,value]of Object.entries(patch))setPath(this.raw,path,value);
   return this;
 }
}
class Collection extends Array{
 static get [Symbol.species](){return Array;}
 get(id){return this.find(item=>item.id===id)??null;}
}
class Actor extends Doc{
 constructor(raw){
   super(raw);this.items=Collection.from(raw.items??[],item=>new Doc(item));
 }
 toObject(){return {...clone(this.raw),items:Array.from(this.items,item=>item.toObject())};}
}
function legacyItem(id,{customArt=null,description=null,equipped=null,currentWear=null}={}){
 const r=record(id),legacyPos=baseline.byKey[r.legacyKey];
 assert(legacyPos!==undefined,"legacy source covered "+id);
 const raw={_id:"old-"+id,uuid:"Item.old-"+id,name:r.name,type:r.type,
   img:customArt??"icons/svg/item-bag.svg",system:{notes:"Заметка игрока: не менять"},
   flags:{"hk-rpg":{sourceKey:r.legacyKey,importedAt:"2026-01-10T12:00:00Z"}}};
 for(const [path,value]of Object.entries(baseline.values[legacyPos]))setPath(raw,path,value);
 if(description!==null)setPath(raw,"system.description",description);
 if(equipped!==null)setPath(raw,"system.equipped",equipped);
 if(currentWear!==null)setPath(raw,"system.defense.durability.value",currentWear);
 return raw;
}
function makeEnvironment({items=[],actors=[],failBackup=false}={}){
 const registered=new Map(),storage=new Map(),setEvents=[],logs={info:[],warn:[],error:[]};
 const worldItems=Collection.from(items,raw=>new Doc(raw));
 const worldActors=Collection.from(actors,raw=>new Actor(raw));
 const user={id:"gm",isGM:true};
 const mockGame={
   items:worldItems,actors:worldActors,
   user,users:{activeGM:user},world:{id:"test-world"},
   system:{version:"0.4.34"},
   settings:{
     register(namespace,key,config){registered.set(namespace+"."+key,config);
       if(!storage.has(namespace+"."+key))storage.set(namespace+"."+key,clone(config.default));},
     get(namespace,key){const id=namespace+"."+key;assert(registered.has(id),"setting registered "+id);return clone(storage.get(id));},
     async set(namespace,key,value){
       if(failBackup)throw Error("simulated persistent settings write failure");
       const id=namespace+"."+key;setEvents.push(id);
       storage.set(id,clone(value));
       return clone(value);
     }
   }
 };
 const mockUI={notifications:{
   info:s=>logs.info.push(s),warn:s=>logs.warn.push(s),error:s=>logs.error.push(s)
 }};
 const fetchMock=async url=>{
   const match=/^systems\/hk-rpg\/data\/([a-z0-9.-]+)\.json$/.exec(url);
   if(!match||!Object.hasOwn(sources,match[1]))return {ok:false,status:404};
   return {ok:true,json:async()=>clone(sources[match[1]])};
 };
 const old={game:globalThis.game,ui:globalThis.ui,fetch:globalThis.fetch};
 globalThis.game=mockGame;globalThis.ui=mockUI;globalThis.fetch=fetchMock;
 registerApprovedIconBackups();registerDocumentedEquipmentBackups();
 return {worldItems,worldActors,storage,setEvents,logs,game:mockGame,
   restore(){for(const [key,value]of Object.entries(old)){
     if(value===undefined)delete globalThis[key];else globalThis[key]=value;
   }}
 };
}
function expectedImage(id){
 const r=record(id),asset=approved.find(a=>a.id===r.assets[0]);
 assert(asset,"verified asset for "+id);
 return "systems/hk-rpg/"+asset.path;
}

test("dry-runs preview source-backed icon and description updates without any writes",async()=>{
 const state=makeEnvironment({items:[legacyItem("weapon-0001"),legacyItem("armor-0002")]});
 try{
   const icons=await syncApprovedIcons({apply:false});
   const content=await syncDocumentedEquipment({apply:false});
   assert.equal(icons.dryRun,true);
   assert.equal(icons.planned,2);
   assert.equal(content.dryRun,true);
   assert.equal(content.planned,2);
   assert.equal(state.setEvents.length,0);
   assert(state.worldItems.every(item=>item.updates.length===0));
   assert(state.worldItems.every(item=>item.img==="icons/svg/item-bag.svg"));
 }finally{state.restore();}
});

test("legacy world: icons → descriptions/attacks/defense → second launch is idempotent",async()=>{
 const state=makeEnvironment({items:[
   legacyItem("weapon-0001",{equipped:true}),
   legacyItem("armor-0002",{equipped:true,currentWear:2})
 ],actors:[{_id:"bug-001",uuid:"Actor.bug-001",name:"Жук",type:"bug",
    items:[legacyItem("shield-0003",{equipped:true})]}]});
 try{
   const [nail,armor]=state.worldItems;
   const actor=state.worldActors[0],shield=actor.items[0];
   const beforeActor=actor.toObject(),originalIds=[nail.id,armor.id,shield.id];
   const dry=await syncApprovedIcons({apply:false});
   assert.equal(dry.planned,3);
   const img=await syncApprovedIcons({apply:true});
   assert.equal(img.updated,3);assert.equal(img.conflicts.length,0);
   assert.equal(state.storage.get("hk-rpg.approvedIconBackups").length,1);
   assert.equal(nail.img,expectedImage("weapon-0001"));
   assert.equal(armor.img,expectedImage("armor-0002"));
   assert.equal(shield.img,expectedImage("shield-0003"));
   assert.deepEqual([nail.id,armor.id,shield.id],originalIds);
   assert.equal(nail.system.description,"");
   const descriptions=await syncDocumentedEquipment({apply:true});
   assert.equal(descriptions.updated,3);
   assert.equal(descriptions.conflicts.length,0);
   assert(nail.system.description.length>0);
   assert(armor.system.description.length>0);
   assert(shield.system.description.length>0);
   assert.equal(nail.system.attack.documentRules,true);
   assert.equal(armor.system.defense.durability.value,2);
   assert.equal(armor.system.equipped,true);
   assert.equal(shield.system.equipped,true);
   assert.equal(nail.system.notes,"Заметка игрока: не менять");
   assert.equal(armor.system.notes,"Заметка игрока: не менять");
   assert.equal(shield.system.notes,"Заметка игрока: не менять");
   assert.equal(actor.uuid,beforeActor.uuid);
   assert.equal(state.storage.get("hk-rpg.documentedEquipmentBackups").length,1);
   assert.equal(state.storage.get("hk-rpg.documentedEquipmentBackups")[0].documents.length,3);
   const changes=[nail.updates.length,armor.updates.length,shield.updates.length];
   const backupCount=state.setEvents.length;
   assert.equal((await syncApprovedIcons({apply:true})).updated,0);
   const oldBaseline=JSON.parse(armor.getFlag("hk-rpg","syncBaseline"));
   const second=await syncDocumentedEquipment({apply:true});
   const nextBaseline=JSON.parse(armor.getFlag("hk-rpg","syncBaseline"));
   const differences=Object.entries(nextBaseline).filter(([k,v])=>JSON.stringify(oldBaseline[k])!==JSON.stringify(v));
   assert.equal(second.updated,0,JSON.stringify({changes:second.changes,differences}));
   assert.deepEqual([nail.updates.length,armor.updates.length,shield.updates.length],changes);
   assert.equal(state.setEvents.length,backupCount,"no new backup on second launch");
 }finally{state.restore();}
});

test("manual descriptions, custom artwork and progression do not get overwritten",async()=>{
 const custom="Авторское описание: мой мастер изменил механику.";
 const state=makeEnvironment({items:[
   legacyItem("weapon-0001",{customArt:"worlds/private/weapon.webp",description:custom,equipped:true}),
   legacyItem("armor-0003",{currentWear:1,description:"Авторский доспех."})
 ]});
 try{
   const old=state.worldItems[0],armor=state.worldItems[1];
   const icons=await syncApprovedIcons({apply:true});
   assert.equal(icons.updated,1);
   assert.equal(old.img,"worlds/private/weapon.webp");
   assert.equal(armor.img,expectedImage("armor-0003"));
   const result=await syncDocumentedEquipment({apply:true});
   assert.equal(result.updated,2);
   assert.equal(old.system.description,custom);
   assert.equal(old.system.equipped,true);
   assert.equal(old.img,"worlds/private/weapon.webp");
   assert.equal(armor.system.description,"Авторский доспех.");
   assert.equal(armor.system.defense.durability.value,1);
   assert(result.conflicts.some(x=>x.path==="system.description"));
   const backups=state.storage.get("hk-rpg.documentedEquipmentBackups");
   assert(backups[0].documents.every(item=>item.previous));
 }finally{state.restore();}
});

test("a failed backup must prevent all document updates and preserve original world",async()=>{
 const state=makeEnvironment({items:[legacyItem("weapon-0001")],failBackup:true});
 try{
   const before=state.worldItems[0].toObject();
   await assert.rejects(syncApprovedIcons({apply:true}),/simulated persistent/);
   assert.deepEqual(state.worldItems[0].toObject(),before);
   await assert.rejects(syncDocumentedEquipment({apply:true}),/simulated persistent/);
   assert.deepEqual(state.worldItems[0].toObject(),before);
   assert.equal(state.worldItems[0].updates.length,0);
 }finally{state.restore();}
});

test("same-named unrelated entries and duplicate source keys are never adopted",async()=>{
 const r=record("weapon-0001");
 const foreign=legacyItem(r.id);foreign._id="unknown";foreign.flags={};
 const dup=legacyItem(r.id);const other=clone(dup);other._id="second-copy";
 const state=makeEnvironment({items:[foreign,dup,other]});
 try{
   const imgs=await syncApprovedIcons({apply:true});
   const docs=await syncDocumentedEquipment({apply:true});
   assert.equal(imgs.updated,0);
   assert.equal(docs.updated,0);
   assert.equal(state.setEvents.length,0);
   assert(state.worldItems.every(item=>item.img==="icons/svg/item-bag.svg"));
   assert(state.worldItems.every(item=>item.system.description===""));
 }finally{state.restore();}
});
