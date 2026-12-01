/* MP-03: common guard contract for all three existing auto-migrations. */
import test from "node:test";
import assert from "node:assert/strict";
import {migrationContext,migrationAuthorized,migrationBackupPresent,persistMigrationHistory,migrationPatchConfirmed,migrationSnapshotMatches}
 from "../module/content/world-migration-guards.js";
const env=()=>({user:{id:"gm",isGM:true},users:{activeGM:{id:"gm"}},world:{id:"w"},system:{version:"0.4.98"}});
test("migration authority requires an identified active GM and stable world/version",()=>{
 const g=env(),ctx=migrationContext(g);assert(ctx);assert.equal(migrationAuthorized(g,ctx),true);
 g.user.isGM=false;assert.equal(migrationContext(g),null);
 g.user.isGM=true;g.users.activeGM=null;assert.equal(migrationContext(g),null);
 g.users.activeGM={id:"gm"};g.world.id="another";assert.equal(migrationAuthorized(g,ctx),false);
 g.world.id="w";g.system.version="next";assert.equal(migrationAuthorized(g,ctx),false);
});
test("migrations never accept a non-GM user even when activeGM claims their ID",()=>{
 const g=env();g.user={id:"p",isGM:false};g.users.activeGM={id:"p"};
 assert.equal(migrationContext(g),null);
});
test("backup must be durably readable before any migration can write",async()=>{
 const saved=[];const settings={get(){return saved},async set(ns,key,v){}};
 await assert.rejects(persistMigrationHistory(settings,"hk-rpg","key",saved,{date:"now"}),/readback mismatch/);
 assert.equal(migrationBackupPresent(settings,"hk-rpg","key",{date:"now"}),false);
});
test("persisted world history retains limit and exact entry, detects tampering",async()=>{
 let history=[{date:"old"}];const settings={get(){return history},async set(ns,key,v){history=JSON.parse(JSON.stringify(v));}};
 const backup={date:"new",world:"w",entries:[]};
 await persistMigrationHistory(settings,"hk-rpg","key",history,backup,{limit:1});
 assert.deepEqual(history,[backup]);assert.equal(migrationBackupPresent(settings,"hk-rpg","key",backup),true);
 history[0].world="other";assert.equal(migrationBackupPresent(settings,"hk-rpg","key",backup),false);
});
test("corrupt backup history cannot be silently replaced",async()=>{
 const settings={get(){return {}},async set(){throw Error("must not write");}};
 await assert.rejects(persistMigrationHistory(settings,"hk-rpg","key",{},{}),/invalid migration backup history/);
});
test("readback compares structured fields including sync baseline and image",()=>{
 const doc={toObject(){return {img:"local.webp",flags:{"hk-rpg":{syncBaseline:"{}"}},system:{attack:{damageBase:3}}};}};
 const patch={img:"local.webp","system.attack.damageBase":3,"flags.hk-rpg.syncBaseline":"{}"};
 assert.equal(migrationPatchConfirmed(doc,patch),true);
 assert.equal(migrationPatchConfirmed(doc,{...patch,"flags.hk-rpg.syncBaseline":"OLD"}),false);
 assert.equal(migrationPatchConfirmed(doc,{"system.attack.documentRules":true}),false);
});
test("insertion order of keys cannot manufacture a document conflict",()=>{
 assert.equal(migrationSnapshotMatches({a:1,b:{x:2,y:3}},{b:{y:3,x:2},a:1}),true);
 assert.equal(migrationSnapshotMatches({a:1,b:2},{a:1,b:3}),false);
});
test("invalid limits and missing documents fail closed",async()=>{
 const settings={get(){return []},async set(){}};
 await assert.rejects(persistMigrationHistory(settings,"n","k",[],{}, {limit:0}),/invalid migration backup history/);
 assert.equal(migrationPatchConfirmed(null,{"img":"x"}),false);
 assert.equal(migrationPatchConfirmed({toObject:()=>({})},{img:"x"}),false);
});
test("all three auto-migration handlers use common guards and explicit apply",()=>{
 const {readFileSync}=require("node:fs");
 const base=new URL("../module/content/",import.meta.url);
 for(const name of ["approved-icon-sync.js","approved-description-sync.js","documented-equipment-sync.js"]){
  const content=readFileSync(new URL(name,base),"utf8");
  assert.match(content,/migrationContext\(game\)/);
  assert.match(content,/persistMigrationHistory\(/);
  assert.match(content,/migrationBackupPresent\(/);
  assert.match(content,/migrationPatchConfirmed\(/);
  assert.match(content,/typeof apply!=="boolean"/);
 }
});
