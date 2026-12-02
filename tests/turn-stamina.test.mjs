import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {previewTurnStamina,sameTurnStaminaPreview,beginImbalanceTurn,completePendingImbalanceTurn} from "../module/mechanics/turn-stamina.js";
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
const cond=(id,name,value,provenance=true)=>({id:"Item.imbalance",type:"condition",name,
 isOwner:true,flags:{"hk-rpg":{contentId:provenance?id:"other"}},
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
test("zero remainder and verified Imbalance 1/2/3 yield 3/2/1 recovery and 1 stack decay",()=>{
 for(let level=1;level<=3;level++){
  const a=actor({items:[cond("condition-0001","Дисбаланс",level)],current:0,max:4});
  const p=previewTurnStamina(a,combat(a));
  assert.equal(p.allowed,true);
  assert.equal(p.mode,"imbalance-recover");
  assert.equal(p.recoveredTo,4-level);
  assert.equal(p.afterImbalance,level-1);
  assert.equal(p.update["system.pools.stam.value"],4-level);
  assert.equal(p.update["flags.hk-rpg.turnStaminaImbalance"].before,level);
  assert.equal(p.writeOperations,3);
  assert.equal(a.items[0].system.stacks.value,level,"pure preview must not mutate");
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
 assert.match(hk,/await updateResourceFields\(actor,second\.update\)/);
 assert.match(hk,/pendingTurnStamina/);
 assert.doesNotMatch(hk,/const max = HK\.effectivePoolMax\(actor, "stam"\);\s*await actor\.update/);
 assert.match(ui,/game\.user\?\.isGM\?button\("Вын\. в начале хода"/);
 assert.match(hk,/previewTurnStamina: \(actor, options\) => HK\.previewTurnStamina/);
});

const writable=(stacks,opts={})=>{
 const item=cond("condition-0001","Дисбаланс",stacks);
 const a=actor({items:[item],max:opts.max??4,current:opts.current??0});
 let itemWrites=0,actorWrites=0;
 a.update=async patch=>{
  actorWrites++;
  if(opts.failAtActorWrite===actorWrites)
   throw Error("simulated actor update failure");
  if(Object.hasOwn(patch,"system.pools.stam.value"))
   a.system.pools.stam.value=patch["system.pools.stam.value"];
  if(Object.hasOwn(patch,"system.combat.reactionAvailable"))
   a.system.combat.reactionAvailable=patch["system.combat.reactionAvailable"];
  for(const [path,value] of Object.entries(patch)){
   if(path.startsWith("flags.hk-rpg."))a.flags["hk-rpg"][path.slice("flags.hk-rpg.".length)]=value;
  }
 };
 item.update=async patch=>{
  itemWrites++;
  if(opts.failItemBeforeWrite===itemWrites)throw Error("simulated item write failure");
  item.system.stacks.value=patch["system.stacks.value"];
  if(opts.failItemAfterWrite===itemWrites)throw Error("item update applied but response failed");
 };
 return {a,item,get itemWrites(){return itemWrites},get actorWrites(){return actorWrites}};
};
test("zero-stamina imbalance recovery commits stamp then Item decay then completes",async()=>{
 const {a,item}=writable(2),c=combat(a),p=previewTurnStamina(a,c);
 const result=await beginImbalanceTurn(a,c,p);
 assert.deepEqual({ok:result.ok,stam:result.recoveredTo,before:result.imbalanceBefore,after:result.imbalanceAfter},
  {ok:true,stam:2,before:2,after:1});
 assert.equal(a.system.pools.stam.value,2);
 assert.equal(item.system.stacks.value,1);
 assert.equal(a.flags["hk-rpg"].turnStaminaImbalance,null);
 assert.equal(a.flags["hk-rpg"].turnStaminaRecovery,p.stamp);
 assert.equal(previewTurnStamina(a,c).reason,"already-processed");
});
test("repeat recover does not refill or decrement imbalance twice",async()=>{
 const row=writable(3),c=combat(row.a),p=previewTurnStamina(row.a,c);
 assert.equal((await beginImbalanceTurn(row.a,c,p)).ok,true);
 const first={stam:row.a.system.pools.stam.value,imbalance:row.item.system.stacks.value,
  itemWrites:row.itemWrites,actorWrites:row.actorWrites};
 assert.equal((await beginImbalanceTurn(row.a,c,p)).ok,false);
 assert.equal((await completePendingImbalanceTurn(row.a,c)).ok,false);
 assert.deepEqual({stam:row.a.system.pools.stam.value,imbalance:row.item.system.stacks.value,
  itemWrites:row.itemWrites,actorWrites:row.actorWrites},first);
});
test("if Item update fails before applying, retry settles without second refill",async()=>{
 const row=writable(2,{failItemBeforeWrite:1}),c=combat(row.a);
 const p=previewTurnStamina(row.a,c);
 await assert.rejects(beginImbalanceTurn(row.a,c,p),/simulated item write failure/);
 assert.equal(row.a.system.pools.stam.value,2);
 assert.equal(row.item.system.stacks.value,2);
 assert.equal(previewTurnStamina(row.a,c).reason,"imbalance-decay-pending");
 assert.equal((await completePendingImbalanceTurn(row.a,c)).ok,true);
 assert.equal(row.a.system.pools.stam.value,2);
 assert.equal(row.item.system.stacks.value,1);
 assert.equal(row.itemWrites,2);
});
test("if Item update applied but error returned, retry skips its second decrement",async()=>{
 const row=writable(2,{failItemAfterWrite:1}),c=combat(row.a),p=previewTurnStamina(row.a,c);
 await assert.rejects(beginImbalanceTurn(row.a,c,p),/item update applied/);
 assert.equal(row.item.system.stacks.value,1);
 assert.equal((await completePendingImbalanceTurn(row.a,c)).ok,true);
 assert.equal(row.itemWrites,1);
 assert.equal(row.item.system.stacks.value,1);
 assert.equal(row.a.system.pools.stam.value,2);
});
test("if final Actor marker clear failed, a retry finalizes without changing Item",async()=>{
 const row=writable(1,{failAtActorWrite:2}),c=combat(row.a),p=previewTurnStamina(row.a,c);
 await assert.rejects(beginImbalanceTurn(row.a,c,p),/simulated actor update failure/);
 assert.equal(row.item.system.stacks.value,0);
 assert.equal(row.a.flags["hk-rpg"].turnStaminaImbalance.before,1);
 assert.equal((await completePendingImbalanceTurn(row.a,c)).ok,true);
 assert.equal(row.itemWrites,1);
 assert.equal(row.a.flags["hk-rpg"].turnStaminaImbalance,null);
});
test("if first Actor write fails, stamina and Imbalance both stay untouched",async()=>{
 const row=writable(1,{failAtActorWrite:1}),c=combat(row.a),p=previewTurnStamina(row.a,c);
 await assert.rejects(beginImbalanceTurn(row.a,c,p),/simulated actor update failure/);
 assert.equal(row.a.system.pools.stam.value,0);
 assert.equal(row.item.system.stacks.value,1);
 assert.equal(row.a.flags["hk-rpg"].turnStaminaRecovery,undefined);
});
test("a new round refuses uncompleted imbalance decay instead of reapplying",async()=>{
 const row=writable(2,{failItemBeforeWrite:1}),c=combat(row.a);
 await assert.rejects(beginImbalanceTurn(row.a,c,previewTurnStamina(row.a,c)));
 const next=combat(row.a,{round:2});
 assert.equal(previewTurnStamina(row.a,next).reason,"unsettled-imbalance");
 assert.equal((await completePendingImbalanceTurn(row.a,next)).ok,false);
 assert.equal(row.itemWrites,1);
});
test("changed Stamina while pending blocks Item decay and leaves recovery marker",async()=>{
 const row=writable(3,{failItemBeforeWrite:1}),c=combat(row.a);
 await assert.rejects(beginImbalanceTurn(row.a,c,previewTurnStamina(row.a,c)));
 row.a.system.pools.stam.value=0;
 assert.equal((await completePendingImbalanceTurn(row.a,c)).reason,"stamina-changed-during-decay");
 assert.equal(row.item.system.stacks.value,3);
 assert.notEqual(row.a.flags["hk-rpg"].turnStaminaImbalance,null);
});
test("GM edits imbalance between staged recovery and decay: fail closed",async()=>{
 const row=writable(3,{failItemBeforeWrite:1}),c=combat(row.a);
 await assert.rejects(beginImbalanceTurn(row.a,c,previewTurnStamina(row.a,c)));
 row.item.system.stacks.value=1; // expected: 3 or 2; unexpected 1
 assert.equal((await completePendingImbalanceTurn(row.a,c)).reason,"imbalance-changed-during-decay");
 assert.equal(row.itemWrites,1);
});
test("nonzero remainder, or max too small for a positive recovery, stays GM-managed",()=>{
 for(const [current,max,imbalance] of [[1,4,2],[2,4,1],[0,2,2],[0,2,3]]){
  const row=writable(imbalance,{current,max});
  const p=previewTurnStamina(row.a,combat(row.a));
  assert.equal(p.reason,"imbalance-needs-gm");
  assert.equal(Object.hasOwn(p,"update"),false);
 }
});
test("item without a stable ID or with missing permission cannot auto-decay",()=>{
 for(const invalid of ["missing","unowned"]){
  const row=writable(2);
  if(invalid==="missing")row.item.id="";
  else row.item.isOwner=false;
  assert.equal(previewTurnStamina(row.a,combat(row.a)).reason,"imbalance-item-unavailable");
 }
});
test("the live integration preserves GM authority and retries pending stages",()=>{
 const hk=readFileSync(new URL("../module/hk.js",import.meta.url),"utf8");
 assert.match(hk,/completePendingImbalanceTurn\(actor,game\.combat,stageOptions\)/);
 assert.match(hk,/beginImbalanceTurn\(actor,game\.combat,second,stageOptions\)/);
 assert.match(hk,/const retry=plan\.reason==="imbalance-decay-pending"/);
 assert.match(hk,/pendingTurnStamina\.add\(lock\)/);
 assert.match(hk,/game\.users\?\.activeGM/);
});

test("critical status acquired after phase one blocks the condition write",async()=>{
 const row=writable(2,{failItemBeforeWrite:1}),c=combat(row.a);
 await assert.rejects(beginImbalanceTurn(row.a,c,previewTurnStamina(row.a,c)));
 row.a.system.pools.heart.value=0;
 assert.equal((await completePendingImbalanceTurn(row.a,c)).reason,"critical-status-during-decay");
 assert.equal(row.item.system.stacks.value,2);
 assert.notEqual(row.a.flags["hk-rpg"].turnStaminaImbalance,null);
});
test("verified source content ID survives a renamed local condition card",async()=>{
 const row=writable(1),c=combat(row.a);
 row.item.name="Дисбаланс моего жука";
 assert.equal((await beginImbalanceTurn(row.a,c,previewTurnStamina(row.a,c))).ok,true);
 assert.equal(row.item.system.stacks.value,0);
});

test("explicitly stopped combat cannot trigger recovery",()=>{
 const a=actor(),c=combat(a);c.started=false;
 assert.equal(previewTurnStamina(a,c).reason,"no-active-turn");
});
test("unconfirmed initial Actor write never decrements imbalance",async()=>{
 const row=writable(2),c=combat(row.a),p=previewTurnStamina(row.a,c);
 row.a.update=async()=>{};
 assert.equal((await beginImbalanceTurn(row.a,c,p)).reason,"recovery-write-not-confirmed");
 assert.equal(row.itemWrites,0);
});
test("authority loss after initial recovery leaves staged record for GM",async()=>{
 const row=writable(2),c=combat(row.a),p=previewTurnStamina(row.a,c);
 let allowed=true;const original=row.a.update;
 row.a.update=async patch=>{await original(patch);allowed=false;};
 assert.equal((await beginImbalanceTurn(row.a,c,p,{canContinue:()=>allowed})).reason,"turn-authority-changed");
 assert.equal(row.itemWrites,0);assert.equal(row.a.system.pools.stam.value,2);
 assert.equal(previewTurnStamina(row.a,c).reason,"imbalance-decay-pending");
});
test("authority loss after item decay preserves pending record",async()=>{
 const row=writable(2),c=combat(row.a),p=previewTurnStamina(row.a,c);
 let allowed=true;const original=row.item.update;
 row.item.update=async patch=>{await original(patch);allowed=false;};
 assert.equal((await beginImbalanceTurn(row.a,c,p,{canContinue:()=>allowed})).ok,false);
 assert.equal(row.item.system.stacks.value,1);
 assert.equal(previewTurnStamina(row.a,c).reason,"imbalance-decay-pending");
});
test("unconfirmed pending clear is not counted as complete",async()=>{
 const row=writable(2),c=combat(row.a),p=previewTurnStamina(row.a,c),original=row.a.update;
 row.a.update=async patch=>{if(patch["flags.hk-rpg.turnStaminaImbalance"]!==null)await original(patch);};
 assert.equal((await beginImbalanceTurn(row.a,c,p)).reason,"pending-clear-not-confirmed");
 assert.equal(row.item.system.stacks.value,1);
 assert.equal(previewTurnStamina(row.a,c).reason,"imbalance-decay-pending");
});
