/* MP-03: Foundry 13 tracker-native roll initiative, synthetic Combat shell.
 * A Node mock is NOT an actual Foundry UI verification.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const savedGlobalCombat=globalThis.Combat;
globalThis.Combat=class CombatMock{};
const {HKCombat}=await import("../module/documents/combat.js");
if(savedGlobalCombat===undefined)delete globalThis.Combat;else globalThis.Combat=savedGlobalCombat;
const savedGlobalCombatant=globalThis.Combatant;
globalThis.Combatant=class CombatantMock{};
const {HKCombatant}=await import("../module/documents/combatant.js");
if(savedGlobalCombatant===undefined)delete globalThis.Combatant;else globalThis.Combatant=savedGlobalCombatant;
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const actor=id=>({uuid:"Scene.s.Token."+id+".Actor.a",name:id,isOwner:true});
const run=({rolled=null,owned=true,confirm=true}={})=>{
 const old={game:globalThis.game,canvas:globalThis.canvas,
  ui:globalThis.ui,Dialog:globalThis.Dialog};
 const a=actor("tokA"),b=actor("tokB");
 const rows=[
  {id:"cA",tokenId:"tokA",actor:a,isOwner:owned,initiative:null},
  {id:"cB",tokenId:"tokB",actor:b,isOwner:owned,initiative:rolled}
 ];
 const combat=new HKCombat();
 combat.id="Combat.1";
 combat.combatants={get:id=>rows.find(r=>r.id===id),[Symbol.iterator]:function*(){yield* rows;}};
 const tokenA={id:"tokA",actor:a},tokenB={id:"tokB",actor:b};
 const tokenMap=new Map([["tokA",tokenA],["tokB",tokenB]]);
 const used=[],warnings=[],confirmations=[];
 globalThis.game={combat,user:{isGM:true},hk:{rollInitiative:async(act,opts)=>{
  used.push({act,opts});opts.combatantOverride.initiative=act===a?11:12;
  return {saved:true,total:opts.combatantOverride.initiative};
 }}};
 globalThis.canvas={scene:{id:"scene1"},tokens:{get:id=>tokenMap.get(id)}};
 globalThis.ui={notifications:{warn:m=>warnings.push(m),error:m=>warnings.push(m)}};
 globalThis.Dialog={confirm:async opts=>{confirmations.push(opts);return confirm;}};
 return {a,b,rows,combat,used,warnings,confirmations,restore(){
  for(const [key,value]of Object.entries(old)){
   if(value===undefined)delete globalThis[key];else globalThis[key]=value;
  }
 }};
};
test("native tracker rolls a single combatant with its own token and never uses default d20",async()=>{
 const state=run();
 try{
  const result=await state.combat.rollInitiative("cA");
  assert.equal(result,state.combat);
  assert.equal(state.used.length,1);
  assert.equal(state.used[0].opts.combatantOverride,state.rows[0]);
  assert.equal(state.used[0].opts.sourceToken.id,"tokA");
  assert.equal(state.rows[0].initiative,11);
  assert.deepEqual(state.warnings,[]);
 }finally{state.restore();}
});
test("native roll-all routes once per combatant ID, keeps already rolled initiative without consent",async()=>{
 const state=run({rolled:9,confirm:false});
 try{
  await state.combat.rollInitiative(["cA","cB","cA","missing"]);
  assert.equal(state.used.length,1);
  assert.equal(state.rows[1].initiative,9);
  assert.equal(state.confirmations.length,1);
  assert.equal(state.confirmations[0].defaultYes,false);
  assert.equal(state.warnings.length,1);
 }finally{state.restore();}
});
test("explicit reroll confirmation may update the existing combatant",async()=>{
 const state=run({rolled:9,confirm:true});
 try{
  await state.combat.rollInitiative(["cB"]);
  assert.equal(state.confirmations.length,1);
  assert.equal(state.rows[1].initiative,12);
 }finally{state.restore();}
});
test("unowned Combatant and non-current Combat are not touched",async()=>{
 const state=run({owned:false});
 try{
  await state.combat.rollInitiative("cA");
  assert.equal(state.used.length,0);
  state.rows[0].isOwner=true;
  const foreign=new HKCombat();foreign.id="Combat.foreign";foreign.combatants=state.combat.combatants;
  await foreign.rollInitiative("cA");
  assert.equal(state.used.length,0);
 }finally{state.restore();}
});
test("Foundry init chooses HK Combat class and safe override readback",()=>{
 const source=read("module/hk.js");
 assert.match(source,/CONFIG\.Combat\.documentClass = HKCombat/);
 assert.match(source,/rollInitiative: \(actor, options\) => HK\.rollInitiative/);
 assert.match(source,/combatantOverride=\s*null/);
 assert.match(source,/combatant\.initiative===total\|\|updated\?\.initiative===total/);
});

test("per-row Foundry 13 combatant initiative invokes combat d6 override exactly once",async()=>{
 const state=run();
 try{
  const c=new HKCombatant();
  c.id="cA";c.actor=state.a;c.isOwner=true;
  c.combat=state.combat;
  assert.equal(await c.rollInitiative(),c);
  assert.equal(state.used.length,1);
  assert.equal(state.used[0].opts.combatantOverride,state.rows[0]);
  assert.equal(state.rows[0].initiative,11);
 }finally{state.restore();}
});
test("per-row initiative denies unowned actor or unrelated combat without writing",async()=>{
 const state=run();
 try{
  const c=new HKCombatant();
  c.id="cA";c.actor={...state.a,isOwner:false};c.isOwner=true;c.combat=state.combat;
  assert.equal(await c.rollInitiative(),c);
  assert.equal(state.used.length,0);
  c.actor=state.a;c.isOwner=false;
  await c.rollInitiative();
  assert.equal(state.used.length,0);
 }finally{state.restore();}
});
test("system registers Foundry V13 Combatant document as well as Combat",()=>{
 const source=read("module/hk.js");
 assert.match(source,/CONFIG\.Combat\.documentClass = HKCombat/);
 assert.match(source,/CONFIG\.Combatant\.documentClass = HKCombatant/);
});
