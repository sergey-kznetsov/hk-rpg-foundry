/* MP-03: pure plans and Foundry-shaped writes (not live Foundry). */
import test from "node:test";
import assert from "node:assert/strict";
import {planResourceDebit,planPoolReconciliation,resourcePlanCurrent,commitResourcePlan} from "../module/mechanics/resource-plans.js";
import {previewFoodUse,foodUseInActiveCombat} from "../module/mechanics/source-consumables.js";
const actor=()=>{
 const pools={heart:{value:5,max:7},soul:{value:3,max:3},stam:{value:4,max:4},satiety:{value:-10,max:10},supplies:{value:0,max:0},essence:{value:0,max:0}};
 return {uuid:"Actor.a",id:"a",isOwner:true,items:[],system:{pools,effective:{pools:JSON.parse(JSON.stringify(pools))}},writes:[],
  async update(patch){this.writes.push(patch);for(const [path,v]of Object.entries(patch)){const [, ,key]=path.split(".");this.system.pools[key].value=v;}}};
};
const food=a=>({parent:a,type:"consumable",system:{kind:"food",quantity:1,satiety:15}});
test("both technique costs form one verified Actor update",async()=>{
 const a=actor(),plan=planResourceDebit(a,{soul:2,stam:3});
 assert.equal(plan.ok,true);assert.equal((await commitResourcePlan(a,plan)).ok,true);
 assert.equal(a.writes.length,1);assert.equal(a.system.pools.soul.value,1);assert.equal(a.system.pools.stam.value,1);
});
test("Foundry expansion of a write cannot mutate the readback snapshot",async()=>{
 const a=actor(),plan=planResourceDebit(a,{stam:2});
 a.update=async patch=>{
  const value=patch["system.pools.stam.value"];
  delete patch["system.pools.stam.value"];
  patch.system={pools:{stam:{value}}};
  a.system.pools.stam.value=value;
  return a;
 };
 assert.equal((await commitResourcePlan(a,plan)).ok,true);
 assert.deepEqual(plan.updates,{"system.pools.stam.value":2});
});
test("insufficient second resource prevents either debit",async()=>{
 const a=actor(),p=planResourceDebit(a,{soul:2,stam:5});
 assert.equal(p.ok,false);assert.equal((await commitResourcePlan(a,p)).ok,false);assert.equal(a.writes.length,0);
});
test("noninteger, negative, null or string costs are rejected",()=>{
 for(const value of [-1,0.5,null,"2",NaN,Infinity])assert.equal(planResourceDebit(actor(),{soul:value}).ok,false);
 assert.equal(planResourceDebit(actor(),{heart:1}).ok,false);
});
test("changed resource or ownership stops old plan before write",async()=>{
 const a=actor(),p=planResourceDebit(a,{soul:1,stam:1});
 a.system.pools.stam.value=2;assert.equal((await commitResourcePlan(a,p)).ok,false);
 a.system.pools.stam.value=4;a.isOwner=false;assert.equal((await commitResourcePlan(a,p)).ok,false);
 assert.equal(a.writes.length,0);
});
test("unconfirmed or rejected Actor write is not a successful cost",async()=>{
 const a=actor(),p=planResourceDebit(a,{soul:2,stam:1});
 a.update=async()=>{};assert.equal((await commitResourcePlan(a,p)).reason,"write-not-confirmed");
 a.update=async()=>{throw Error("uncertain");};assert.equal((await commitResourcePlan(a,p)).reason,"write-uncertain");
});
test("zero costs do not generate Actor writes",async()=>{
 const a=actor();assert.equal((await commitResourcePlan(a,planResourceDebit(a,{soul:0,stam:0}))).ok,true);assert.equal(a.writes.length,0);
});
test("reconciliation is no-op for legal current values including negative Satiety",async()=>{
 const a=actor(),p=planPoolReconciliation(a);
 assert.equal(p.ok,true);assert.equal(Object.keys(p.updates).length,0);assert.equal((await commitResourcePlan(a,p)).ok,true);
 assert.equal(a.system.pools.satiety.value,-10);assert.equal(a.writes.length,0);
});
test("reconciliation only proposes reductions of current values, never base maxima",()=>{
 const a=actor();a.system.effective.pools.heart.max=3;
 const p=planPoolReconciliation(a);assert.deepEqual(p.updates,{"system.pools.heart.value":3});
 assert.equal(a.system.pools.heart.max,7);assert.equal(a.system.pools.heart.value,5);
 a.system.effective.pools.heart.max=4;assert.equal(resourcePlanCurrent(a,p),false);
});
test("reconciliation refuses missing or malformed effective maxima",()=>{
 const a=actor();delete a.system.effective.pools.stam;
 assert.equal(planPoolReconciliation(a).ok,false);
});
test("food restores negative Satiety, including severe hunger",()=>{
 for(const [start,end]of [[-10,5],[-50,-35],[-100,-85]]){
  const a=actor();a.system.pools.satiety.value=start;
  const p=previewFoodUse(food(a),a,{satietyMax:10});assert.equal(p.ok,true);assert.equal(p.satietyAfter,end);
 }
});
test("food cannot resurrect a dead bug or reduce an over-cap current value",()=>{
 const a=actor();a.system.pools.satiety.value=-101;
 assert.equal(previewFoodUse(food(a),a).reason,"dead-from-starvation");
 a.system.pools.satiety.value=11;assert.equal(previewFoodUse(food(a),a).ok,false);
});
test("combat food distinguishes unlinked token Actor UUIDs with the same base ID",()=>{
 const a=actor(),b={...a,uuid:"Scene.s.Token.t.Actor.a"};
 assert.equal(foodUseInActiveCombat(a,{started:true,combatants:[{actor:b}]}),false);
 assert.equal(foodUseInActiveCombat(a,{started:true,combatants:[{actor:a}]}),true);
});
