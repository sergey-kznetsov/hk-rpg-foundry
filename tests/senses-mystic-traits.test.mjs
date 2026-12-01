import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {sensoryMysticTraits,facetedRange} from "../module/mechanics/sensory-mystic-traits.js";
import {inspectTraitSelections} from "../module/mechanics/trait-selection.js";
import {planRest} from "../module/mechanics/rest.js";
const read=p=>JSON.parse(readFileSync(new URL("../"+p,import.meta.url),"utf8"));
const seeds=read("data/rules-core.json").items.trait,idx=read("data/trait-source-index.json"),reg=read("data/content-registry.json");
const item=(name,id,selection={})=>{const row=seeds.find(x=>x.name===name);assert(row,"unknown seed "+name);return {id,name,type:"trait",system:{...row.system,traitSelection:selection}};};
const actor=items=>({items,system:{kind:"bug",stats:{shell:{value:3,half:0}},pools:{soul:{value:1,max:3}}}});
test("ten source-backed PARTIAL traits retain unique IDs, book pages and no unapproved images",()=>{
 assert.equal(seeds.length,109);assert.equal(idx.existing,109);assert.equal(idx.missing,22);assert.equal(reg.records.length,635);
 for(let n=83;n<=92;n++){
  const id="trait-"+String(n).padStart(4,"0"),src="trait-src-"+String(n).padStart(3,"0");
  const e=idx.entries.find(x=>x.indexId===src),r=reg.records.find(x=>x.id===id),s=seeds.find(x=>x.name===e?.name);
  assert(e&&r&&s);assert.equal(e.contentId,id);assert.equal(e.status,"EXISTING_PARTIAL");
  assert.equal(r.state,"PARTIAL");assert.deepEqual(r.assets,[]);assert.equal(s.img,undefined);
  assert.match(s.system.description,/Источник: RUS v1\.8, с\. (22|23)/);
 }
});
test("faceted vision modifies ranged reach only; source actor is not mutated",()=>{
 const a=actor([item("Фасеточное Зрение","f")]),before=JSON.stringify(a);
 assert.equal(facetedRange(a,5,"ranged"),6);assert.equal(facetedRange(a,5,"melee"),5);
 assert.equal(facetedRange(actor([]),5,"ranged"),5);assert.equal(JSON.stringify(a),before);
 a.system.kind="npc";assert.equal(facetedRange(a,5,"ranged"),5);
});
test("sense profile is explicit and does not invent environment-based visibility",()=>{
 const a=actor(["Слепой","Чутье","Чувство Вибрации","Тёмное Зрение","Близорукий"].map((n,i)=>item(n,"s"+i)));
 const p=sensoryMysticTraits(a.items,a.system);
 assert(p.blind&&p.scentSense&&p.vibrationSense&&p.darkVision&&p.nearSighted);assert(!p.facetedVision);
});
test("Blind can be chosen as optional parent; neither independent sense consumes subtrait quota",()=>{
 const a=actor([item("Слепой","parent"),item("Чутье","scent"),item("Чувство Вибрации","vib")]);
 assert.equal(inspectTraitSelections(a).subCount,0);
 a.items[1].system.isSubtrait=true;a.items[1].system.traitSelection.parentId="parent";
 assert.equal(inspectTraitSelections(a).subCount,1);
 a.items[1].system.traitSelection.parentId="not-a-bug";
 assert(inspectTraitSelections(a).warnings.some(w=>w.code==="invalid-parent"));
});
test("incorporeal incompatibility and minimum Shell only warn, never rewrite actor",()=>{
 const soft={id:"soft",name:"Мягкое Тело",type:"trait",system:{traitSpec:{sourceId:"trait-src-104"}}};
 const a=actor([item("Бесплотный","ghost"),soft]);a.system.stats.shell.value=1;
 const before=JSON.stringify(a),warnings=inspectTraitSelections(a).warnings;
 assert(warnings.some(w=>w.code==="incompatible"));assert(warnings.some(w=>w.code==="minimum-shell"));
 assert.equal(JSON.stringify(a),before);
});
test("kindred Souls require explicit linked bug but do not forge transaction",()=>{
 const a=actor([item("Родственные души","partner")]);
 assert(inspectTraitSelections(a).warnings.some(w=>w.code==="missing-choice"));
});
test("Pale Fuzz adds exactly one soul after rest or reports manual Glory at cap",()=>{
 const base={satiety:12,hunger:10,soul:1,soulMax:3,heart:4,heartMax:7,mystic:{paleFuzz:true}};
 assert.equal(planRest({...base,sleepActions:0}).soul,2);
 assert.equal(planRest({...base,sleepActions:0}).glorySoulManual,false);
 assert.equal(planRest({...base,soul:3,sleepActions:0}).glorySoulManual,true);
 assert.equal(planRest({...base,sleepActions:1}).glorySoulManual,true);
 assert.equal(planRest({...base,mystic:{},sleepActions:0}).soul,1);
});
test("Pale Fuzz does not revive starving bugs or create absent soul maximum",()=>{
 const p={long:true,satiety:-99,hunger:10,soul:1,soulMax:3,mystic:{paleFuzz:true}};
 assert.equal(planRest(p).soul,1);assert.equal(planRest(p).glorySoulManual,false);
 assert.equal(planRest({...p,long:false,satiety:20,soulMax:0}).glorySoulManual,false);
});
test("Foundry attack and rest controllers consume the new pure calculations",()=>{
 const hk=readFileSync(new URL("../module/hk.js",import.meta.url),"utf8");
 assert(hk.includes("facetedRange(actor,mode.range,mode.kind)"));
 assert(hk.includes("mystic:sensoryMysticTraits(actor.items,actor.system)"));
 assert(hk.includes("glorySoulManual"));
});
