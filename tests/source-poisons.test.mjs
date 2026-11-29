/* MP-04: document-backed poison catalog, RUS v1.8 printed pp.106–107.
 * Deliberately no automatic poison application or dose expenditure. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {previewFoodUse} from "../module/mechanics/source-consumables.js";
const load=p=>JSON.parse(readFileSync(new URL("../"+p,import.meta.url),"utf8"));
const data=load("data/items-core.json"),registry=load("data/content-registry.json");
const poisons=data.items.consumable.filter(x=>x.system?.kind==="poison");
const expected=[
  [
    "Смертельный яд",
    "common",
    3,
    50,
    106
  ],
  [
    "Мятная дымка",
    "common",
    3,
    50,
    106
  ],
  [
    "Губка",
    "common",
    2,
    50,
    106
  ],
  [
    "Камнестан",
    "common",
    2,
    50,
    106
  ],
  [
    "Янтарник",
    "uncommon",
    1,
    75,
    106
  ],
  [
    "Мутносок",
    "uncommon",
    2,
    75,
    106
  ],
  [
    "Вертиго",
    "uncommon",
    1,
    75,
    107
  ],
  [
    "Зимний цвет",
    "uncommon",
    2,
    75,
    107
  ],
  [
    "Плакун",
    "uncommon",
    2,
    75,
    107
  ],
  [
    "Яд орхидеи",
    "uncommon",
    1,
    75,
    107
  ],
  [
    "Метка смерти",
    "rare",
    2,
    100,
    107
  ],
  [
    "Крах",
    "rare",
    2,
    100,
    107
  ]
];
test("all twelve poisons match source table rarity, doses, price, printed page",()=>{
 assert.equal(poisons.length,12);
 for(const [name,rarity,doses,price,page] of expected){
  const item=poisons.find(x=>x.name===name);assert(item,name);
  const s=item.system;
  assert.equal(s.rarity,rarity,name);assert.equal(s.price,price,name);
  assert.equal(s.poisonRules.doses,doses,name);
  assert.equal(s.sourceLocator,`RUS v1.8, с. ${page}, Яды`);
 }
});
test("poison quantity and doses are distinct; light weight is not invented as numeric zero",()=>{
 for(const item of poisons){
  const s=item.system;
  assert.equal(s.quantity,1);assert.equal(s.weight,null);assert.equal(s.weightClass,"light");
  assert.equal(s.strength,null);assert.equal(s.satiety,null);
  assert.equal(s.poisonRules.applicationStamina,1);
  assert.equal(s.poisonRules.defaultDuration,"scene-unless-specified");
  assert.equal(s.manualResolution,true);assert.equal(s.poisonRules.manualResolution,true);
  assert(s.poisonRules.effect.length>5);assert(!Object.hasOwn(item,"img"));
 }
});
test("documented exceptions: two blunt-compatible poisons, one ingestible",()=>{
 const names=key=>poisons.filter(x=>x.system.poisonRules[key]===true).map(x=>x.name).sort();
 assert.deepEqual(names("allowBlunt"),["Губка","Мутносок"]);
 assert.deepEqual(names("allowIngested"),["Метка смерти"]);
});
test("none of the poisons can spend a portion through the food action",()=>{
 const actor={id:"a",system:{pools:{satiety:{value:0,max:20},stam:{value:3,max:3}}}};
 for(const p of poisons){
  const item={id:p.name,type:"consumable",parent:actor,system:p.system};
  const before=JSON.stringify(item.system);
  const result=previewFoodUse(item,actor,{inCombat:true});
  assert.equal(result.ok,false);assert.equal(result.reason,"not-food");
  assert.equal(JSON.stringify(item.system),before);
  assert.equal(actor.system.pools.stam.value,3);assert.equal(actor.system.pools.satiety.value,0);
 }
});
test("twelve previously missing source rows have stable new registry IDs and no approved assets",()=>{
 for(const [i,[name,,,,page]] of expected.entries()){
  const matches=registry.records.filter(x=>x.type==="consumable"&&x.name===name);
  assert.equal(matches.length,1,name);
  const row=matches[0];
  assert.equal(row.id,"consumable-"+String(44+i).padStart(4,"0"));
  assert.equal(row.legacyKey,"consumable:"+data.source+":"+name);
  assert.equal(row.state,"PARTIAL");assert.equal(row.source,"core-rus");assert.equal(row.seed,"items-core");
  assert.equal(row.locator,`Глава 9, Яды, с. ${page}`);assert.deepEqual(row.assets,[]);
 }
});
test("poison sheet exposes informational dose, cost and effect without a new action",()=>{
 assert.deepEqual(load("template.json").Item.consumable.poisonRules,{});
 const sheet=readFileSync(new URL("../templates/item-generic-sheet.hbs",import.meta.url),"utf8");
 assert.match(sheet,/system\.poisonRules\.doses/);
 assert.match(sheet,/system\.poisonRules\.applicationStamina/);
 assert.match(sheet,/system\.poisonRules\.effect/);
 assert.match(sheet,/дозы и эффекты разрешаются Мастером вручную/);
});
