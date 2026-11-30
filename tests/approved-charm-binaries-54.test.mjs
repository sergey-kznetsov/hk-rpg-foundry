import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
const decisions=JSON.parse(readFileSync(new URL("../docs/PROJECT_DECISIONS.json",import.meta.url),"utf8"));
const registry=JSON.parse(readFileSync(new URL("../data/content-registry.json",import.meta.url),"utf8"));
const items=JSON.parse(readFileSync(new URL("../data/items-core.json",import.meta.url),"utf8"));
test("54 owner-approved charm icon binaries actually exist with exact SHA256",()=>{
 const rows=decisions.visualStyle.pendingApprovedBatches.flatMap(b=>b.entries).filter(e=>/^charm-\d{4}$/.test(e.contentId)&&Number(e.contentId.slice(-4))<=54);
 assert.equal(rows.length,54);
 const ids=new Set();
 for(const e of rows){
  assert(!ids.has(e.contentId));ids.add(e.contentId);
  assert.equal(e.path,"assets/items/charms/"+e.contentId+".webp");
  const data=readFileSync(new URL("../"+e.path,import.meta.url));
  assert.equal(createHash("sha256").update(data).digest("hex"),e.sha256);
  assert.equal(data.toString("ascii",0,4),"RIFF");assert.equal(data.toString("ascii",8,12),"WEBP");
 }
 const linkedCharmEntries=decisions.visualStyle.pendingApprovedBatches
   .filter(b=>b.publicationStatus==="LINKED").flatMap(b=>b.entries)
   .filter(e=>e.contentId.startsWith("charm-"));
 assert.equal(linkedCharmEntries.length,decisions.itemDescriptionContract.verifiedGitSeedState.approvedCharms);
 for(const e of rows){
  const r=registry.records.find(r=>r.id===e.contentId);
  const asset=registry.assets.find(a=>a.id===e.contentId+"-icon");
  const seed=items.items.charm.find(x=>x.name===r?.name);
  assert.equal(r.type,"charm");assert.equal(r.state,"PARTIAL");
  assert.deepEqual(r.assets,[asset.id]);
  assert.equal(asset.status,"VERIFIED");assert.equal(asset.visualReviewStatus,"APPROVED");
  assert.equal(asset.sha256,e.sha256);assert.equal(asset.gitBlob,e.gitBlob);
  assert.equal(seed.img,"systems/hk-rpg/"+e.path);
  assert(seed.system.description?.length>0);
 }

});
