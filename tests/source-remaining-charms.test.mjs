/* MP-04: remaining charms, printed RUS v1.8 pp.74,81–86. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {collectItemEffects} from "../module/mechanics/effects.js";
const load=p=>JSON.parse(readFileSync(new URL("../"+p,import.meta.url),"utf8"));
const data=load("data/items-core.json"),registry=load("data/content-registry.json");
const charms=data.items.charm;
const expected=[["charm-0057","Крадущийся Паук","combat","uncommon",3,200,81,null],["charm-0058","Внимание Дуэлянта","combat","uncommon",2,200,81,null],["charm-0059","Древняя Сила","combat","common",2,100,81,null],["charm-0060","Ярость Павшего","combat","rare",2,300,81,null],["charm-0061","Тяжёлый Выпад","combat","uncommon",1,200,81,null],["charm-0062","Элегия Куколки","combat","rare",3,300,81,null],["charm-0063","Слава Охотника","combat","common",2,100,81,null],["charm-0064","Радость Мясника","combat","rare",4,300,81,null],["charm-0065","Отдача","combat","common",1,100,82,null],["charm-0066","Доблесть Дикаря","combat","uncommon",3,200,82,null],["charm-0067","Теневой Гвоздь","combat","rare",2,300,82,null],["charm-0068","Дань Убийце","combat","rare",3,300,82,null],["charm-0069","Метка Гордости","combat","rare",3,300,82,null],["charm-0070","Длинный Гвоздь","combat","uncommon",2,200,82,null],["charm-0071","Быстрый Удар","combat","rare",3,300,82,null],["charm-0072","Удар Души","combat","uncommon",2,200,82,null],["charm-0073","Шквал Дикаря","combat","rare",3,300,82,null],["charm-0074","Защита Тирана","combat","rare",2,300,82,null],["charm-0075","Прыгающий Конь","combat","uncommon",3,200,83,null],["charm-0076","Тянущая Душа","magic","unique",3,400,83,null],["charm-0077","Ореол Мастера","mastery","unique",3,400,83,null],["charm-0078","Шаманский Камень","magic","common",2,100,83,null],["charm-0079","Ловец Душ","magic","uncommon",2,200,83,null],["charm-0080","Дух Мастера","mastery","rare",2,300,83,null],["charm-0081","Пожиратель Душ","magic","unique",4,400,83,null],["charm-0082","Фокусировка Мастера","mastery","rare",3,300,83,null],["charm-0083","Термогнездо","magic","uncommon",3,200,83,null],["charm-0084","Сифон Души","magic","uncommon",2,200,84,null],["charm-0085","Пробужденный Гвоздь","path","rare",2,300,84,["Грез"]],["charm-0086","Выжигание Души","magic","uncommon",1,200,84,null],["charm-0087","Тлеющая Хватка","path","common",1,100,84,["Кошмаров"]],["charm-0088","Искатель Душ","magic","rare",3,300,84,null],["charm-0089","Щит Грез","path","uncommon",2,200,84,["Грез"]],["charm-0090","Искажатель Заклинаний","magic","rare",2,300,84,null],["charm-0091","Мелодия Грез","path","common",1,100,84,["Грез"]],["charm-0092","Клинок Души","magic","uncommon",2,200,84,null],["charm-0093","Повелитель Грез","path","uncommon",1,200,84,["Грез"]],["charm-0094","Жестокое Восстановление","magic","rare",3,300,84,null],["charm-0095","Отпечаток Плоти","path","rare",3,300,85,["Кошмаров"]],["charm-0096","Массовое Исцеление","path","rare",3,300,85,["Цветения"]],["charm-0097","Шипы Садовника","path","common",2,100,85,["Цветения"]],["charm-0098","Знак Тирана","path","common",2,100,85,["Пыли"]],["charm-0099","Дар Святого","path","uncommon",3,200,85,["Исцеления"]],["charm-0100","Сокрытое Пламя","path","rare",2,300,85,["Кошмаров"]],["charm-0101","Долг Слуги","path","unique",3,400,85,["Пыли"]],["charm-0102","Обещание Охотника","path","uncommon",3,200,85,["Крюка","Склянки","Колючки"]],["charm-0103","Острая Тень","path","common",2,100,86,["Плаща"]],["charm-0104","Струны Недуга","path","uncommon",3,200,86,["Пыли"]],["charm-0105","Обдирание Души","path","uncommon",2,200,86,["Кошмаров","Грез"]],["charm-0106","Порыв Души","path","uncommon",2,200,86,["Кошмаров","Грез"]],["charm-0107","Носитель Души","path","common",2,100,86,["Кошмаров","Грез"]],["charm-0112","Клинок Души (Амулет Путей)","path","rare",2,300,86,["Кошмаров","Грез"]],["charm-0113","Ржавые Клинки","death",null,2,null,74,null],["charm-0114","Колокольный Звон","death",null,2,null,74,null],["charm-0115","Маска Пощады","death",null,3,null,74,null],["charm-0116","Безмолвное Бремя","death",null,1,null,74,null]];
const lookup=name=>charms.find(x=>x.name===name)?.system;
test("all 116 charm records are structured; source rows have exact marks and price or null",()=>{
 assert.equal(charms.length,116);assert(charms.every(x=>typeof x==="object"));
 for(const [id,name,category,rarity,marks,price,page] of expected){
  const s=lookup(name);assert(s,name);
  assert.deepEqual([s.charmRules.category,s.rarity,s.marks,s.price],[category,rarity,marks,price],name);
  assert.equal(s.priceMode,rarity===null?"unspecified":["rare","unique"].includes(rarity)?"gm-only":"regular");
  assert(s.sourceLocator.includes("с. "+page+","),name);assert(s.charmRules.effect);
 }
 assert.deepEqual(Object.fromEntries(["combat","mastery","magic","path","death"].map(k=>[k,charms.filter(x=>x.system.charmRules.category===k).length])),{combat:19,mastery:3,magic:11,path:19,death:4});
});
test("stable prior IDs, five new source entries, no fake duplicate names",()=>{
 for(const [id,name] of expected){
  const r=registry.records.find(x=>x.id===id);
  assert(r,name);assert.equal(r.name,name);assert.equal(r.legacyKey,"charm:"+data.source+":"+name);assert.equal(r.state,"PARTIAL");
  const linked=Number(id.slice(6))<=110;
  assert.deepEqual(r.assets,linked?[id+"-icon"]:[]);assert(r.locator);
  const item=charms.find(x=>x.name===name);
  if(linked)assert.equal(item.img,"systems/hk-rpg/assets/items/charms/"+id+".webp");
  else assert(!Object.hasOwn(item,"img"));
 }
 assert.equal(new Set(charms.map(x=>x.name)).size,116);
 assert.equal(lookup("Клинок Души").charmRules.distinctVariant,"magic");
 assert.equal(lookup("Клинок Души (Амулет Путей)").charmRules.distinctVariant,"path");
 assert.equal(lookup("Клинок Души (Амулет Путей)").charmRules.sourceName,"Клинок Души");
 for(const [name,alias] of [["Элегия Куколки","Храбрый Гвоздь"],["Метка Гордости","Доблесть Улана"],["Термогнездо","Призма Души"]])assert.deepEqual(lookup(name).charmRules.sourceAliases,[alias]);
});
test("path requirements are exact source labels; unresolved names not guessed",()=>{
 for(const [id,name,category,rarity,marks,price,page,req] of expected){
  const r=lookup(name).charmRules;
  if(!req){assert(!r.requirements);continue;}
  assert.equal(r.requirements.mode,"any");assert.equal(r.requirements.minRank,1);
  assert.deepEqual(r.requirements.paths.map(x=>x.label),req);
  for(const p of r.requirements.paths)if(p.contentId)assert.equal(registry.records.find(x=>x.id===p.contentId)?.type,"path");
 }
 assert.deepEqual(lookup("Дар Святого").charmRules.requirements.paths,[{label:"Исцеления",contentId:null}]);
 assert.equal(lookup("Обещание Охотника").charmRules.requirements.paths.find(x=>x.label==="Колючки").contentId,null);
 assert.equal(lookup("Порыв Души").charmRules.essenceCost,null);
});
test("conditional triggers and death examples remain manual, not automatic resurrection",()=>{
 assert.equal(lookup("Дань Убийце").charmRules.staminaMaxCost,1);
 assert.equal(lookup("Дань Убийце").charmRules.attackSuccesses,2);
 assert.equal(lookup("Ореол Мастера").charmRules.minStamina,1);
 assert.equal(lookup("Фокусировка Мастера").charmRules.staminaReduction,4);
 assert.equal(lookup("Пробужденный Гвоздь").charmRules.glorySoulCap,2);
 assert.equal(lookup("Маска Пощады").charmRules.singleUse,true);
 for(const x of charms){
  const s=x.system;assert.equal(s.manualResolution,true);assert.equal(s.equipped,false);assert.deepEqual(s.effects,[]);
  assert.deepEqual(collectItemEffects({items:[{...x,type:"charm",system:{...s,equipped:true}}]}),[]);
 }
});
test("four source combination examples reference distinct existing charm IDs and never auto-apply",()=>{
 const c=load("data/charm-combinations.json");
 assert.equal(c.combinations.length,4);
 assert.deepEqual(c.combinations.map(x=>x.requires),[["charm-0035","charm-0018"],["charm-0062","charm-0060"],["charm-0015","charm-0001"],["charm-0109","charm-0026"]]);
 for(const x of c.combinations){
  assert(x.manualResolution&&x.example&&x.effect&&x.sourceLocator);
  assert(x.requires.every(id=>registry.records.some(r=>r.id===id&&r.type==="charm")));
 }
});
test("charm UI shows exact requirements and unknown price for death examples",()=>{
 const t=readFileSync(new URL("../templates/item-generic-sheet.hbs",import.meta.url),"utf8");
 for(const x of ["system.charmRules.requirementLabel","system.charmRules.example","system.charmRules.sourceName","Не указана в источнике","Пример Амулета Смерти"])assert(t.includes(x));
});
