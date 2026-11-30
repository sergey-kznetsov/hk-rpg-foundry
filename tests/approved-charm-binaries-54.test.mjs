import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
const decisions=JSON.parse(readFileSync(new URL("../docs/PROJECT_DECISIONS.json",import.meta.url),"utf8"));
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
 assert.equal(decisions.visualStyle.currentReviewCheckpoint.currentlyInGit,54);
});
