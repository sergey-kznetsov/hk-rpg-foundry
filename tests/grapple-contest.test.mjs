import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {grappleStatus,opposedEscapeResult,holderResistanceDice} from "../module/mechanics/grapple.js";
import {confirmGrapple,resolveOpposedEscape,prepareHolderResistance,spendHolderResistance,
  previewEscape,spendEscapeStamina,finishEscape} from "../module/mechanics/grapple-actions.js";

const clone=v=>structuredClone(v);
function actor(uuid="Actor.target",stam=4){
  const flags={"hk-rpg":{}},system={pools:{stam:{value:stam}},combat:{statuses:{}}},updates=[];
  return {uuid,isOwner:true,flags,system,updates,
    getFlag:(namespace,key)=>flags[namespace]?.[key],
    async update(patch){
      updates.push(clone(patch));
      for(const [path,value]of Object.entries(patch)){
        const keys=path.split("."),leaf=keys.pop();let at=this;
        for(const key of keys){at[key]??={};at=at[key];}
        at[leaf]=clone(value);
      }
    }};
}
const payload=(id="Actor.target",cruelEscape=false)=>({
 attackerUuid:"Actor.holder",targetUuid:id,weaponUuid:"Actor.holder.Item.1",
 weaponName:"Жуколовка",attackSuccesses:3,escapeRequired:null,cruelEscape
});
async function setHold(target,p=payload()){
 const result=await confirmGrapple({target,attackMessageId:"initial1",payload:p,defenseSuccesses:1});
 assert(result.ok&&result.caught);
}
const attempt=(target,successes=2)=>({
 targetUuid:target.uuid,attackerUuid:"Actor.holder",attackMessageId:"initial1",
 escapeSuccesses:successes,escapeStat:"pow",spentStamina:1
});
test("opposition is optional; a zero-success escape fails even without resistance",()=>{
 assert.deepEqual(opposedEscapeResult({escapeSuccesses:0,resist:false}),{
   valid:true,escaped:false,decision:"no-successes",tie:false});
 assert.equal(opposedEscapeResult({escapeSuccesses:1,resist:false}).escaped,true);
 assert.equal(opposedEscapeResult({escapeSuccesses:1,resist:true,holderSuccesses:0}).escaped,true);
 assert.equal(opposedEscapeResult({escapeSuccesses:0,resist:true,holderSuccesses:1}).escaped,false);
});
test("source saving-throw tie rule (p.6) protects holder on equal successes",()=>{
 const tie=opposedEscapeResult({escapeSuccesses:2,resist:true,holderSuccesses:2});
 assert.equal(tie.valid,true);assert.equal(tie.escaped,false);
 assert.equal(tie.decision,"held-on-tie");
 assert.equal(tie.tie,true);
 assert.equal(opposedEscapeResult({escapeSuccesses:-1,resist:false}).valid,false);
 assert.equal(opposedEscapeResult({escapeSuccesses:1,resist:true,holderSuccesses:1.5}).valid,false);
});
test("source defines holder Power + natural-weapon + appendage bonuses + optional investment",()=>{
 assert.deepEqual(holderResistanceDice({powDice:3,naturalWeaponBonus:2,appendageBonus:1,
   investedStamina:2,availableStamina:3}),{valid:true,dice:8,cost:2});
 assert.equal(holderResistanceDice({powDice:3,investedStamina:5,availableStamina:3}).valid,false);
 assert.equal(holderResistanceDice({powDice:3,appendageBonus:-1}).valid,false);
 assert.equal(holderResistanceDice({powDice:3.5}).valid,false);
});
test("holder pays only declared voluntary investment, never an invented base resistance cost",async()=>{
 const holder=actor("Actor.holder",3);
 const free=prepareHolderResistance(holder,{powDice:3,investedStamina:0});
 assert.deepEqual([free.valid,free.dice,free.cost],[true,3,0]);
 assert.equal((await spendHolderResistance(holder,free)).spent,0);
 assert.equal(holder.system.pools.stam.value,3);assert.equal(holder.updates.length,0);
 const extra=prepareHolderResistance(holder,{powDice:3,naturalWeaponBonus:1,
   appendageBonus:2,investedStamina:2});
 assert.equal(extra.dice,8);
 assert.equal((await spendHolderResistance(holder,extra)).spent,2);
 assert.equal(holder.system.pools.stam.value,1);
 assert.equal((await spendHolderResistance(holder,extra)).ok,false);
 assert.equal(holder.system.pools.stam.value,1);
});
test("unopposed successful attempt releases linked target and prevents replay",async()=>{
 const target=actor();await setHold(target);
 const r=await resolveOpposedEscape({target,attemptMessageId:"attempt1",
   attempt:attempt(target,1),resist:false});
 assert.deepEqual([r.ok,r.escaped,r.decision],[true,true,"unopposed"]);
 assert.equal(target.system.combat.statuses.grappled,null);
 assert.equal(target.flags["hk-rpg"].resolvedEscapeAttempts.attempt1,true);
 assert.equal((await resolveOpposedEscape({target,attemptMessageId:"attempt1",
   attempt:attempt(target,0)})).ok,false);
 assert.equal(target.updates.length,2);
});
test("holder wins opposed escape; target remains grappled and attempt is marked resolved",async()=>{
 const target=actor();await setHold(target);
 const r=await resolveOpposedEscape({target,attemptMessageId:"attempt2",
   attempt:attempt(target,1),resist:true,holderSuccesses:4});
 assert.deepEqual([r.ok,r.escaped,r.decision],[true,false,"held"]);
 assert(target.system.combat.statuses.grappled);
 assert.equal(target.flags["hk-rpg"].resolvedEscapeAttempts.attempt2,true);
 assert.equal((await resolveOpposedEscape({target,attemptMessageId:"attempt2",
   attempt:attempt(target,1),resist:false})).reason,"already-resolved");
});
test("escapee wins opposed check; holder cannot reapply original attack message",async()=>{
 const target=actor();await setHold(target);
 const r=await resolveOpposedEscape({target,attemptMessageId:"attempt3",
   attempt:attempt(target,4),resist:true,holderSuccesses:1});
 assert.equal(r.escaped,true);assert.equal(target.system.combat.statuses.grappled,null);
 assert.equal((await confirmGrapple({target,attackMessageId:"initial1",payload:payload()})).reason,"already-resolved");
});
test("saving throw tie is durable and leaves grapple active",async()=>{
 const target=actor();await setHold(target);
 const r=await resolveOpposedEscape({target,attemptMessageId:"attempt4",
   attempt:attempt(target,2),resist:true,holderSuccesses:2});
 assert.equal(r.ok,true);assert.equal(r.escaped,false);assert.equal(r.tie,true);
 assert(target.system.combat.statuses.grappled);
 assert.equal(target.flags["hk-rpg"].resolvedEscapeAttempts.attempt4,true);
 assert.equal(target.updates.length,2);
});
test("replay and tampered opponent/target cannot settle an unrelated hold",async()=>{
 const target=actor();await setHold(target);
 const mismatch=attempt(target,2);mismatch.attackerUuid="Actor.other";
 assert.equal((await resolveOpposedEscape({target,attemptMessageId:"attempt5",
   attempt:mismatch,resist:false})).reason,"grapple-changed");
 const wrongTarget=attempt(target,2);wrongTarget.targetUuid="Actor.another";
 assert.equal((await resolveOpposedEscape({target,attemptMessageId:"attempt5",
   attempt:wrongTarget,resist:false})).reason,"invalid-or-unbound-attempt");
 const wrongHold=attempt(target,2);wrongHold.attackMessageId="old";
 assert.equal((await resolveOpposedEscape({target,attemptMessageId:"attempt5",
   attempt:wrongHold,resist:false})).reason,"grapple-changed");
 assert.equal((await resolveOpposedEscape({target,attemptMessageId:"a.b",
   attempt:attempt(target),resist:false})).reason,"invalid-or-unbound-attempt");
 assert.equal(target.updates.length,1);
});
test("fixed-Quality Net never enters the optional opposed path",async()=>{
 const target=actor(),p={...payload(),escapeRequired:3,weaponName:"Сеть"};
 await setHold(target,p);
 assert.equal((await resolveOpposedEscape({target,attemptMessageId:"attemptNet",
   attempt:attempt(target,3),resist:false})).reason,"grapple-changed");
 const preview=previewEscape(target,{stat:"pow",extraStamina:0});
 await spendEscapeStamina(target,preview);
 assert.equal((await finishEscape(target,{status:preview.status,successes:3})).escaped,true);
});
test("Cruel modifier snapshot follows the capturing weapon and remains target-specific",async()=>{
 const status=grappleStatus({...payload(),messageId:"initial1",defenseSuccesses:1,cruelEscape:true});
 assert.equal(status.cruelEscape,true);
 assert.equal(grappleStatus({...payload(),messageId:"initial2",cruelEscape:false}).cruelEscape,false);
 const t=actor();await setHold(t,payload(t.uuid,true));
 assert.equal(t.system.combat.statuses.grappled.cruelEscape,true);
 assert.equal(t.system.combat.statuses.grappled.weaponUuid,"Actor.holder.Item.1");
});
test("escape chat provides separately GM-applied Cruel 2-soakable-damage and opposed workflow",()=>{
 const hk=readFileSync(new URL("../module/hk.js",import.meta.url),"utf8");
 assert.match(hk,/cruelEscape:effective\.cruel/);
 assert.match(hk,/grappleEscapeAttempt:/);
 assert.match(hk,/resolveOpposedEscapeFromChat/);
 assert.match(hk,/hk-chat-resolve-escape/);
 assert.match(hk,/amount:2,damageType:"physical"/);
 assert.match(hk,/restrictedTargetUuid:actor\.uuid/);
 assert.match(hk,/Мастер: применить 2 впитываемого урона/);
 assert.match(hk,/resolvedEscapeAttempts/);
 const tpl=readFileSync(new URL("../templates/actor-bug-sheet.hbs",import.meta.url),"utf8");
 assert.match(tpl,/grappleStatus\.cruelEscape/);
});

test("unresisted zero-success result consumes the escape attempt without releasing a hold",async()=>{
 const target=actor();await setHold(target);
 const r=await resolveOpposedEscape({target,attemptMessageId:"attempt0",
   attempt:attempt(target,0),resist:false});
 assert.equal(r.ok,true);assert.equal(r.escaped,false);
 assert.equal(r.decision,"no-successes");
 assert(target.system.combat.statuses.grappled);
 assert.equal(target.flags["hk-rpg"].resolvedEscapeAttempts.attempt0,true);
});
