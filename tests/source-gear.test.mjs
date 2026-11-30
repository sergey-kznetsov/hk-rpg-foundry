/* MP-04: document-backed equipment, printed RUS v1.8 pp.111–115. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const load=p=>JSON.parse(readFileSync(new URL("../"+p,import.meta.url),"utf8"));
const data=load("data/items-core.json"),registry=load("data/content-registry.json");
const gear=data.items.gear;
const lookup=name=>gear.find(x=>x.name===name)?.system;
const expected=[["Кирка","tool",1,"",25,"fixed",111,1],["Лом","tool",1,"",50,"fixed",111,1],["Камуфляжный плащ","tool",null,"light",25,"fixed",111,1],["Удочка","tool",null,"light",50,"fixed",111,1],["Книга","tool",1,"",25,"fixed",111,1],["Набор хирурга","tool",null,"light",100,"fixed",111,1],["Набор вора","tool",null,"light",50,"fixed",111,1],["Молот и крюки","tool",1,"",25,"fixed",111,1],["Пила","tool",1,"",25,"fixed",111,1],["Приборы для измерения","tool",null,"light",10,"fixed",111,1],["Патронташ","treasure",null,"light",50,"per-increment",112,null],["Нарядная одежда","treasure",null,"light",50,"fixed",112,null],["Сухая соломинка","treasure",null,"light",50,"fixed",112,null],["1 клетка нитки","treasure",null,"light",1,"fixed",112,null],["1 клетка лески","treasure",null,"light",5,"fixed",112,null],["1 клетка запала для склянки","treasure",null,"light",5,"fixed",112,null],["Спичка","treasure",null,"light",10,"fixed",112,0],["Лист осиной бумаги","treasure",null,"light",5,"fixed",112,null],["Флакон чернил","treasure",null,"light",10,"fixed",112,null],["Травяной бальзам","treasure",null,"light",15,"fixed",112,null],["Бинты, покрытые пыльцой","treasure",null,"light",30,"fixed",113,null],["Лоскутная заплатка","treasure",null,"light",10,"fixed",113,null],["Заплатка для брони","treasure",null,"light",20,"fixed",113,null],["Ремонтный воск","treasure",null,"light",50,"fixed",113,null],["Брус Панцирного Древа","treasure",1,"",25,"fixed",113,null],["Кусок руды","treasure",1,"",50,"fixed",113,null],["Кусок Бледной руды","treasure",1,"",1000,"fixed",113,null],["Священный лепесток","find",null,"unspecified",null,"variable",113,null],["Благословенный осколок","find",null,"unspecified",null,"variable",113,null],["Осколок сосуда","find",null,"unspecified",null,"variable",113,null],["Ячейка для Метки","find",null,"unspecified",null,"variable",113,null],["Подсумок","belt",null,"light",50,"fixed",114,null],["Седло","belt",null,"light",25,"fixed",114,null],["Светокамень","belt",1,"",10,"fixed",114,null],["Лампочка Светомухи","belt",null,"light",25,"fixed",114,null],["Светомуший фонарь","belt",1,"",50,"fixed",114,null],["Ловец снов","belt",null,"light",100,"fixed",114,null],["Сальник","belt",null,"light",10,"fixed",114,null],["Священный янтарь","belt",null,"light",null,"find-only",115,null],["Кристальное сердце","belt",null,"light",null,"find-only",115,null],["Клешня богомола","belt",null,"light",null,"find-only",115,null],["Накидка мотылька","belt",null,"light",null,"find-only",115,null],["Монаршие крылья","belt",null,"light",null,"find-only",115,null]];
test("all 43 indexed gear items match source price, weight, section and quality",()=>{
 assert.equal(gear.length,43);
 for(const [name,kind,weight,weightClass,price,priceMode,page,quality] of expected){
  const s=lookup(name);assert(s,name);
  assert.deepEqual([s.kind,s.weight,s.weightClass,s.price,s.priceMode,s.quality],[kind,weight,weightClass,price,priceMode,quality],name);
  assert(s.sourceLocator.includes("с. "+page+","),name);
  assert.equal(s.manualResolution,true);assert.equal(s.quantity,1);assert.equal(s.equipped,false);
  assert(s.gearRules.effect);
 }
});
test("tools have quality 1, exact weapon analogues, and distinct upgrade tracks",()=>{
 const source=[["Кирка",1,25,"Добыча, раскопки",["Болт","Метательный болт"]],["Лом",1,50,"Испытания Мощи, вскрытие ящика",["Клык","Крюк"]],["Камуфляжный плащ",null,25,"Скрытность",["Сеть"]],["Удочка",null,50,"Рыбалка, подцепка предмета",["Посох","Хлыст"]],["Книга",1,25,"Навык Знания",[]],["Набор хирурга",null,100,"Хирургия, медицина",[]],["Набор вора",null,50,"Вскрытие замков, обезвреживание ловушек",[]],["Молот и крюки",1,25,"Скалолазание",["Болт"]],["Пила",1,25,"Строительство, вырубка растений",["Крюк","Отпорный крюк"]],["Приборы для измерения",null,10,"Строительство, установка ловушек",[]]];
 for(const [name,, ,application,analogues] of source){
  const s=lookup(name);assert.equal(s.quality,1);
  assert.equal(s.gearRules.application,application);
  assert.deepEqual(s.gearRules.weaponAnalogues,analogues);
  assert.equal(s.gearRules.upgradeAs,analogues.length?"weapon":"focus");
 }
});
test("treasure and repair numeric data do not imply automatic spending or healing",()=>{
 assert.equal(lookup("Патронташ").gearRules.priceIncrement,50);
 assert.equal(lookup("Нарядная одежда").gearRules.appealBonus,0.5);
 assert.equal(lookup("1 клетка нитки").gearRules.maxLoad,5);
 assert.equal(lookup("1 клетка лески").gearRules.maxLoad,10);
 assert.equal(lookup("Спичка").quality,0);
 assert.equal(lookup("Травяной бальзам").gearRules.restHeartBonus,1);
 assert.equal(lookup("Бинты, покрытые пыльцой").gearRules.restHeartBonus,2);
 assert.equal(lookup("Лоскутная заплатка").gearRules.armorDurabilityRestore,1);
 assert.equal(lookup("Заплатка для брони").gearRules.armorDurabilityRestore,2);
 assert.deepEqual([lookup("Ремонтный воск").gearRules.staminaCost,lookup("Ремонтный воск").gearRules.equipmentRestore],[1,2]);
 assert.equal(lookup("Кусок Бледной руды").price,1000);
});
test("finds use unknown price and weight; thresholds do not apply bonuses automatically",()=>{
 const finds=gear.filter(x=>x.system.kind==="find");
 assert.equal(finds.length,4);
 for(const x of finds){const s=x.system;assert.equal(s.price,null);assert.equal(s.priceMode,"variable");assert.equal(s.weight,null);assert.equal(s.weightClass,"unspecified");}
 assert.deepEqual(finds.map(x=>[x.system.gearRules.resource,x.system.gearRules.required,x.system.gearRules.bonus]),[["heart",3,1],["stam",3,1],["soul",3,1],["marks",1,1]]);
});
test("belt items have one slot, linked variants and find-only prices",()=>{
 const belt=gear.filter(x=>x.system.kind==="belt");
 assert.equal(belt.length,12);
 for(const x of belt){assert.equal(x.system.gearRules.beltSlots,1);assert.equal(x.system.gearRules.requiresOnBelt,true);}
 assert.deepEqual(belt.filter(x=>x.system.priceMode==="find-only").map(x=>x.name),["Священный янтарь","Кристальное сердце","Клешня богомола","Накидка мотылька","Монаршие крылья"]);
 assert.equal(lookup("Священный янтарь").gearRules.alternateContentId,"gear-0040");
 assert.equal(lookup("Кристальное сердце").gearRules.alternateContentId,"gear-0039");
 assert.deepEqual([lookup("Светомуший фонарь").gearRules.lightRange,lookup("Светомуший фонарь").gearRules.heldLightRange,lookup("Светомуший фонарь").gearRules.durabilityMax],[4,6,4]);
 assert.equal(lookup("Монаршие крылья").gearRules.flightSoulCost,null);
 assert.equal(registry.records.find(x=>x.id===lookup("Сальник").gearRules.linkedFlaskId)?.name,"Склянка с жиром");
});
test("stable 43 gear IDs, exact source locators and approved local images",()=>{
 for(const [i,[name]] of expected.entries()){
  const row=registry.records.find(x=>x.type==="gear"&&x.name===name);
  assert(row,name);assert.equal(row.id,"gear-"+String(i+1).padStart(4,"0"));
  assert.equal(row.legacyKey,"gear:"+data.source+":"+name);
  assert.equal(row.state,"PARTIAL");assert.equal(row.source,"core-rus");assert(row.locator);
  assert.deepEqual(row.assets,[row.id+"-icon"]);
  const asset=registry.assets.find(a=>a.id===row.assets[0]);
  assert.equal(asset.visualReviewStatus,"APPROVED");
  assert.equal(gear.find(x=>x.name===name).img,"systems/hk-rpg/"+asset.path);
 }
});
test("gear card distinguishes unknown and find-only values and does not render fictitious editable zeroes",()=>{
 const schema=load("template.json").Item.gear;
 assert.deepEqual(schema.gearRules,{});
 const t=readFileSync(new URL("../templates/item-generic-sheet.hbs",import.meta.url),"utf8");
 const s=readFileSync(new URL("../module/sheets/item-sheets.js",import.meta.url),"utf8");
 for(const field of ["gearWeightLabel","gearPriceLabel","system.gearRules.effect","system.gearRules.beltSlots","system.gearRules.hasQuality"])assert(t.includes(field));
 assert(s.includes('s.priceMode==="find-only"?"Только найти"'));
 assert(s.includes('s.priceMode==="variable"?"Различная"'));
});
