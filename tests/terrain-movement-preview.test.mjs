import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {terrainMovementPreview} from "../module/mechanics/movement-defense-traits.js";
import {calculateEffectiveSystem} from "../module/mechanics/effects.js";
import {inspectTraitSelections} from "../module/mechanics/trait-selection.js";

const json=path=>JSON.parse(readFileSync(new URL("../"+path,import.meta.url),"utf8"));
const traits=json("data/rules-core.json").items.trait;
const sourceName=name=>{
 const t=traits.find(x=>x.name===name);
 assert(t,"missing source trait "+name);
 return t;
};
const make=(name,id,selection={})=>({
 id,name,type:"trait",system:{...structuredClone(sourceName(name).system),traitSelection:selection}
});
const actor=(items=[],kind="bug")=>({items,system:{
 kind,stats:{pow:{value:3,half:0},grace:{value:3,half:0},shell:{value:3,half:0},insight:{value:3,half:0}},
 meta:{size:"medium",speed:6,hunger:4,fright:0,appeal:0},
 pools:{heart:{value:7,max:7},soul:{value:2,max:3},satiety:{value:15,max:20}}
}});
test("terrain rules match book pages 24–26 and preserve their distinct contexts",()=>{
 assert.equal(sourceName("Безногий").system.sourceLocator.includes("с. 24"),true);
 assert.equal(sourceName("Хвост Плавник").system.bodyRules.swimSpeedBonus,3);
 assert.equal(sourceName("Хвост Плавник").system.bodyRules.ignoreWaterDodgePenalty,true);
 assert.equal(sourceName("Плавание").system.movementRules.fullSwimSpeed,true);
 assert.equal(sourceName("Карабкающийся").system.movementRules.fullClimbSpeed,true);
 assert.equal(sourceName("Водомерка").system.movementRules.swimmingAttackerHitPenalty,-2);
});
test("Tail Fin with real Legless parent gives +3 swimming preview, not land Speed changes",()=>{
 const a=actor([make("Безногий","legless"),make("Хвост Плавник","fin",{parentId:"legless"}),make("Плавание","swimmer")]);
 const before=JSON.stringify(a);
 const preview=terrainMovementPreview(a,{activity:"swim",calmWater:true});
 assert.equal(preview.supported,true);
 assert.equal(preview.fullSpeed,true);
 assert.equal(preview.swimSpeedBonus,3);
 assert.equal(preview.waterDodgePenaltyIgnored,true);
 assert.equal(preview.calmWaterStayAfloatWithoutCheck,true);
 assert.equal(preview.writeOperations,0);
 assert.equal(calculateEffectiveSystem(a).meta.speed,5,"base Legless land penalty remains -1");
 assert.equal(JSON.stringify(a),before);
});
test("an orphan Tail Fin never creates a speed or dodge benefit",()=>{
 const a=actor([make("Хвост Плавник","fin")]);
 assert(inspectTraitSelections(a).warnings.some(w=>w.code==="missing-parent"));
 const preview=terrainMovementPreview(a,{activity:"swim",calmWater:true});
 assert.equal(preview.swimSpeedBonus,0);
 assert.equal(preview.waterDodgePenaltyIgnored,false);
 assert.equal(preview.fullSpeed,false);
 assert.equal(preview.calmWaterStayAfloatWithoutCheck,false);
});
test("duplicate Tail Fin copies do not multiply the swimming bonus",()=>{
 const a=actor([make("Безногий","parent"),make("Хвост Плавник","fin1",{parentId:"parent"}),make("Хвост Плавник","fin2",{parentId:"parent"})]);
 const preview=terrainMovementPreview(a,{activity:"swim"});
 assert.equal(preview.swimSpeedBonus,3);
 assert.equal(preview.fullSpeed,false);
 assert.equal(preview.waterDodgePenaltyIgnored,true);
});
test("Swimming and Climbing remove checks only under the exact stated conditions",()=>{
 const a=actor([make("Плавание","swim"),make("Карабкающийся","climb")]);
 const calm=terrainMovementPreview(a,{activity:"swim",calmWater:true});
 const unknown=terrainMovementPreview(a,{activity:"swim"});
 assert.equal(calm.fullSpeed,true);
 assert.equal(calm.calmWaterStayAfloatWithoutCheck,true);
 assert.equal(unknown.calmWaterStayAfloatWithoutCheck,false);
 const ordinary=terrainMovementPreview(a,{activity:"climb"});
 const oily=terrainMovementPreview(a,{activity:"climb",specialSurface:true});
 assert.equal(ordinary.fullSpeed,true);
 assert.equal(ordinary.ordinaryClimbingWithoutCheck,true);
 assert.equal(oily.fullSpeed,true);
 assert.equal(oily.ordinaryClimbingWithoutCheck,false);
 assert.equal(oily.gmResolvesContext,true);
});
test("Water Walker has −2 only against an explicitly swimming attacker on the liquid surface",()=>{
 const a=actor([make("Водомерка","walker")]);
 const neutral=terrainMovementPreview(a,{activity:"liquid-surface"});
 const attacked=terrainMovementPreview(a,{activity:"liquid-surface",attackerSwimming:true});
 const submerged=terrainMovementPreview(a,{activity:"swim",attackerSwimming:true});
 assert.equal(neutral.liquidSurfaceWalking,true);
 assert.equal(neutral.incomingSwimmingAttackerAccuracyDelta,0);
 assert.equal(attacked.incomingSwimmingAttackerAccuracyDelta,-2);
 assert.equal(submerged.incomingSwimmingAttackerAccuracyDelta,0);
 assert.equal(submerged.liquidSurfaceWalking,false);
});
test("unknown terrain and fixed NPC/creature stats fail closed; Foundry API is explicit",()=>{
 const a=actor([make("Безногий","leg"),make("Хвост Плавник","fin",{parentId:"leg"}),make("Плавание","swim"),make("Водомерка","walk"),make("Карабкающийся","climb")]);
 const before=JSON.stringify(a);
 assert.deepEqual(terrainMovementPreview(a),terrainMovementPreview(a,{activity:"not-a-terrain"}));
 assert.equal(terrainMovementPreview(a).supported,false);
 for(const kind of ["npc","creature"]){
  a.system.kind=kind;
  for(const activity of ["swim","climb","liquid-surface"]){
   const result=terrainMovementPreview(a,{activity,calmWater:true,attackerSwimming:true});
   assert.equal(result.fullSpeed,false);
   assert.equal(result.swimSpeedBonus,0);
   assert.equal(result.waterDodgePenaltyIgnored,false);
   assert.equal(result.liquidSurfaceWalking,false);
   assert.equal(result.incomingSwimmingAttackerAccuracyDelta,0);
  }
 }
 a.system.kind="bug";
 assert.equal(JSON.stringify(a),before);
 const hk=readFileSync(new URL("../module/hk.js",import.meta.url),"utf8");
 assert.match(hk,/previewTerrainMovement: \(actor, context=\{\}\) => terrainMovementPreview\(actor, context\)/);
});
