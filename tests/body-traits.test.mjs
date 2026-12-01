import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {bodyTraits} from "../module/mechanics/body-traits.js";
import {attributeTraitBase} from "../module/mechanics/attribute-traits.js";
import {calculateEffectiveSystem,conditionalTraitModifiers} from "../module/mechanics/effects.js";
import {inspectTraitSelections} from "../module/mechanics/trait-selection.js";
import {planRest} from "../module/mechanics/rest.js";
const read=p=>JSON.parse(readFileSync(new URL("../"+p,import.meta.url),"utf8"));
const seeds=read("data/rules-core.json").items.trait;
const index=read("data/trait-source-index.json"),registry=read("data/content-registry.json");
const item=(name,id,selection={},extra={})=>{
 const seed=seeds.find(x=>x.name===name);assert(seed,"missing "+name);
 return {id,name,type:"trait",system:{...structuredClone(seed.system),...extra,traitSelection:selection}};
};
const actor=(items=[],size="medium")=>({items,system:{kind:"bug",stats:{pow:{value:3,half:0},shell:{value:3,half:0},grace:{value:3,half:0},insight:{value:3,half:0}},meta:{size,speed:6,hunger:4,fright:1,appeal:1},pools:{heart:{value:2,max:7},satiety:{value:15,max:20},soul:{value:2,max:3}}}});
test("17 source body cards with exact IDs and no new art, 109/131 in source index",()=>{
 assert.equal(seeds.length,109);assert.equal(index.existing,109);assert.equal(index.missing,22);
 assert.equal(registry.records.length,635);
 const body=seeds.filter(x=>x.system.traitSpec.section==="body");
 assert.equal(body.length,17);
 for(let n=93;n<=109;n++){
  const id="trait-"+String(n).padStart(4,"0"),src="trait-src-"+String(n).padStart(3,"0");
  const e=index.entries.find(x=>x.indexId===src),r=registry.records.find(x=>x.id===id),s=body.find(x=>x.name===e?.name);
  assert(e&&r&&s);
  assert.equal(e.contentId,id);assert.equal(e.status,"EXISTING_PARTIAL");
  assert.equal(r.state,"PARTIAL");assert.deepEqual(r.assets,[]);assert.equal(s.img,undefined);
  assert(s.system.description.includes("Источник: RUS v1.8"));assert(s.system.sourceLocator.includes("Черты"));
 }
 assert.equal(registry.assets.length,285);
});
test("source has exactly two body Hunger values not printed and never invents zero",()=>{
 for(const n of ["Мягкое Тело","Похититель Панциря"]){
  const s=seeds.find(x=>x.name===n).system;
  assert.equal(s.hunger,null);assert.equal(s.traitSpec.costMode,"unprinted");
 }
 const a=actor([item("Мягкое Тело","soft",{social:"appeal"})]);
 assert.equal(inspectTraitSelections(a).hungerComplete,false);
 assert(inspectTraitSelections(a).warnings.some(x=>x.code==="unresolved-hunger"));
 a.items[0].system.hunger=0;a.items[0].system.traitSelection.hungerConfirmed=true;
 assert.equal(inspectTraitSelections(a).rows[0].hunger,0);
 assert.equal(inspectTraitSelections(a).rows[0].appeal,0.5);
});
test("parent hierarchy: second-level Shell Hoarder and Shell Thief need two ancestors",()=>{
 const a=actor([item("Мягкое Тело","soft"),item("Внешний Панцирь","external",{parentId:"soft"}),item("Скряга","hoard",{parentId:"external"}),item("Похититель Панциря","thief",{parentId:"external"})]);
 const p=inspectTraitSelections(a);
 assert.equal(p.subCount,3);
 assert(!p.warnings.some(x=>["missing-parent","missing-ancestor"].includes(x.code)));
 a.items=a.items.filter(i=>i.id!=="soft");
 const broken=inspectTraitSelections(a);
 assert(broken.warnings.some(x=>["missing-parent","missing-ancestor","invalid-parent-chain"].includes(x.code)));
});
test("Acrobat Deploy, Polypod and Tail Fin all require their own parent instances",()=>{
 const a=actor([item("Развёртывание","d"),item("Полипод","p"),item("Хвост Плавник","t")],"large");
 const w=inspectTraitSelections(a).warnings;
 assert.equal(w.filter(x=>x.code==="missing-parent").length,3);
 a.items.push(item("Акробат","a"),item("Больше Ног","legs"),item("Безногий","legless"));
 assert.equal(inspectTraitSelections(a).subCount,3);
});
test("source size rules warn only; no unverified Tiny power or weapon rewrites",()=>{
 const a=actor([item("Кроха","t"),item("Развёртывание","d"),item("Акробат","a")],"medium");
 const before=JSON.stringify(a),p=inspectTraitSelections(a);
 assert.equal(p.warnings.filter(w=>w.code==="invalid-size").length,2);
 assert.equal(JSON.stringify(a),before);
 a.system.meta.size="small";
 assert.equal(inspectTraitSelections(a).warnings.filter(x=>x.code==="invalid-size").length,1);
 a.items.push(item("Сконцентрированная Мощь","pow"));
 assert(inspectTraitSelections(a).warnings.some(x=>x.code==="incompatible-power"));
});
test("Soft Body gives +4 maximum Hearts but never changes base resource or NPC values",()=>{
 const a=actor([item("Мягкое Тело","s",{social:"fright",hungerConfirmed:true},{hunger:0})]);
 const before=JSON.stringify(a),e=calculateEffectiveSystem(a);
 assert.equal(e.pools.heart.max,11);assert.equal(e.pools.heart.value,2);
 assert.equal(e.meta.fright,1.5);
 assert.equal(e.body.softBody,true);assert.equal(JSON.stringify(a),before);
 a.system.kind="npc";assert.equal(calculateEffectiveSystem(a).pools.heart.max,7);
});
test("Soft Body rest +2 Hearts is additive but respects cap, starvation and no-sleep rest",()=>{
 const a=actor([item("Мягкое Тело","s")]),body=bodyTraits(a.items,a.system);
 assert.equal(planRest({heart:2,heartMax:11,sleepActions:0,body}).heart,4);
 assert.equal(planRest({heart:9,heartMax:11,sleepActions:1,body}).heart,11);
 assert.equal(planRest({heart:2,heartMax:11,sleepActions:1,body,physiology:{osmoticAid:true}}).heart,6);
 assert.equal(planRest({heart:2,heartMax:11,long:true,satiety:-100,hunger:20,body}).heart,2);
});
test("More Legs +1 ordinary carrying capacity while Natural Saddle is passenger-only",()=>{
 const a=actor([item("Больше Ног","legs"),item("Природное Седло","saddle")]);
 assert.equal(attributeTraitBase(a).carryBonus,1);
 assert.equal(bodyTraits(a.items,a.system).naturalSaddle,true);
 assert.equal(a.items[1].system.bodyRules.passengerCarryBonus,2);
 a.items.push(item("Больше Ног","legs2"));
 assert.equal(attributeTraitBase(a).carryBonus,1);
 a.items.push(item("Жук-тягач","hauler"));
 assert.equal(attributeTraitBase(a).carryBonus,2);
});
test("Legless −1 Speed, while dodge and displacement modifiers remain GM-contextual",()=>{
 const a=actor([item("Безногий","no")]),before=JSON.stringify(a);
 const e=calculateEffectiveSystem(a);
 assert.equal(e.meta.speed,5);assert.equal(e.body.legless,true);
 assert.equal(a.items[0].system.bodyRules.dodgeDiceDelta,-1);
 assert.equal(a.items[0].system.bodyRules.forcedDisplacementDice,1);
 assert.equal(JSON.stringify(a),before);
 a.system.kind="creature";assert.equal(calculateEffectiveSystem(a).meta.speed,6);
});
test("Soft Body and Incorporeal conflict; body preview avoids disputed auto defense",()=>{
 const a=actor([item("Мягкое Тело","s"),item("Бесплотный","ghost")]);
 const w=inspectTraitSelections(a).warnings;
 assert(w.some(x=>x.code==="incompatible"));
 assert.equal(bodyTraits(a.items,a.system).conflictingSoftBody,true);
 assert.equal(calculateEffectiveSystem(a).pools.heart.max,7);
});
test("Regeneration and External Shell cannot coexist; one arm cannot coexist with no arms",()=>{
 const a=actor([item("Мягкое Тело","s"),item("Внешний Панцирь","ext"),item("Регенерация","regen"),item("Безрукий","no"),item("Одна Рука","one")]);
 const warnings=inspectTraitSelections(a).warnings;
 assert(warnings.filter(x=>x.code==="incompatible").length>=2);
});
test("body attack and migration hooks remain read-only and connected to Foundry flows",()=>{
 const hk=readFileSync(new URL("../module/hk.js",import.meta.url),"utf8");
 const effects=readFileSync(new URL("../module/mechanics/effects.js",import.meta.url),"utf8");
 const attr=readFileSync(new URL("../module/mechanics/attribute-traits.js",import.meta.url),"utf8");
 assert(hk.includes("softBody=bodyTraits(targetActor.items,targetActor.system).softBody"));
 assert(hk.includes("body:bodyTraits(actor.items,actor.system)"));
 assert(effects.includes('key:"pools.heart.max"'));
 assert(attr.includes("extraLegs?1:0"));
});
