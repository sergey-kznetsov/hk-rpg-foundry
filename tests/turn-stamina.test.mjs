import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {previewTurnStamina,sameTurnStaminaPreview} from "../module/mechanics/turn-stamina.js";
const actor=(opts={})=>({
 uuid:opts.uuid??"Actor.bug",isOwner:opts.isOwner??true,
 name:"Жук",flags:{"hk-rpg":opts.stamp?{turnStaminaRecovery:opts.stamp}:{}},
 items:opts.items??[],
 system:{
  pools:{heart:{value:opts.heart??7},stam:{value:opts.current??0,max:opts.max??4}},
  ...(opts.effectiveMax!==undefined?{effective:{pools:{stam:{max:opts.effectiveMax}}}}:{}),
  combat:{statuses:opts.statuses??{}}
 }
});
const combat=(a,opts={})=>({id:opts.id??"Combat.1",round:opts.round??1,turn:opts.turn??0,
 combatant:{id:"Combatant.1",isOwner:opts.combatantOwned??true,defeated:opts.defeated??false,
  actor:opts.otherActor??a}});
const cond=(id,name,value,provenance=true)=>({type:"condition",name,
 flags:{"hk-rpg":{contentId:provenance?id:"other"}},
 system:{stacks:{value}}});
test("only current owned combatant, never an unrelated/foreign actor",()=>{
 const a=actor();
 assert.equal(previewTurnStamina(a,null).reason,"no-active-turn");
 assert.equal(previewTurnStamina(a,combat(a,{otherActor:actor({uuid:"Actor.other"})})).reason,"not-own-turn");
 assert.equal(previewTurnStamina(actor({isOwner:false}),combat(actor({isOwner:false}))).allowed,false);
 assert.equal(previewTurnStamina(a,combat(a,{combatantOwned:false})).allowed,false);
});
test("zero remainder and no imbalance recovers exactly to effective maximum",()=>{
 const a=actor({current:0,max:4,effectiveMax:5});
 const p=previewTurnStamina(a,combat(a));
 assert.equal(p.allowed,true);assert.equal(p.mode,"recover");
 assert.equal(p.update["system.pools.stam.value"],5);
 assert.equal(p.update["system.combat.reactionAvailable"],true);
 assert.equal(p.writeOperations,1);
});
test("full starting stamina records the turn, so later spending cannot trigger a second refill",()=>{
 const a=actor({current:4,max:4}),c=combat(a);
 const p=previewTurnStamina(a,c);
 assert.equal(p.allowed,true);assert.equal(p.mode,"mark");
 assert.equal(Object.hasOwn(p.update,"system.pools.stam.value"),false);
 a.flags["hk-rpg"].turnStaminaRecovery=p.stamp;
 a.system.pools.stam.value=0;
 assert.equal(previewTurnStamina(a,c).reason,"already-processed");
});
test("the following round has a different recovery stamp",()=>{
 const a=actor({current:0,max:4}),p=previewTurnStamina(a,combat(a,{round:1}));
 a.flags["hk-rpg"].turnStaminaRecovery=p.stamp;
 assert.equal(previewTurnStamina(a,combat(a,{round:2})).allowed,true);
});
test("nonzero remaining Stamina is not silently clobbered by an assumed recovery formula",()=>{
 const a=actor({current:2,max:4}),p=previewTurnStamina(a,combat(a));
 assert.equal(p.allowed,false);assert.equal(p.reason,"nonzero-remainder-needs-gm");
 assert.equal(Object.hasOwn(p,"update"),false);
});
test("imbalanced 0-stamina cases show exact source example and one stack decay without writing",()=>{
 for(let level=1;level<=3;level++){
  const a=actor({items:[cond("condition-0001","Дисбаланс",level)],current:0,max:4});
  const p=previewTurnStamina(a,combat(a));
  assert.equal(p.reason,"imbalance-needs-gm");
  assert.equal(p.zeroStartExample,4-level);
  assert.equal(p.decay,1);
  assert.equal(Object.hasOwn(p,"update"),false);
 }
});
test("unknown, duplicate, out-of-range imbalance items fail closed",()=>{
 const none=cond("condition-0001","Дисбаланс",1,false);
 let a=actor({items:[none]});assert.equal(previewTurnStamina(a,combat(a)).reason,"unverified-imbalance");
 a=actor({items:[cond("condition-0001","Дисбаланс",1),cond("condition-0001","Дисбаланс",2)]});
 assert.equal(previewTurnStamina(a,combat(a)).reason,"duplicate-imbalance");
 for(const val of [-1,4,1.5,"2"]){
  a=actor({items:[cond("condition-0001","Дисбаланс",val)]});
  assert.equal(previewTurnStamina(a,combat(a)).reason,"invalid-imbalance");
 }
});
test("zero hearts, Death Door, unconsciousness and delayed turns prevent automatic recovery",()=>{
 for(const a of [
  actor({heart:0}),
  actor({items:[cond("condition-0010","Врата Смерти",1)]}),
  actor({statuses:{unconscious:true}}),
  actor({statuses:{delayedTurn:true}})
 ])assert.equal(previewTurnStamina(a,combat(a)).allowed,false);
});
test("invalid maxima, current resources, and missing combat round do not auto-write",()=>{
 for(const a of [actor({current:5,max:4}),actor({current:-1,max:4}),
  actor({current:0,max:-1}),actor({current:0,max:0})])
   assert.equal(previewTurnStamina(a,combat(a)).allowed,false);
 assert.equal(previewTurnStamina(actor(),combat(actor(),{round:0})).allowed,false);
});
test("repeated preview is deterministic and never mutates Actor, Combat or Item data",()=>{
 const a=actor({items:[cond("condition-0001","Дисбаланс",0)]}),c=combat(a);
 const before=JSON.stringify({a,c});
 assert.deepEqual(previewTurnStamina(a,c),previewTurnStamina(a,c));
 assert.equal(JSON.stringify({a,c}),before);
});
test("comparison rejects stale turn, pool, and mode snapshots before writing",()=>{
 const a=actor(),c=combat(a),p=previewTurnStamina(a,c);
 assert.equal(sameTurnStaminaPreview(p,previewTurnStamina(a,c)),true);
 a.system.pools.stam.value=2;
 assert.equal(sameTurnStaminaPreview(p,previewTurnStamina(a,c)),false);
 a.system.pools.stam.value=0;
 assert.equal(sameTurnStaminaPreview(p,previewTurnStamina(a,combat(a,{round:2}))),false);
});
test("Foundry integration is GM-only, gated by actual turn changes and Actor flag stamps",()=>{
 const load=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 const hk=load("module/hk.js"),ui=load("module/ui/token-panel.js");
 assert.match(hk,/Hooks.on\("updateCombat"/);
 assert.match(hk,/game\.user\?\.isGM/);
 assert.match(hk,/sameTurnStaminaPreview\(plan,second\)/);
 assert.match(hk,/await actor\.update\(second\.update\)/);
 assert.match(hk,/pendingTurnStamina/);
 assert.doesNotMatch(hk,/const max = HK\.effectivePoolMax\(actor, "stam"\);\s*await actor\.update/);
 assert.match(ui,/game\.user\?\.isGM\?button\("Вын\. в начале хода"/);
 assert.match(hk,/previewTurnStamina: \(actor, options\) => HK\.previewTurnStamina/);
});
