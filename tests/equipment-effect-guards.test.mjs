import test from "node:test";
import assert from "node:assert/strict";
import {planEquipmentToggle} from "../module/mechanics/equipment-toggle.js";
import {isConditionActive,sumActiveConditionModifier,isItemEnabled,collectItemEffects,calculateEffectiveSystem,selectEquippedArmor} from "../module/mechanics/effects.js";
const a=()=>({uuid:"Actor.a",isOwner:true,items:[]});
const item=(actor,type="armor",equipped=false)=>{const i={parent:actor,type,system:{equipped,defense:{equipStamCost:2}}};actor.items.push(i);return i;};
test("equip or remove without changing Actor resource fields",()=>{
 const actor=a(),i=item(actor);const before=JSON.stringify(i.system);
 assert.deepEqual(planEquipmentToggle(i,actor).patch,{"system.equipped":true});assert.equal(JSON.stringify(i.system),before);
 i.system.equipped=true;assert.deepEqual(planEquipmentToggle(i,actor).patch,{"system.equipped":false});
});
test("foreign, unowned and unsupported items rejected",()=>{
 const actor=a(),i=item(actor);
 assert.equal(planEquipmentToggle(i,a()).ok,false);
 i.isOwner=false;assert.equal(planEquipmentToggle(i,actor).ok,false);
 i.isOwner=true;i.type="trait";assert.equal(planEquipmentToggle(i,actor).ok,false);
});
test("armor combat toggle cannot bypass the Stamina cost",()=>{
 const actor=a(),i=item(actor);
 const combat={started:true,combatants:[{actor}]};
 assert.equal(planEquipmentToggle(i,actor,{combat}).reason,"combat-armor-requires-gm");
 i.system.equipped=true;assert.equal(planEquipmentToggle(i,actor,{combat}).reason,"combat-armor-requires-gm");
 assert.equal(planEquipmentToggle(i,actor,{combat:{...combat,started:false}}).ok,true);
});
test("another unlinked token Actor with same id does not impose combat costs",()=>{
 const actor=a(),i=item(actor),other={...actor,uuid:"Scene.s.Token.t.Actor.a"};
 assert.equal(planEquipmentToggle(i,actor,{combat:{started:true,combatants:[{actor:other}]}}).ok,true);
});
test("only one armor is equipped by the generic toggle",()=>{
 const actor=a(),one=item(actor,"armor",true),two=item(actor);
 assert.equal(planEquipmentToggle(two,actor).reason,"other-armor-equipped");
 assert.equal(planEquipmentToggle(one,actor).ok,true);
});
test("focus uses attuned field; invalid equipment state does not silently toggle",()=>{
 const actor=a(),i=item(actor,"focus");i.system.attuned=false;
 assert.deepEqual(planEquipmentToggle(i,actor).patch,{"system.attuned":true});
 i.system.attuned="false";assert.equal(planEquipmentToggle(i,actor).ok,false);
});
test("zero-stack conditions no longer affect any common modifiers",()=>{
 const c={type:"condition",name:"C",system:{stacks:{value:1},modifiers:{speedDelta:-2,attackDiceDelta:-1,defenseDiceDelta:-1}}};
 assert.equal(isItemEnabled(c),true);assert.equal(sumActiveConditionModifier([c],"attackDiceDelta"),-1);
 c.system.stacks.value=0;
 assert.equal(isConditionActive(c),false);assert.equal(isItemEnabled(c),false);
 for(const key of ["speedDelta","attackDiceDelta","defenseDiceDelta"])assert.equal(sumActiveConditionModifier([c],key),0);
});
test("malformed stacks inactive; legacy no-stack conditions remain active",()=>{
 const c={type:"condition",system:{modifiers:{speedDelta:-1},stacks:{value:"1"}}};
 assert.equal(sumActiveConditionModifier([c],"speedDelta"),0);
 delete c.system.stacks;assert.equal(sumActiveConditionModifier([c],"speedDelta"),-1);
});
test("broken or removed armor cannot provide common effects or protection",()=>{
 const i={type:"armor",system:{equipped:true,defense:{durability:{value:2}}}};
 assert.equal(isItemEnabled(i),true);assert.equal(selectEquippedArmor([i]),i);
 i.system.defense.durability.value=0;assert.equal(isItemEnabled(i),false);assert.equal(selectEquippedArmor([i]),null);
 i.system.defense.durability.value=2;i.system.equipped=false;assert.equal(isItemEnabled(i),false);
});
test("expired status speed no longer contributes to calculated Speed",()=>{
 const c={type:"condition",name:"C",system:{stacks:{value:1},modifiers:{speedDelta:-2}}};
 const a={system:{meta:{speed:6}},items:[c]};
 assert.equal(calculateEffectiveSystem(a).meta.speed,4);c.system.stacks.value=0;
 assert.equal(calculateEffectiveSystem(a).meta.speed,6);
});
test("bad effects are reported, not silently applied",()=>{
 const a={system:{stats:{pow:{value:3,half:0}}},items:[{type:"gear",name:"Test",system:{equipped:true,effects:[
  {key:"stats.pow.value",mode:"override",value:null},{key:"stats.pow.value",mode:"bogus",value:2},
  {key:"pools.heart.value",value:5},{key:"stats.pow.value",value:1,enabled:false}]}}]};
 const e=calculateEffectiveSystem(a);assert.equal(e.stats.pow.value,3);assert.equal(e.effectWarnings.length,3);assert.equal(collectItemEffects(a).length,0);
});
test("removing equipment does not erase stored current resources",()=>{
 const gear={type:"gear",system:{equipped:true,effects:[{key:"pools.heart.max",value:3}]}};
 const a={system:{pools:{heart:{value:9,max:7}}},items:[gear]};
 assert.equal(calculateEffectiveSystem(a).pools.heart.max,10);
 gear.system.equipped=false;const before=JSON.stringify(a),e=calculateEffectiveSystem(a);
 assert.equal(e.pools.heart.max,7);assert.equal(e.effectWarnings.length,1);assert.equal(JSON.stringify(a),before);
 gear.system.equipped=true;assert.equal(calculateEffectiveSystem(a).pools.heart.max,10);
 assert.equal(a.system.pools.heart.value,9);
});
