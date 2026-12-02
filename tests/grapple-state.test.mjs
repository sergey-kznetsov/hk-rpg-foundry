import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {grappleAttackStat,survivingGrapple,grappleEscapeThreshold,grappledPenalty,escapeCheck,grappleStatus} from "../module/mechanics/grapple.js";
import {confirmGrapple,previewEscape,spendEscapeStamina,finishEscape,releaseGrapple} from "../module/mechanics/grapple-actions.js";
const load=name=>JSON.parse(readFileSync(new URL("../data/"+name+".json",import.meta.url),"utf8"));
const weapon=load("items-core").items.weapon;
const net=weapon.find(x=>x.name==="Сеть");
const catcher=weapon.find(x=>x.name==="Жуколовка");
const clone=o=>structuredClone(o);
function actor(uuid="Actor.test",stamina=4){
  const updates=[],flags={"hk-rpg":{}},system={pools:{stam:{value:stamina}},combat:{statuses:{}}};
  const getPath=(obj,path)=>path.split(".").reduce((v,k)=>v?.[k],obj);
  const doc={uuid,isOwner:true,system,flags,updates,
    getFlag:(ns,key)=>flags[ns]?.[key],
    async update(patch){
      updates.push(clone(patch));
      for(const [key,value] of Object.entries(patch)){
        const keys=key.split(".");
        let target=doc;
        for(const k of keys.slice(0,-1)){target[k]??={};target=target[k];}
        target[keys.at(-1)]=clone(value);
      }
    }};
  return doc;
}
const payload=(id="Actor.test",escapeRequired=3)=>({
  attackerUuid:"Actor.attacker",targetUuid:id,weaponUuid:"Actor.attacker.Item.net",
  weaponName:"Сеть",attackSuccesses:3,escapeRequired
});
test("all documented grapples use Power even with a ranged Net",()=>{
  assert.equal(net.system.attack.stat,"pow");
  assert.equal(net.system.attack.kind,"ranged");
  assert.equal(grappleAttackStat(net.system.attack),"pow");
  assert.equal(grappleAttackStat({grappleAttack:true,stat:"grace"}),"pow");
  assert.equal(grappleAttackStat({stat:"grace"}),"grace");
  assert.equal(catcher.system.attack.grappleReachPowPenalty,2);
});
test("net's success threshold equals effective weapon quality; ordinary hold is opposed",()=>{
  assert.equal(grappleEscapeThreshold(net.system.attack,3),3);
  assert.equal(grappleEscapeThreshold(net.system.attack,0),0);
  assert.equal(grappleEscapeThreshold(catcher.system.attack,3),null);
  assert.equal(grappleEscapeThreshold({},3),null);
});
test("GM must first resolve defense and retain at least one attack success",()=>{
  assert.deepEqual(survivingGrapple({attackSuccesses:3,defenseSuccesses:2}),
    {attack:3,defense:2,remaining:1,caught:true});
  assert.equal(survivingGrapple({attackSuccesses:3,defenseSuccesses:3}).caught,false);
  assert.equal(survivingGrapple({attackSuccesses:0}).caught,false);
  assert.equal(grappleStatus({...payload(),messageId:"msg1",defenseSuccesses:3}),null);
  assert.equal(grappleStatus({...payload(),messageId:"msg1",defenseSuccesses:2}).remaining,1);
});
test("successful confirmation adds only grapple and durable per-message duplicate guard",async()=>{
  const doc=actor();
  const result=await confirmGrapple({target:doc,attackMessageId:"msg1",payload:payload(),defenseSuccesses:2});
  assert.equal(result.ok,true);assert.equal(result.caught,true);
  assert.equal(doc.system.combat.statuses.grappled.escapeRequired,3);
  assert.equal(doc.system.combat.statuses.grappled.fixedEscape,true);
  assert.equal(doc.system.combat.statuses.grappled.remaining,1);
  assert.equal(doc.flags["hk-rpg"].appliedGrapples.msg1,true);
  assert.equal(doc.updates.length,1);
  assert.equal((await confirmGrapple({target:doc,attackMessageId:"msg1",payload:payload(),defenseSuccesses:1})).reason,"already-resolved");
  assert.equal(doc.updates.length,1);
  assert.equal((await confirmGrapple({target:doc,attackMessageId:"msg2",payload:payload(),defenseSuccesses:0})).reason,"already-grappled");
  assert.equal(doc.updates.length,1);
});
test("full defense records source message, without creating an erroneous grapple",async()=>{
  const doc=actor(),r=await confirmGrapple({target:doc,attackMessageId:"msg2",payload:payload(),defenseSuccesses:3});
  assert.equal(r.ok,true);assert.equal(r.caught,false);
  assert.equal(doc.system.combat.statuses.grappled,undefined);
  assert.equal(doc.flags["hk-rpg"].appliedGrapples.msg2,true);
  assert.equal((await confirmGrapple({target:doc,attackMessageId:"msg2",payload:payload(),defenseSuccesses:0})).reason,"already-resolved");
});
test("target UUID, message ID, and defense success bounds are strict",async()=>{
  const doc=actor();
  assert.equal((await confirmGrapple({target:doc,attackMessageId:"msg.a",payload:payload()})).reason,"missing-or-unbound-target");
  assert.equal((await confirmGrapple({target:doc,attackMessageId:"msg1",payload:payload("Actor.other")})).reason,"missing-or-unbound-target");
  assert.equal((await confirmGrapple({target:doc,attackMessageId:"msg1",payload:payload(),defenseSuccesses:4})).reason,"invalid-defender-successes");
  assert.equal((await confirmGrapple({target:doc,attackMessageId:"msg1",payload:payload(),defenseSuccesses:1.5})).reason,"invalid-defender-successes");
  assert.equal(doc.updates.length,0);
});
test("grapple condition adds −1 attack/defense dice but does not reduce escape stat",()=>{
  assert.equal(grappledPenalty("attackDiceDelta",true),-1);
  assert.equal(grappledPenalty("defenseDiceDelta",true),-1);
  assert.equal(grappledPenalty("escapeDiceDelta",true),0);
  assert.equal(grappledPenalty("attackDiceDelta",false),0);
});
test("net escape costs base one Stamina plus voluntary extra; failed attempt preserves hold",async()=>{
  const doc=actor();
  await confirmGrapple({target:doc,attackMessageId:"msg1",payload:payload(),defenseSuccesses:0});
  assert.equal(previewEscape(doc,{stat:"pow",extraStamina:5}).valid,false);
  assert.equal(previewEscape(doc,{stat:"pow",extraStamina:-1}).valid,false);
  assert.equal(previewEscape(doc,{stat:"shell",extraStamina:0}).valid,false);
  const preview=previewEscape(doc,{stat:"grace",extraStamina:2});
  assert.equal(preview.valid,true);assert.equal(preview.cost,3);
  assert.equal((await spendEscapeStamina(doc,preview)).ok,true);
  assert.equal(doc.system.pools.stam.value,1);
  const failed=await finishEscape(doc,{status:preview.status,successes:2});
  assert.equal(failed.escaped,false);
  assert(doc.system.combat.statuses.grappled);
  assert.equal(previewEscape(doc,{stat:"pow",extraStamina:1}).valid,false);
});
test("net escape successes >= Quality clears exact original hold, never reapplies old card",async()=>{
  const doc=actor();
  await confirmGrapple({target:doc,attackMessageId:"msg1",payload:payload(),defenseSuccesses:1});
  const preview=previewEscape(doc,{stat:"pow",extraStamina:0});
  await spendEscapeStamina(doc,preview);
  const escaped=await finishEscape(doc,{status:preview.status,successes:3});
  assert.equal(escaped.ok,true);assert.equal(escaped.escaped,true);
  assert.equal(doc.system.combat.statuses.grappled,null);
  assert.equal((await confirmGrapple({target:doc,attackMessageId:"msg1",payload:payload(),defenseSuccesses:0})).reason,"already-resolved");
  assert.equal((await finishEscape(doc,{status:preview.status,successes:3})).reason,"grapple-changed");
});
test("zero-quality Net still has a fixed escape threshold rather than opposed defense",async()=>{
  const doc=actor();
  await confirmGrapple({target:doc,attackMessageId:"msgZ",payload:payload(doc.uuid,0)});
  assert.equal(doc.system.combat.statuses.grappled.fixedEscape,true);
  const preview=previewEscape(doc,{stat:"pow",extraStamina:0});
  await spendEscapeStamina(doc,preview);
  assert.equal((await finishEscape(doc,{status:preview.status,successes:0})).escaped,true);
});
test("ordinary catcher escape remains opposed; master removes after comparing rolls",async()=>{
  const doc=actor();
  const p={...payload(),weaponName:"Жуколовка",escapeRequired:null};
  await confirmGrapple({target:doc,attackMessageId:"catcher1",payload:p});
  const preview=previewEscape(doc,{stat:"grace",extraStamina:0});
  await spendEscapeStamina(doc,preview);
  const result=await finishEscape(doc,{status:preview.status,successes:6});
  assert.equal(result.opposed,true);assert.equal(result.escaped,null);
  assert(doc.system.combat.statuses.grappled);
  assert.equal((await releaseGrapple(doc)).ok,true);
  assert.equal((await releaseGrapple(doc)).reason,"not-grappled");
});
test("chat and actor sheet only expose authorized, source-bound grapple workflows",()=>{
  const hk=readFileSync(new URL("../module/hk.js",import.meta.url),"utf8");
  const actorSheet=readFileSync(new URL("../module/sheets/actor-sheet.js",import.meta.url),"utf8");
  const template=readFileSync(new URL("../templates/actor-bug-sheet.hbs",import.meta.url),"utf8");
  assert.match(hk,/confirmGrappleFromChat/);assert.match(hk,/pendingGrapple/);
  assert.match(hk,/grappleAttackStat\(w\)/);assert.match(hk,/grappledPenalty/);
  assert.match(hk,/hk-chat-apply-grapple/);assert.match(hk,/game\.user\?\.isGM/);
  assert.match(actorSheet,/escapeGrapple/);assert.match(actorSheet,/releaseGrapple/);
  assert.match(template,/grappleStatus\.fixedEscape/);
});
