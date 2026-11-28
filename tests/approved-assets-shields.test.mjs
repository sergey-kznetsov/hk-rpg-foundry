import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {planLibrary,planEmbeddedLibrary} from "../module/content/library-sync.js";
import {validateRegistry,checkSeedCoverage} from "../module/content/registry.js";
const load=n=>JSON.parse(readFileSync(new URL("../data/"+n+".json",import.meta.url),"utf8"));
const names=["items-core","rules-core","actors-npcs","actors-creatures","manual-actors-core"];
const seeds=Object.fromEntries(names.map(n=>[n,load(n)])),registry=load("content-registry"),baseline=load("legacy-item-baseline-0.4.12");
const armor=registry.records.filter(r=>r.type==="armor"),shields=seeds["items-core"].items.shield;
test("all approved armor icons match their registry and bytes",()=>{
 for(const r of armor){const a=registry.assets.find(x=>x.contentId===r.id),seed=seeds["items-core"].items.armor.find(x=>x.name===r.name);
 assert.equal(seed.img,"systems/hk-rpg/"+a.path);assert.equal(r.assets[0],a.id);assert.equal(a.status,"VERIFIED");
 assert.equal(createHash("sha256").update(readFileSync(new URL("../"+a.path,import.meta.url))).digest("hex"),a.sha256);}
});
test("registry and source seeds match",()=>{assert.equal(validateRegistry(registry).errors.length,0);assert.equal(checkSeedCoverage(registry,seeds).length,0)});
const doc=(r,img)=>({documentName:"Item",raw:{_id:r.id,type:"armor",name:r.name,img,flags:{"hk-rpg":{sourceKey:r.legacyKey,importedAt:"old"}},system:{source:seeds["items-core"].source}}});
test("first verified icon replaces only recognized default",()=>{const p=planLibrary(registry,seeds,baseline,[doc(armor[0],"icons/svg/item-bag.svg")]);assert.equal(p.operations[0].patch.img,seeds["items-core"].items.armor[0].img)});
test("custom image remains untouched",()=>{const p=planLibrary(registry,seeds,baseline,[doc(armor[0],"worlds/test/custom.webp")]);assert.equal(p.operations[0].patch.img,undefined);assert.equal(p.conflicts.some(x=>x.path==="img"),true)});
test("verified icon migrates on embedded copy",()=>{const p=planEmbeddedLibrary(registry,seeds,baseline,[{_id:"a",items:[doc(armor[0],"icons/svg/item-bag.svg").raw]}]);assert.equal(p.operations[0].patch.img,seeds["items-core"].items.armor[0].img)});
test("four base shield profiles correspond to p.94",()=>{assert.deepEqual(shields.map(x=>[x.system.quality,x.system.weight,x.system.price,x.system.hands]),[[1,0,50,1],[3,1,100,1],[2,1,150,1],[0,2,200,1]]);assert.equal(shields[0].system.defense.parryGraceAtLeastPowBonus,1);assert.equal(shields[2].system.defense.rangedCoverFraction,0.25);assert.equal(shields[3].system.defense.durability.max,4);assert.equal(shields[3].system.defense.absorption,4);assert.equal(shields[3].system.defense.absorbDice,3);assert.equal(shields[3].system.defense.largeWeight,3)});
