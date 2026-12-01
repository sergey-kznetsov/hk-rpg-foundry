/* MP-03: pure rollback plans from exact post-sync snapshots. */
import test from "node:test";
import assert from "node:assert/strict";
import {createWorldSyncBackup} from "../module/content/library-sync-backup.js";
import {planWorldSyncRestore,restorePatchConfirmed} from "../module/content/library-sync-restore.js";
const ctx={world:"w",systemVersion:"0.4.98",createdAt:"now"};
function setup(){
 const before={_id:"i",type:"weapon",system:{attack:{damageBase:2},notes:"original",equipped:true},flags:{"hk-rpg":{sourceKey:"weapon:book:Nail"}}};
 const patch={"system.attack.damageBase":3,"flags.hk-rpg.contentId":"weapon-0001","flags.hk-rpg.syncBaseline":"{}"};
 const backup=createWorldSyncBackup([{id:"weapon-0001",documentId:"i",documentName:"Item",patch,before}],ctx);
 const raw=JSON.parse(JSON.stringify(before));raw.system.attack.damageBase=3;
 raw.flags["hk-rpg"].contentId="weapon-0001";raw.flags["hk-rpg"].syncBaseline="{}";
 return {backup,before,raw,docs:[{documentId:"i",documentName:"Item",raw}]};
}
test("schema 2 records expected values and prior absence",()=>{
 const {backup}=setup();assert.equal(backup.schema,2);
 assert.deepEqual(backup.documents[0].expected["system.attack.damageBase"],{exists:true,value:3});
 assert.deepEqual(backup.documents[0].previous["flags.hk-rpg.contentId"],{exists:false,value:null});
});
test("reverse merge preserves unrelated changes and removes only previously absent flags",()=>{
 const {backup,raw,docs}=setup();raw.system.notes="player edit";raw.system.equipped=false;
 const p=planWorldSyncRestore(backup,docs,ctx);assert.equal(p.blocked,null);assert.equal(p.operations.length,1);
 assert.deepEqual(p.operations[0].patch,{"system.attack.damageBase":2,"flags.hk-rpg.-=contentId":null,"flags.hk-rpg.-=syncBaseline":null});
 assert.equal(raw.system.notes,"player edit");assert.equal(raw.system.equipped,false);
});
test("changed managed field prevents entire document rollback including flags",()=>{
 const {backup,raw,docs}=setup();raw.system.attack.damageBase=7;
 const p=planWorldSyncRestore(backup,docs,ctx);assert.equal(p.operations.length,0);
 assert.equal(p.conflicts[0].reason,"managed-fields-changed");assert.equal(p.conflicts[0].paths[0],"system.attack.damageBase");
});
test("prior state is idempotent and partially applied update can be reconciled",()=>{
 const {backup,before,docs,raw}=setup();docs[0].raw=before;
 assert.equal(planWorldSyncRestore(backup,docs,ctx).unchanged,1);
 docs[0].raw=raw;raw.system.attack.damageBase=2;
 assert.deepEqual(planWorldSyncRestore(backup,docs,ctx).operations[0].patch,{"flags.hk-rpg.-=contentId":null,"flags.hk-rpg.-=syncBaseline":null});
});
test("old backups and different world or version are never applied",()=>{
 const {backup,docs}=setup();
 assert.equal(planWorldSyncRestore({...backup,schema:1},docs,ctx).blocked,"legacy-or-invalid-backup");
 assert.equal(planWorldSyncRestore(backup,docs,{...ctx,world:"other"}).blocked,"world-or-version-mismatch");
 assert.equal(planWorldSyncRestore(backup,docs,{...ctx,systemVersion:"new"}).blocked,"world-or-version-mismatch");
});
test("protected, unsafe and progression paths fail closed",()=>{
 for(const path of ["system.pools.heart.value","system.equipped","system.__proto__.x","flags.hk-rpg.appliedDamage","system.rank"]){
  const {backup,docs}=setup(),entry=backup.documents[0];entry.parentId="a";
  entry.previous[path]={exists:true,value:1};entry.expected[path]={exists:true,value:2};
  assert.equal(planWorldSyncRestore(backup,docs,ctx).blocked,"unsafe-backup-path-or-duplicate");
 }
});
test("missing and different source identity documents are not restored",()=>{
 const {backup,docs,raw}=setup();assert.equal(planWorldSyncRestore(backup,[],ctx).conflicts[0].reason,"missing-or-ambiguous-document");
 raw.flags["hk-rpg"].sourceKey="custom";assert.equal(planWorldSyncRestore(backup,docs,ctx).conflicts[0].reason,"document-identity-mismatch");
});
test("duplicate or overlapping restore targets fail before writes",()=>{
 const {backup,docs}=setup();backup.documents.push(backup.documents[0]);
 assert.equal(planWorldSyncRestore(backup,docs,ctx).blocked,"unsafe-backup-path-or-duplicate");
});
test("readback verifies removal and exact prior values",()=>{
 const {backup,raw,docs}=setup(),p=planWorldSyncRestore(backup,docs,ctx).operations[0];
 assert.equal(restorePatchConfirmed(raw,p.checks),false);
 raw.system.attack.damageBase=2;delete raw.flags["hk-rpg"].contentId;delete raw.flags["hk-rpg"].syncBaseline;
 assert.equal(restorePatchConfirmed(raw,p.checks),true);
 assert.equal(planWorldSyncRestore(backup,docs,ctx).unchanged,1);
});
