/* MP-04: RUS v1.8, printed pp.103–105, 108–110. Manual resolution only. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {previewFoodUse} from "../module/mechanics/source-consumables.js";
const load=p=>JSON.parse(readFileSync(new URL("../"+p,import.meta.url),"utf8"));
const data=load("data/items-core.json"),registry=load("data/content-registry.json");
const flasks=data.items.consumable.filter(x=>x.system?.kind==="flask"),traps=data.items.consumable.filter(x=>x.system?.kind==="trap");
const expectedF=[["Склянка с водой","С водой","common",false,10,103],["Склянка с кровью","С кровью","common",false,10,103],["Склянка с токсином","С токсином","common",false,25,103],["Склянка с жиром","С жиром","common",false,25,103],["Горючая склянка","Горючая","common",false,25,104],["Склянка с дымом","С дымом","common",false,25,104],["Ржавильная склянка","Ржавильная","common",false,25,104],["Феромонная склянка","Феромонная","common",false,25,104],["Склянка с пыльцой","С пыльцой","uncommon",true,50,104],["Кислотная склянка","Кислотная","uncommon",false,50,104],["Взрывная склянка","Взрывная","uncommon",false,50,104],["Склянка с чешуйками","С чешуйками","uncommon",false,50,104],["Склянка с клеем","С клеем","uncommon",false,50,104],["Заряженная склянка","Заряженная","uncommon",false,50,105],["Склянка с ветропадом","С ветропадом","uncommon",false,50,105],["Болотная склянка","Болотная","uncommon",false,50,105],["Склянка с Живокровью","С Живокровью","rare",true,75,105],["Укус вдовы","Укус вдовы","rare",false,75,105],["Ядовитая желчь","Ядовитая желчь","rare",false,75,105],["Мстительная душа","Мстительная душа","rare",false,75,105],["Шторм в бутылке","Шторм в бутылке","rare",false,75,105],["Философское яйцо","Философское яйцо","legendary",true,500,105]];
const expectedT=[["Челюсть Пожирателя Глупцов","common",true,1,50,108],["Снаряд Мшистика","common",true,1,50,108],["Всплывающая мина","common",false,null,25,108],["Шипы","common",true,1,50,108],["Паучьи силки","common",true,1,50,109],["Колючая паутина","uncommon",false,null,75,109],["Падение Бомбардира","uncommon",false,null,75,109],["Малыш-Муравлев","uncommon",false,1,75,109],["Удар Саранчи","uncommon",false,1,75,109],["Заводной Звонокрыл","rare",false,1,100,110],["Заводной Плевун","rare",false,1,100,110],["Гигантский Пожиратель Глупцов","rare",false,2,100,110],["Тотем","rare",false,null,100,110]];
test("22 flasks match source rows, rarity, recovery and price",()=>{
 assert.equal(flasks.length,22);
 for(const [name,label,rarity,recoverable,price,page] of expectedF){
  const s=flasks.find(x=>x.name===name)?.system;assert(s,name);
  assert.equal(s.rarity,rarity);assert.equal(s.price,price);assert.equal(s.weight,null);assert.equal(s.weightClass,"light");
  assert.equal(s.flaskRules.sourceLabel,label);assert.equal(s.flaskRules.recoverable,recoverable);
  assert.equal(s.flaskRules.handThrowRange,4);assert.equal(s.flaskRules.handThrowQuality,0);assert.equal(s.flaskRules.baseDamage,0);
  assert.equal(s.flaskRules.defaultLingeringRounds,3);assert.equal(s.flaskRules.traitUsesPerScene,recoverable?1:null);
  assert.equal(s.reusable,false);assert.equal(s.sourceLocator,`RUS v1.8, с. ${page}, Склянки`);
 }
});
test("flask effect channels and recovery are distinct",()=>{
 assert.deepEqual(flasks.filter(x=>x.system.flaskRules.recoverable).map(x=>x.name),["Склянка с пыльцой","Склянка с Живокровью","Философское яйцо"]);
 for(const x of flasks){
  const r=x.system.flaskRules;
  assert(r.direct||r.area||r.ingested||r.special,x.name);
  if(r.areaPlus)assert(r.area);
  assert.equal(r.ingestionStamina,r.ingested?1:null);
  assert.equal(r.ingestionRange,r.ingested?1:null);
 }
});
test("13 traps match source tables with distinct reusable and light weight fields",()=>{
 assert.equal(traps.length,13);
 for(const [name,rarity,reusable,weight,price,page] of expectedT){
  const s=traps.find(x=>x.name===name)?.system;assert(s,name);
  assert.equal(s.rarity,rarity);assert.equal(s.price,price);assert.equal(s.weight,weight);
  assert.equal(s.weightClass,weight===null?"light":"");assert.equal(s.reusable,reusable);
  assert.equal(s.trapRules.setupStamina,1);assert.equal(s.trapRules.disarmStamina,1);
  assert.equal(s.trapRules.resetStamina,reusable?1:null);
  assert.equal(s.sourceLocator,`RUS v1.8, с. ${page}, Ловушки`);
 }
});
test("trap exceptions preserve fixed successes, six shots, no activation cell",()=>{
 const r=name=>traps.find(x=>x.name===name).system.trapRules;
 assert.equal(r("Челюсть Пожирателя Глупцов").fixedSuccesses,2);
 assert.equal(r("Снаряд Мшистика").escapeSuccesses,2);
 assert.equal(r("Всплывающая мина").requiresFlask,true);
 assert.equal(r("Шипы").noActivationCell,true);
 assert.equal(r("Паучьи силки").maxActivationCells,5);
 assert.equal(r("Заводной Плевун").fixedSuccesses,3);assert.equal(r("Заводной Плевун").maxShots,6);
 assert.equal(r("Гигантский Пожиратель Глупцов").plantHearts,10);
});
test("existing trap and flask IDs are source-backed PARTIAL with one approved image",()=>{
 for(const [group,offset] of [[expectedT,31],[expectedF,56]]){
  group.forEach(([name],i)=>{
    const row=registry.records.find(x=>x.type==="consumable"&&x.name===name);
    assert(row,name);assert.equal(row.id,"consumable-"+String(offset+i).padStart(4,"0"));
    assert.equal(row.legacyKey,"consumable:"+data.source+":"+name);
    assert.equal(row.state,"PARTIAL");assert.equal(row.source,"core-rus");assert(row.locator);assert.deepEqual(row.assets,[row.id+"-icon"]);
  });
 }
});
test("neither flasks nor traps spend resources via ordinary food action",()=>{
 const actor={id:"a",system:{pools:{satiety:{value:0,max:20},stam:{value:3,max:3}}}};
 for(const x of [...flasks,...traps]){
  assert.equal(x.system.manualResolution,true);assert.equal(x.system.quantity,1);assert.equal(x.system.satiety,null);
  const item={type:"consumable",parent:actor,system:x.system};
  const before=JSON.stringify(item.system);assert.equal(previewFoodUse(item,actor,{inCombat:true}).reason,"not-food");
  assert.equal(JSON.stringify(item.system),before);assert.equal(actor.system.pools.stam.value,3);
 }
});
test("manual flask and trap fields are rendered without invented action buttons",()=>{
 const schema=load("template.json").Item.consumable;
 assert.deepEqual(schema.flaskRules,{});assert.deepEqual(schema.trapRules,{});
 const t=readFileSync(new URL("../templates/item-generic-sheet.hbs",import.meta.url),"utf8");
 for(const field of ["flaskRules.recoverable","flaskRules.direct","flaskRules.area","flaskRules.ingested","trapRules.effect","trapRules.fixedSuccesses"])assert(t.includes("system."+field));
 assert(t.includes("Скрытие, установка и клетки активации остаются в ведении Мастера."));
 assert.match(t,/\{\{#if canResolveBombardierFall\}\}[\s\S]*class="hk-resolve-bombardier-fall"[\s\S]*\{\{\/if\}\}/);
});
