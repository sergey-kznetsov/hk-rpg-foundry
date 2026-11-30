/* C2-55-58 — owner-approved bytes, registry identity, source provenance, safe Item.img. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
const json=p=>JSON.parse(readFileSync(new URL("../"+p,import.meta.url),"utf8"));
const decisions=json("docs/PROJECT_DECISIONS.json");
const registry=json("data/content-registry.json");
const seeds=json("data/items-core.json");
const expected={
 "charm-0055":["Ржавая Корона","19b0fa3d4b8f7ebc294645e1cd6c64162571d58468af32919156047f23307101","4598d894c2fed879ca18597801ab820a5f17e449"],
 "charm-0056":["Общая Душа","1c30232a5547348ae94f23b1f03956b8bf310d8090d15c3e0129b46c70186ac9","689a622ce981256b07b91ab172ecb46d5e7f8190"],
 "charm-0057":["Крадущийся Паук","1811c827922087ab4276e30ab25a06adc120cb09dedc03539cc7aad546637c7f","1a308c8404be34aba29be2a003d6876451a68172"],
 "charm-0058":["Внимание Дуэлянта","c9dd289e8771a525aee442f8c262e4e7407cfaa5afd87143c9d387542330d2c1","f255ab5057b53f1de798b85a73bb78a80203f738"]
};
test("C2-55-58 exact approved source sheet is tracked, not a chat-only archive",()=>{
 const batch=decisions.visualStyle.pendingApprovedBatches.find(x=>x.batch==="C2-55-58-v1");
 assert(batch&&batch.linked&&batch.publicationStatus==="LINKED");
 assert.equal(batch.entries.length,4);
 const source=readFileSync(new URL("../"+batch.sourceFile,import.meta.url));
 assert.equal(createHash("sha256").update(source).digest("hex"),"afd06336c4de1ac3f8e6b57316dc48762fbe53f3a45e2761c2c6854b2b82608e");
 assert.equal(batch.sourceGitBlob,"57679130a7c046cd19f216d9220f5ae27641fde6");
 assert.equal(source.toString("hex",0,8),"89504e470d0a1a0a");
});
test("C2-55-58 actual approved WebP RGBA 256px with real registry links and descriptions",()=>{
 const batch=decisions.visualStyle.pendingApprovedBatches.find(x=>x.batch==="C2-55-58-v1");
 for(const [id,[name,sha,gitBlob]] of Object.entries(expected)){
  const entry=batch.entries.find(e=>e.contentId===id), record=registry.records.find(r=>r.id===id),
    asset=registry.assets.find(a=>a.id===id+"-icon"), item=seeds.items.charm.find(x=>x.name===name);
  assert(entry&&record&&asset&&item,id);
  assert.equal(entry.name,name);
  assert.equal(entry.gitBlob,gitBlob);
  assert.equal(entry.sha256,sha);
  assert.equal(entry.path,"assets/items/charms/"+id+".webp");
  assert.equal(asset.sha256,sha);assert.equal(asset.gitBlob,gitBlob);
  assert.equal(asset.status,"VERIFIED");assert.equal(asset.visualReviewStatus,"APPROVED");
  assert.deepEqual(record.assets,[asset.id]);
  assert.equal(record.state,"PARTIAL");
  assert.equal(item.img,"systems/hk-rpg/"+entry.path);
  assert(item.system.description.length>0);
  const bytes=readFileSync(new URL("../"+entry.path,import.meta.url));
  assert.equal(createHash("sha256").update(bytes).digest("hex"),sha);
  assert.equal(bytes.toString("ascii",0,4),"RIFF");assert.equal(bytes.toString("ascii",8,16),"WEBPVP8X");
  assert((bytes[20]&0x10)!==0,"WebP transparency feature flag");
  assert.equal(bytes.readUIntLE(24,3)+1,256);assert.equal(bytes.readUIntLE(27,3)+1,256);
 }
 assert.equal(decisions.visualStyle.currentReviewCheckpoint.approvedTotal,182);
 assert.equal(decisions.visualStyle.currentReviewCheckpoint.currentlyInGit,182);
 assert.equal(decisions.visualStyle.currentReviewCheckpoint.remainingUnapproved,58);
});
