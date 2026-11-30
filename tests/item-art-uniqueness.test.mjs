import test from "node:test";
import assert from "node:assert/strict";
import {itemArtErrors} from "../scripts/item-art-uniqueness.mjs";
const a=(id,hash,path)=>({kind:"icon",contentId:id,sha256:hash.repeat(64),path:"assets/items/"+path+".webp",visualReviewStatus:"APPROVED"});
const x=a("charm-0001","a","charms/charm-0001"),y=a("charm-0002","b","charms/charm-0002");
const batch=(entries,status="COMMITTED")=>({visualReviewStatus:"APPROVED",publicationStatus:status,entries});
const check=(assets,batches,tracked,bytes)=>itemArtErrors({assets},batches,tracked,p=>bytes[p]);
test("same verified item file in manifest and registry is idempotent",()=>{
 assert.deepEqual(check([x],[batch([x])],[x.path],{[x.path]:x.sha256}),[]);
});
test("duplicate approved IDs, paths and identical bytes are rejected",()=>{
 assert(check([], [batch([x,x])],[x.path],{[x.path]:x.sha256}).some(e=>e.reason==="duplicate-approved-content-id"));
 assert(check([x,{...y,path:x.path.toUpperCase()}],[],[x.path],{[x.path]:x.sha256}).some(e=>e.reason==="conflicting-path"));
 assert(check([x,{...y,sha256:x.sha256}],[],[x.path,y.path],{[x.path]:x.sha256,[y.path]:x.sha256}).some(e=>e.reason==="duplicate-image-bytes"));
 assert(check([], [batch([x,{...y,sha256:x.sha256}],"BLOCKED")],[],{}).some(e=>e.reason==="duplicate-image-bytes"));
});
test("untracked, unaccounted and changed binaries are rejected",()=>{
 assert(check([x],[],[],{}).some(e=>e.reason==="missing-tracked-image"));
 assert(check([],[],[x.path],{}).some(e=>e.reason==="unaccounted-item-image"));
 assert(check([x],[],[x.path],{[x.path]:y.sha256}).some(e=>e.reason==="image-hash-mismatch"));
});
test("different legacy REWORK file does not become a second active icon",()=>{
 const legacy={...x,path:"assets/items/legacy/charm-0001.webp",sha256:"c".repeat(64),visualReviewStatus:"REWORK"};
 assert.deepEqual(check([legacy,x],[batch([x])],[legacy.path,x.path],{[legacy.path]:legacy.sha256,[x.path]:x.sha256}),[]);
 assert(check([x,{...legacy,visualReviewStatus:"APPROVED"}],[],[legacy.path,x.path],{[legacy.path]:legacy.sha256,[x.path]:x.sha256}).some(e=>e.reason==="multiple-active-icons"));
});
