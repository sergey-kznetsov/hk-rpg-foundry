import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {artRequirements,previewArtRequirements} from "../module/mechanics/art-requirements.js";
import {isStandaloneTechnique,preparedTechniques} from "../module/mechanics/technique-kind.js";
import {verifiedWizardSourceItems} from "../module/mechanics/character-wizard-source-catalog.js";
import {previewMilestoneTechniques} from "../module/mechanics/milestone-source-grants.js";
import {validateRegistry,checkSeedCoverage} from "../module/content/registry.js";
const json=p=>JSON.parse(readFileSync(new URL("../data/"+p+".json",import.meta.url),"utf8"));
const registry=json("content-registry"),rules=json("rules-core");
const seeds=Object.fromEntries(["items-core","rules-core","actors-npcs","actors-creatures","manual-actors-core"].map(p=>[p,json(p)]));
const catalog=verifiedWizardSourceItems({registry,books:[{seed:"items-core",data:seeds["items-core"]},{seed:"rules-core",data:rules}],types:new Set(["art","weapon","shield","path","spell"])});
const arts=catalog.filter(i=>i.type==="art"&&isStandaloneTechnique(i));
const art=name=>arts.find(i=>i.name===name);
const equip=(name)=>{const i=structuredClone(catalog.find(i=>["weapon","shield"].includes(i.type)&&i.name===name));i.id="equipped-"+name;i.system.equipped=true;return i;};
const preview=(name,items=[])=>previewArtRequirements({items},art(name));
test("49 independent Arts with stable source IDs; 9 legacy Path abilities excluded",()=>{
 assert.equal(arts.length,49);assert.equal(rules.items.art.length,58);
 assert.equal(arts.filter(i=>artRequirements(i)).length,49);
 assert.equal(catalog.filter(i=>i.type==="art"&&!isStandaloneTechnique(i)).length,9);
 assert.equal(arts.filter(i=>Number(i.flags["hk-rpg"].contentId.split("-")[1])>=25).length,34);
 assert(arts.every(i=>i.system.manualResolution===true&&!i.system.prepared));
 assert.equal(preparedTechniques(arts.map(i=>({...i,system:{...i.system,prepared:true}}))).length,49);
});
test("registry and explicit source coverage unchanged except 34 new PARTIAL Arts",()=>{
 assert.equal(registry.records.length,755);assert.equal(registry.records.filter(r=>r.state==="PARTIAL").length,556);
 assert.equal(registry.assets.filter(a=>a.visualReviewStatus==="APPROVED").length,281);
 assert.deepEqual(validateRegistry(registry).errors,[]);
 assert.deepEqual(checkSeedCoverage(registry,seeds),[]);
 for(const i of arts.filter(i=>Number(i.flags["hk-rpg"].contentId.split("-")[1])>=25)){
  const r=registry.records.find(r=>r.id===i.flags["hk-rpg"].contentId);assert.equal(r.state,"PARTIAL");assert.deepEqual(r.assets,[]);assert.equal(r.locator,i.system.sourceLocator);
  assert.equal(i.system.rank,1);assert.equal(i.system.prepared,false);
 }
});
test("source column separation: Shockwave and Animal Instinct have distinct effects and costs",()=>{
 assert.deepEqual(art("Ударная Волна").system.artRules.weaponAlternatives,["fang"]);
 assert.match(art("Ударная Волна").system.description,/3 и длиной 4 клетки/);
 assert.equal(art("Ударная Волна").system.artRules.statCost,undefined);
 assert.equal(art("Животный инстинкт").system.artRules.statCost.shell,1);
 assert.match(art("Животный инстинкт").system.description,/без сознания до конца сцены/);
});
test("alternative weapon classes are OR; hybrid weapons match both Arts",()=>{
 const nail=equip("Гвоздь"),needle=equip("Игла"),hybrid=equip("Шпилька");
 assert.equal(preview("Пронзание",[nail]).status,"matched");
 assert.equal(preview("Пронзание",[needle]).status,"matched");
 assert.equal(preview("Разящий Циклон",[hybrid]).status,"matched");
 assert.equal(preview("Крикетный Удар",[hybrid]).status,"matched");
 assert.equal(preview("Разящий Циклон",[needle]).status,"no-equipped-match");
 nail.system.equipped=false;assert.equal(preview("Разящий Циклон",[nail]).status,"no-equipped-match");
});
test("specific net and bugcatcher differ from arbitrary sling or hook",()=>{
 assert.equal(preview("Удавка",[equip("Сеть")]).status,"matched");
 assert.equal(preview("Удавка",[equip("Жуколовка")]).status,"matched");
 assert.equal(preview("Удавка",[equip("Праща"),equip("Крюк")]).status,"contextual");
 assert.equal(preview("Захват Муравльва",[]).status,"contextual");
});
test("shield, reach and contextual requirements stay read-only",()=>{
 const shield=structuredClone(catalog.find(i=>i.type==="shield"));shield.id="s";shield.system.equipped=true;
 assert.equal(preview("Бросок Бальдра",[shield]).status,"matched");
 shield.system.equipped=false;assert.equal(preview("Бросок Бальдра",[shield]).status,"no-equipped-match");
 assert.equal(preview("Быстрая Рука",[equip("Гвоздь-копье")]).status,"matched");
 assert.equal(preview("Шквал Удачи",[equip("Булавка")]).status,"contextual");
 assert.equal(preview("Взвешенный Удар",[equip("Великий гвоздь")]).status,"contextual");
 assert.equal(preview("Всплеск Отчаяния",[]).status,"contextual");
 assert.equal(preview("Ралли",[]).status,"no-class-restriction");
});
test("explicit variable, conditional, characteristic and item costs are not treated as free",()=>{
 assert.equal(art("Берсерк").system.cost.stam,null);
 assert.equal(preview("Берсерк").costMode,"concentration");
 assert.equal(preview("Великий Заряд").costMode,"variable");
 assert.equal(preview("Паучий Выстрел").extraCost,"1 ловушка");
 assert.match(preview("Животный инстинкт").extraCost,/Панцирь/);
 assert.match(preview("Солнечное Сплетение").extraCost,/без Души/);
 assert.equal(art("Взвешенный Удар").system.cost.stam,0);
});
test("unknown metadata, old abilities and invalid class tags never claim applicability",()=>{
 assert.equal(artRequirements(catalog.find(i=>i.type==="art"&&!isStandaloneTechnique(i))),null);
 const invalid=structuredClone(art("Разящий Циклон"));invalid.system.artRules.weaponAlternatives=["unknown"];
 assert.equal(previewArtRequirements({items:[]},invalid).documented,false);
});
test("new Arts use existing milestone learning and shared preparation rather than extra grants",()=>{
 const a={isOwner:true,system:{kind:"character"},items:[],flags:{"hk-rpg":{milestoneProgression:{base:1,last:1,awards:[],pathClaims:[]},proficiencies:[{name:"Солдат",rank:1,skills:["А","Б","В","Г"]}]}}};
 const p=previewMilestoneTechniques(a,catalog);assert(p.ok);assert.equal(p.options.filter(o=>o.type==="art").length,49);
 assert(p.options.some(o=>o.name==="Ударная Волна"));
});
test("manual preview preserves actor and Item data",()=>{
 const a={items:[equip("Крюк")]},i=art("Подсечка"),before=JSON.stringify({a,i});
 previewArtRequirements(a,i);assert.equal(JSON.stringify({a,i}),before);
});
