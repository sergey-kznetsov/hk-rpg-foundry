/* MP-03: Foundry-shaped general library sync tests, NOT actual Foundry E2E. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createWorldSyncBackup,registerWorldContentBackups,WORLD_SYNC_BACKUP_KEY}
  from "../module/content/library-sync-backup.js";
const oldHooks=globalThis.Hooks;
globalThis.Hooks={once(){}};
const {syncWorldContent}=await import("../module/content/library-sync-api.js");
if(oldHooks===undefined)delete globalThis.Hooks;else globalThis.Hooks=oldHooks;
const clone=x=>structuredClone(x);
const load=n=>JSON.parse(readFileSync(new URL("../data/"+n+".json",import.meta.url),"utf8"));
const filenames=["content-registry","legacy-item-baseline-0.4.12","items-core",
  "rules-core","actors-npcs","actors-creatures","manual-actors-core"];
const sources=Object.fromEntries(filenames.map(n=>[n,load(n)]));
const baseline=sources["legacy-item-baseline-0.4.12"];
const registry=sources["content-registry"];
function setPath(obj,path,value){
  const parts=path.split("."),last=parts.pop();
  let at=obj;
  for(const part of parts){at[part]??={};at=at[part];}
  at[last]=clone(value);
}
function getPath(obj,path){return path.split(".").reduce((o,k)=>o?.[k],obj);}
function oldWeapon({customDescription=null,customArt=null}={}){
  const rec=registry.records.find(r=>r.id==="weapon-0001");
  assert(rec&&baseline.byKey[rec.legacyKey]!==undefined);
  const raw={_id:"old-nail",name:rec.name,type:rec.type,
    img:customArt??"icons/svg/item-bag.svg",
    system:{equipped:true,notes:"Keep my session notes"},
    flags:{"hk-rpg":{sourceKey:rec.legacyKey,importedAt:"2026-01-01"}}};
  for(const [path,value]of Object.entries(baseline.values[baseline.byKey[rec.legacyKey]]))
    setPath(raw,path,value);
  if(customDescription!==null)setPath(raw,"system.description",customDescription);
  return raw;
}
class Doc{
  constructor(raw){this.raw=clone(raw);this.updates=[];}
  get id(){return this.raw._id;}
  getFlag(ns,key){return this.raw.flags?.[ns]?.[key];}
  toObject(){return clone(this.raw);}
  async update(patch){
    this.updates.push(clone(patch));
    for(const [p,value]of Object.entries(patch))setPath(this.raw,p,value);
    return this;
  }
}
class Collection extends Array{
  static get [Symbol.species](){return Array;}
  get(id){return this.find(d=>d.id===id)??null;}
}
function environment({items=[oldWeapon()],failBackup=false,invalidHistory=false,onPersist=null,activeGM=true}={}){
  const old={game:globalThis.game,ui:globalThis.ui,fetch:globalThis.fetch};
  const itemDocs=Collection.from(items,x=>new Doc(x)),actors=new Collection();
  const storage=new Map(),registrations=new Map(),setEvents=[];
  const gm={id:"gm",isGM:true};
  const g={
    items:itemDocs,actors,
    user:activeGM?gm:{id:"player",isGM:false},
    users:{activeGM:gm},world:{id:"test-world"},
    system:{version:"0.4.41"},
    settings:{
      register(ns,key,config){const name=ns+"."+key;registrations.set(name,config);
        if(!storage.has(name))storage.set(name,clone(config.default));
      },
      get(ns,key){const name=ns+"."+key;
        assert(registrations.has(name),"missing settings registration "+name);
        return clone(storage.get(name));
      },
      async set(ns,key,value){
        if(failBackup)throw Error("simulated persistent world-backup failure");
        const name=ns+"."+key;setEvents.push(name);
        storage.set(name,clone(value));
        if(onPersist)onPersist({items:itemDocs,actors,storage});
        return clone(value);
      }
    }
  };
  globalThis.game=g;
  globalThis.ui={notifications:{warn(){},info(){},error(){}}};
  globalThis.fetch=async url=>{
    const found=/^systems\/hk-rpg\/data\/([a-z0-9.-]+)\.json$/.exec(url);
    if(!found||!Object.hasOwn(sources,found[1]))return {ok:false,status:404};
    return {ok:true,json:async()=>clone(sources[found[1]])};
  };
  registerWorldContentBackups();
  if(invalidHistory)storage.set("hk-rpg."+WORLD_SYNC_BACKUP_KEY,{corrupt:true});
  return {itemDocs,actors,storage,setEvents,game:g,restore(){
    for(const [k,v]of Object.entries(old)){
      if(v===undefined)delete globalThis[k];else globalThis[k]=v;
    }
  }};
}
test("a field-level backup includes previous and previously absent fields, not complete actor/world snapshots",()=>{
  const op={id:"weapon-0001",documentId:"i1",documentName:"Item",
    patch:{"system.attack.damageBase":4,"system.newField":9,"flags.hk-rpg.contentId":"weapon-0001"},
    before:{_id:"i1",system:{attack:{damageBase:2}},flags:{"hk-rpg":{}},privateNotes:"GM secret"}};
  const back=createWorldSyncBackup([op],{world:"w1",systemVersion:"0.4.41",createdAt:"now"});
  assert.equal(back.schema,1);
  assert.deepEqual(back.documents[0].previous["system.attack.damageBase"],{exists:true,value:2});
  assert.deepEqual(back.documents[0].previous["system.newField"],{exists:false,value:null});
  assert.equal(back.documents[0].previous["flags.hk-rpg.contentId"].exists,false);
  assert.equal(JSON.stringify(back).includes("GM secret"),false);
});
test("dry-run does not mutate document or persist any backup",async()=>{
  const e=environment();
  try{
    const before=e.itemDocs[0].toObject();
    const p=await syncWorldContent({apply:false});
    assert.equal(p.dryRun,true);
    assert(p.planned>0);
    assert.equal(p.updated,0);
    assert.deepEqual(e.itemDocs[0].toObject(),before);
    assert.equal(e.setEvents.length,0);
  }finally{e.restore();}
});
test("apply persists backup first, updates only documented fields and is idempotent on second run",async()=>{
  const e=environment();
  try{
    const item=e.itemDocs[0],before=item.toObject();
    const p=await syncWorldContent({apply:true});
    assert.equal(p.updated,1);
    assert.equal(item.raw.system.notes,before.system.notes);
    assert.equal(item.raw.system.equipped,before.system.equipped);
    assert.equal(item.raw._id,before._id);
    assert.equal(e.setEvents.length,1);
    const hist=e.storage.get("hk-rpg."+WORLD_SYNC_BACKUP_KEY);
    assert.equal(hist.length,1);
    assert.equal(hist[0].world,"test-world");
    assert.equal(hist[0].documents.length,1);
    assert.equal(hist[0].documents[0].documentId,item.id);
    assert.equal(hist[0].documents[0].previous["flags.hk-rpg.contentId"].exists,false);
    const updated=item.updates.length;
    const second=await syncWorldContent({apply:true});
    assert.equal(second.updated,0);
    assert.equal(second.planned,0);
    assert.equal(item.updates.length,updated);
    assert.equal(e.setEvents.length,1,"a no-op must not create backup history");
  }finally{e.restore();}
});
test("failed persisted backup aborts without updating any document",async()=>{
  const e=environment({failBackup:true});
  try{
    const before=e.itemDocs[0].toObject();
    await assert.rejects(syncWorldContent({apply:true}),/simulated persistent world-backup failure/);
    assert.deepEqual(e.itemDocs[0].toObject(),before);
    assert.equal(e.itemDocs[0].updates.length,0);
    assert.equal(e.setEvents.length,0);
  }finally{e.restore();}
});
test("invalid settings history aborts without any writes",async()=>{
  const e=environment({invalidHistory:true});
  try{
    const before=e.itemDocs[0].toObject();
    await assert.rejects(syncWorldContent({apply:true}),/invalid world sync backup history/);
    assert.deepEqual(e.itemDocs[0].toObject(),before);
    assert.equal(e.itemDocs[0].updates.length,0);
  }finally{e.restore();}
});
test("document changed after snapshot is never overwritten, even if backup persisted",async()=>{
  const e=environment({onPersist:({items})=>{items[0].raw.system.notes="Edited concurrently";}});
  try{
    const p=await syncWorldContent({apply:true});
    assert.equal(p.updated,0);
    assert(p.conflicts.some(x=>x.reason==="document-changed-during-sync"));
    assert.equal(e.itemDocs[0].raw.system.notes,"Edited concurrently");
    assert.equal(e.itemDocs[0].updates.length,0);
    assert.equal(e.setEvents.length,1,"the backup is still available for GM reconciliation");
  }finally{e.restore();}
});
test("manual description and custom image are never overwritten by generic world sync",async()=>{
  const e=environment({items:[oldWeapon({customDescription:"Handwritten GM story",customArt:"worlds/art/nail.webp"})]});
  try{
    const p=await syncWorldContent({apply:true});
    assert.equal(e.itemDocs[0].raw.system.description,"Handwritten GM story");
    assert.equal(e.itemDocs[0].raw.img,"worlds/art/nail.webp");
    assert(p.conflicts.some(x=>x.path==="system.description"));
    assert.equal(e.itemDocs[0].raw.system.notes,"Keep my session notes");
  }finally{e.restore();}
});
test("non-GM cannot trigger world-sync backups or updates",async()=>{
  const e=environment({activeGM:false});
  try{
    const before=e.itemDocs[0].toObject();
    await syncWorldContent({apply:true});
    assert.equal(e.setEvents.length,0);
    assert.deepEqual(e.itemDocs[0].toObject(),before);
  }finally{e.restore();}
});
test("world backup storage is registered in the Foundry init path",()=>{
 const file=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 assert.match(file("module/hk.js"),/registerWorldContentBackups\(\)/);
 assert.match(file("module/content/library-sync-api.js"),/await persistWorldSyncBackup/);
 assert.doesNotMatch(file("module/content/library-sync-api.js"),/saveDataToFile/);
});

test("backup readback mismatch aborts without updating documents",async()=>{
  const e=environment({onPersist:({storage})=>storage.set("hk-rpg."+WORLD_SYNC_BACKUP_KEY,[])});
  try{
    await assert.rejects(syncWorldContent({apply:true}),/backup readback mismatch/);
    assert.equal(e.itemDocs[0].updates.length,0);
  }finally{e.restore();}
});
test("active GM handover during backup stops before document writes",async()=>{
  const e=environment({onPersist:()=>{game.users.activeGM={id:"other",isGM:true};}});
  try{
    const p=await syncWorldContent({apply:true});
    assert.equal(p.updated,0);
    assert.equal(p.stopped,true);
    assert(p.conflicts.some(x=>x.reason==="active-gm-or-world-changed"));
    assert.equal(e.itemDocs[0].updates.length,0);
  }finally{e.restore();}
});
test("missing active GM cannot write or create a backup",async()=>{
  const e=environment();
  try{
    e.game.users.activeGM=null;
    await assert.rejects(syncWorldContent({apply:true}),/active GM or world changed before backup/);
    assert.equal(e.setEvents.length,0);
    assert.equal(e.itemDocs[0].updates.length,0);
  }finally{e.restore();}
});
test("world change during backup prevents writes",async()=>{
  const e=environment({onPersist:()=>{game.world.id="other-world";}});
  try{
    const p=await syncWorldContent({apply:true});
    assert.equal(p.updated,0);
    assert.equal(p.stopped,true);
    assert(p.conflicts.some(x=>x.reason==="active-gm-or-world-changed"));
  }finally{e.restore();}
});
test("resolved document update without changed fields is not counted as success",async()=>{
  const e=environment();
  try{
    e.itemDocs[0].update=async function(patch){this.updates.push(clone(patch));return this;};
    const p=await syncWorldContent({apply:true});
    assert.equal(p.updated,0);
    assert.equal(p.stopped,true);
    assert(p.conflicts.some(x=>x.reason==="update-not-confirmed"));
    assert.equal(e.setEvents.length,1);
  }finally{e.restore();}
});
test("uncertain document update stops and retains the backup",async()=>{
  const e=environment();
  try{
    const item=e.itemDocs[0];
    const update=item.update.bind(item);
    item.update=async patch=>{await update(patch);throw Error("uncertain result");};
    const p=await syncWorldContent({apply:true});
    assert.equal(p.updated,0);
    assert.equal(p.stopped,true);
    assert(p.conflicts.some(x=>x.reason==="update-failed"));
    assert.equal(e.storage.get("hk-rpg."+WORLD_SYNC_BACKUP_KEY).length,1);
    const next=await syncWorldContent({apply:false});
    assert.equal(next.planned,0);
  }finally{e.restore();}
});
test("key insertion order alone does not invalidate a document snapshot",async()=>{
  const e=environment({onPersist:({items})=>{items[0].raw=Object.fromEntries(Object.entries(items[0].raw).reverse());}});
  try{
    const p=await syncWorldContent({apply:true});
    assert.equal(p.updated,1);
  }finally{e.restore();}
});
