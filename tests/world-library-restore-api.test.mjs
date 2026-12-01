/* MP-03: Foundry-shaped restore integration; not live Foundry. */
import test from "node:test";
import assert from "node:assert/strict";
import {createWorldSyncBackup} from "../module/content/library-sync-backup.js";
import {planWorldSyncRestore} from "../module/content/library-sync-restore.js";
const oldHooks=globalThis.Hooks;
globalThis.Hooks={once(){}};
const {restoreWorldContent}=await import("../module/content/library-sync-api.js");
if(oldHooks===undefined)delete globalThis.Hooks;else globalThis.Hooks=oldHooks;
const clone=x=>JSON.parse(JSON.stringify(x));
const context={world:"w",systemVersion:"0.4.98",createdAt:"now"};
function env(){
 const prior={_id:"i",type:"weapon",system:{attack:{damageBase:2},notes:"notes",equipped:true},flags:{"hk-rpg":{sourceKey:"weapon:book:nail"}}};
 const patch={"system.attack.damageBase":3,"flags.hk-rpg.contentId":"weapon-0001"};
 const backup=createWorldSyncBackup([{id:"weapon-0001",documentId:"i",documentName:"Item",before:prior,patch}],context);
 const raw=clone(prior);raw.system.attack.damageBase=3;raw.flags["hk-rpg"].contentId="weapon-0001";
 const doc={raw,updates:[],toObject(){return clone(this.raw);},async update(patch){
  this.updates.push(clone(patch));for(const [p,v]of Object.entries(patch)){
    const parts=p.split("."),last=parts.pop();let at=this.raw;
    for(const k of parts)at=at[k]??={};
    if(last.startsWith("-="))delete at[last.slice(2)];else at[last]=v;
  }
 }};
 const items=[doc];items.get=id=>id==="i"?doc:null;
 const actors=[];actors.get=()=>null;
 const gm={id:"gm",isGM:true},history=[backup],old=globalThis.game;
 globalThis.game={user:gm,users:{activeGM:gm},world:{id:"w"},system:{version:"0.4.98"},items,actors,
  settings:{get(){return clone(history);}}};
 return {doc,backup,history,restore(){if(old===undefined)delete globalThis.game;else globalThis.game=old;}};
}
test("restore preview, explicit apply, preserved notes and repeated no-op",async()=>{
 const e=env();try{
  e.doc.raw.system.notes="new player note";
  const p=await restoreWorldContent({createdAt:"now"});assert.equal(p.planned,1);assert.equal(e.doc.updates.length,0);
  const a=await restoreWorldContent({createdAt:"now",apply:true});assert.equal(a.updated,1);
  assert.equal(e.doc.raw.system.attack.damageBase,2);assert.equal(e.doc.raw.system.notes,"new player note");
  assert.equal(e.doc.raw.flags["hk-rpg"].contentId,undefined);
  const b=await restoreWorldContent({createdAt:"now",apply:true});assert.equal(b.updated,0);assert.equal(b.unchanged,1);
 }finally{e.restore();}
});
test("active GM and unique explicit backup required",async()=>{
 const e=env();try{
  assert.equal((await restoreWorldContent({apply:true})).blocked,"explicit-backup-required");
  e.history.push(clone(e.backup));
  assert.equal((await restoreWorldContent({createdAt:"now",apply:true})).blocked,"missing-or-ambiguous-backup");
  game.users.activeGM=null;
  assert.equal((await restoreWorldContent({createdAt:"now",apply:true})).blocked,"active-gm-required");
  assert.equal(e.doc.updates.length,0);
 }finally{e.restore();}
});
test("unconfirmed restore stops and preserves backup",async()=>{
 const e=env();try{
  e.doc.update=async()=>{};
  const r=await restoreWorldContent({createdAt:"now",apply:true});
  assert.equal(r.stopped,true);assert.equal(r.updated,0);assert.equal(r.conflicts[0].reason,"restore-not-confirmed");
  assert.equal(e.history.length,1);
 }finally{e.restore();}
});
test("managed edit and protected ancestor paths fail closed",async()=>{
 const e=env();try{
  e.doc.raw.system.attack.damageBase=6;
  const r=await restoreWorldContent({createdAt:"now",apply:true});assert.equal(r.updated,0);assert.equal(e.doc.updates.length,0);
  for(const path of ["system.pools","system.pools.heart","system.meta","system.meta.marks","system.profile","system.defense","system.defense.durability"]){
    const b=clone(e.backup),row=b.documents[0];
    row.previous[path]={exists:true,value:{}};row.expected[path]={exists:true,value:{}};
    assert.equal(planWorldSyncRestore(b,[{documentName:"Item",documentId:"i",raw:e.doc.raw}],context).blocked,"unsafe-backup-path-or-duplicate");
  }
 }finally{e.restore();}
});
test("same-session overlapping restore is rejected",async()=>{
 const e=env();try{
  let release;const wait=new Promise(r=>{release=r;}),original=e.doc.update.bind(e.doc);
  e.doc.update=async patch=>{await wait;await original(patch);};
  const first=restoreWorldContent({createdAt:"now",apply:true});
  await assert.rejects(restoreWorldContent({createdAt:"now",apply:true}),/уже выполняется/);
  release();assert.equal((await first).updated,1);
 }finally{e.restore();}
});
