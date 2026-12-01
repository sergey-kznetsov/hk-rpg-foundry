/* MP-03: Foundry 13 visible vs active battle. Pure/mock integration,
 * NOT a live Foundry 13 E2E and never a migration of the user's world.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {resolveGroupCombat,linkedCombatSceneId,combatMatchesSelection}
 from "../module/mechanics/group-initiative-combat.js";
const defaults={};
for(const name of ["Hooks","Actor","Item","ActorSheet","ItemSheet","Combat","Combatant"])
 defaults[name]=globalThis[name];
globalThis.Actor=class Actor {};
globalThis.Item=class Item {};
globalThis.Combat=class Combat {};
globalThis.Combatant=class Combatant {};
globalThis.ActorSheet=class ActorSheet {};
globalThis.ItemSheet=class ItemSheet {};
globalThis.Hooks={on(){},once(){}};
const {HK}=await import("../module/hk.js");
for(const [name,v] of Object.entries(defaults)){
 if(v===undefined)delete globalThis[name];else globalThis[name]=v;
}
const bug=id=>({uuid:"Scene.scene1.Token."+id+".Actor.bug",name:id,isOwner:true,
 items:[],system:{stats:{grace:{value:3,half:0}},pools:{stam:{value:4}}}});
const sceneToken=(id,actor)=>({id,actor,document:{id}});
const row=(id,actor)=>({id:"row-"+id,tokenId:id,actor,isOwner:true,initiative:null,
 updateCount:0,async update(patch){this.updateCount++;this.initiative=patch.initiative;return this;}});
const encounter=(id,scene,combatants)=>({id,scene,combatants,started:true,round:1});
const pair=()=>{
 const a=bug("a"),b=bug("b"),c=bug("c");
 const tokens=[sceneToken("a",a),sceneToken("b",b)];
 const rows=[row("a",a),row("b",b),row("c",c)];
 return {a,b,c,tokens,rows};
};
function environment({scene=null,viewed=true,active=false}={}){
 const previous={game:globalThis.game,canvas:globalThis.canvas,Roll:globalThis.Roll,
  ChatMessage:globalThis.ChatMessage,Dialog:globalThis.Dialog,ui:globalThis.ui,
  document:globalThis.document};
 const {tokens,rows}=pair(),combat=encounter("Combat.one",scene,rows);
 const messages=[],warnings=[],confirmations=[],rolls=[];
 globalThis.canvas={scene:{id:"scene1"},tokens:{controlled:tokens}};
 globalThis.game={combat:active?combat:null,combats:{viewed:viewed?combat:null,combats:[combat]},
  user:{id:"GM",isGM:true},users:{activeGM:{id:"GM"}}};
 globalThis.ui={notifications:{warn:m=>warnings.push(m),info:m=>warnings.push(m)}};
 globalThis.document={createElement:()=>({
  textContent:"",get innerHTML(){return String(this.textContent)
   .replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");}
 })};
 globalThis.Dialog={confirm:async data=>{confirmations.push(data);return true;}};
 globalThis.Roll=class {
  constructor(formula){this.formula=formula;}
  async evaluate(){
   const size=Number.parseInt(this.formula,10);
   this.terms=[{results:Array.from({length:Number.isFinite(size)?size:0},(_,i)=>
     ({result:i%3===0?4:i%3===1?5:6}))}];rolls.push(this.formula);return this;
  }
  async toMessage(params){messages.push({type:"roll",...params});return {id:"roll-"+messages.length};}
 };
 globalThis.ChatMessage={getSpeaker:()=>({alias:"GM"}),
  create:async args=>{messages.push({type:"chat",...args});return args;}};
 return {tokens,rows,combat,messages,warnings,confirmations,rolls,restore(){
  for(const [name,v] of Object.entries(previous)){
   if(v===undefined)delete globalThis[name];else globalThis[name]=v;
  }
 }};
}
test("a viewed, scene-unlinked combat is valid only when selected token IDs and Actor UUIDs match",()=>{
 const {tokens,rows}=pair(),combat=encounter("global",null,rows);
 const result=resolveGroupCombat({sceneId:"scene1",tokens,viewed:combat});
 assert.equal(result.combat,combat);assert.equal(result.source,"viewed");
 assert.equal(linkedCombatSceneId(combat),null);
 assert.equal(combatMatchesSelection(combat,"scene1",tokens),true);
 assert.equal(combatMatchesSelection({...combat,scene:{id:"scene2"}},"scene1",tokens),false);
 assert.equal(combatMatchesSelection({...combat,combatants:rows.map(r=>({...r,actor:{uuid:"wrong"}}))},"scene1",tokens),false);
});
test("group initiative rolls viewed unlinked encounter when game.combat is null, only selected members",async()=>{
 const e=environment();
 try{
  const result=await HK.rollSelectedInitiatives({overwrite:false});
  assert.equal(result.completed,true);
  assert.deepEqual(result.rolled.map(x=>x.combatantId),["row-a","row-b"]);
  assert.deepEqual(e.rows.map(c=>c.initiative),[15,15,null]);
  assert.deepEqual(e.rows.map(c=>c.updateCount),[1,1,0]);
  assert.equal(e.rolls.length,2);
  assert.equal(e.confirmations.length,1);
  assert.equal(e.messages.filter(m=>m.type==="chat").length,3);
  assert.deepEqual(e.warnings,[]);
  assert.equal(globalThis.game.combat,null);
 }finally{e.restore();}
});
test("a linked scene Combat is selected through game.combat even without tracker viewed",async()=>{
 const e=environment({scene:{id:"scene1"},viewed:false,active:true});
 try{
  const result=await HK.rollSelectedInitiatives({overwrite:false});
  assert.equal(result.completed,true);assert.equal(e.rows[0].initiative,15);
  assert.equal(e.rows[1].initiative,15);
 }finally{e.restore();}
});
test("a Combat linked to another scene is rejected even when viewed",async()=>{
 const e=environment({scene:{id:"other"}});
 try{
  const result=await HK.rollSelectedInitiatives();
  assert.equal(result,undefined); // notification-only read-only rejection
  assert.equal(e.warnings.length,1);
  assert.match(e.warnings[0],/не найдены в просмотренном сражении/);
  assert.deepEqual(e.rows.map(r=>r.updateCount),[0,0,0]);
  assert.equal(e.messages.length,0);
 }finally{e.restore();}
});
test("one scene-linked fallback is accepted; two matches are ambiguous; unseen global combat is never adopted",()=>{
 const {tokens,rows}=pair();
 const one=encounter("one","scene1",rows);
 assert.equal(resolveGroupCombat({sceneId:"scene1",tokens,sceneCombats:[one]}).combat,one);
 const two=encounter("two","scene1",rows);
 assert.equal(resolveGroupCombat({sceneId:"scene1",tokens,sceneCombats:[one,two]}).reason,"ambiguous-combat");
 const global=encounter("global",null,rows);
 assert.equal(resolveGroupCombat({sceneId:"scene1",tokens,sceneCombats:[global]}).reason,"no-matching-combat");
});
test("switching viewed combat during confirmation cancels before any roll or write",async()=>{
 const e=environment();
 try{
  globalThis.Dialog.confirm=async data=>{
   e.confirmations.push(data);
   globalThis.game.combats.viewed=encounter("foreign",null,[]);
   return true;
  };
  await HK.rollSelectedInitiatives();
  assert.equal(e.rolls.length,0);
  assert.deepEqual(e.rows.map(r=>r.updateCount),[0,0,0]);
  assert.match(e.warnings[0],/изменились/);
 }finally{e.restore();}
});
test("silent write is forbidden if a selected Actor or Combatant changes after confirmation",async()=>{
 const e=environment();
 try{
  globalThis.Dialog.confirm=async data=>{
   e.confirmations.push(data);
   e.rows[0].initiative=99;
   return true;
  };
  await HK.rollSelectedInitiatives();
  assert.equal(e.rolls.length,0);
  assert.deepEqual(e.rows.map(r=>r.updateCount),[0,0,0]);
  assert.match(e.warnings[0],/изменились/);
 }finally{e.restore();}
});
test("no matching participant fails once without dice, chat, auto activation, or new combat",async()=>{
 const e=environment();
 try{
  e.combat.combatants=[];
  await HK.rollSelectedInitiatives();
  assert.equal(e.warnings.length,1);
  assert.equal(e.rolls.length,0);assert.equal(e.messages.length,0);
  assert.equal(e.confirmations.length,0);
  assert.equal(globalThis.game.combat,null);
 }finally{e.restore();}
});
