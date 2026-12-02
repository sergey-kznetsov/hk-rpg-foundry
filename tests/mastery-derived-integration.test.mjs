import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {calculateEffectiveSystem} from "../module/mechanics/effects.js";
import {planMasteryExample} from "../module/mechanics/mastery-rules.js";
const proficiency=(name,mastery)=>({name,rank:3,skills:[mastery,"А","Б","В"],mastery});
function fixture(){
 return {isOwner:true,items:[],flags:{"hk-rpg":{proficiencies:[proficiency("Солдат","Атлетика"),proficiency("Охотник","Выживание"),proficiency("Наблюдатель","Восприятие")]}},system:{kind:"character",stats:{pow:{value:3,half:0},grace:{value:3,half:0},shell:{value:3,half:0},insight:{value:3,half:0}},pools:{heart:{value:7,max:7},stam:{value:3,max:3},soul:{value:3,max:3},supplies:{value:0,max:0},satiety:{value:10,max:20}},meta:{size:"medium",speed:4,hunger:4,marks:{value:0,max:0}},skills:{}}};
}
test("effective survival pool and sensory/carry preview derived only after opt-in",()=>{
 const a=fixture(),before=JSON.stringify(a.system);assert.equal(calculateEffectiveSystem(a).pools.supplies.max,0);
 for(const p of a.flags["hk-rpg"].proficiencies){const plan=planMasteryExample(a,p.name,p.mastery);assert(plan.ok);a.flags["hk-rpg"].proficiencies=plan.updates["flags.hk-rpg.proficiencies"];}
 const e=calculateEffectiveSystem(a);assert.deepEqual(e.pools.supplies,{value:0,max:1});assert.deepEqual(e.mastery,{carry:2,supplies:1,senseRange:2});
 assert.deepEqual(calculateEffectiveSystem(a).pools.supplies,e.pools.supplies);assert.equal(JSON.stringify(a.system),before);
 const source=readFileSync(new URL("../module/documents/actor.js",import.meta.url),"utf8");assert.match(source,/minorBonuses\.carry\+=milestoneBonuses\.carry\+\(s\.effective\.mastery\?\.carry\?\?0\)/);
});
