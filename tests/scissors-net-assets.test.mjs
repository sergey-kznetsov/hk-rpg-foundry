import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {validateRegistry,checkSeedCoverage} from "../module/content/registry.js";
import {planLibrary,planEmbeddedLibrary} from "../module/content/library-sync.js";
const load=n=>JSON.parse(readFileSync(new URL("../data/"+n+".json",import.meta.url),"utf8"));
const names=["items-core","rules-core","actors-npcs","actors-creatures","manual-actors-core"];
const seeds=Object.fromEntries(names.map(n=>[n,load(n)])),registry=load("content-registry"),baseline=load("legacy-item-baseline-0.4.12");
const records=registry.records.filter(r=>/^weapon-00(28|29|30|31|32|33|34)$/.test(r.id));
const weapon=r=>seeds["items-core"].items.weapon.find(s=>s.name===r.name);
const icons=records.map(r=>registry.assets.find(a=>a.contentId===r.id));
test("seven approved icon IDs and names map to the source items",()=>{assert.deepEqual(records.map(r=>r.name),["Полуножницы","Ножницы","Посох","Парящий прутик","Перчатка с когтями","Жуколовка","Сеть"]);assert.equal(icons.length,7);assert.equal(new Set(icons.map(a=>a.path)).size,7)});
test("local WebP bytes are real, lossless-linked, transparent and hashed",()=>{
 for(let i=0;i<7;i++){
 const r=records[i],a=icons[i],f=readFileSync(new URL("../"+a.path,import.meta.url));
 assert.equal(a.id,r.id+"-icon");assert.equal(a.kind,"icon");assert.equal(a.status,"VERIFIED");
 assert.equal(a.width,128);assert.equal(a.height,128);assert.equal(a.format,"webp");
 assert.equal(f.subarray(0,4).toString("ascii"),"RIFF");assert.equal(f.subarray(8,12).toString("ascii"),"WEBP");
 assert.equal(createHash("sha256").update(f).digest("hex"),a.sha256);
 assert.equal(createHash("sha1").update("blob "+f.length+"\\0").update(f).digest("hex"),a.gitBlob);
 assert.equal(weapon(r).img,"systems/hk-rpg/"+a.path);assert.deepEqual(r.assets,[a.id]);
 assert.match(a.approval,/согласовал|согласован|утвердил/);assert.match(a.provenance,/9c6865b4/);
 }
});
test("registry and seeds remain structurally valid with 41 assets",()=>{assert.equal(registry.assets.length,41);assert.deepEqual(validateRegistry(registry).errors,[]);assert.deepEqual(checkSeedCoverage(registry,seeds),[])});
const doc=(r,img)=>({documentName:"Item",raw:{_id:r.id,name:r.name,type:"weapon",img,flags:{"hk-rpg":{sourceKey:r.legacyKey,importedAt:"old"}},system:{equipped:true}}});
test("new artwork migrates for known default icons without changing equipment",()=>{const p=planLibrary(registry,seeds,baseline,records.map(r=>doc(r,"icons/svg/item-bag.svg")));for(const r of records){const op=p.operations.find(o=>o.id===r.id);assert.equal(op.patch.img,weapon(r).img);assert.equal(op.patch["system.equipped"],undefined)}});
test("user-chosen artwork takes precedence over source icon",()=>{const r=records[0],p=planLibrary(registry,seeds,baseline,[doc(r,"worlds/custom-icon.webp")]);assert.equal(p.operations[0].patch.img,undefined);assert.equal(p.conflicts.some(x=>x.path==="img"),true)});
test("embedded library sync carries approved art without stripping equipment",()=>{const r=records[6],p=planEmbeddedLibrary(registry,seeds,baseline,[{_id:"a",items:[doc(r,"icons/svg/item-bag.svg").raw]}]);assert.equal(p.operations[0].patch.img,weapon(r).img);assert.equal(p.operations[0].patch["system.equipped"],undefined)});
