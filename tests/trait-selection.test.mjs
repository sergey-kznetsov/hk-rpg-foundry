import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {inspectTraitSelections} from "../module/mechanics/trait-selection.js";
import {calculateEffectiveSystem} from "../module/mechanics/effects.js";
import {protectedPath,planMerge} from "../module/content/sync-plan.js";
const read=p=>JSON.parse(readFileSync(new URL("../"+p,import.meta.url),"utf8"));
const seeds=read("data/rules-core.json").items.trait,registry=read("data/content-registry.json");
const make=(name,id,selection={},extra={})=>{const s=structuredClone(seeds.find(r=>r.name===name));return {id,name,type:"trait",system:{...s.system,...extra,traitSelection:selection}};};
const actor=items=>({items,system:{meta:{size:"medium",hunger:4,speed:6,fright:1,appeal:1},pools:{heart:{value:7,max:7},satiety:{value:17,max:20}}}});
const row=(p,id)=>p.rows.find(r=>r.id===id);
const warning=(p,code)=>p.warnings.some(w=>w.code===code);
test("all 26 natural traits are source-backed, existing IDs remain, new 13 are PARTIAL without art",()=>{
 assert.equal(seeds.filter(r=>r.system.traitSpec?.section==="natural").length,26);
 assert.equal(seeds.length,109);
 const newRows=registry.records.filter(r=>/^trait-00(3[4-9]|4[0-6])$/.test(r.id));
 assert.equal(newRows.length,13);
 for(const r of newRows){assert.equal(r.state,"PARTIAL");assert.deepEqual(r.assets,[]);assert.ok(r.locator);}
 assert.equal(seeds.find(r=>r.name==="Руки-Косы").system.hunger,0);
 assert.equal(seeds.find(r=>r.name==="Парализующий Яд").system.hunger,null);
});
test("required subtrait resolves one eligible instance, rejects absent or ambiguous parent",()=>{
 const a=make("Дробящие Челюсти","a"),b=make("Дробящие Челюсти","b"),sub=make("Огромные Челюсти","sub");
 let p=inspectTraitSelections(actor([a,sub]));assert.equal(row(p,"sub").parentId,"a");assert.equal(p.mainCount,1);assert.equal(p.subCount,1);
 p=inspectTraitSelections(actor([sub]));assert(warning(p,"missing-parent"));assert.equal(p.mainCount,1);
 p=inspectTraitSelections(actor([a,b,sub]));assert(warning(p,"ambiguous-parent"));assert.equal(p.subCount,0);
 sub.system.traitSelection.parentId="b";p=inspectTraitSelections(actor([a,b,sub]));assert.equal(row(p,"sub").parentId,"b");
 sub.system.traitSelection.parentId="foreign";assert(warning(inspectTraitSelections(actor([a,sub])),"invalid-parent"));
});
test("exotic poison cost depends on variant and actual parent",()=>{
 const sting=make("Жало","s"),bite=make("Ядовитый Укус","b"),poison=make("Экзотический Яд","p",{variant:"Обычный яд",choice:"Рецепт",parentId:"s"});
 let p=inspectTraitSelections(actor([sting,bite,poison]));assert.equal(row(p,"p").hunger,-2);
 poison.system.traitSelection.variant="Необычный яд";p=inspectTraitSelections(actor([sting,bite,poison]));assert.equal(row(p,"p").hunger,0);
 poison.system.traitSelection.parentId="b";p=inspectTraitSelections(actor([sting,bite,poison]));assert.equal(row(p,"p").hunger,2);
 poison.system.traitSelection.variant="";p=inspectTraitSelections(actor([sting,bite,poison]));assert.equal(row(p,"p").hunger,null);assert.equal(p.hungerComplete,false);
});
test("projectile variants use only confirmed base and increments on same instance",()=>{
 const a=make("Природный Снаряд","a"),b=make("Природный Снаряд","b");
 const liquid=make("Жидкости","l",{parentId:"a",variant:"Необычный эффект",choice:"Склянка",hungerConfirmed:true},{hunger:0});
 const spray=make("Спрей","s",{parentId:"a",choice:"Короткий",hungerConfirmed:true},{hunger:0});
 let p=inspectTraitSelections(actor([a,b,liquid,spray]));assert.equal(row(p,"l").hunger,2);assert.equal(row(p,"s").hunger,2);assert(!warning(p,"projectile-combination"));
 spray.system.traitSelection.parentId="b";p=inspectTraitSelections(actor([a,b,liquid,spray]));assert.equal(row(p,"s").hunger,0);
 const heavy=make("Тяжелый выстрел","h",{parentId:"a",hungerConfirmed:true},{hunger:0});
 assert(warning(inspectTraitSelections(actor([a,liquid,heavy])),"projectile-combination"));
 spray.system.traitSelection.hungerConfirmed=false;p=inspectTraitSelections(actor([a,b,liquid,spray]));assert.equal(row(p,"s").hunger,null);
 assert(warning(inspectTraitSelections(actor([a,b])),"duplicate-projectile"));
});
test("social bonus selected once; custom traits unchanged",()=>{
 const item=make("Коллективный разум","c",{social:"appeal"});let p=inspectTraitSelections(actor([item]));
 assert.equal(row(p,"c").appeal,.5);assert.equal(row(p,"c").fright,0);
 item.system.appeal=.5;p=inspectTraitSelections(actor([item]));assert.equal(row(p,"c").appeal,.5);assert(warning(p,"manual-social"));
 const custom={type:"trait",name:"Цепкий Хвост",system:{hunger:5,isSubtrait:true}};
 p=inspectTraitSelections(actor([custom]));assert.equal(p.subCount,1);assert.equal(p.rows[0].hunger,5);assert.deepEqual(p.warnings,[]);
});
test("repeat limits, self-subtrait and incompatible poisons warn without mutations",()=>{
 const a=make("Могучий","a"),b=make("Могучий","b",{parentId:"a"},{isSubtrait:true}),c=make("Могучий","c");
 const input=actor([a,b,c]),before=JSON.stringify(input);let p=inspectTraitSelections(input);
 assert.equal(p.subCount,1);assert(warning(p,"repeat-limit"));assert.equal(JSON.stringify(input),before);
 a.system.isSubtrait=true;a.system.traitSelection={parentId:"b"};p=inspectTraitSelections(actor([a,b]));assert(warning(p,"invalid-parent-chain"));assert.equal(p.subCount,0);
 p=inspectTraitSelections(actor([make("Жало","s"),make("Экзотический Яд","e",{parentId:"s",variant:"Обычный яд"}),make("Парализующий Яд","p",{parentId:"s"})]));assert(warning(p,"incompatible"));
});

test("unknown Hunger leaves satiety unchanged and the input documents intact",()=>{
 const a=actor([make("Природный Снаряд","a"),make("Калечащий Выстрел","p",{parentId:"a",choice:"Мощь"})]);
 const before=JSON.stringify(a),e=calculateEffectiveSystem(a);
 assert.equal(e.traitSelections.hungerComplete,false);assert.equal(e.meta.hunger,8);
 assert.deepEqual(e.pools.satiety,{value:17,max:20});assert.equal(JSON.stringify(a),before);
 a.items[1].system.hunger=0;a.items[1].system.traitSelection.hungerConfirmed=true;
 assert.equal(calculateEffectiveSystem(a).pools.satiety.max,10);
});
test("player selection fields are protected from source sync",()=>{
 assert(protectedPath("system.traitSelection.parentId"));assert(protectedPath("system.traitSelection.hungerConfirmed"));
 const p=planMerge({system:{traitSelection:{choice:"Своё"}}},{system:{traitSelection:{choice:"Источник"}}});
 assert.deepEqual(p.patch,{});
});
test("runtime guards incomplete Hunger before resource spending",()=>{
 const code=readFileSync(new URL("../module/hk.js",import.meta.url),"utf8");
 for(const [a,b] of [["async syncActorMaximums(","const updates"],["async rest(","const p=planRest"],["async useConsumable(","previewFoodUse("]]){
  const start=code.indexOf(a),end=code.indexOf(b,start);
  assert.match(code.slice(start,end),/inspectTraitSelections\(actor\)\.hungerComplete/);
 }
});

test("repeated identical subtraits on a single parent warn; independent copies are separate",()=>{
 const a=make("Дробящие Челюсти","a"),b=make("Дробящие Челюсти","b"),x=make("Огромные Челюсти","x",{parentId:"a"}),y=make("Огромные Челюсти","y",{parentId:"a"});
 assert(warning(inspectTraitSelections(actor([a,b,x,y])),"duplicate-subtrait"));
 y.system.traitSelection.parentId="b";
 assert(!warning(inspectTraitSelections(actor([a,b,x,y])),"duplicate-subtrait"));
});
