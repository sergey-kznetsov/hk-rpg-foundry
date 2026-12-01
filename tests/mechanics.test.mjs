import test from "node:test";
import assert from "node:assert/strict";
import { normalizeStat, encumbranceFor, checkStatDice, selectEquippedArmor, damageAfterAbsorption, calculateEffectiveSystem, normalizeEffectiveStat, effectiveStat, effectiveStatHalf, effectivePoolMax } from "../module/mechanics/effects.js";

test("two half increments produce one additional die", () => {
  assert.deepEqual(normalizeStat(3, 2), {value:4, half:0});
  assert.deepEqual(normalizeStat(3, 1), {value:3, half:1});
  assert.deepEqual(normalizeStat(3.5, 0), {value:3, half:1});
  assert.deepEqual(normalizeStat(0, -1), {value:0, half:0});
});
test("item effects combine half increments without changing base", () => {
  const item = {type:"trait",system:{effects:[{key:"stats.pow.half",value:1}]}};
  const actor = {system:{stats:{pow:{value:3,half:0}}},items:[item,item]};
  assert.deepEqual(calculateEffectiveSystem(actor).stats.pow,{value:4,half:0});
  assert.deepEqual(actor.system.stats.pow,{value:3,half:0});
});
test("encumbrance thresholds and check-only penalties", () => {
  assert.deepEqual(encumbranceFor(3,3),{state:"ok",penalty:0,surcharge:0});
  assert.deepEqual(encumbranceFor(3,6),{state:"overloaded",penalty:-1,surcharge:1});
  assert.deepEqual(encumbranceFor(3,7),{state:"blocked",penalty:-1,surcharge:1});
  const actor={system:{effective:{stats:{pow:{value:3},grace:{value:4},shell:{value:3},insight:{value:3}}},derived:{encumbrancePenalty:-1}}};
  assert.equal(checkStatDice(actor,"pow"),2);
  assert.equal(checkStatDice(actor,"grace"),3);
  assert.equal(checkStatDice(actor,"shell"),3);
  assert.equal(checkStatDice(actor,"insight"),3);
  assert.equal(actor.system.effective.stats.pow.value,3);
});
test("only equipped and intact armor protects", () => {
  const armor=(equipped,value)=>({type:"armor",system:{equipped,defense:{durability:{value}}}});
  const good=armor(true,2);
  assert.equal(selectEquippedArmor([armor(false,5),armor(true,0),good]),good);
  assert.equal(selectEquippedArmor([armor(false,5),armor(true,0)]),null);
});
test("absorption follows rulebook p.9", () => {
  assert.equal(damageAfterAbsorption(7,3),4);
  assert.equal(damageAfterAbsorption(2,3),1);
  assert.equal(damageAfterAbsorption(1,2),0);
  assert.equal(damageAfterAbsorption(0,3),0);
  assert.equal(damageAfterAbsorption(7,0),7);
});
test("condition speed is included exactly once in effective system", () => {
  const actor={system:{meta:{speed:6}},items:[{type:"condition",system:{modifiers:{speedDelta:-2}}}]};
  assert.equal(calculateEffectiveSystem(actor).meta.speed,4);
});

test("MP-03: all principal stats cap at seven including accumulated halves",()=>{
  for(const key of ["pow","grace","shell","insight"]){
    const actor={system:{kind:"character",stats:{[key]:{value:6,half:1}}},
      items:[{type:"gear",system:{equipped:true,effects:[{key:"stats."+key+".half",value:2}]}}]};
    const before=JSON.stringify(actor);
    assert.deepEqual(calculateEffectiveSystem(actor).stats[key],{value:7,half:0});
    assert.equal(JSON.stringify(actor),before);
  }
});
test("MP-03: exact boundary retains legal half and no extra die above seven",()=>{
  const s={kind:"character"};
  assert.deepEqual(normalizeEffectiveStat(s,6,1),{value:6,half:1});
  assert.deepEqual(normalizeEffectiveStat(s,6,2),{value:7,half:0});
  assert.deepEqual(normalizeEffectiveStat(s,7,1),{value:7,half:0});
  assert.deepEqual(normalizeEffectiveStat(s,9,0),{value:7,half:0});
});
test("MP-03: fixed NPC and creature values are not capped or rewritten",()=>{
  for(const kind of ["npc","creature"]){
    const actor={system:{kind,stats:{pow:{value:8,half:1}},pools:{stam:{value:8,max:9}}},items:[]};
    const before=JSON.stringify(actor),e=calculateEffectiveSystem(actor);
    assert.deepEqual(e.stats.pow,{value:8,half:1});
    assert.equal(e.pools.stam.max,9);
    assert.equal(effectiveStat(actor,"pow"),8);
    assert.equal(effectiveStatHalf(actor,"pow"),1);
    assert.equal(effectivePoolMax(actor,"stam"),9);
    assert.equal(JSON.stringify(actor),before);
  }
});
test("MP-03: fallback stats normalize whole and half in the same way",()=>{
  const actor={system:{kind:"character",stats:{pow:{value:6,half:2},grace:{value:7,half:1}}}};
  assert.equal(effectiveStat(actor,"pow"),7);
  assert.equal(effectiveStatHalf(actor,"pow"),0);
  assert.equal(effectiveStat(actor,"grace"),7);
  assert.equal(effectiveStatHalf(actor,"grace"),0);
});
test("MP-03: derived pair does not borrow stale base half",()=>{
  const actor={system:{kind:"character",effective:{stats:{pow:{value:4}}},stats:{pow:{value:3,half:1}}}};
  assert.equal(effectiveStat(actor,"pow"),4);
  assert.equal(effectiveStatHalf(actor,"pow"),0);
});
test("MP-03: source cap is shared by derived and fallback Soul/Stamina maxima",()=>{
  const actor={system:{kind:"character",pools:{soul:{max:9,value:2},stam:{max:8,value:1},heart:{max:12,value:5},supplies:{max:9,value:3},essence:{max:10,value:2},satiety:{value:15,max:20}},meta:{hunger:20}},items:[]};
  const before=JSON.stringify(actor),e=calculateEffectiveSystem(actor);
  assert.equal(e.pools.soul.max,7);assert.equal(e.pools.stam.max,7);
  assert.equal(e.pools.soul.value,2);assert.equal(e.pools.stam.value,1);
  assert.equal(effectivePoolMax(actor,"soul"),7);assert.equal(effectivePoolMax(actor,"stam"),7);
  assert.equal(e.pools.heart.max,12);assert.equal(e.pools.supplies.max,9);
  assert.equal(e.pools.essence.max,10);assert.equal(e.pools.satiety.max,20);
  assert.equal(effectivePoolMax(actor,"heart"),12);
  assert.equal(JSON.stringify(actor),before);
});
test("MP-03: increasing a maximum does not refill the current resource",()=>{
  const actor={system:{kind:"character",pools:{heart:{max:7,value:2},stam:{max:3,value:1},soul:{max:3,value:0}}},items:[
    {type:"gear",system:{equipped:true,effects:[{key:"pools.heart.max",value:4},{key:"pools.stam.max",value:3},{key:"pools.soul.max",value:3}]}}]};
  const e=calculateEffectiveSystem(actor);
  assert.deepEqual(e.pools.heart,{max:11,value:2});
  assert.deepEqual(e.pools.stam,{max:6,value:1});
  assert.deepEqual(e.pools.soul,{max:6,value:0});
  assert.deepEqual(actor.system.pools.heart,{max:7,value:2});
});
test("MP-03: unresolved legacy kind is not silently treated as a player character",()=>{
  const actor={system:{stats:{pow:{value:8,half:1}},pools:{stam:{max:9,value:3}}},items:[]};
  assert.deepEqual(calculateEffectiveSystem(actor).stats.pow,{value:8,half:1});
  assert.equal(effectivePoolMax(actor,"stam"),9);
});
