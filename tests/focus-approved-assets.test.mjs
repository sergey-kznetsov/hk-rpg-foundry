/* MP-09-A: revoked F1 images remain byte-verifiable legacy artifacts,
 * but an older VERIFIED upload NEVER implies current artist approval. */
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
test("four historically published F1 binaries remain intact but their visual approval is REWORK",()=>{
 for(const [id,name,gitBlob] of pair){
  const row=registry.records.find(r=>r.id===id);
  assert(row);assert.equal(row.name,name);
  assert.equal(row.state,"PARTIAL");
  assert.deepEqual(row.assets,[id+"-icon"]);
  const asset=registry.assets.find(a=>a.id===id+"-icon");
  assert(asset);assert.equal(asset.kind,"icon");
  assert.equal(asset.status,"VERIFIED","binary provenance is not artistic approval");
  assert.equal(asset.visualReviewStatus,"REWORK");
  assert.match(asset.visualReviewDecision,/отозвано/);
  assert.equal(asset.gitBlob,gitBlob);
  assert.equal(asset.width,256);assert.equal(asset.height,256);
  const bytes=readFileSync(new URL("../"+asset.path,import.meta.url));
  assert.equal(bytes.toString("ascii",0,4),"RIFF");
  assert.equal(bytes.toString("ascii",8,12),"WEBP");
  assert.equal(bytes.readUInt32LE(4),bytes.length-8);
  assert.equal(asset.sha256,hash(bytes,"sha256"));
  const prefix=Buffer.from("blob "+bytes.length+"\0");
  assert.equal(gitBlob,hash(Buffer.concat([prefix,bytes]),"sha1"));
  const seed=items.items.focus.find(x=>x.name===name);
  assert.equal(seed.img,undefined,"new imports must not use rejected old F1 image");
 }
});
test("approved-icon targets include 41 frozen references plus 54 linked charms; F1 sync is disabled",()=>{
 const seeds={"items-core":items,"rules-core":rules},a=approvedIconTargets(registry,seeds);
 assert.deepEqual(a.errors,[]);
 assert.equal(a.targets.size,95);
 for(const [id]of pair){
  const row=registry.records.find(r=>r.id===id);
  assert(!a.targets.has(row.legacyKey),"historically approved art cannot reactivate via seed name");
  const old={_id:"legacy-"+id,type:"focus",name:row.name,img:"icons/svg/item-bag.svg",
    system:{quality:3},flags:{"hk-rpg":{sourceKey:row.legacyKey,contentId:id,importedAt:"2026-01-01"}}};
  const p=planApprovedIconRepair(registry,seeds,{items:[old],actors:[]});
  assert.equal(p.planned,0);
  assert.deepEqual(p.operations,[]);
  assert.equal(old.system.quality,3);
  const formerlyLinked={...old,img:"systems/hk-rpg/assets/items/focus/"+id+".webp"};
  assert.equal(planApprovedIconRepair(registry,seeds,{items:[formerlyLinked],actors:[]}).planned,0);
 }
});
test("no fabricated icon files or asset links for unapproved food and potions",()=>{
 for(const r of registry.records.filter(x=>x.type==="consumable"))
   assert.deepEqual(r.assets,[],"consumable "+r.id+" has no approval");
 assert.equal(registry.assets.length,99,"four revoked files remain for legacy worlds");
 assert.equal(registry.assets.filter(a=>a.visualReviewStatus==="APPROVED").length,95);
 assert.equal(registry.assets.filter(a=>a.visualReviewStatus==="REWORK").length,4);
});
