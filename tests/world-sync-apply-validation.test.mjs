/* MP-03: explicit boolean confirmation for world sync / restore API. */
import test from "node:test";
import assert from "node:assert/strict";
const oldHooks=globalThis.Hooks;
globalThis.Hooks={once(){}};
const {syncWorldContent,restoreWorldContent}=await import("../module/content/library-sync-api.js");
if(oldHooks===undefined)delete globalThis.Hooks;else globalThis.Hooks=oldHooks;
test("sync requires a literal true to write; truthy strings do not even fetch",async()=>{
 const old={game:globalThis.game,fetch:globalThis.fetch};
 let requests=0;
 globalThis.game={user:{id:"gm",isGM:true},users:{activeGM:{id:"gm"}},world:{id:"w"},system:{version:"0.4.98"}};
 globalThis.fetch=async()=>{requests++;throw Error("must not fetch");};
 try{
  for(const value of ["true","false",1,null,{},[]]){
   const r=await syncWorldContent({apply:value});
   assert.equal(r.blocked,"invalid-apply");
   assert.equal(r.updated,0);
  }
  assert.equal(requests,0);
 }finally{globalThis.game=old.game;globalThis.fetch=old.fetch;}
});
test("restore requires a literal true to write; truthy values never reach settings",async()=>{
 const old=globalThis.game;let reads=0;
 globalThis.game={user:{id:"gm",isGM:true},users:{activeGM:{id:"gm"}},world:{id:"w"},system:{version:"0.4.98"},
  settings:{get(){reads++;throw Error("must not read");}}};
 try{
  for(const value of ["true","false",1,null]){
   const r=await restoreWorldContent({createdAt:"now",apply:value});
   assert.equal(r.blocked,"invalid-apply");
   assert.equal(r.updated,0);
  }
  assert.equal(reads,0);
 }finally{globalThis.game=old;}
});
