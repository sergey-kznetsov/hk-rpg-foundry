import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {movementDefenseTraits,stealthRerollsPreview,resilientSoakPreview} from "../module/mechanics/movement-defense-traits.js";
import {inspectTraitSelections} from "../module/mechanics/trait-selection.js";
import {calculateEffectiveSystem} from "../module/mechanics/effects.js";
const read=p=>JSON.parse(readFileSync(new URL("../"+p,import.meta.url),"utf8"));
const seeds=read("data/rules-core.json").items.trait,index=read("data/trait-source-index.json"),registry=read("data/content-registry.json");
const item=(name,id,selection={},extras={})=>{
 const seed=seeds.find(x=>x.name===name);
 assert(seed,"source Item missing: "+name);
 return {id,name,type:"trait",system:{...structuredClone(seed.system),...extras,traitSelection:selection}};
};
const actor=(items=[])=>({items,system:{
 kind:"bug",stats:{pow:{value:3,half:0},grace:{value:3,half:0},shell:{value:3,half:0},insight:{value:3,half:0}},
 meta:{size:"medium",speed:6,hunger:4,fright:1,appeal:1,marks:{value:0,max:3}},
 pools:{heart:{value:4,max:7},soul:{value:2,max:3},satiety:{value:12,max:20}}
}});
test("all 131 book traits imported, final 22 PARTIAL cards use source locators and no new art",()=>{
 assert.equal(seeds.length,131);assert.equal(index.count,131);
 assert.equal(index.existing,131);assert.equal(index.missing,0);
 assert.equal(registry.records.length,755);
 assert.equal(seeds.filter(s=>s.system.traitSpec.section==="movement").length,11);
 assert.equal(seeds.filter(s=>s.system.traitSpec.section==="defense").length,11);
 for(let n=110;n<=131;n++){
  const src="trait-src-"+String(n).padStart(3,"0"),id="trait-"+String(n).padStart(4,"0");
  const entry=index.entries.find(e=>e.indexId===src),reg=registry.records.find(r=>r.id===id);
  assert(entry&&reg);assert.equal(entry.contentId,id);assert.equal(entry.status,"EXISTING_PARTIAL");
  const seed=seeds.find(s=>s.name===entry.name);
  assert(seed);assert.equal(reg.state,"PARTIAL");assert.deepEqual(reg.assets,[]);
  assert.equal(seed.system.hunger,entry.hunger);assert.equal(seed.system.traitSpec.sourceId,src);
  assert.equal(reg.locator,seed.system.sourceLocator);assert.match(seed.system.description,/Источник: RUS v1\.8, с\. (25|26|27)/);
  assert.equal(seed.img,undefined);
 }
 assert.equal(registry.assets.length,285);
});
test("previous body traits have no accidentally inherited Incorporeal Shell minimum",()=>{
 const body=seeds.filter(x=>x.system.traitSpec.section==="body");
 assert.equal(body.length,17);
 assert(body.every(s=>s.system.traitSpec.minShell===undefined));
 assert.equal(seeds.find(s=>s.name==="Бесплотный").system.traitSpec.minShell,2);
});
test("Aerial Hunger is unprinted: only explicit master confirmation makes it numeric",()=>{
 const s=seeds.find(x=>x.name==="Воздушный").system;
 assert.equal(s.hunger,null);assert.equal(s.traitSpec.costMode,"unprinted");
 const a=actor([item("Малый Полёт","flight"),item("Воздушный","aerial",{parentId:"flight"})]);
 const result=inspectTraitSelections(a);
 assert.equal(result.hungerComplete,false);
 assert(result.warnings.some(w=>w.code==="unresolved-hunger"));
 a.items[1].system.hunger=0;a.items[1].system.traitSelection.hungerConfirmed=true;
 assert.equal(inspectTraitSelections(a).hungerComplete,true);
});
test("Flying subtraits need actual Small Flight parent; Underwater Breathing does not",()=>{
 const a=actor([item("Надкрылья","wing"),item("Полет","fly"),item("Воздушный","air"),item("Дыхание Под Водой","breath")]);
 const missing=inspectTraitSelections(a).warnings;
 assert.equal(missing.filter(w=>w.code==="missing-parent").length,3);
 assert.equal(inspectTraitSelections(a).rows.find(r=>r.name==="Дыхание Под Водой").subtrait,false);
 a.items.push(item("Малый Полёт","parent"),item("Плавание","swim"));
 const selected=inspectTraitSelections(a);
 assert.equal(selected.rows.filter(r=>r.subtrait).length,3);
 a.items[3].system.isSubtrait=true;a.items[3].system.traitSelection.parentId="swim";
 assert.equal(inspectTraitSelections(a).rows.filter(r=>r.subtrait).length,4);
});
test("Rolling Dash permits either Defensive Ball or External Shell, not unchosen both",()=>{
 const a=actor([item("Катящийся Рывок","dash")]);
 assert(inspectTraitSelections(a).warnings.some(w=>w.code==="missing-parent"));
 a.items.push(item("Защитный Клубок","ball"),item("Мягкое Тело","soft"),item("Внешний Панцирь","shell",{parentId:"soft"}));
 const mixed=inspectTraitSelections(a);
 assert(mixed.warnings.some(w=>w.name==="Катящийся Рывок"&&w.code==="ambiguous-parent"));
 a.items[0].system.traitSelection.parentId="ball";
 assert.equal(inspectTraitSelections(a).rows[0].parentId,"ball");
 a.items[0].system.traitSelection.parentId="shell";
 assert.equal(inspectTraitSelections(a).rows[0].parentId,"shell");
});
test("Camouflage terrain and Resilient damage choice require explicit source selections",()=>{
 const a=actor([item("Камуфляж","c",{choice:"Скалы"}),item("Устойчивый","r",{choice:"Огонь"})]);
 assert.equal(stealthRerollsPreview(a,"скалы"),2);
 assert.equal(stealthRerollsPreview(a,"пещера"),0);
 assert.equal(stealthRerollsPreview(a,""),0);
 assert.equal(resilientSoakPreview(a,"огонь"),4);
 assert.equal(resilientSoakPreview(a,"острый"),0);
 assert.equal(resilientSoakPreview(a,""),0);
 assert.equal(JSON.stringify(a).includes("manualResolution"),true);
 a.system.kind="npc";
 assert.equal(stealthRerollsPreview(a,"скалы"),0);
 assert.equal(resilientSoakPreview(a,"огонь"),0);
});
test("Active Camouflage extends terrain preview only with a valid parent",()=>{
 const a=actor([item("Камуфляж","cam",{choice:"скалы"}),item("Активный Камуфляж","active",{parentId:"cam"})]);
 assert.equal(stealthRerollsPreview(a,"болото"),2);
 a.items=a.items.filter(i=>i.id!=="cam");
 assert.equal(stealthRerollsPreview(a,"болото"),0);
});
test("Aerial −2 ground Speed applies once only with Small Flight; no NPC updates",()=>{
 const a=actor([item("Малый Полёт","parent"),item("Воздушный","aerial",{parentId:"parent"})]);
 const original=JSON.stringify(a),effective=calculateEffectiveSystem(a);
 assert.equal(effective.meta.speed,4);
 assert.equal(effective.movementDefense.flightSpeedBonus,2);
 assert.equal(JSON.stringify(a),original);
 a.items.push(item("Воздушный","aerial2",{parentId:"parent"}));
 assert.equal(calculateEffectiveSystem(a).meta.speed,4);
 a.items=a.items.filter(i=>i.id!=="parent");
 assert.equal(calculateEffectiveSystem(a).meta.speed,6);
 a.system.kind="creature";assert.equal(calculateEffectiveSystem(a).meta.speed,6);
});
test("Elytra applies −1 Shell only while explicitly deployed and has Small Flight",()=>{
 const a=actor([item("Малый Полёт","parent"),item("Надкрылья","w",{parentId:"parent"})]);
 assert.equal(calculateEffectiveSystem(a).stats.shell.value,3);
 a.items[1].system.traitSelection.active=true;
 assert.equal(calculateEffectiveSystem(a).stats.shell.value,2);
 a.items=a.items.filter(i=>i.id!=="parent");
 assert.equal(calculateEffectiveSystem(a).stats.shell.value,3);
});
test("flight, poison, shield and magic defenses never consume resources in preview",()=>{
 const a=actor(["Малый Полёт","Прыгающий","Блокирующие Руки","Ядовитый","Токсичная Кровь","Внешний Слой","Защитный Клубок"].map((n,i)=>item(n,"t"+i)));
 const before=JSON.stringify(a);
 const p=movementDefenseTraits(a);assert(p.flight);
 assert.equal(p.defensiveBall,true);
 assert.equal(stealthRerollsPreview(a,"лес"),0);
 assert.equal(resilientSoakPreview(a,"яд"),0);
 assert.equal(JSON.stringify(a),before);
 const poison=seeds.find(s=>s.name==="Ядовитый").system.defenseRules;
 assert.equal(poison.biteRetaliationPerTurn,1);
 assert.equal(poison.manualResolution,true);
});
test("required selections for Mimicry and Resilience remain warnings without writes",()=>{
 const a=actor([item("Мимикрия","m"),item("Устойчивый","r")]);
 const before=JSON.stringify(a),warnings=inspectTraitSelections(a).warnings;
 assert.equal(warnings.filter(w=>w.code==="missing-choice").length,2);
 assert.equal(JSON.stringify(a),before);
});
test("Foundry-derived application is explicit, no implicit world Actor writes",()=>{
 const eff=readFileSync(new URL("../module/mechanics/effects.js",import.meta.url),"utf8");
 assert(eff.includes('key:"meta.speed",mode:"add",value:movementDefense.groundSpeedDelta'));
 assert(eff.includes('key:"stats.shell.value",mode:"add",value:movementDefense.deployedShellDelta'));
});
