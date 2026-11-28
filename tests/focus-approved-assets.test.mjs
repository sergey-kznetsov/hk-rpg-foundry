/* MP-09-A: explicit owner-approved F1 art must be genuine binary WebP,
 * embedded in the installation package and linked without upgrading PARTIAL rules. */
import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {approvedIconTargets,planApprovedIconRepair} from "../module/content/approved-icon-plan.js";
const load=name=>JSON.parse(readFileSync(new URL("../data/"+name+".json",import.meta.url),"utf8"));
const registry=load("content-registry"),items=load("items-core"),rules=load("rules-core");
const pair=[
 ["focus-0001","Талисман","57793edb168da5a3b0d5c2accf488de6cfb5f299"],
 ["focus-0002","Палочка","f9c91ed5564354ccb280dc4501675f53783e237d"],
 ["focus-0003","Скипетр","fbd04e37f3abbcc56165bd2ed24ee52d89286403"],
 ["focus-0004","Посох фокусировки","edc36103033a220be3b12ee5fcbbf6bbb64fe463"]
];
const hash=(v,algo)=>createHash(algo).update(v).digest("hex");
test("four approved images are real WebP binary with exact Git blob fingerprints",()=>{
 for(const [id,name,gitBlob] of pair){
  const row=registry.records.find(r=>r.id===id);
  assert(row);assert.equal(row.name,name);
  assert.equal(row.state,"PARTIAL","art approval must not claim rules are DONE");
  assert.deepEqual(row.assets,[id+"-icon"]);
  const asset=registry.assets.find(a=>a.id===id+"-icon");
  assert(asset);assert.equal(asset.kind,"icon");
  assert.equal(asset.status,"VERIFIED");
  assert.equal(asset.contentId,id);
  assert.match(asset.approval,/владелец явно утвердил все четыре F1/);
  assert.match(asset.rights,/согласовал/);
  assert.equal(asset.gitBlob,gitBlob);
  assert.equal(asset.sourceCommit,"d50523f62ecf2016813b247d8a0cf2c44d4d7d0a");
  assert.equal(asset.width,256);assert.equal(asset.height,256);
  const bytes=readFileSync(new URL("../"+asset.path,import.meta.url));
  assert(bytes.length>2000&&bytes.length<20000);
  assert.equal(bytes.toString("ascii",0,4),"RIFF");
  assert.equal(bytes.toString("ascii",8,12),"WEBP");
  assert.equal(bytes.readUInt32LE(4),bytes.length-8);
  assert.equal(asset.sha256,hash(bytes,"sha256"));
  const prefix=Buffer.from("blob "+bytes.length+"\0");
  assert.equal(gitBlob,hash(Buffer.concat([prefix,bytes]),"sha1"));
  const seed=items.items.focus.find(x=>x.name===name);
  assert.equal(seed.img,"systems/hk-rpg/"+asset.path);
 }
});
test("approved-icon targets cover PARTIAL foci without adopting unspecified content",()=>{
 const seeds={"items-core":items,"rules-core":rules},a=approvedIconTargets(registry,seeds);
 assert.deepEqual(a.errors,[]);
 assert.equal(a.targets.size,45);
 for(const [id]of pair){
  const row=registry.records.find(r=>r.id===id);
  const doc={_id:"legacy-"+id,type:"focus",name:row.name,img:"icons/svg/item-bag.svg",
    system:{quality:3},flags:{"hk-rpg":{sourceKey:row.legacyKey,contentId:id,importedAt:"2026-01-01"}}};
  const p=planApprovedIconRepair(registry,seeds,{items:[doc],actors:[]});
  assert.equal(p.planned,1);
  assert.equal(p.operations[0].patch["system.quality"],undefined);
  assert.equal(p.operations[0].patch.img,"systems/hk-rpg/assets/items/focus/"+id+".webp");
  const user={...doc,img:"worlds/my-focus.webp"};
  const custom=planApprovedIconRepair(registry,seeds,{items:[user],actors:[]});
  assert.equal(custom.planned,0);
  assert(custom.conflicts.some(x=>x.reason==="custom-art-preserved"));
 }
});
test("no fabricated icon files or asset links for unapproved food and potions",()=>{
 for(const r of registry.records.filter(x=>x.type==="consumable")){
   assert.deepEqual(r.assets,[],"consumable "+r.id+" has no approval");
 }
 assert.equal(registry.assets.length,45);
});
