import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {augmentSpec,augmentCoverage,planAugmentActivation,previewAugmentedAttack,planAugmentSetupRecovery,planCloseAugment} from "../module/mechanics/art-augments.js";
import {AUGMENT_PATH,augmentState,artWaitingPenalty} from "../module/mechanics/art-augment-state.js";
import {planManualArtUse,planArtFocus,ART_TURN_PATH,ART_REACTION_PATH} from "../module/mechanics/art-focus.js";
import {planBreatherActivation} from "../module/mechanics/art-payment.js";
const seed=JSON.parse(readFileSync(new URL("../data/rules-core.json",import.meta.url),"utf8"));
const registry=JSON.parse(readFileSync(new URL("../data/content-registry.json",import.meta.url),"utf8")).records;
const ns="hk-rpg";
function fixture(name="Великий Удар"){
 const a={uuid:"Actor.a",isOwner:true,items:[],flags:{[ns]:{}},system:{kind:"character",pools:{heart:{value:5},stam:{value:7},soul:{value:3}},combat:{statuses:{}}},getFlag(n,k){return this.flags[n]?.[k];}};
 const make=(name,prepared=true)=>{
  const src=seed.items.art.find(x=>x.name===name),reg=registry.find(x=>x.type==="art"&&x.name===name);
  const i={id:"art-"+a.items.length,type:"art",name,parent:a,isOwner:true,flags:{[ns]:{contentId:reg.id}},system:{...structuredClone(src.system),prepared}};
  a.items.push(i);return i;
 };
 const i=make(name);
 const weapon=(types=["nail"],weight=1)=>({type:"weapon",id:"weapon",parent:a,system:{equipped:true,weight,quality:2,modifications:[],attack:{kind:"melee",weaponTypes:types,damageBase:2,range:1}}});
 const own={id:"a-c",actor:a},enemy={id:"b-c",actor:{uuid:"Actor.b"}};
 const c={id:"fight",round:1,started:true,turn:0,combatant:own,combatants:[own,enemy],turns:[own,enemy]};
 const save=p=>{assert(p.ok,p.reason);for(const [k,v] of Object.entries(p.updates)){
  if(k.startsWith("flags."))a.flags[ns][k.split(".").at(-1)]=structuredClone(v);
  else if(k.startsWith("system.pools."))a.system.pools[k.split(".")[2]].value=v;
 }return p;};
 const globals=fn=>{const before=globalThis.game;try{globalThis.game={combat:c};return fn();}finally{globalThis.game=before;}};
 const next=()=>{c.round++;c.turn=0;c.combatant=own;};
 const activate=opts=>planAugmentActivation(a,i,c,{gmConfirmed:true,...opts});
 const attack=(w=weapon(),opts={})=>previewAugmentedAttack(a,w,c,{kind:"melee",actionId:"roll-1",...opts});
 return {a,i,c,own,enemy,make,weapon,save,globals,next,activate,attack};
}
test("all 19 source Augments have exact source-backed lifecycle profiles",()=>{
 const cards=seed.items.art.map(i=>({...i,type:"art",flags:{[ns]:{contentId:registry.find(r=>r.type==="art"&&r.name===i.name)?.id}}}));
 const rows=augmentCoverage(cards);assert.equal(rows.length,19);
 assert.equal(rows.filter(r=>r.route==="unsupported").length,0);
 assert.equal(rows.filter(r=>r.route==="auto").length,1);
 assert.equal(rows.filter(r=>r.route==="hybrid").length,6);
 assert.equal(rows.filter(r=>r.route==="manual").length,12);
 assert.equal(cards.filter(i=>augmentSpec(i)?.externalCost).length,3);
});
test("Great Slash pays base once, leaves turn tax unchanged, modifies damage and reach, consumes once",()=>{
 const f=fixture(),p=f.activate();assert(p.ok,p.reason);assert.equal(p.updates["system.pools.stam.value"],4);
 assert.equal(p.updates["flags.hk-rpg.turnAttackTax"],undefined);
 f.save(p);assert.equal(f.activate().ok,false);
 const roll=f.attack();assert(roll.ok,roll.reason);assert.equal(roll.active,true);
 assert.equal(roll.damageDelta,2);assert.equal(roll.rangeDelta,1);assert.equal(roll.penalty,0);
 f.save(roll);assert.equal(f.attack().active,false);assert.equal(f.a.system.pools.stam.value,4);
 assert.equal(f.a.flags[ns].artAugment.actionId,"roll-1");assert.equal(f.a.flags[ns].artAugment.phase,"used");
});
test("a waiting Art occupies the next own-turn slot, and keeps reactions independent",()=>{
 const f=fixture(),other=f.make("Разгром"),reaction=f.make("Хватка Бальдра"),breather=f.make("Передышка");
 f.save(f.activate());f.next();
 assert.equal(planManualArtUse(f.a,other,f.c).reason,"augment-occupies-ordinary-art");
 assert.equal(planBreatherActivation(f.a,breather,f.c).ok,false);
 assert.equal(planArtFocus(f.a,{...other,system:{...other.system,prepared:false}},f.c).ok,false);
 const result=f.save(planManualArtUse(f.a,reaction,f.c,{reaction:true,triggerConfirmed:true}));
 assert.equal(result.updates[ART_REACTION_PATH].count,1);
 f.save(f.attack());assert.equal(f.a.flags[ns].artTurn.scope,"fight:2:a-c");
 assert.equal(planManualArtUse(f.a,other,f.c).ok,false);
 f.next();assert(planManualArtUse(f.a,other,f.c).ok);
});
test("incompatible weapon does not consume, gets -2; waiting penalty excludes soak",()=>{
 const f=fixture();f.save(f.activate());
 const p=f.attack(f.weapon(["needle"]));assert(p.ok);assert.equal(p.active,false);assert.equal(p.penalty,-2);
 assert.equal(Object.keys(p.updates).length,0);
 f.globals(()=>{assert.equal(artWaitingPenalty(f.a),-2);assert.equal(artWaitingPenalty(f.a,undefined,{soak:true}),0);});
 f.save(f.attack());f.globals(()=>assert.equal(artWaitingPenalty(f.a),0));
});
test("range and class requirements use modified weapon types, not stale source tags",()=>{
 const f=fixture();f.save(f.activate());
 const w=f.weapon(["needle"]);w.system.modifications=["weapon-universal"];w.system.modificationParameters={universalType:"nail"};
 assert(f.attack(w).active);
 assert.equal(f.attack(w,{kind:"ranged"}).active,false);
});
test("hybrid attack carries effect params and explicit manual consequences",()=>{
 const f=fixture("Лихой Удар");f.save(f.activate());const p=f.attack();
 assert(p.ok);assert.equal(p.active,true);assert.equal(p.route,"hybrid");assert.equal(p.damageDelta,1);assert(p.note.includes("движение"));
});
test("weighted attack uses effective heavy weight and preserves manual heavy consequence",()=>{
 const f=fixture("Взвешенный Удар");f.save(f.activate());
 assert.equal(f.attack(f.weapon(["nail"],1)).active,false);
 const p=f.attack(f.weapon(["nail"],2));assert(p.active);assert.equal(p.suppressHeavy,true);
});
test("Swing stages one imbalance removal; recovery after Item write does not charge again",()=>{
 const f=fixture("Замах"),condition={type:"condition",id:"imb",name:"Дисбаланс",flags:{[ns]:{contentId:"condition-0001"}},system:{stacks:{value:2}}};f.a.items.push(condition);
 f.save(f.activate());assert.equal(f.a.system.pools.stam.value,6);
 assert.equal(f.attack().ok,false);
 const recovery=planAugmentSetupRecovery(f.a);assert(recovery.ok);assert.equal(recovery.operation.after,1);assert.equal(recovery.needsWrite,true);
 condition.system.stacks.value=1;const retry=planAugmentSetupRecovery(f.a);assert(retry.ok);assert.equal(retry.needsWrite,false);
 f.save(retry);const p=f.attack();assert(p.active);assert.equal(p.damageDelta,-1);assert.equal(p.suppressHeavy,true);
 assert.equal(f.a.system.pools.stam.value,6);assert.equal(planAugmentSetupRecovery(f.a).ok,false);
});
test("Swing refuses ambiguous or changed imbalance; no extra debit or second stack removal",()=>{
 const f=fixture("Замах"),condition={type:"condition",id:"imb",name:"Дисбаланс",flags:{[ns]:{contentId:"condition-0001"}},system:{stacks:{value:2}}};f.a.items.push(condition);
 f.a.items.push({...condition,id:"duplicate"});assert.equal(f.activate().ok,false);f.a.items.pop();
 f.save(f.activate());condition.system.stacks.value=3;assert.equal(planAugmentSetupRecovery(f.a).ok,false);
 assert.equal(planCloseAugment(f.a,f.c,{gmConfirmed:true}).ok,false);
});
test("special-cost arts require explicit GM payment and never invent Soul/stat/item debits",()=>{
 for(const name of ["Солнечное Сплетение","Животный инстинкт","Паучий Выстрел"]){
  const f=fixture(name);assert.equal(f.activate().ok,false);
  const p=f.activate({externalPaid:true});assert(p.ok,p.reason);assert.equal(p.updates["system.pools.stam.value"],undefined);assert.equal(p.record.payment.mode,"gm-confirmed");
 }
});
test("manual-only effects cannot silently fall back to ordinary attack; GM closes with explicit tax count",()=>{
 const f=fixture("Разящий Циклон");f.save(f.activate());assert.equal(f.attack().reason,"augment-needs-manual-resolution");
 assert.equal(planCloseAugment(f.a,f.c,{gmConfirmed:true,resolved:true}).ok,false);
 const p=f.save(planCloseAugment(f.a,f.c,{gmConfirmed:true,resolved:true,manualAttackCount:1}));
 assert.equal(p.updates["flags.hk-rpg.turnAttackTax"].count,1);assert.equal(f.a.flags[ns].artAugment.phase,"closed");
 assert.equal(planCloseAugment(f.a,f.c,{gmConfirmed:true,resolved:true,manualAttackCount:1}).ok,false);
});
test("stale combat does not grant effect or penalty in the new combat; cannot consume old live record in different combat",()=>{
 const f=fixture();f.save(f.activate());const other={...f.c,id:"new"};
 f.globals(()=>assert.equal(previewAugmentedAttack(f.a,f.weapon(),other,{kind:"melee"}).ok,false));
 f.c.started=false;f.globals(()=>{assert.equal(augmentState(f.a).status,"stale");assert.equal(artWaitingPenalty(f.a),0);assert.equal(previewAugmentedAttack(f.a,f.weapon(),other,{kind:"melee"}).active,false);});
});
test("not prepared, no GM confirmation, edited metadata, insufficient resources and ambiguous combat refuse activation",()=>{
 const f=fixture();assert.equal(planAugmentActivation(f.a,f.i,f.c).ok,false);
 f.i.system.prepared=false;assert.equal(f.activate().ok,false);f.i.system.prepared=true;
 f.i.system.cost.stam=1;assert.equal(f.activate().ok,false);f.i.system.cost.stam=3;
 f.a.system.pools.stam.value=2;assert.equal(f.activate().ok,false);f.a.system.pools.stam.value=7;
 f.c.combatants.push({...f.own,id:"duplicate"});assert.equal(f.activate().ok,false);
});
test("focus-ready activation consumes one right, not a prepared slot",()=>{
 const f=fixture();f.i.system.prepared=false;f.next();
 f.a.flags[ns].soulFocus={kind:"art",phase:"ready",actorUuid:f.a.uuid,itemId:f.i.id,name:f.i.name,combatId:f.c.id,combatantId:f.own.id,round:1};
 const p=f.save(f.activate());assert.equal(p.focused,true);assert.equal(f.a.flags[ns].soulFocus,null);assert.equal(f.i.system.prepared,false);
});
test("Glory Stamina stays separate from ordinary pool and cannot exceed its live grant",()=>{
 const f=fixture();f.a.flags[ns].gloryStamina=[{sourceId:"test",value:2,window:{combatId:f.c.id,casterCombatantId:f.own.id,expiresRound:2}}];
 f.globals(()=>{const p=f.activate({glorySpend:2});assert(p.ok,p.reason);assert.equal(p.updates["system.pools.stam.value"],6);assert.equal(p.updates["flags.hk-rpg.gloryStamina"].length,0);assert.equal(f.activate({glorySpend:3}).ok,false);});
});
