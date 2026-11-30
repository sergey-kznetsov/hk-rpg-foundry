/* C2 59-60: exact final approved source, WebP/alpha, item links, no prior-draft substitution. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
const j=p=>JSON.parse(readFileSync(new URL("../"+p,import.meta.url),"utf8"));
const d=j("docs/PROJECT_DECISIONS.json"),registry=j("data/content-registry.json"),items=j("data/items-core.json");
const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
const batch=d.visualStyle.pendingApprovedBatches.find(x=>x.batch==="C2-59-60-v2");
const expected=[
 ["charm-0059","Древняя Сила","58d1a72aad9b4eee820fd2886b8306871edbb1c403299d94829a46fbf8bb179d","e6a5c728422af008eaa5833424653dd5f4934104"],
 ["charm-0060","Ярость Павшего","7893758db154f740a8a406ba973c6a4a2a0814f94277598b5bbd2ebcaf4e2d89","ea7d8e4d37a189f11179e109470d68a78da50ef2"]
];
test("C2 59-60 source is the last owner-approved RGBA sheet (not earlier checkerboard draft)",()=>{
 assert(batch&&batch.visualReviewStatus==="APPROVED"&&batch.publicationStatus==="LINKED"&&batch.linked);
 assert.equal(batch.generationId,"c215d63a-173f-4a38-bb5a-08441bb1b7ea");
 const src=readFileSync(new URL("../"+batch.sourceFile,import.meta.url));
 assert.equal(src.subarray(0,8).toString("hex"),"89504e470d0a1a0a");
 assert.equal(sha(src),"d8eb2cc6b9507c69f97f36cb9a7fc5852b755733107c7ee7e3ea1b04d9a9381d");
 assert.equal(src.readUInt32BE(16),1672);assert.equal(src.readUInt32BE(20),941);
 assert.equal(src[25],6,"source must be an RGBA PNG");
 assert.equal(batch.sourceGitBlob,"ef87656c35856c2cc003f7f624271c60844830b6");
 assert.equal(d.visualStyle.currentReviewCheckpoint.currentArtDraft.supersededBy,"C2-59-60-v2");
});
test("C2 59-60 approved lossless WebP, transparent 256x256 and linked Item descriptions",()=>{
 assert.equal(batch.entries.length,2);
 for(const [id,name,expectedSha,expectedBlob] of expected){
  const e=batch.entries.find(e=>e.contentId===id),a=registry.assets.find(a=>a.id===id+"-icon");
  const r=registry.records.find(r=>r.id===id),s=items.items.charm.find(s=>s.name===name);
  assert(e&&a&&r&&s,id);assert.equal(e.name,name);assert.equal(e.sha256,expectedSha);
  assert.equal(e.gitBlob,expectedBlob);assert.equal(a.gitBlob,expectedBlob);assert.equal(a.sha256,expectedSha);
  assert.equal(a.visualReviewStatus,"APPROVED");assert.equal(a.status,"VERIFIED");
  assert.equal(e.path,"assets/items/charms/"+id+".webp");
  assert.deepEqual(r.assets,[a.id]);assert.equal(r.state,"PARTIAL");
  assert.equal(s.img,"systems/hk-rpg/"+e.path);assert(s.system.description?.length>0);
  const bytes=readFileSync(new URL("../"+e.path,import.meta.url));
  assert.equal(sha(bytes),expectedSha);
  assert.equal(bytes.toString("ascii",0,4),"RIFF");assert.equal(bytes.toString("ascii",8,16),"WEBPVP8L");
  assert.equal(bytes[20],0x2f,"lossless VP8L signature");
  const packed=bytes.readUInt32LE(21);
  assert.equal((packed&0x3fff)+1,256);assert.equal(((packed>>>14)&0x3fff)+1,256);
  assert((packed&(1<<28))!==0,"lossless alpha present");
 }
 assert.equal(d.visualStyle.currentReviewCheckpoint.approvedTotal,184);
 assert.equal(d.visualStyle.currentReviewCheckpoint.currentlyInGit,184);
 assert.equal(d.visualStyle.currentReviewCheckpoint.remainingUnapproved,56);
 assert.equal(d.visualStyle.currentReviewCheckpoint.charmReviewBatches.find(x=>x.batch==="C2").remainingCount,0);
});
