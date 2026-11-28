import test from "node:test";
import assert from "node:assert/strict";
import { normalizeStat, encumbranceFor, checkStatDice, selectEquippedArmor, damageAfterAbsorption, calculateEffectiveSystem } from "../module/mechanics/effects.js";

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
