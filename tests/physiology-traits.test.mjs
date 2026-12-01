import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {physiologyTraits,dietaryRestriction} from "../module/mechanics/physiology-traits.js";
import {inspectTraitSelections} from "../module/mechanics/trait-selection.js";
import {calculateEffectiveSystem} from "../module/mechanics/effects.js";
import {satietyRules,planRest} from "../module/mechanics/rest.js";
import {previewFoodUse} from "../module/mechanics/source-consumables.js";
import {protectedPath} from "../module/content/sync-plan.js";
const read=p=>JSON.parse(readFileSync(new URL("../"+p,import.meta.url),"utf8"));
const seeds=read("data/rules-core.json").items.trait,foods=read("data/items-core.json").items.consumable,index=read("data/trait-source-index.json"),registry=read("data/content-registry.json");
const make=(name,id,selection={},extra={})=>{const s=structuredClone(seeds.find(r=>r.name===name));return {id,name,type:"trait",system:{...s.system,...extra,traitSelection:selection}};};
const actor=items=>({items,system:{meta:{size:"medium",hunger:4,speed:6,fright:1,appeal:1},pools:{heart:{value:3,max:7},satiety:{value:12,max:30},stam:{value:3,max:3},soul:{value:0,max:3}}}});
const food=(name,a)=>({type:"consumable",parent:a,...structuredClone(foods.find(r=>r.name===name))});
test("24 source physiology entries are PARTIAL, with unchanged IDs and no unapproved art",()=>{
 assert.equal(seeds.length,109);assert.equal(index.missing,22);
 assert.equal(seeds.filter(x=>x.system.traitSpec.section==="physiology").length,24);
 const added=registry.records.filter(r=>/^trait-00(59|6[0-9]|7[0-9]|8[0-2])$/.test(r.id));
 assert.equal(added.length,24);assert(added.every(r=>r.state==="PARTIAL"&&r.assets.length===0&&r.locator));
});
test("devourer has three source Hunger choices and unresolved selection stays null",()=>{
 const i=make("Пожиратель","a");
 const a=actor([i]);
 assert.equal(inspectTraitSelections(a).hungerComplete,false);
 for(const [variant,cost] of [["Сердце",4],["Душа",2],["Выносливость",1]]){i.system.traitSelection.variant=variant;assert.equal(inspectTraitSelections(a).rows[0].hunger,cost);}
});
test("large stomach adds twenty above Hunger, preserves minimum and does not mutate raw resources",()=>{
 const a=actor([make("Большой Желудок","a")]),before=JSON.stringify(a),e=calculateEffectiveSystem(a);
 assert.equal(e.meta.hunger,9);assert.equal(e.pools.satiety.max,29);assert.equal(e.pools.satiety.value,12);
 assert.equal(satietyRules(-5,10,{largeStomach:true}).max,15);assert.equal(JSON.stringify(a),before);
 a.items.push(make("Пожиратель","b"));assert.equal(calculateEffectiveSystem(a).pools.satiety.max,30);
 a.system.kind="npc";assert.equal(physiologyTraits(a.items,a.system).largeStomach,false);
});
test("hibernation is an explicit state; long rest costs five only while active",()=>{
 const i=make("Спячка","a"),a=actor([i]),p=()=>planRest({long:true,satiety:30,hunger:18,heart:3,heartMax:7,physiology:physiologyTraits(a.items,a.system)});
 assert.equal(p().loss,18);i.system.traitSelection.active=true;assert.equal(p().loss,5);
 assert.equal(planRest({long:false,satiety:30,hunger:18,physiology:physiologyTraits(a.items,a.system)}).loss,0);
});
test("osmotic aid adds one Heart per rest, not per sleep action; dead and full pools protected",()=>{
 const physiology={osmoticAid:true};
 assert.equal(planRest({long:true,sleepActions:2,satiety:30,hunger:10,heart:1,heartMax:7,physiology}).heart,6);
 assert.equal(planRest({sleepActions:0,heart:1,heartMax:7,physiology}).heart,2);
 assert.equal(planRest({sleepActions:1,heart:7,heartMax:7,physiology}).heart,7);
 assert.equal(planRest({long:true,satiety:-100,hunger:10,heart:1,heartMax:7,physiology}).heart,1);
 assert.equal(planRest({satiety:-101,physiology}).blocked,true);
});
test("molting recovery is a manual instruction, not modification of base stats",()=>{
 assert.equal(planRest({satiety:0,physiology:{molting:true}}).fullAttributeRecovery,true);
 assert.equal(planRest({satiety:-1,physiology:{molting:true}}).fullAttributeRecovery,false);
});
test("food guards apply to classified source foods, not guessed mushrooms, and perform no writes",()=>{
 const a=actor([make("Плотоядный","c")]),before=JSON.stringify(a);
 assert.equal(previewFoodUse(food("Сырые растения",a),a).reason,"plant-diet-restricted");
 assert.equal(previewFoodUse(food("Паек с растениями",a),a).reason,"plant-diet-restricted");
 assert.equal(previewFoodUse(food("Сырое мясо",a),a).ok,true);
 assert.equal(previewFoodUse(food("Сырые грибы",a),a).ok,true);
 assert.equal(JSON.stringify(a),before);
 a.items=[make("Травоядный","h")];assert.equal(previewFoodUse(food("Паек с мясом",a),a).reason,"meat-diet-restricted");
 assert.equal(dietaryRestriction(a,undefined),null);
});
test("hidden traits add their bonus only while revealed, alien exchange stays within source range",()=>{
 const a=actor([make("Скрытая Красота","b"),make("Скрытая Угроза","t"),make("Чужеродное Тело","a",{socialExchange:1.5})]);
 let e=calculateEffectiveSystem(a);assert.equal(e.meta.fright,2.5);assert.equal(e.meta.appeal,-.5);
 a.items[0].system.traitSelection.active=true;a.items[1].system.traitSelection.active=true;e=calculateEffectiveSystem(a);assert.equal(e.meta.fright,3.5);assert.equal(e.meta.appeal,.5);
 a.items[2].system.traitSelection.socialExchange=3;assert(inspectTraitSelections(a).warnings.some(w=>w.code==="missing-social-exchange"));
 assert(protectedPath("system.traitSelection.active"));assert(protectedPath("system.traitSelection.socialExchange"));
});
test("required and optional physiology dependencies resolve by instance, minor flaw own subtraits warn beyond two",()=>{
 const a=actor([make("Первобытный Ихор","i"),make("Кровь Древних","b"),make("Кровосос","s",{parentId:"bite"},{isSubtrait:true}),make("Дробящие Челюсти","bite")]);
 assert.equal(inspectTraitSelections(a).subCount,2);
 const b=actor([make("Мелкий Недостаток","a",{choice:"A"}),...["b","c","d"].map(id=>make("Мелкий Недостаток",id,{choice:id,parentId:"a"},{isSubtrait:true}))]);
 assert(inspectTraitSelections(b).warnings.some(w=>w.code==="repeat-limit"));
});
