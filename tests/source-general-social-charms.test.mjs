/* MP-04: document-backed general and social charms, printed RUS v1.8 pp.73,75–81. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {collectItemEffects} from "../module/mechanics/effects.js";
const load=p=>JSON.parse(readFileSync(new URL("../"+p,import.meta.url),"utf8"));
const data=load("data/items-core.json"),registry=load("data/content-registry.json");
const charms=data.items.charm.filter(x=>typeof x==="object"&&["general","social"].includes(x.system.charmRules?.category));
const expected=[["charm-0001","Дыхание Ночи","general","common",2,100,"75"],["charm-0002","Ловкий Инстинкт","general","uncommon",2,200,"75"],["charm-0003","Трюкач","general","uncommon",2,200,"75"],["charm-0004","Янтарная Чаша","general","uncommon",3,200,"75"],["charm-0005","Снайперский Прием","general","uncommon",2,200,"75"],["charm-0006","Глубокая Фокусировка","general","common",2,100,"75"],["charm-0007","Сияющая Душа","general","rare",3,300,"75"],["charm-0008","Панцирь Бальдра","general","uncommon",2,200,"75"],["charm-0009","Отнятое Сердце","general","uncommon",2,200,"75"],["charm-0010","Павший Защитник","general","uncommon",2,200,"76"],["charm-0011","Блестящая Душа","general","common",1,100,"76"],["charm-0012","Ядро Славы","general","rare",3,300,"76"],["charm-0013","Первый Камень","general","unique",1,400,"76"],["charm-0014","Сердце Славы","general","uncommon",2,200,"76"],["charm-0015","Сердце Очага","general","common",2,100,"76"],["charm-0016","Пылающее Чрево","general","common",2,100,"76"],["charm-0017","Великая Жадность","general","uncommon",2,200,"76"],["charm-0018","Загребущий Рой","general","common",1,100,"76"],["charm-0019","Великое Сердце","general","uncommon",2,200,"76"],["charm-0020","Великая Сила","general","rare",3,300,"77"],["charm-0021","Ядро Живокрови","general","rare",4,300,"77"],["charm-0022","Сердце Живокрови","general","uncommon",2,200,"77"],["charm-0023","Лёгкий Шаг","general","uncommon",1,200,"77"],["charm-0024","Широкие Карманы","general","uncommon",2,200,"77"],["charm-0025","Спрятанная Стрекоза","general","uncommon",2,200,"77"],["charm-0026","Кровь Улья","general","uncommon",2,200,"77"],["charm-0027","Метка Союзника","general","rare",2,300,"77"],["charm-0028","Терпение Охотника","general","uncommon",1,200,"77"],["charm-0029","Облик Унн","general","uncommon",2,200,"77–78"],["charm-0030","Вооружение Духа","general","uncommon",2,200,"78"],["charm-0031","Быстрые Чары","general","unique",4,400,"78"],["charm-0032","Споровый Гриб","general","common",1,100,"78"],["charm-0033","Ловкач","general","uncommon",2,200,"78"],["charm-0034","Крепкий Панцирь","general","uncommon",2,200,"78"],["charm-0035","Возвращающий Рой","general","common",2,100,"78"],["charm-0036","Звездное Сияние","general","unique",4,400,"78"],["charm-0037","Запасное Снаряжение","general","common",1,100,"78"],["charm-0038","Герб Защитника","general","common",1,100,"78–79"],["charm-0039","Капризный Компасс","general","common",1,100,"79"],["charm-0040","Песнь Гусеничек","general","uncommon",1,200,"79"],["charm-0041","Беспечная Мелодия","general","rare",3,300,"79"],["charm-0042","Песнь Ткача","general","rare",4,300,"79"],["charm-0043","Колючки Страданий","general","uncommon",1,200,"79"],["charm-0044","Наметанный Глаз","general","uncommon",2,200,"79"],["charm-0045","Искажённые Песочные Часы","general","unique",2,400,"79"],["charm-0046","Вращающаяся Шестерня","general","common",2,100,"80"],["charm-0047","Метка Хищника","social","common",1,100,"80"],["charm-0048","Выпирающая Мощь","social","common",1,100,"80"],["charm-0049","Язык Темного Охотника","social","uncommon",1,200,"80"],["charm-0050","Дубовый Лотос","social","common",1,100,"80"],["charm-0051","Мрачное Око","social","rare",2,300,"80"],["charm-0052","Поцелуй Паразита","social","rare",2,300,"80"],["charm-0053","Грация Лепестка","social","uncommon",3,200,"80"],["charm-0054","Взор Славы","social","common",2,100,"80"],["charm-0055","Ржавая Корона","social","uncommon",2,200,"80"],["charm-0056","Общая Душа","social","uncommon",2,200,"81"],["charm-0108","Благословение Императора","general","unique",4,400,"75"],["charm-0109","Благословение Еретика","general","unique",3,400,"77"],["charm-0110","Быстрая Фокусировка","general","unique",2,400,"78"],["charm-0111","Око Искателя Королей","social","uncommon",1,200,"80"]];
const lookup=name=>charms.find(x=>x.name===name)?.system;
test("60 general and social charms have exact source rarity, marks, price and locators",()=>{
 assert.equal(charms.length,60);
 for(const [id,name,category,rarity,marks,price,page] of expected){
  const s=lookup(name);assert(s,name);
  assert.deepEqual([s.charmRules.category,s.rarity,s.marks,s.price],[category,rarity,marks,price],name);
  assert.equal(s.priceMode,["rare","unique"].includes(rarity)?"gm-only":"regular");
  assert(s.sourceLocator.includes("с. "+page+","),name);
  assert(s.charmRules.effect);assert(s.description);
 }
 assert.equal(charms.filter(x=>x.system.charmRules.category==="general").length,49);
 assert.equal(charms.filter(x=>x.system.charmRules.category==="social").length,11);
});
test("56 existing identities and 4 newly indexed charms, no duplicate aliases or assets",()=>{
 for(const [id,name] of expected){
  const r=registry.records.find(x=>x.id===id);
  assert(r,name);assert.equal(r.name,name);assert.equal(r.type,"charm");
  assert.equal(r.legacyKey,"charm:"+data.source+":"+name);
  assert.equal(r.state,"PARTIAL");assert.equal(r.source,"core-rus");
  const linked=Number(id.slice(6))<=110;
  assert.deepEqual(r.assets,linked?[id+"-icon"]:[]);assert(r.locator);
  const seed=charms.find(x=>x.name===name);
  assert.equal(Object.hasOwn(seed,"img"),linked);
  if(linked)assert.equal(seed.img,"systems/hk-rpg/assets/items/charms/"+id+".webp");
 }
 assert.equal(new Set(registry.records.map(x=>x.id)).size,registry.records.length);
 assert.deepEqual(expected.filter(([id])=>Number(id.slice(6))>=108).map(x=>x[1]),["Благословение Императора","Благословение Еретика","Быстрая Фокусировка","Око Искателя Королей"]);
 for(const [name,alias] of [["Облик Унн","Мистический Поток"],["Герб Защитника","Герб Султана"],["Песнь Гусеничек","Награда Выжившего"],["Беспечная Мелодия","Воля Выжившего"]]){
  assert.deepEqual(lookup(name).charmRules.sourceAliases,[alias]);
  assert(!registry.records.some(x=>x.type==="charm"&&x.name===alias));
 }
});
test("glory resources, lifeblood and health conversion remain distinct",()=>{
 for(const [name,resource,amount] of [["Сияющая Душа","soul",3],["Блестящая Душа","soul",1],["Ядро Славы","stam",4],["Сердце Славы","stam",2],["Вращающаяся Шестерня","supplies",2],["Звездное Сияние","soul",1]]){
  assert.equal(lookup(name).charmRules.gloryResource,resource);
  assert.equal(lookup(name).charmRules.gloryAmount,amount);
 }
 assert.equal(lookup("Звездное Сияние").charmRules.recovery,"next-own-turn-start");
 assert.equal(lookup("Ядро Живокрови").charmRules.lifeblood,4);
 assert.equal(lookup("Сердце Живокрови").charmRules.lifeblood,2);
 assert.equal(lookup("Благословение Еретика").charmRules.heartMultiplier,1.5);
 assert.equal(lookup("Благословение Еретика").charmRules.convertsToLifeblood,true);
 assert.equal(lookup("Благословение Императора").charmRules.turnStaminaRestore,1);
});
test("manual trigger parameters preserve costs, limits and conditional dice",()=>{
 assert.equal(lookup("Ловкий Инстинкт").charmRules.staminaCost,1);
 assert.equal(lookup("Глубокая Фокусировка").charmRules.healingSuccessThreshold,4);
 assert.equal(lookup("Глубокая Фокусировка").charmRules.waitTurns,1);
 assert.equal(lookup("Панцирь Бальдра").charmRules.firstAttackDamageReduction,4);
 assert.equal(lookup("Лёгкий Шаг").charmRules.maxTotalWeight,3);
 assert.equal(lookup("Пылающее Чрево").charmRules.maxFlies,3);
 assert.equal(lookup("Песнь Ткача").charmRules.maxDamage,2);
 assert.equal(lookup("Взор Славы").charmRules.gloryCap,1);
 assert.equal(lookup("Общая Душа").charmRules.secondaryMarks,0);
});
test("source charm metadata cannot silently activate numerical bonuses, even while equipped",()=>{
 for(const item of charms){
  const s=item.system;
  assert.equal(s.manualResolution,true);assert.equal(s.equipped,false);
  assert.equal(s.fragile,false);assert.equal(s.cursed,false);
  assert.deepEqual(s.effects,[]);
  assert.deepEqual(collectItemEffects({items:[{...item,type:"charm",system:{...s,equipped:true}}]}),[]);
 }
});
test("sheet shows base price, source, conditional rules and manual equip warnings",()=>{
 const schema=load("template.json").Item.charm;
 assert.equal(schema.price,null);assert.deepEqual(schema.charmRules,{});
 const template=readFileSync(new URL("../templates/item-generic-sheet.hbs",import.meta.url),"utf8");
 for(const text of ["system.charmRules.effect","system.charmRules.sourceAliases","Базовая цена (Гео)","Переочарование","Отметка «Надето» сама по себе не применяет","system.sourceLocator"])assert(template.includes(text));
});
