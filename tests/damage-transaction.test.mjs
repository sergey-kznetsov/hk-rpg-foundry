/* MP-03 pure damage write guards; separate live Foundry acceptance required. */
import test from "node:test";
import assert from "node:assert/strict";
import {validDamageMessageId,validateDamageInput,damageAuthority,damageOperationContext,damageAlreadyApplied,sameDamageDefense,confirmedDamageWrite} from "../module/mechanics/damage-transaction.js";
const actor=()=>({uuid:"Actor.bug",isOwner:true,system:{pools:{heart:{value:5},stam:{value:2}}},flags:{},getFlag(){return this.flags;}});
const env=()=>({user:{id:"gm",isGM:true},users:{activeGM:{id:"gm"}},world:{id:"w"}});
test("invalid operation IDs cannot form Actor update paths",()=>{
 for(const id of ["","a.b","__proto__","constructor","prototype","-=a","a/b",5,{}])assert.equal(validDamageMessageId(id),false);
 for(const id of [null,undefined,"abc123","test-id"])assert.equal(validDamageMessageId(id),true);
});
test("no malformed damage or defense debit is silently normalized",()=>{
 for(const value of [-1,1.5,"2",NaN,Infinity,null,undefined])assert.equal(validateDamageInput({amount:value}),false);
 for(const value of [-1,1.5,"2",NaN,Infinity,null])assert.equal(validateDamageInput({amount:2,defenseCost:value}),false);
 assert.equal(validateDamageInput({amount:0,defenseCost:1}),true);
});
test("only active GM can apply a message-backed hit even to an owned Actor",()=>{
 const a=actor(),g=env();
 assert.equal(damageAuthority(g,a,"hit"),true);
 g.user={id:"player",isGM:false};assert.equal(damageAuthority(g,a,"hit"),false);
 g.user={id:"gm2",isGM:true};assert.equal(damageAuthority(g,a,"hit"),false);
 g.user={id:"gm",isGM:true};g.users.activeGM=null;assert.equal(damageAuthority(g,a,"hit"),false);
});
test("manual owner API remains available without a replay ID; other actors forbidden",()=>{
 const a=actor(),g=env();g.user={id:"player",isGM:false};
 assert.equal(damageAuthority(g,a,undefined),true);
 a.isOwner=false;assert.equal(damageAuthority(g,a,undefined),false);
});
test("authority context binds user, world, actor and current active GM",()=>{
 const a=actor(),g=env(),ctx=damageOperationContext(g,a);
 assert.equal(damageAuthority(g,a,"hit",ctx),true);
 g.users.activeGM={id:"gm2"};assert.equal(damageAuthority(g,a,"hit",ctx),false);
 g.users.activeGM={id:"gm"};g.world.id="other";assert.equal(damageAuthority(g,a,"hit",ctx),false);
 g.world.id="w";a.uuid="Actor.other";assert.equal(damageAuthority(g,a,"hit",ctx),false);
});
test("legacy true operation stamps are recognized, never inherited stamps",()=>{
 const a=actor();a.flags=Object.create({hit:true});
 assert.equal(damageAlreadyApplied(a,"hit"),false);a.flags.hit=true;
 assert.equal(damageAlreadyApplied(a,"hit"),true);
 assert.equal(damageAlreadyApplied(a,"other"),false);
});
test("snapshot rejects changed defense, resistance, absorption or armor identity",()=>{
 const x={armorId:"a",durability:3,wear:true,defense:{dice:4,dr:1},resistance:{vulnerabilityExtra:0},absorption:3};
 assert.equal(sameDamageDefense(x,JSON.parse(JSON.stringify(x))),true);
 for(const patch of [{armorId:"b"},{durability:2},{wear:false},{defense:{dice:5,dr:1}},{resistance:{vulnerabilityExtra:1}},{absorption:4}])assert.equal(sameDamageDefense(x,{...x,...patch}),false);
});
test("confirmed damage requires all intended resource values and message stamp",()=>{
 const a=actor(),patch={"system.pools.heart.value":5,"system.pools.stam.value":2,"flags.hk-rpg.appliedDamage.hit":true};
 assert.equal(confirmedDamageWrite(a,patch,"hit"),false);
 a.flags.hit=true;assert.equal(confirmedDamageWrite(a,patch,"hit"),true);
 a.system.pools.stam.value=3;assert.equal(confirmedDamageWrite(a,patch,"hit"),false);
});
test("a zero-damage hit still needs its stamp; manual operation only checks resource",()=>{
 const a=actor();assert.equal(confirmedDamageWrite(a,{},"hit"),false);
 a.flags.hit=true;assert.equal(confirmedDamageWrite(a,{},"hit"),true);
 assert.equal(confirmedDamageWrite(a,{"system.pools.heart.value":5},null),true);
});
