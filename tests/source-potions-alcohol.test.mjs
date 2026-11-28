/* MP-04: directly verified book RUS v1.8 pp.100-102.
 * Every potion/alcohol remains GM-resolved: no guessed overdose auto-effects. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {previewFoodUse} from "../module/mechanics/source-consumables.js";
const load=name=>JSON.parse(readFileSync(new URL("../data/"+name+".json",import.meta.url),"utf8"));
const data=load("items-core"),registry=load("content-registry");
const lookup=name=>data.items.consumable.find(x=>x.name===name);
const potionNames=["Экстракт семянки","Священная вода","Фильтрованный сок",
  "Ветряная мята","Октопамин","Паучий укус","Порошок из корней Айсвейн",
  "Гигажук","Кровяная соль","Светопыль","Тараканье молочко","Мутаген","Объятья вдовы"];
const alcoholNames=["Брага","Травяное вино","Жучье пиво","Грибной эль",
  "Золотой виски","Медовуха","Янтарный бренди","Солнечный сидр"];
test("13 potion entries have documented source and non-automatic rule descriptions",()=>{
 assert.equal(potionNames.length,13);
 for(const name of potionNames){
   const x=lookup(name);assert(x&&typeof x==="object",name);
   assert.equal(x.system.kind,"potion",name);
   assert.equal(x.system.quantity,1,name);
   assert.equal(x.system.weight,null,name);
   assert.equal(x.system.weightClass,"light",name);
   assert.equal(x.system.satiety,null,name);
   assert.equal(x.system.manualResolution,true,name);
   assert.equal(x.system.potionRules.manualResolution,true,name);
   assert.equal(x.system.potionRules.overdoseRequiresShellTest,true,name);
   assert(x.system.potionRules.effect.length>5,name);
   assert(x.system.potionRules.overdose.length>5,name);
   assert.match(x.system.sourceLocator,/с. (100|101), Зелья/,name);
 }
});
test("four page-100 potions have documented price, rarity and potency",()=>{
 const values=[
  ["Экстракт семянки","common",1,25],
  ["Священная вода","common",null,25],
  ["Фильтрованный сок","common",1,25],
  ["Ветряная мята","uncommon",1,50]
 ];
 for(const [name,rarity,strength,price]of values){
   const x=lookup(name).system;
   assert.equal(x.rarity,rarity,name);
   assert.equal(x.strength,strength,name);
   assert.equal(x.price,price,name);
 }
});
test("nine page-101 potions have exact documented strength and Geo price",()=>{
 const values=[
  ["Октопамин",1,50],
  ["Паучий укус",1,50],
  ["Порошок из корней Айсвейн",1,50],
  ["Гигажук",2,50],
  ["Кровяная соль",2,50],
  ["Светопыль",1,50],
  ["Тараканье молочко",1,100],
  ["Мутаген",2,100],
  ["Объятья вдовы",2,150]
 ];
 for(const [name,strength,price]of values){
   const x=lookup(name).system;
   assert.equal(x.strength,strength,name);
   assert.equal(x.price,price,name);
   assert.match(x.sourceLocator,/с. 101/);
 }
});
test("eight source-page-102 alcoholic drinks have strength 1, prices and satiety",()=>{
 const values=[
  ["Брага","common",10,5],
  ["Травяное вино","common",10,5],
  ["Жучье пиво","common",10,10],
  ["Грибной эль","common",10,5],
  ["Золотой виски","common",10,5],
  ["Медовуха","uncommon",50,10],
  ["Янтарный бренди","uncommon",50,5],
  ["Солнечный сидр","uncommon",50,5]
 ];
 assert.equal(values.length,8);
 for(const [name,rarity,price,satiety]of values){
   const x=lookup(name);
   assert(x&&typeof x==="object",name);
   assert.equal(x.system.kind,"alcohol",name);
   assert.equal(x.system.rarity,rarity,name);
   assert.equal(x.system.price,price,name);
   assert.equal(x.system.satiety,satiety,name);
   assert.equal(x.system.strength,1,name);
   assert.equal(x.system.weightClass,"light",name);
   assert.equal(x.system.manualResolution,true,name);
   assert.match(x.system.sourceLocator,/с. 102/,name);
 }
});
test("potions and alcohol remain manual and cannot be consumed by ordinary food action",()=>{
 const actor={id:"a",system:{pools:{satiety:{value:0,max:20},stam:{value:3,max:3}}}};
 for(const name of [...potionNames,...alcoholNames]){
   const src=lookup(name);
   const item={id:name,type:"consumable",parent:actor,system:src.system};
   const result=previewFoodUse(item,actor,{inCombat:true});
   assert.equal(result.ok,false,name);
   assert.equal(result.reason,"not-food",name);
 }
});
test("new documented entries preserve all existing content IDs and register PARTIAL, no new art",()=>{
 const names=new Set([...potionNames,...alcoholNames]);
 const docs=registry.records.filter(r=>r.type==="consumable"&&names.has(r.name));
 assert.equal(docs.length,21);
 for(const row of docs){
   const num=Number(row.id.split("-")[1]);
   assert(num>=10&&num<=30,row.id);
   assert.equal(row.state,"PARTIAL",row.id);
   assert(row.locator, row.id);
   assert.equal(row.assets.length,0,row.id);
   assert.equal(row.seed,"items-core",row.id);
 }
});
test("registry audited coverage after this party is 41 ready, 154 partial, 321 index, none DONE",()=>{
 assert.equal(registry.records.length,516);
 assert.equal(registry.records.filter(r=>r.state==="DATA_READY").length,41);
 assert.equal(registry.records.filter(r=>r.state==="PARTIAL").length,154);
 assert.equal(registry.records.filter(r=>r.state==="INDEX_ONLY").length,321);
 assert.equal(registry.records.filter(r=>r.state==="DONE").length,0);
 const items=[...Object.values(data.items).flat(),...Object.values(load("rules-core").items).flat()];
 assert.equal(items.filter(x=>typeof x==="object").length,155);
 assert.equal(items.filter(x=>typeof x==="string").length,163);
});
test("potion sheet shows source effect/overdose and warns that use is GM-only",()=>{
 const template=readFileSync(new URL("../templates/item-generic-sheet.hbs",import.meta.url),"utf8");
 assert.match(template,/system.potionRules.effect/);
 assert.match(template,/system.potionRules.overdose/);
 assert.match(template,/Крепость, проверки Панциря/);
 const schema=JSON.parse(readFileSync(new URL("../template.json",import.meta.url),"utf8"));
 assert.deepEqual(schema.Item.consumable.potionRules,{});
 assert.equal(schema.Item.consumable.weightClass,"");
});
