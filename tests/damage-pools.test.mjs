import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {criticalDamageState,previewDamagePools,sameDamagePoolSnapshot}
 from "../module/mechanics/damage-pools.js";
import {attackDice,resolvedParryDamage,resolveDamage,defenseProfile}
 from "../module/mechanics/combat.js";
const door=(value=1,source="condition-0010")=>({type:"condition",name:"Врата Смерти",
  flags:{"hk-rpg":{contentId:source}},system:{stacks:{value}}});
const bug=(options={})=>({
 uuid:options.uuid??"Actor.bug",isOwner:options.owned??true,
 system:{pools:{heart:{value:options.heart??7},stam:{value:options.stam??4},
  soul:{value:options.soul??3}},
  combat:{statuses:options.statuses??{}}},
 items:options.items??[]
});
test("ordinary attack targets Heart; defense cost independently targets Stamina",()=>{
 const a=bug();
 const p=previewDamagePools(a,{damage:3,defenseCost:1});
 assert.equal(p.allowed,true);assert.equal(p.pool,"heart");
 assert.equal(p.updates["system.pools.heart.value"],4);
 assert.equal(p.updates["system.pools.stam.value"],3);
 assert.equal(p.next,4);
});
test("Death's Door with a verified source condition targets Stamina, not Heart",()=>{
 const a=bug({heart:0,stam:4,items:[door()]});
 const p=previewDamagePools(a,{damage:2});
 assert.equal(p.allowed,true);assert.equal(p.pool,"stam");
 assert.deepEqual(p.updates,{"system.pools.stam.value":2});
 assert.equal(p.previous,4);assert.equal(p.next,2);
});
test("Death Door actor status also authorizes Stamina routing",()=>{
 for(const flag of ["deathsDoor","deathDoor"]){
  const p=previewDamagePools(bug({heart:0,stam:3,statuses:{[flag]:true}}),{damage:2});
  assert.equal(p.allowed,true);assert.equal(p.pool,"stam");assert.equal(p.next,1);
 }
});
test("unconsciousness at zero Heart takes damage from Stamina",()=>{
 const a=bug({heart:0,items:[{type:"condition",name:"Без сознания"}]});
 assert.equal(previewDamagePools(a,{damage:1}).next,3);
 assert.equal(previewDamagePools(bug({heart:0,statuses:{unconscious:true}}),{damage:3}).next,1);
});
test("unconscious target cannot spend Stamina on defense",()=>{
 const a=bug({heart:0,statuses:{unconscious:true}});
 assert.equal(previewDamagePools(a,{damage:1,defenseCost:1}).reason,"unconscious-cannot-defend");
});
test("Death's Door damage and successful defense debit the same Stamina once",()=>{
 const a=bug({heart:0,stam:4,items:[door()]});
 const p=previewDamagePools(a,{damage:2,defenseCost:1});
 assert.deepEqual(p.updates,{"system.pools.stam.value":1});
 assert.equal(p.before.stam,4);assert.equal(p.after.stam,1);
});
test("special damage can explicitly target Soul while Heart remains unchanged",()=>{
 const a=bug(),p=previewDamagePools(a,{damage:2,requestedPool:"soul"});
 assert.deepEqual(p.updates,{"system.pools.soul.value":1});
 assert.equal(p.after.heart,7);assert.equal(p.after.stam,4);
});
test("special direct Stamina damage plus defensive cost cannot overwrite each other",()=>{
 const a=bug(),p=previewDamagePools(a,{damage:3,defenseCost:1,requestedPool:"stam"});
 assert.equal(p.pool,"stam");assert.equal(p.next,0);
 assert.deepEqual(p.updates,{"system.pools.stam.value":0});
});
test("unsupported explicit pool refuses without any patch",()=>{
 const p=previewDamagePools(bug(),{damage:2,requestedPool:"hunger"});
 assert.equal(p.reason,"unknown-damage-pool");assert.equal(p.updates,null);
});
test("zero Heart without GM-approved critical state never infers Death's Door",()=>{
 const p=previewDamagePools(bug({heart:0}),{damage:2});
 assert.equal(p.allowed,false);assert.equal(p.reason,"zero-hearts-unresolved");
});
test("a user-renamed but source-verified Death Door Item still routes correctly",()=>{
 const d=door();d.name="Другие Врата";
 const p=previewDamagePools(bug({heart:0,items:[d]}),{damage:1});
 assert.equal(p.pool,"stam");
});
test("name-only non-source Death Door Item is blocked instead of trusted",()=>{
 const p=previewDamagePools(bug({heart:0,items:[door(1,"custom-other")]}),{damage:1});
 assert.equal(p.reason,"unverified-deaths-door");
});
test("duplicate Death Door Items and invalid stack quantities fail closed",()=>{
 for(const items of [[door(),door()],[door(2)],[door(-1)],[door("1")]]){
  const p=previewDamagePools(bug({heart:0,items}),{damage:1});
  assert.equal(p.allowed,false);
 }
});
test("critical flag with positive Hearts requires GM reconciliation",()=>{
 const p=previewDamagePools(bug({heart:2,statuses:{deathsDoor:true}}),{damage:1});
 assert.equal(p.reason,"critical-status-with-hearts");
});
test("zero Stamina at Death Door is not silently charged again",()=>{
 const p=previewDamagePools(bug({heart:0,stam:0,items:[door()]}),{damage:3});
 assert.equal(p.reason,"already-at-zero-stamina");
});
test("defense cannot overdraw available Stamina",()=>{
 const p=previewDamagePools(bug({stam:1}),{damage:1,defenseCost:2});
 assert.equal(p.reason,"insufficient-defense-stamina");
});
test("critical Soul damage exception is not guessed",()=>{
 const p=previewDamagePools(bug({heart:0,items:[door()]}),{damage:2,requestedPool:"soul"});
 assert.equal(p.reason,"critical-soul-damage-needs-gm");
});
test("invalid or fractional damage and pool values fail closed",()=>{
 for(const v of [-1,1.5,"2",NaN,Infinity]){
  assert.equal(previewDamagePools(bug(),{damage:v}).allowed,false);
  assert.equal(previewDamagePools(bug(),{defenseCost:v}).allowed,false);
  assert.equal(previewDamagePools(bug({heart:v}),{damage:1}).allowed,false);
 }
});
test("damage preview does not mutate Actor, Items or combat statuses",()=>{
 const a=bug({heart:0,items:[door()]});
 const snapshot=JSON.stringify(a);
 assert.deepEqual(previewDamagePools(a,{damage:2}),previewDamagePools(a,{damage:2}));
 assert.equal(JSON.stringify(a),snapshot);
});
test("stale snapshot rejects pool changes during soak/defense roll",()=>{
 const a=bug(),p=previewDamagePools(a,{damage:0,defenseCost:1});
 assert.equal(sameDamagePoolSnapshot(p,previewDamagePools(a,{damage:2,defenseCost:1})),true);
 a.system.pools.heart.value=6;
 assert.equal(sameDamagePoolSnapshot(p,previewDamagePools(a,{damage:2,defenseCost:1})),false);
});
test("stale snapshot rejects a switch to Death Door during soak",()=>{
 const a=bug(),p=previewDamagePools(a,{damage:0});
 a.system.pools.heart.value=0;
 a.items=[door()];
 assert.equal(sameDamagePoolSnapshot(p,previewDamagePools(a,{damage:1})),false);
});
test("complete attack, parry, soak and resource debit match book case",()=>{
 assert.equal(attackDice({stat:3,quality:1,invested:2}),6);
 const hit=resolvedParryDamage({baseDamage:3,attackSuccesses:3,parrySuccesses:2,
  attackerInvestment:2});
 assert.equal(hit.remaining,1);assert.equal(hit.amount,3);
 const soaked=resolveDamage({amount:hit.amount,dr:0,successes:2,absorption:0});
 assert.equal(soaked.finalDamage,1);
 const a=bug({heart:7,stam:4});
 const p=previewDamagePools(a,{damage:soaked.finalDamage,defenseCost:1});
 assert.equal(p.after.heart,6);assert.equal(p.after.stam,3);
});
test("damage reduction stops at one before Shell, absorption only after Shell",()=>{
 const step=resolveDamage({amount:2,dr:9,successes:0,absorption:0});
 assert.equal(step.afterDR,1);assert.equal(step.finalDamage,1);
 assert.equal(resolveDamage({amount:2,dr:9,successes:1,absorption:0}).finalDamage,0);
 assert.equal(resolveDamage({amount:7,dr:2,successes:0,absorption:3}).finalDamage,3);
});
test("magic and natural damage cannot be soaked without a documented exception",()=>{
 const armor={equipped:true,defense:{dr:2,absorbBonus:2,durability:{value:5}}};
 for(const type of ["magical","natural"]){
  const p=defenseProfile({armor,shell:4,damageType:type});
  assert.equal(p.dice,0);assert.equal(p.dr,0);
 }
});
test("integration performs read-only preflight, one Actor update and no blind Heart subtraction",()=>{
 const source=readFileSync(new URL("../module/hk.js",import.meta.url),"utf8");
 assert.match(source,/const beforePool=previewDamagePools\(targetActor,\{damage:0,defenseCost,defenseGlory:payload\.defenseGlory,requestedPool\}\)/);
 const consequences=readFileSync(new URL("../module/actions/damage-action.js",import.meta.url),"utf8");
 assert.match(consequences,/sameDamagePoolSnapshot\(beforePool, plan\)/);
 assert.match(source,/const update=\{\.\.\.plan\.updates,\.\.\.\(artDefense\?\.updates\?\?\{\}\)\};/);
 assert(source.includes('updateResourceFields(targetActor,update)'));
 assert.match(source,/pendingActorDamage\.add\(lock\)/);
 assert.match(source,/finally\{pendingActorDamage\.delete\(lock\);\}/);
 assert.match(source,/if\(payload\.messageId\)update\[/);
 assert.doesNotMatch(source,/const update=\{"system\.pools\.heart\.value":Math\.max\(0,hp-finalDamage\)\}/);
});
