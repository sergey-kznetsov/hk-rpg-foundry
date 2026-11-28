import test from "node:test";
import assert from "node:assert/strict";
import {attackDice,attackDamage,resolvedParryDamage,defenseProfile,resolveDamage,rerollIndices} from "../module/mechanics/combat.js";
const armor={equipped:true,defense:{dr:2,durability:{value:5},absorbBonus:1,absorbRerolls:1}};
test("weapon quality adds dice; zero quality stays zero",()=>{assert.equal(attackDice({stat:3,quality:2,invested:1,modifier:-1,rangePenalty:1}),4);assert.equal(attackDice({stat:3,quality:0}),3)});
test("damage cap and miss",()=>{assert.equal(attackDamage(3,8,2).amount,6);assert.equal(attackDamage(3,8,5).amount,8);assert.equal(attackDamage(3,0,5).amount,0)});
test("intact armor adds DR and absorb dice/rerolls",()=>assert.deepEqual(defenseProfile({armor,shell:3,shellHalf:1}),{dr:2,dice:4,rerolls:2,armorDice:1,armorRerolls:1}));
test("armor does not normally protect from natural or magical damage",()=>{for(const damageType of ["magical","natural","magic"])assert.deepEqual(defenseProfile({armor,shell:3,damageType}),{dr:0,dice:0,rerolls:0,armorDice:0,armorRerolls:0})});
test("explicit DR type exception",()=>assert.equal(defenseProfile({armor:{...armor,defense:{...armor.defense,drTypes:["magic"]}},damageType:"magic"}).dr,2));
test("broken or unequipped armor adds no defense",()=>{assert.equal(defenseProfile({armor:{...armor,equipped:false},shell:3}).dice,3);assert.equal(defenseProfile({armor:{...armor,defense:{...armor.defense,durability:{value:0}}},shell:3}).dr,0)});
test("ignore armor absorb and soft body",()=>{assert.equal(defenseProfile({armor,shell:3,ignoreArmorAbsorb:true}).dice,3);assert.equal(defenseProfile({armor,shell:3,softBody:true}).dice,1)});
test("DR minimum one, absorption after shell",()=>{assert.equal(resolveDamage({amount:2,dr:9}).afterDR,1);assert.equal(resolveDamage({amount:7,dr:2,successes:1,absorption:3}).finalDamage,2);assert.equal(resolveDamage({amount:0,dr:9}).finalDamage,0)});
test("rerolls choose distinct failed dice",()=>assert.deepEqual(rerollIndices([6,3,1,5,2],2),[2,4]));

test("Cruel weapon adds one after voluntary extra parry Stamina and only with remaining hit",()=>{
 const ordinary=resolvedParryDamage({baseDamage:3,attackSuccesses:4,parrySuccesses:2,
   attackerInvestment:1,cruel:false,defenderExtraStamina:2});
 const cruel=resolvedParryDamage({baseDamage:3,attackSuccesses:4,parrySuccesses:2,
   attackerInvestment:1,cruel:true,defenderExtraStamina:2});
 assert.equal(ordinary.remaining,2);
 assert.equal(ordinary.amount,4);
 assert.equal(cruel.amount,5);
 assert.equal(cruel.cruelBonus,1);
 assert.equal(resolvedParryDamage({baseDamage:3,attackSuccesses:4,parrySuccesses:2,
   attackerInvestment:1,cruel:true,defenderExtraStamina:0}).amount,ordinary.amount);
 assert.equal(resolvedParryDamage({baseDamage:3,attackSuccesses:4,parrySuccesses:4,
   attackerInvestment:1,cruel:true,defenderExtraStamina:2}).amount,0);
 assert.equal(resolvedParryDamage({baseDamage:3,attackSuccesses:4,parrySuccesses:5,
   attackerInvestment:1,cruel:true,defenderExtraStamina:2}).cruelBonus,0);
});
test("Cruel bonus does not alter a stored attack or accumulate across targets",()=>{
 const attack={baseDamage:3,attackSuccesses:3,parrySuccesses:1,attackerInvestment:1,
   cruel:true,defenderExtraStamina:1,capBonus:1};
 const a=resolvedParryDamage(attack),b=resolvedParryDamage(attack);
 assert.deepEqual(a,b);assert.equal(a.amount,5);
 assert.equal(attack.baseDamage,3);
 assert.equal(resolvedParryDamage({...attack,cruel:false}).amount,4);
});
