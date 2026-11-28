import test from "node:test";
import assert from "node:assert/strict";
import {sourceKey,planMerge,matchManaged,indexSeeds,managedFields,newManagedData,parseBaseline} from "../module/content/sync-plan.js";
const seed={name:"Жук",type:"bug",system:{source:"Книга",stats:{pow:{value:4}},pools:{heart:{value:8,max:8}},meta:{notes:"from source"},profile:{description:"new",history:"source history"}}};
const key=sourceKey(seed);
test("three-way sync updates only unchanged managed fields",()=>{
 const current={system:{source:"Книга",stats:{pow:{value:3}},pools:{heart:{value:2,max:7}},meta:{notes:"GM"},profile:{description:"custom",history:"player"}}};
 const p=planMerge(current,seed,{"system.stats.pow.value":3,"system.pools.heart.max":7,"system.profile.description":"old"});
 assert.deepEqual(p.patch,{"system.stats.pow.value":4,"system.pools.heart.max":8});
 assert.equal(p.conflicts.length,1);
 assert.equal(p.conflicts[0].path,"system.profile.description");
});
test("current pools and play state are not managed",()=>{
 const fields=managedFields({system:{quantity:1,equipped:true,prepared:true,stacks:{value:1},defense:{durability:{value:7,max:7}},pools:{soul:{value:3,max:3}},meta:{notes:"x"},token:{width:2},combat:{reactionAvailable:true}}});
 assert.deepEqual(fields,{"system.defense.durability.max":7,"system.pools.soul.max":3});
});
test("first legacy import can replace known defaults only",()=>{
 const current={system:{stats:{pow:{value:3}},profile:{description:"custom"}}};
 const p=planMerge(current,seed,{},{"system.stats.pow.value":3});
 assert.equal(p.patch["system.stats.pow.value"],4);
 assert.equal(p.conflicts[0].path,"system.profile.description");
});
test("unknown changed values are protected",()=>{
 const p=planMerge({system:{stats:{pow:{value:9}}}},seed);
 assert.equal(p.patch["system.stats.pow.value"],undefined);
 assert.equal(p.conflicts[0].current,9);
});
test("repeat sync has no field writes",()=>{
 const data=newManagedData(seed);
 const p=planMerge(data,seed,parseBaseline(data.flags["hk-rpg"].syncBaseline));
 assert.deepEqual(p.patch,{});
 assert.deepEqual(p.conflicts,[]);
});
test("exact provenance required, no same-name adoption",()=>{
 assert.equal(matchManaged([{raw:seed}],key,seed).kind,"conflict");
 assert.equal(matchManaged([{key,raw:seed}],key,seed).kind,"existing");
 assert.equal(matchManaged([{key,raw:seed},{key,raw:seed}],key,seed).kind,"conflict");
 assert.equal(matchManaged([],key,seed).kind,"create");
});
test("duplicate seeds rejected before mutation",()=>{
 assert.throws(()=>indexSeeds([seed,seed]));
});
test("user-deleted managed field is not silently restored",()=>{
 const p=planMerge({},seed,{"system.stats.pow.value":3});
 assert.equal(p.patch["system.stats.pow.value"],undefined);
 assert.equal(p.conflicts[0].path,"system.stats.pow.value");
});
test("new actor retains initial resources but excludes them from baseline",()=>{
 const data=newManagedData(seed);
 assert.equal(data.system.pools.heart.value,8);
 assert.equal(parseBaseline(data.flags["hk-rpg"].syncBaseline)["system.pools.heart.value"],undefined);
});
