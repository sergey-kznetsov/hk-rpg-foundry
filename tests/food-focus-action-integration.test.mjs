/* MP-04: Foundry-shaped action integration; not a live Foundry 13 smoke test. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const saved={Hooks:globalThis.Hooks,Actor:globalThis.Actor,Item:globalThis.Item,
  Combat:globalThis.Combat,Combatant:globalThis.Combatant,
  ActorSheet:globalThis.ActorSheet,ItemSheet:globalThis.ItemSheet};
globalThis.Actor=class Actor {};
globalThis.Item=class Item {};
globalThis.Combat=class Combat {};
globalThis.Combatant=class Combatant {};
globalThis.ActorSheet=class ActorSheet {};
globalThis.ItemSheet=class ItemSheet {};
globalThis.Hooks={on(){},once(){}};
const {HK}=await import("../module/hk.js");
for(const [k,v]of Object.entries(saved)){if(v===undefined)delete globalThis[k];else globalThis[k]=v;}
const data=JSON.parse(readFileSync(new URL("../data/items-core.json",import.meta.url),"utf8"));
const food=name=>structuredClone(data.items.consumable.find(x=>x.name===name).system);
const focusData=name=>structuredClone(data.items.focus.find(x=>x.name===name).system);
function patch(target,updates){
 for(const [path,value]of Object.entries(updates)){
  const keys=path.split("."),last=keys.pop();let at=target;
  for(const key of keys){if(!at[key])at[key]={};at=at[key];}
  at[last]=value;
 }
}
let counter=0;
function environment({kind="food",name="Паек с мясом",inCombat=false,stamina=3,satiety=2}={}){
 const previous={game:globalThis.game,ui:globalThis.ui,ChatMessage:globalThis.ChatMessage,
   Dialog:globalThis.Dialog,document:globalThis.document};
 const notifications=[],chat=[];
 const a={id:"actor",uuid:"Actor.actor",name:"Жук",isOwner:true,items:[],
   system:{pools:{satiety:{value:satiety,max:20},stam:{value:stamina,max:3}}},
   updates:[],
   async update(updates){this.updates.push(structuredClone(updates));patch(this,updates);return this;}
 };
 const x={id:"item"+(++counter),uuid:"Actor.actor.Item."+counter,
   type:kind==="food"?"consumable":"focus",parent:a,system:kind==="food"?food(name):focusData(name),
   updates:[],
   async update(updates,opts){this.updates.push({data:structuredClone(updates),options:opts});patch(this,updates);return this;}
 };
 a.items.push(x);
 if(kind==="focus")a.items.push({
   id:"documented-art",type:"art",name:"Целебная Пыльца",
   system:{prepared:false}
 });
 globalThis.game={combat:inCombat?{started:true,combatants:[{actor:a}]}:null};
 globalThis.ui={notifications:{
   warn:v=>{notifications.push({severity:"warn",message:v});return false;},
   error:v=>{notifications.push({severity:"error",message:v});return false;},
   info:v=>{notifications.push({severity:"info",message:v});return true;}
 }};
 globalThis.ChatMessage={
   getSpeaker:({actor})=>({actor:actor.id}),
   async create(data){chat.push(data);return data;}
 };
 globalThis.document={createElement(){return {textContent:"",get innerHTML(){return this.textContent;}};}};
 globalThis.Dialog={confirm:async()=>true};
 return {a,x,chat,notifications,restore(){
   for(const [k,v]of Object.entries(previous)){
     if(v===undefined)delete globalThis[k];else globalThis[k]=v;
   }
 }};
}
test("food action consumes one portion and increases satiety without combat tax",async()=>{
 const e=environment();
 try{
   assert.equal(await HK.useConsumable(e.x,e.a),true);
   assert.equal(e.x.system.quantity,0);
   assert.equal(e.a.system.pools.satiety.value,17);
   assert.equal(e.a.system.pools.stam.value,3);
   assert.equal(e.x.updates.length,1);
   assert.equal(e.a.updates.length,1);
   assert.equal(e.chat.length,1);
   assert.match(e.chat[0].content,/Сытость: 2 → 17/);
 }finally{e.restore();}
});
test("food in active combat spends exactly one stamina",async()=>{
 const e=environment({inCombat:true});
 try{
   assert.equal(await HK.useConsumable(e.x,e.a),true);
   assert.equal(e.a.system.pools.stam.value,2);
   assert.equal(e.x.system.quantity,0);
 }finally{e.restore();}
});
test("food at zero stamina cannot be consumed during combat",async()=>{
 const e=environment({inCombat:true,stamina:0});
 try{
   assert.equal(await HK.useConsumable(e.x,e.a),false);
   assert.equal(e.x.updates.length,0);
   assert.equal(e.a.updates.length,0);
 }finally{e.restore();}
});
test("manual nectar, honey and ambrosia never disappear on generic Use button",async()=>{
 for(const name of ["Нектар","Мед","Амброзия"]){
   const e=environment({name});
   try{
     assert.equal(await HK.useConsumable(e.x,e.a),false);
     assert.equal(e.x.system.quantity,1);
     assert.equal(e.x.updates.length,0);
     assert.equal(e.a.updates.length,0);
     assert.equal(e.chat.length,0);
   }finally{e.restore();}
 }
});
test("unsupported potion cannot be fake-used or silently consumed",async()=>{
 const e=environment();
 try{
   e.x.system.kind="potion";
   assert.equal(await HK.useConsumable(e.x,e.a),false);
   assert.equal(e.x.updates.length,0);
 }finally{e.restore();}
});
test("failed portion debit leaves all actor resources unchanged",async()=>{
 const e=environment();
 try{
   e.x.update=async()=>{throw Error("simulated Item.update failure");};
   assert.equal(await HK.useConsumable(e.x,e.a),false);
   assert.equal(e.x.system.quantity,1);
   assert.equal(e.a.system.pools.satiety.value,2);
   assert.equal(e.a.updates.length,0);
   assert.equal(e.chat.length,0);
 }finally{e.restore();}
});
test("failed Actor.update restores portion only when actor state is unchanged",async()=>{
 const e=environment();
 try{
   e.a.update=async()=>{throw Error("simulated Actor.update failure");};
   assert.equal(await HK.useConsumable(e.x,e.a),false);
   assert.equal(e.x.system.quantity,1);
   assert.equal(e.x.updates.length,2);
   assert.equal(e.a.system.pools.satiety.value,2);
   assert.equal(e.chat.length,0);
 }finally{e.restore();}
});
test("partially changed Actor prevents guessed refund of the spent portion",async()=>{
 const e=environment();
 try{
   e.a.update=async fields=>{patch(e.a,{"system.pools.satiety.value":12});throw Error("simulated partial resource failure");};
   assert.equal(await HK.useConsumable(e.x,e.a),false);
   assert.equal(e.x.system.quantity,0);
   assert.equal(e.a.system.pools.satiety.value,12);
   assert.equal(e.x.updates.length,1);
   assert.equal(e.chat.length,0);
 }finally{e.restore();}
});
test("two rapid food activations from the same client cannot double debit",async()=>{
 const e=environment({name:"Паек с растениями"});
 try{
   let release;
   const hold=new Promise(r=>{release=r;});
   e.x.update=async patchData=>{await hold;patch(e.x,patchData);e.x.updates.push({data:patchData});};
   const first=HK.useConsumable(e.x,e.a);
   const second=await HK.useConsumable(e.x,e.a);
   assert.equal(second,false);
   release();
   assert.equal(await first,true);
   assert.equal(e.x.updates.length,1);
   assert.equal(e.a.updates.length,1);
 }finally{e.restore();}
});
test("focus attunement asks about rest and a known technique",async()=>{
 const e=environment({kind:"focus",name:"Палочка"});
 try{
   e.x.system.storedTechnique="Целебная Пыльца";
   assert.equal(await HK.toggleEquip(e.x),true);
   assert.equal(e.x.system.attuned,true);
   assert.equal(e.x.updates.length,1);
   assert.equal(e.x.updates[0].options.hkRpgFocusAttune,true);
 }finally{e.restore();}
});
test("focus attunement denied by confirmation or missing technique is a no-op",async()=>{
 const e=environment({kind:"focus",name:"Скипетр"});
 try{
   e.x.system.storedTechnique="Известная Тайна";
   globalThis.Dialog.confirm=async()=>false;
   assert.equal(await HK.toggleEquip(e.x),false);
   assert.equal(e.x.updates.length,0);
   e.x.system.storedTechnique="";
   assert.equal(await HK.toggleEquip(e.x),false);
   assert.equal(e.x.updates.length,0);
 }finally{e.restore();}
});
test("already attuned focus may disconnect without rest or spending currency",async()=>{
 const e=environment({kind:"focus",name:"Посох фокусировки"});
 try{
   e.x.system.attuned=true;
   globalThis.Dialog.confirm=async()=>{throw Error("should not ask");};
   assert.equal(await HK.toggleEquip(e.x),true);
   assert.equal(e.x.system.attuned,false);
   assert.equal(e.x.updates[0].options.hkRpgFocusAttune,true);
 }finally{e.restore();}
});
