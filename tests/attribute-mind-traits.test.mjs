import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {attributeTraitBase,initiativeTraitDice} from "../module/mechanics/attribute-traits.js";
import {inspectTraitSelections} from "../module/mechanics/trait-selection.js";
import {calculateEffectiveSystem} from "../module/mechanics/effects.js";
const read=p=>JSON.parse(readFileSync(new URL("../"+p,import.meta.url),"utf8"));
const seeds=read("data/rules-core.json").items.trait,index=read("data/trait-source-index.json"),registry=read("data/content-registry.json");
const item=(name,id,choice="",extra={})=>{const row=structuredClone(seeds.find(r=>r.name===name));return {id,name,type:"trait",system:{...row.system,traitSelection:{choice},...extra}};};
const actor=(items,stats={})=>({items,system:{stats:{pow:{value:3,half:0},grace:{value:3,half:0},shell:{value:3,half:0},insight:{value:3,half:0},...stats},meta:{size:"medium",speed:6,hunger:4,fright:1,appeal:1},pools:{heart:{value:7,max:7},satiety:{value:0,max:10}}}});
test("source coverage: all three first groups have stable PARTIAL cards",()=>{
 assert.equal(seeds.length,109);assert.equal(index.missing,22);
 for(const [section,count] of [["natural",26],["attributes",22],["mind",10]])assert.equal(seeds.filter(r=>r.system.traitSpec.section===section).length,count);
 const added=registry.records.filter(r=>/^trait-00(4[7-9]|5[0-8])$/.test(r.id));
 assert.equal(added.length,12);assert(added.every(r=>r.state==="PARTIAL"&&r.assets.length===0&&r.locator));
});
test("bookworm converts base before other trait effects, preserves half and never writes base",()=>{
 const a=actor([item("Книжный Червь","a","Мощь"),item("Проницательный","b")],{insight:{value:2,half:1}});
 const before=JSON.stringify(a),e=calculateEffectiveSystem(a);
 assert.deepEqual(e.stats.insight,{value:4,half:1});
 assert.deepEqual(e.stats.pow,{value:1,half:1});
 assert.equal(JSON.stringify(a),before);
});
test("all five base transformations, choices and speed are derived once",()=>{
 let a=actor([item("Книжный Червь","a","Панцирь")]);let e=calculateEffectiveSystem(a);
 assert.equal(e.stats.insight.value,4);assert.equal(e.stats.shell.value,2);
 a=actor([item("Тяжелый Панцирь","a","Скорость"),item("Быстрый","b")]);e=calculateEffectiveSystem(a);
 assert.equal(e.stats.shell.value,4);assert.equal(e.meta.speed,6);assert.equal(e.attributeTraits.bodyWeightBonus,1);
 e=calculateEffectiveSystem(actor([item("Тяжелый Панцирь","a","Грация")]));assert.equal(e.stats.grace.value,2);
 e=calculateEffectiveSystem(actor([item("Сконцентрированная Мощь","a")]));assert.equal(e.stats.pow.value,4);assert.equal(e.stats.grace.value,2);
 e=calculateEffectiveSystem(actor([item("Тонкая Грация","a")]));assert.equal(e.stats.grace.value,4);assert.equal(e.stats.pow.value,2);
 e=calculateEffectiveSystem(actor([item("Ученый","a")]));assert.equal(e.stats.insight.value,4);
});
test("missing choice, conflicting transfers and fixed statblocks never silently rewrite base",()=>{
 const a=actor([item("Книжный Червь","a","Мощь"),item("Сконцентрированная Мощь","b")]);
 const p=attributeTraitBase(a);assert.deepEqual(p.stats,{});assert.equal(p.warnings.length,2);
 a.items=[item("Книжный Червь","a","Скорость")];assert.equal(attributeTraitBase(a).warnings.length,1);
 a.items=[item("Книжный Червь","a","Мощь")];a.system.kind="npc";assert.deepEqual(attributeTraitBase(a).stats,{});
});
test("hauler costs 1/2/2, +1 carry per copy, explicit edits retained",()=>{
 const a=actor([item("Жук-тягач","a"),item("Жук-тягач","b"),item("Жук-тягач","c")]);
 const before=JSON.stringify(a),p=inspectTraitSelections(a);
 assert.deepEqual(p.rows.map(r=>r.hunger),[1,2,2]);
 assert.equal(calculateEffectiveSystem(a).meta.hunger,9);
 assert.equal(attributeTraitBase(a).carryBonus,3);
 assert.equal(JSON.stringify(a),before);
 a.items[2].system.hunger=4;assert.equal(inspectTraitSelections(a).rows[2].hunger,4);
 a.items.push(item("Жук-тягач","d"));assert.equal(attributeTraitBase(a).carryBonus,3);
 assert(inspectTraitSelections(a).warnings.some(w=>w.code==="repeat-limit"));
});
test("initiative dice are separate from Grace and fixed NPC values",()=>{
 const a=actor([item("Мечтатель","a")]);assert.equal(initiativeTraitDice(a),-2);
 assert.equal(calculateEffectiveSystem(a).stats.grace.value,3);
 a.items=[item("Увлеченный","b")];assert.equal(initiativeTraitDice(a),2);
 a.items.push(item("Мечтатель","a"));assert.equal(initiativeTraitDice(a),0);
 a.items=[item("Увлеченный","b")];a.system.kind="creature";assert.equal(initiativeTraitDice(a),0);
});
test("Tool-user resolves only a real Wild parent; poverty/spoiled do not change existing Geo",()=>{
 const a=actor([item("Инструментолог","a")]);assert(inspectTraitSelections(a).warnings.some(w=>w.code==="missing-parent"));
 a.items.push(item("Дикий","b"));assert.equal(inspectTraitSelections(a).subCount,1);
 a.system.meta.geo=200;a.items.push(item("Обездоленный","c"),item("Избалованный","d"));
 const before=JSON.stringify(a);calculateEffectiveSystem(a);assert.equal(JSON.stringify(a),before);
});
test("integration uses carry bonus and initiative-only dice",()=>{
 const file=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 assert.match(file("module/documents/actor.js"),/Math\.floor\(rawPow\)\+s\.effective\.attributeTraits\.carryBonus/);
 const hk=file("module/hk.js"),init=hk.slice(hk.indexOf("async rollInitiative("),hk.indexOf("async rollWeaponAttack("));
 assert.match(init,/initiativeTraitDice\(actor\)/);
 assert.match(file("templates/item-generic-sheet.hbs"),/traitChoiceOptions/);
});

test("non-overlapping exchanges coexist; values above the target are not lowered",()=>{
 const a=actor([item("Книжный Червь","a","Панцирь"),item("Сконцентрированная Мощь","b")]);
 const e=calculateEffectiveSystem(a);assert.equal(e.stats.insight.value,4);assert.equal(e.stats.shell.value,2);assert.equal(e.stats.pow.value,4);assert.equal(e.stats.grace.value,2);
 const b=actor([item("Ученый","s")],{insight:{value:5,half:1}});
 assert.deepEqual(calculateEffectiveSystem(b).stats.insight,{value:5,half:1});
 const c=actor([item("Книжный Червь","w","Панцирь")],{insight:{value:1,half:0},shell:{value:2,half:0}});
 assert.equal(attributeTraitBase(c).warnings.length,1);assert.deepEqual(attributeTraitBase(c).stats,{});
});
