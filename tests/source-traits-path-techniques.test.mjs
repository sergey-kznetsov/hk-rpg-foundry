import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read=p=>JSON.parse(readFileSync(new URL("../"+p,import.meta.url),"utf8"));
const rules=read("data/rules-core.json").items, records=read("data/content-registry.json").records;
const sys=(t,n)=>rules[t].find(x=>x.name===n).system;
test("52 reviewed records retain their original identities and PARTIAL state",()=>{
 for(const [type,id,name,exact] of [["trait","trait-0001","Могучий",true],["trait","trait-0002","Грациозный",true],["trait","trait-0003","Крепкий",true],["trait","trait-0004","Проницательный",true],["trait","trait-0005","Слабый",true],["trait","trait-0006","Неуклюжий",true],["trait","trait-0007","Хрупкий",true],["trait","trait-0008","Тупой",true],["trait","trait-0009","Быстрый",true],["trait","trait-0010","Медленный",true],["trait","trait-0011","Сердечный",true],["trait","trait-0012","Немощный",true],["trait","trait-0013","Ослепительный",true],["trait","trait-0014","Жуткий",true],["trait","trait-0015","Коллективный разум",true],["trait","trait-0016","Отважный",true],["trait","trait-0017","Талант",true],["trait","trait-0018","Дикий",true],["trait","trait-0019","Цивилизованный",true],["trait","trait-0020","Подлый",true],["trait","trait-0021","Дробящие Челюсти",true],["trait","trait-0022","Огромные Челюсти",true],["trait","trait-0023","Рог",true],["trait","trait-0024","Природный Снаряд",true],["trait","trait-0025","Клешни",true],["trait","trait-0026","Руки-Косы",true],["trait","trait-0027","Острые Когти",true],["trait","trait-0028","Острый Хоботок",true],["trait","trait-0029","Удар",true],["trait","trait-0030","Шипастый",true],["trait","trait-0031","Жало",true],["trait","trait-0032","Щупальце",true],["trait","trait-0033","Ядовитый Укус",true],["art","art-0003","Пробитие защиты",true],["art","art-0004","Боевая стойка",true],["art","art-0005","Быстрые удары",true],["art","art-0006","Резкий выпад",true],["art","art-0007","Силовая атака",true],["art","art-0008","Скользящие удары",true],["art","art-0009","Бдительный глаз",true],["art","art-0010","Лёгкий бросок",true],["art","art-0011","Химическая война",true],["spell","spell-0003","Заряд",true],["spell","spell-0004","Гвоздь Грёз",true],["spell","spell-0005","Направить грёзы",true],["spell","spell-0006","Направленный удар",true],["spell","spell-0007","Выжигание души",true],["spell","spell-0008","Наскок",true],["spell","spell-0009","Отравленные клинки",true],["spell","spell-0010","Полость",true],["condition","condition-0011","Пыльное проклятие",true],["condition","condition-0007","Сбит с ног",false]]) {
  const r=records.find(x=>x.id===id);
  assert.equal(r.name,name);assert.equal(r.type,type);assert.equal(r.state,"PARTIAL");
  if(exact){assert.ok(r.locator);assert.equal(r.locator,sys(type,name).sourceLocator);}
  else{assert.equal(r.locator,null);assert.equal(sys(type,name).sourceLocator,undefined);}
 }
});
test("source-backed technique cost and manual guards preserve old types",()=>{
 assert.equal(sys("spell","Заряд").cost.soul,2);
 assert.match(sys("spell","Заряд").description,/1 Душа/);
 for(const name of ["Направить грёзы","Направленный удар"])assert.equal(sys("spell",name).cost.soul,null);
 for(const [type,id,name] of [["art","art-0003","Пробитие защиты",true],["art","art-0004","Боевая стойка",true],["art","art-0005","Быстрые удары",true],["art","art-0006","Резкий выпад",true],["art","art-0007","Силовая атака",true],["art","art-0008","Скользящие удары",true],["art","art-0009","Бдительный глаз",true],["art","art-0010","Лёгкий бросок",true],["art","art-0011","Химическая война",true],["spell","spell-0003","Заряд",true],["spell","spell-0004","Гвоздь Грёз",true],["spell","spell-0005","Направить грёзы",true],["spell","spell-0006","Направленный удар",true],["spell","spell-0007","Выжигание души",true],["spell","spell-0008","Наскок",true],["spell","spell-0009","Отравленные клинки",true],["spell","spell-0010","Полость",true]])assert.equal(sys(type,name).manualResolution,true);
 const code=readFileSync(new URL("../module/hk.js",import.meta.url),"utf8");
 const block=code.slice(code.indexOf("async useTechnique("),code.indexOf("async toggleEquip("));
 assert.ok(block.includes("manualResolution === true"));
 assert.ok(block.indexOf("manualResolution === true")<block.indexOf("await HK.spendResources("));
 assert.ok(!block.includes("await HK.spendSoul("), "techniques debit Soul and Stamina together instead of a separate Soul write");
});
test("unsupported prone modifiers are removed and dust curse is sourced",()=>{
 assert.deepEqual(sys("condition","Сбит с ног").modifiers,{attackDiceDelta:0,defenseDiceDelta:0,speedDelta:0});
 assert.match(sys("condition","Пыльное проклятие").description,/−60/);
 assert.equal(sys("trait","Удар").hunger,2);
 assert.match(sys("trait","Удар").description,/\+1 у Маленького, \+2 у Среднего, \+3 у Большого/);
});
