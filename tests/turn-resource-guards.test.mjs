import test from "node:test";
import assert from "node:assert/strict";
import {resourceWriteBusy,resourceWriteConfirmed,validRestResources} from "../module/mechanics/resource-plans.js";
test("any of four local resource locks blocks a conflicting operation",()=>{
 for(let i=0;i<4;i++){const sets=Array.from({length:4},()=>new Set());sets[i].add("Actor.a");
 assert.equal(resourceWriteBusy("Actor.a",...sets),true);assert.equal(resourceWriteBusy("Actor.b",...sets),false);}
 assert.equal(resourceWriteBusy(null,new Set()),true);
});
test("readback compares counter fields by value, not object identity or insertion order",()=>{
 const a={flags:{"hk-rpg":{turnAttackTax:{scope:"c:1:t",count:2}}},system:{pools:{stam:{value:1}}}};
 const patch={"flags.hk-rpg.turnAttackTax":{count:2,scope:"c:1:t"},"system.pools.stam.value":1};
 assert.equal(resourceWriteConfirmed(a,patch),true);a.flags["hk-rpg"].turnAttackTax.count=1;
 assert.equal(resourceWriteConfirmed(a,patch),false);
});
test("rest validates signed satiety, integer sleep and pools before writes",()=>{
 const base={long:true,sleepActions:2,satiety:-100,hunger:-1,minimum:10,heart:2,heartMax:7,soul:1,soulMax:4};
 assert.equal(validRestResources(base),true);
 for(const patch of [{sleepActions:3},{sleepActions:1.5},{satiety:null},{soul:"1"},{heart:-1},{heartMax:NaN},{long:false}])
 assert.equal(validRestResources({...base,...patch}),false);
});
