/* MP-03: Foundry 13 combat acceptance regressions from 0.4.103 screenshots.
 * Node mocks are NOT live Foundry 13 E2E; no world migration or writes.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {openAttackReactionMenu} from "../module/ui/incoming-defense.js";
import {defenseReactionPreview,availableDefenseMethods} from "../module/mechanics/defense-reactions.js";
import {planEquipmentToggle} from "../module/mechanics/equipment-toggle.js";
import {confirmedAttackDebitWrite} from "../module/mechanics/resource-plans.js";
const text=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const actor=(owned=true)=>({
 uuid:"Scene.test.Token.defender.Actor.mock",id:"defender",name:"MP03-Цель",isOwner:owned,items:[],
 system:{kind:"character",stats:{pow:{value:3,half:0},grace:{value:3,half:0},
  shell:{value:3,half:0},insight:{value:3,half:0}},pools:{stam:{value:4}}},
 testUserPermission:()=>owned
});
const token=a=>({id:"token-defender",name:"MP03-Цель",actor:a,controlled:true,
 document:{uuid:"Scene.test.Token.defender"}});
const attackMessage=()=>({id:"MP03attackid",getFlag:(ns,key)=>ns==="hk-rpg"&&key==="attackDamage"?
 {successes:2,amount:4,baseDamage:3,invested:1,
  attackWeaponWeight:1,damageType:"physical",ranged:false,parryable:true,targetUuid:""}:null});
const setup=(method="dodge",owned=true)=>{
 const old={game:globalThis.game,canvas:globalThis.canvas,Dialog:globalThis.Dialog,
  Roll:globalThis.Roll,ChatMessage:globalThis.ChatMessage,ui:globalThis.ui};
 const a=actor(owned),t=token(a),sent=[],alerts=[],inputs=[];
 globalThis.canvas={tokens:{placeables:[t]}};
 const gm={id:"GM",isGM:true,active:true};
 globalThis.game={user:{id:"player",isGM:false,targets:new Set()},
  users:[gm,{id:"player",isGM:false,active:true}],messages:[]};
 globalThis.ui={notifications:{warn:v=>alerts.push(v),info:v=>alerts.push(v)}};
 globalThis.Dialog={prompt:async opts=>{
  inputs.push(opts.title);
  const values=inputs.length===1?
   {"#hkReactionTarget":"0","#hkReactionChoice":method}:
   {"#hkDefenseAction":method===".none"?"none":method,
    "#hkDefenseInvest":"0"};
  opts.callback({find:selector=>({val:()=>values[selector]??"none"})});
 }};
 globalThis.Roll=class {
  constructor(formula){this.formula=formula;}
  async evaluate(){this.terms=[{results:Array.from({length:parseInt(this.formula,10)||0},(_,i)=>
   ({result:i===0?5:2}))}];return this;}
 };
 globalThis.ChatMessage={getSpeaker:()=>({actor:"defender"}),
  create:async payload=>{sent.push(payload);return payload;}};
 return {a,t,sent,alerts,inputs,restore(){
  for(const [key,value]of Object.entries(old)){
   if(value===undefined)delete globalThis[key];else globalThis[key]=value;
  }
 }};
};
const HK={_resultsFromRoll:roll=>roll.terms[0].results.map(r=>r.result)};
test("targetless roll: defender chooses own token AFTER attack and stores verified dodge reply",async()=>{
 const state=setup("dodge");
 try{
  const result=await openAttackReactionMenu(HK,attackMessage());
  assert.equal(result.method,"dodge");
  assert.equal(result.targetUuid,state.a.uuid);
  assert.deepEqual(state.inputs,["Ответ на объявленную атаку","Защита: MP03-Цель"]);
  assert.equal(state.sent.length,1);
  const reply=state.sent[0].flags["hk-rpg"].defenseResponse;
  assert.equal(reply.attackMessageId,"MP03attackid");
  assert.equal(reply.targetUuid,state.a.uuid);
  assert.equal(reply.successes,1);
  assert.equal(reply.cost,1);
  assert.equal(state.sent[0].rolls.length,1);
  assert.equal(attackMessage().getFlag("hk-rpg","attackDamage").targetUuid,"");
 }finally{state.restore();}
});
test("manual counterattack is announced but never creates a fake defense success or damage",async()=>{
 const state=setup("attack");
 try{
  const result=await openAttackReactionMenu(HK,attackMessage());
  assert.equal(result.manual,true);
  assert.equal(result.privateGMApproval,true);
  assert.equal(state.sent.length,1);
  assert.match(state.sent[0].content,/Личный запрос Мастеру/);
  assert.deepEqual(state.sent[0].whisper,["GM","player"]);
  assert.equal(state.sent[0].flags["hk-rpg"].counterattackRequest.status,"pending");
  assert.equal(state.inputs.length,1);
 }finally{state.restore();}
});
test("a player cannot claim an unowned scene token as defender",async()=>{
 const state=setup("dodge",false);
 try{
  assert.equal(await openAttackReactionMenu(HK,attackMessage()),null);
  assert.equal(state.inputs.length,0);
  assert.equal(state.sent.length,0);
 }finally{state.restore();}
});
test("no attack data or missed attack cannot open a defender declaration",async()=>{
 const state=setup("dodge");
 try{
  assert.equal(await openAttackReactionMenu(HK,{id:"a",getFlag:()=>null}),null);
  assert.equal(await openAttackReactionMenu(HK,{id:"a",getFlag:()=>({successes:0})}),null);
  assert.equal(state.sent.length,0);
 }finally{state.restore();}
});
test("book p.118: weapon parry uses Power dice, Quality caps extra Stamina (2 dice per point)",()=>{
 const a=actor();
 a.items=[{id:"w1",name:"Гвоздь",type:"weapon",system:{equipped:true,quality:2,weight:1,
  modifications:[],upgradeStage:"",attack:{kind:"melee",range:1,damageBase:2}}}];
 const hit={successes:2,parryable:true,ranged:false,amount:4};
 const base=defenseReactionPreview(a,hit,{method:"weapon",weaponId:"w1",invested:0});
 assert.equal(base.allowed,true);
 assert.equal(base.cost,1);
 assert.equal(base.dice,3);
 const stronger=defenseReactionPreview(a,hit,{method:"weapon",weaponId:"w1",invested:2});
 assert.equal(stronger.allowed,true);assert.equal(stronger.cost,3);assert.equal(stronger.dice,7);
 assert.equal(defenseReactionPreview(a,hit,{method:"weapon",weaponId:"w1",invested:3}).allowed,false);
 assert.equal(defenseReactionPreview(a,{...hit,ranged:true},{method:"weapon",weaponId:"w1",invested:0}).dice,2);
 assert(availableDefenseMethods(a,hit).some(m=>m.value==="weapon"&&m.weaponId==="w1"));
 a.items[0].system.equipped=false;
 assert.equal(defenseReactionPreview(a,hit,{method:"weapon",weaponId:"w1",invested:0}).reason,"weapon-unavailable");
 assert(!availableDefenseMethods(a,hit).some(m=>m.value==="weapon"));
});
test("manual Item without equipped flag can be drawn; invalid explicit flag remains blocked",()=>{
 const a=actor();const weapon={id:"w",type:"weapon",parent:a,system:{weight:1}};
 a.items=[weapon];const c={started:true,combatants:[{actor:a}]};
 const p=planEquipmentToggle(weapon,a,{combat:c});
 assert.equal(p.ok,true);assert.equal(p.before,false);assert.equal(p.after,true);
 assert.deepEqual(p.patch,{"system.equipped":true});
 assert.deepEqual(p.combatManualSpeed,{cost:2,requiresGMAccounting:true});
 weapon.system.weight="Л";
 assert.equal(planEquipmentToggle(weapon,a,{combat:c}).combatManualSpeed.cost,1);
 delete weapon.system.weight;
 assert.equal(planEquipmentToggle(weapon,a,{combat:c}).combatManualSpeed.cost,null);
 weapon.system.equipped="false";
 assert.equal(planEquipmentToggle(weapon,a,{combat:c}).ok,true);
 assert.equal(planEquipmentToggle(weapon,a,{combat:c}).after,true);
 weapon.system.equipped="true";
 assert.equal(planEquipmentToggle(weapon,a,{combat:c}).after,false);
 weapon.system.equipped="unknown";
 assert.equal(planEquipmentToggle(weapon,a,{combat:c}).reason,"invalid-equipment-state");
 assert.equal(planEquipmentToggle(weapon,a,{combat:null}).reason,"invalid-equipment-state");
});
test("combat armor stays GM-only; no automatic Stamina debit from a weapon toggle",()=>{
 const a=actor(),combat={started:true,combatants:[{actor:a}]};
 const armor={type:"armor",parent:a,system:{equipped:false,defense:{equipStamCost:2}}};
 assert.equal(planEquipmentToggle(armor,a,{combat}).reason,"combat-armor-requires-gm");
 const weapon={type:"weapon",parent:a,system:{equipped:false,weight:2}};
 const before=JSON.stringify(a);
 const p=planEquipmentToggle(weapon,a,{combat});
 assert.equal(p.combatManualSpeed.cost,4);
 assert.deepEqual(p.patch,{"system.equipped":true});
 assert.equal(JSON.stringify(a),before);
});
test("attack debit accepts only a refreshed Actor with the same UUID and exact confirmed values",()=>{
 const oldActor={uuid:"Actor.bug",system:{pools:{stam:{value:3}}},flags:{"hk-rpg":{}}};
 const patch={"system.pools.stam.value":2,"flags.hk-rpg.turnAttackTax":{scope:"c:1:t",count:1}};
 const updated={uuid:"Actor.bug",system:{pools:{stam:{value:2}}},
  flags:{"hk-rpg":{turnAttackTax:{scope:"c:1:t",count:1}}}};
 assert.equal(confirmedAttackDebitWrite(oldActor,patch,updated),true);
 assert.equal(confirmedAttackDebitWrite(oldActor,patch,{...updated,uuid:"Actor.other"}),false);
 assert.equal(confirmedAttackDebitWrite(oldActor,patch,
  {...updated,flags:{"hk-rpg":{turnAttackTax:{scope:"c:1:t",count:2}}}}),false);
 assert.equal(confirmedAttackDebitWrite(oldActor,patch,null),false);
 assert.equal(confirmedAttackDebitWrite(oldActor,{}),true);
});
test("Foundry integration includes native dice right-click and target-independent damage response",()=>{
 const source=text("module/hk.js"),ui=text("module/ui/incoming-defense.js");
 assert.match(source,/const targetUuid = "";/);
 assert.match(source,/attackRollMessage\.setFlag\("hk-rpg","attackCardMessageId"/);
 assert.match(source,/querySelectorAll\("\.dice-total"\)/);
 assert.match(source,/element\.addEventListener\("contextmenu",open\)/);
 assert.match(source,/const recorded=await HK\.resolveRecordedDefense\(actor,message,payload\);/);
 assert.match(ui,/openAttackReactionMenu/);
 assert.doesNotMatch(ui,/Hooks\.on\("createChatMessage"/);
});
