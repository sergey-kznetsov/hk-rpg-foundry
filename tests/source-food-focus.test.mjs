/* MP-04: source-verified pp.98-100 data and conservative food/focus rules. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {previewFoodUse,foodUseInActiveCombat}
  from "../module/mechanics/source-consumables.js";
import {focusUpgradeQuote,previewFocusAttunement,validateFocusDocumentWrite}
  from "../module/mechanics/focus-rules.js";
const load=name=>JSON.parse(readFileSync(new URL("../data/"+name+".json",import.meta.url),"utf8"));
const source=load("items-core"),registry=load("content-registry");
const focusNames=["Талисман","Палочка","Скипетр","Посох фокусировки"];
const foods=[
  ["Сырые растения",5,0.5,1],
  ["Сырое мясо",10,0.25,5],
  ["Сырые грибы",10,0.25,6],
  ["Паек с растениями",6,0.25,2],
  ["Паек с мясом",15,0.2,10],
  ["Паек с грибами",10,0.2,10],
  ["Нектар",10,0.5,15],
  ["Мед",20,0.5,50],
  ["Амброзия",null,null,null]
];
const foodByName=name=>source.items.consumable.find(x=>x.name===name);
const focusByName=name=>source.items.focus.find(x=>x.name===name);
function actor(){
  const a={id:"a1",isOwner:true,items:[],
    system:{pools:{satiety:{value:8,max:20},stam:{value:3,max:3}}}};
  return a;
}
function item(name="Паек с растениями",a=actor()){
  const sourceItem=foodByName(name);
  return {id:"food",parent:a,type:"consumable",system:{...sourceItem.system}};
}
function focus(name="Палочка",a=actor()){
  const data=focusByName(name);
  if(!a.items.some(i=>i.type==="art"&&i.name==="Целебная Пыльца"))
    a.items.push({id:"known-art",type:"art",name:"Целебная Пыльца",system:{prepared:false}});
  const x={id:name,type:"focus",parent:a,system:{...data.system,storedTechnique:"Целебная Пыльца"}};
  a.items.push(x);return x;
}
function asGM(fn){
  const before=globalThis.game;
  const gm={id:"gm",isGM:true};
  globalThis.game={users:{activeGM:gm}};
  try{return fn(gm);}finally{globalThis.game=before;}
}
test("source pp.99-100: nine real food portions contain exact satiety, weight and Geo",()=>{
 for(const [name,satiety,weight,price]of foods){
   const f=foodByName(name);assert(f&&f.system.kind==="food",name);
   assert.equal(f.system.satiety,satiety,name);
   assert.equal(f.system.weight,weight,name);
   assert.equal(f.system.price,price,name);
   assert.equal(f.system.quantity,1,name);
   assert.match(f.system.sourceLocator,/с. (99|100)/);
 }
});
test("source p.98: four distinct focus slots, hands, attack and prices",()=>{
 const values=[
   ["Талисман",0,0,null,50],
   ["Палочка",1,0,1,100],
   ["Скипетр",1,1,1,100],
   ["Посох фокусировки",2,1,1,100]
 ];
 for(const [name,hands,weight,damageBase,price]of values){
   const f=focusByName(name);assert(f,name);
   assert.equal(f.system.hands,hands);
   assert.equal(f.system.weight,weight);
   assert.equal(f.system.damageBase,damageBase);
   assert.equal(f.system.price,price);
   assert.equal(f.system.quality,1);
   assert.equal(f.system.attuned,false);
   assert.match(f.system.sourceLocator,/с. 98/);
 }
 assert.equal(focusByName("Палочка").system.range,"Дальний (5)");
 assert.equal(focusByName("Посох фокусировки").system.focusType,"Гвоздь");
});
test("13 source-backed food and focus cards stay PARTIAL; historic F1 art is REWORK",()=>{
 const names=new Set([...focusNames,...foods.map(x=>x[0])]);
 const rows=registry.records.filter(r=>names.has(r.name)&&["focus","consumable"].includes(r.type));
 assert.equal(rows.length,13);
 assert(rows.every(r=>r.state==="PARTIAL"&&r.locator));
 for(const r of rows){
  const assets=r.assets.map(id=>registry.assets.find(a=>a.id===id));
  assert.equal(assets.filter(a=>a.visualReviewStatus==="APPROVED").length,1);
  assert.equal(assets.filter(a=>a.visualReviewStatus==="REWORK").length,r.type==="focus"?1:0);
 }
 assert.equal(registry.records.filter(r=>r.state==="DATA_READY").length,41);
 assert.equal(registry.records.filter(r=>r.state==="PARTIAL").length,458);
 assert.equal(registry.records.filter(r=>r.state==="INDEX_ONLY").length,158);
 assert.equal(registry.records.filter(r=>r.state==="DONE").length,0);
});
test("raw food records manual spoilage but not invented automatic poison rolls",()=>{
 for(const name of ["Сырые растения","Сырое мясо","Сырые грибы"]){
   const r=foodByName(name).system.foodRules;
   assert.equal(r.spoilAfterCamps,5);
   assert.equal(r.spoilSatietyHalves,true);
   assert.equal(r.poisonOnD6One,true);
   assert.equal(r.manualResolution,undefined);
 }
});
test("rations never spoil; special foods are withheld from unsafe automation",()=>{
 for(const name of ["Паек с растениями","Паек с мясом","Паек с грибами"])
   assert.equal(foodByName(name).system.foodRules.nonPerishable,true);
 for(const name of ["Нектар","Мед","Амброзия"]){
   const x=foodByName(name);
   assert.equal(x.system.manualResolution,true);
   assert.equal(x.system.foodRules.manualResolution,true);
 }
 assert.equal(foodByName("Нектар").system.foodRules.predatorsNoBenefit,true);
 assert.equal(foodByName("Мед").system.foodRules.gloryStaminaUntilRest,1);
 assert.equal(foodByName("Амброзия").system.foodRules.fullLongRestRecovery,true);
});
test("regular food restores satiety up to maximum and consumes one portion",()=>{
 const a=actor(),f=item("Паек с мясом",a);
 const plan=previewFoodUse(f,a,{satietyMax:20});
 assert.equal(plan.ok,true);
 assert.equal(plan.satietyAfter,20);
 assert.equal(plan.foodSatiety,15);
 assert.equal(plan.quantityAfter,0);
 assert.equal(plan.staminaCost,0);
 assert.equal(plan.staminaAfter,3);
});
test("combat food costs one stamina and never ignores exhaustion",()=>{
 const a=actor(),f=item("Паек с грибами",a);
 let plan=previewFoodUse(f,a,{inCombat:true});
 assert.equal(plan.ok,true);
 assert.equal(plan.staminaCost,1);
 assert.equal(plan.staminaAfter,2);
 a.system.pools.stam.value=0;
 plan=previewFoodUse(f,a,{inCombat:true});
 assert.equal(plan.ok,false);
 assert.equal(plan.reason,"insufficient-stamina");
});
test("combat detection only taxes an actor in the started combat",()=>{
 const a=actor(),other=actor();other.id="b";
 assert.equal(foodUseInActiveCombat(a,{started:true,combatants:[{actor:other}]}),false);
 assert.equal(foodUseInActiveCombat(a,{started:true,combatants:[{actor:a}]}),true);
 assert.equal(foodUseInActiveCombat(a,{started:false,combatants:[{actor:a}]}),false);
});
test("manual special food and nonfood cannot silently spend resources",()=>{
 const a=actor();
 for(const name of ["Нектар","Мед","Амброзия"]){
   const p=previewFoodUse(item(name,a),a);
   assert.deepEqual({ok:p.ok,reason:p.reason},{ok:false,reason:"manual-food-resolution"});
 }
 const potion={...item("Паек с мясом",a),system:{kind:"potion",quantity:1,satiety:20}};
 assert.equal(previewFoodUse(potion,a).reason,"not-food");
});
test("no missing or fractional portions; 0 or unknown satiety is rejected",()=>{
 const a=actor(),f=item("Сырые растения",a);
 for(const quantity of [0,-1,1.5,null,"4"]){
   f.system.quantity=quantity;
   assert.equal(previewFoodUse(f,a).ok,false);
 }
 f.system.quantity=1;f.system.satiety=null;
 assert.equal(previewFoodUse(f,a).reason,"invalid-resource-state");
 f.system.satiety=5;f.system.reusable=true;
 assert.equal(previewFoodUse(f,a).reason,"invalid-reusable-food");
});
test("food cannot be consumed from another Actor inventory",()=>{
 const f=item("Паек с мясом",actor());
 assert.equal(previewFoodUse(f,actor()).reason,"not-embedded-in-actor");
});
test("focus quality p.98 costs 150 times next level, with cap three",()=>{
 assert.deepEqual(focusUpgradeQuote(1,2),{ok:true,from:1,to:2,geo:300});
 assert.deepEqual(focusUpgradeQuote(2,3),{ok:true,from:2,to:3,geo:450});
 assert.equal(focusUpgradeQuote(1,3).reason,"sequential-focus-quality-required");
 assert.equal(focusUpgradeQuote(3,4).reason,"max-focus-quality");
 assert.equal(focusUpgradeQuote(0,1).reason,"invalid-focus-quality");
});
test("tuning focus only during Rest and with a known named art or spell",()=>{
 const a=actor(),f=focus("Палочка",a);
 assert.equal(previewFocusAttunement(a,f).reason,"rest-required");
 assert.equal(previewFocusAttunement(a,f,{duringRest:true}).ok,true);
 f.system.storedTechnique="";
 assert.equal(previewFocusAttunement(a,f,{duringRest:true}).reason,"known-technique-required");
});
test("only one attuned focus per actor, even if a second sheet is opened",()=>{
 const a=actor(),one=focus("Палочка",a),two=focus("Скипетр",a);
 one.system.attuned=true;
 assert.equal(previewFocusAttunement(a,two,{duringRest:true}).reason,"already-attuned-to-another-focus");
 assert.equal(previewFocusAttunement(a,one).attune,false);
});
test("ordinary Item.update cannot enable attunement or raise focus quality for non-GM",()=>asGM(gm=>{
 const a=actor(),f=focus("Палочка",a);
 const player={id:"p",isGM:false};
 assert.equal(validateFocusDocumentWrite(f,{"system.attuned":true},{},player).reason,"attune-only-during-rest");
 assert.equal(validateFocusDocumentWrite(f,{"system.attuned":true},{hkRpgFocusAttune:true},player).ok,true);
 assert.equal(validateFocusDocumentWrite(f,{"system.quality":2},{},player).reason,"gm-required-for-focus-quality");
 assert.equal(validateFocusDocumentWrite(f,{"system.quality":2},{},gm).ok,true);
 assert.equal(validateFocusDocumentWrite(f,{system:{quality:4}},{},gm).reason,"focus-quality-outside-1-to-3");
 assert.equal(validateFocusDocumentWrite(f,{"system.damageBase":2},{},player).ok,true);
}));
test("Item hook and item sheet are wired without turning pending rules into DONE",()=>{
 const file=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 assert.match(file("module/documents/item.js"),/validateFocusDocumentWrite/);
 assert.match(file("module/hk.js"),/previewFoodUse/);
 assert.match(file("module/hk.js"),/foodUseInActiveCombat/);
 assert.match(file("module/hk.js"),/previewFocusAttunement/);
 assert.match(file("module/hk.js"),/hkRpgFocusAttune:true/);
 assert.match(file("templates/item-generic-sheet.hbs"),/system.storedTechnique/);
 assert.match(file("templates/item-generic-sheet.hbs"),/system.manualResolution/);
 const schema=JSON.parse(file("template.json"));
 assert.equal(schema.Item.focus.storedTechnique,"");
 assert.equal(schema.Item.consumable.manualResolution,false);
});

test("focus attunement verifies actual known Art or Spell in Actor inventory",()=>{
 const a=actor(),f=focus("Палочка",a);
 f.system.storedTechnique="Несуществующая Тайна";
 assert.equal(previewFocusAttunement(a,f,{duringRest:true}).reason,"technique-not-known");
 a.items.push({id:"known-spell",type:"spell",name:"Несуществующая Тайна",system:{prepared:false}});
 const valid=previewFocusAttunement(a,f,{duringRest:true});
 assert.equal(valid.ok,true);
 assert.equal(valid.techniqueId,"known-spell");
 a.items.push({id:"duplicate",type:"art",name:"Несуществующая Тайна",system:{}});
 assert.equal(previewFocusAttunement(a,f,{duringRest:true}).reason,"ambiguous-technique-name");
});
test("focus may use a known but not currently prepared technique, as on source p.98",()=>{
 const a=actor(),f=focus("Скипетр",a);
 const technique=a.items.find(x=>x.type==="art");
 assert.equal(technique.system.prepared,false);
 assert.equal(previewFocusAttunement(a,f,{duringRest:true}).ok,true);
});
