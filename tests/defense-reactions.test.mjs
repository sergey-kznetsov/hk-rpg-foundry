import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {defenseReactionPreview,availableDefenseMethods,verifyDefenseRolls}
 from "../module/mechanics/defense-reactions.js";
const json=p=>JSON.parse(readFileSync(new URL("../"+p,import.meta.url),"utf8"));
const shields=json("data/items-core.json").items.shield;
const shield=shields.find(s=>s.system?.defense?.durability?.value>0)??shields[0];
const make=(options={})=>({
 isOwner:options.owned??true,
 items:[
  {id:"shield1",name:shield.name,type:"shield",system:{...structuredClone(shield.system),
    equipped:options.shieldEquipped??true,defense:{...structuredClone(shield.system.defense),
      durability:{value:5,max:5}}}},
  ...(options.extra??[])
 ],
 system:{kind:"character",
  stats:{pow:{value:3,half:0},grace:{value:4,half:0},shell:{value:3,half:0},insight:{value:3,half:0}},
  effective:{stats:{pow:{value:3,half:0},grace:{value:4,half:0}}},
  meta:{size:"medium",speed:6},
  derived:{encumbrancePenalty:options.loadPenalty??0,staminaSurcharge:options.loadTax??0},
  pools:{stam:{value:options.stamina??6,max:6}},
  combat:{statuses:options.statuses??{}}
 }});
const attack={successes:3,amount:5,baseDamage:2,invested:1,parryable:true,
 attackWeaponWeight:2,ranged:false,damageType:"physical"};
const fake=values=>({terms:[{results:values.map(result=>({result}))}]});
test("book p. 118–119: permitted defense reactions have a 1 Stamina base cost",()=>{
 const a=make(),before=JSON.stringify(a);
 const dodge=defenseReactionPreview(a,attack,{method:"dodge",invested:0});
 assert.equal(dodge.allowed,true);
 assert.equal(dodge.cost,1);
 assert.equal(dodge.dice,4);
 assert.equal(dodge.rerolls,0);
 assert.equal(dodge.rollsPerformed,0);
 assert.equal(dodge.writeOperations,0);
 assert.equal(JSON.stringify(a),before);
});
test("dodge investment uses attacker's weapon weight per additional Stamina",()=>{
 const a=make();
 const p=defenseReactionPreview(a,attack,{method:"dodge",invested:2});
 assert.equal(p.allowed,true);
 assert.equal(p.cost,3);
 assert.equal(p.dice,8);
 const unknown=defenseReactionPreview(a,{...attack,attackWeaponWeight:undefined},
  {method:"dodge",invested:1});
 assert.equal(unknown.allowed,false);
 assert.equal(unknown.reason,"attacker-weight-unknown");
});
test("dodge is denied when grappled or immobilized, shield may still be available",()=>{
 for(const statuses of [{grappled:true},{immobilized:true}]){
  const a=make({statuses});
  assert.equal(defenseReactionPreview(a,attack,{method:"dodge",invested:0}).reason,"immobilized");
  const options=availableDefenseMethods(a,attack);
  assert(!options.some(o=>o.value==="dodge"));
  assert(options.some(o=>o.value==="shield"));
 }
});
test("shield cannot parry attacks explicitly marked unparryable",()=>{
 const a=make();
 assert.equal(defenseReactionPreview(a,{...attack,parryable:false},
  {method:"shield",shieldId:"shield1",invested:0}).reason,"unparryable");
 assert(!availableDefenseMethods(a,{...attack,parryable:false}).some(o=>o.value==="shield"));
});
test("shield must be equipped and usable and must be the actual selected Item",()=>{
 const a=make({shieldEquipped:false});
 assert.equal(defenseReactionPreview(a,attack,{method:"shield",shieldId:"shield1",invested:0}).reason,"shield-unavailable");
 const b=make();
 assert.equal(defenseReactionPreview(b,attack,{method:"shield",shieldId:"fake",invested:0}).reason,"shield-unavailable");
 const p=defenseReactionPreview(b,attack,{method:"shield",shieldId:"shield1",invested:0});
 assert.equal(p.allowed,true);
 assert.equal(p.cost>=1,true);
 assert.equal(p.dice>=3,true);
});
test("defender cannot afford a reaction if armor tax/load surcharge applies",()=>{
 const a=make({stamina:1,loadTax:1});
 assert.equal(defenseReactionPreview(a,attack,{method:"dodge",invested:0}).reason,"insufficient-stamina");
 const b=make({stamina:0});
 assert.equal(availableDefenseMethods(b,attack).length,1);
 assert.equal(availableDefenseMethods(b,attack)[0].value,"none");
});
test("invalid investment, unknown method, missing permission fail closed",()=>{
 const a=make();
 for(const invested of [-1,0.5,"1",NaN]){
  const p=defenseReactionPreview(a,attack,{method:"dodge",invested});
  assert.equal(p.allowed,false);
 }
 assert.equal(defenseReactionPreview(a,attack,{method:"counterattack",invested:0}).reason,"unknown-method");
 assert.equal(defenseReactionPreview(make({owned:false}),attack,{method:"dodge",invested:0}).reason,"not-owned");
});
test("explicit no-defense response never rolls or spends resources",()=>{
 const a=make();
 const p=defenseReactionPreview(a,attack,{method:"none",invested:0});
 assert.equal(p.allowed,true);
 assert.equal(p.cost,0);assert.equal(p.dice,0);assert.equal(p.rollsPerformed,0);
});
test("GM verifier reads actual d6 rolls and source-backed reroll indices",()=>{
 assert.equal(verifyDefenseRolls([fake([1,5,2]),fake([6])],
  {rerollIndices:[0]},1),2);
 assert.equal(verifyDefenseRolls([fake([2,4,6])],{rerollIndices:[]},0),1);
 assert.equal(verifyDefenseRolls([fake([4,4]),fake([2]),fake([6])],
  {rerollIndices:[0,1]},2),1);
});
test("GM verifier rejects invented success totals, duplicate indices and tampered dice",()=>{
 assert.equal(verifyDefenseRolls([fake([6])],{rerollIndices:[0]},1),null);
 assert.equal(verifyDefenseRolls([fake([1]),fake([6]),fake([5])],
  {rerollIndices:[0,0]},2),null);
 assert.equal(verifyDefenseRolls([fake([7])],{rerollIndices:[]},0),null);
 assert.equal(verifyDefenseRolls([fake([1]),fake([6])],
  {rerollIndices:[0]},0),null);
 assert.equal(verifyDefenseRolls([],{},0),null);
});
test("integration declares target after roll, verifies owned reaction and leaves HP to active GM",()=>{
 const repo=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 const hk=repo("module/hk.js"),ui=repo("module/ui/incoming-defense.js"),
  defenseAction=repo("module/actions/defense-action.js");
 assert(hk.includes("resolveRecordedDefense(targetActor,message,payload)"));
 assert(defenseAction.includes("verifyDefenseRolls(rolls, response, plan.rerolls)"));
 assert(hk.includes("hk-attack-reaction-number"));
 assert(hk.includes("defaultYes:false"));
 assert(ui.includes("openAttackReactionMenu"));
 assert(ui.includes("targetToken:token"));
 assert(!ui.includes('Hooks.on("createChatMessage"'));
 assert(ui.includes("fromUuid(attack.targetUuid)")); // legacy messages stay readable
 assert(ui.includes("rolls,"));
 assert(ui.includes("defenseResponse:response"));
 assert(!ui.includes("targetActor.update("));
});
