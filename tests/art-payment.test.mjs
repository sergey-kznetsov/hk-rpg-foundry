import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {fixedArtPaymentSpec,planFixedArtPayment,exceptionalArtManualReason,planBreatherActivation,previewBreatherAttack,discountedAttackSpend,BREATHER_PATH} from "../module/mechanics/art-payment.js";
import {planManualArtUse,ART_TURN_PATH} from "../module/mechanics/art-focus.js";
import {previewAttackTurnTax,attackStaminaSpend} from "../module/mechanics/attack-turn-tax.js";
function fixture({name="Разгром",source="art-0017",stam=3,soul=0,activation="normal",prepared=true}={}){
 const a={uuid:"Actor.a",isOwner:true,items:[],flags:{"hk-rpg":{}},system:{kind:"character",pools:{heart:{value:5},stam:{value:4},soul:{value:3}},combat:{statuses:{}}},getFlag(n,k){return this.flags[n]?.[k];}};
 const i={id:"art",type:"art",name,parent:a,isOwner:true,flags:{"hk-rpg":{contentId:source}},system:{prepared,manualResolution:true,sourceLocator:"RUS v1.8, с.49",cost:{stam,soul},artRules:{activation,activationLabel:"Искусство",weaponAlternatives:[],costMode:"fixed"}}};
 a.items.push(i);const own={id:"a-c",actor:a},enemy={id:"b-c",actor:{uuid:"Actor.b"}};
 const c={id:"battle",started:true,round:1,turn:0,combatant:own,combatants:[own,enemy]};
 const save=p=>{assert(p.ok,p.reason);for(const [path,v] of Object.entries(p.updates))if(path.startsWith("flags."))a.flags["hk-rpg"][path.split(".").at(-1)]=structuredClone(v);else if(path.startsWith("system.pools."))a.system.pools[path.split(".")[2]].value=v;};
 return {a,i,c,own,enemy,save};
}
const paid=f=>planFixedArtPayment(f.a,f.i,f.c,{gmConfirmed:true});
test("fixed ordinary base debit and turn ledger are one plan, tax unchanged and duplicate refused",()=>{
 const f=fixture();f.a.flags["hk-rpg"].turnAttackTax={scope:"battle:1:a-c",count:2};
 const p=paid(f);assert(p.ok,p.reason);assert.equal(p.updates["system.pools.stam.value"],1);
 assert.equal(p.updates["flags.hk-rpg.turnAttackTax"],undefined);
 assert.equal(p.updates[ART_TURN_PATH].payment.stam,3);assert.equal(f.a.system.pools.stam.value,4);
 f.save(p);assert.equal(paid(f).ok,false);assert.equal(planManualArtUse(f.a,f.i,f.c).ok,false);
 assert.equal(f.a.flags["hk-rpg"].turnAttackTax.count,2);
});
test("special base debit includes Soul but leaves effects manual",()=>{
 const f=fixture({name:"Шипы",source:"art-0023",stam:2,soul:1,activation:"special"});
 const p=paid(f);assert(p.ok,p.reason);assert.equal(p.updates["system.pools.soul.value"],2);assert.equal(p.updates["system.pools.stam.value"],2);
});
test("base debit rejects missing confirmation, wrong source, edited cost, insufficient funds, other turn or unprepared Art",()=>{
 const f=fixture();assert.equal(planFixedArtPayment(f.a,f.i,f.c).ok,false);
 f.i.system.cost.stam=1;assert.equal(fixedArtPaymentSpec(f.i),null);f.i.system.cost.stam=3;
 f.i.flags["hk-rpg"].contentId="wrong";assert.equal(paid(f).ok,false);f.i.flags["hk-rpg"].contentId="art-0017";
 f.a.system.pools.stam.value=2;assert.equal(paid(f).ok,false);f.a.system.pools.stam.value=4;
 f.c.combatant=f.enemy;assert.equal(paid(f).ok,false);f.c.combatant=f.own;
 f.i.system.prepared=false;assert.equal(paid(f).ok,false);
});
test("manual ledger blocks subsequent base payment",()=>{
 const f=fixture();f.save(planManualArtUse(f.a,f.i,f.c));assert.equal(paid(f).ok,false);
});
test("named exceptions not forced through fixed payment",()=>{
 for(const [name,source,activation] of [["Естественный Отбор","art-0049","normal"],["Точный Удар","art-0016","unique"],["Подсечка","art-0045","unique"]]){
  const f=fixture({name,source,stam:1,activation});assert(exceptionalArtManualReason(f.i));assert.equal(paid(f).ok,false);
 }
});
const breather=()=>fixture({name:"Передышка",source:"art-0015",stam:0});
test("Breather takes ordinary Art slot, no pool cost, discounts exactly one same-turn weapon attack",()=>{
 const f=breather(),p=planBreatherActivation(f.a,f.i,f.c);assert(p.ok,p.reason);
 assert.equal(p.updates["system.pools.stam.value"],undefined);f.save(p);
 assert.equal(planBreatherActivation(f.a,f.i,f.c).ok,false);
 const t=previewAttackTurnTax(f.a,f.c),v=previewBreatherAttack(f.a,t);
 assert(v.active);assert.equal(discountedAttackSpend(attackStaminaSpend({invested:1}),v),0);
 assert.equal(discountedAttackSpend(attackStaminaSpend({invested:3,surcharge:1}),v),3);
 f.save({ok:true,updates:v.updates});assert.equal(previewBreatherAttack(f.a,t).ok,false);
 f.c.round++;const fresh=previewBreatherAttack(f.a,previewAttackTurnTax(f.a,f.c));assert(fresh.ok);assert.equal(fresh.discount,0);
});
test("Breather refuses prior ordinary attack, unsupported weapon context and malformed live record",()=>{
 const f=breather();f.a.flags["hk-rpg"].turnAttackTax={scope:"battle:1:a-c",count:1};assert.equal(planBreatherActivation(f.a,f.i,f.c).ok,false);
 delete f.a.flags["hk-rpg"].turnAttackTax;f.save(planBreatherActivation(f.a,f.i,f.c));
 const t=previewAttackTurnTax(f.a,f.c);assert.equal(previewBreatherAttack(f.a,t,{grapple:true}).ok,false);
 f.a.flags["hk-rpg"].artBreather.phase="bad";assert.equal(previewBreatherAttack(f.a,t).ok,false);
 assert.equal(discountedAttackSpend(null,{ok:true,discount:1}),null);
});
test("Breather can consume earned Focus without preparing the Item",()=>{
 const f=breather();f.i.system.prepared=false;f.c.round=2;
 f.a.flags["hk-rpg"].soulFocus={kind:"art",phase:"ready",actorUuid:f.a.uuid,combatId:f.c.id,combatantId:f.own.id,round:1,itemId:f.i.id,name:f.i.name};
 const p=planBreatherActivation(f.a,f.i,f.c);assert(p.ok,p.reason);assert.equal(p.updates["flags.hk-rpg.soulFocus"],null);assert.equal(f.i.system.prepared,false);
});
test("without Breather ordinary attack cost is unchanged",()=>{
 const f=fixture(),v=previewBreatherAttack(f.a,previewAttackTurnTax(f.a,f.c));assert(v.ok);assert.equal(discountedAttackSpend(3,v),3);
});
test("all fourteen paid or Breather routes match real seed cards and registry IDs",()=>{
 const read=p=>JSON.parse(readFileSync(new URL("../"+p,import.meta.url),"utf8"));
 const rules=read("data/rules-core.json").items.art,registry=read("data/content-registry.json").records;
 const candidates=rules.map(i=>({...i,type:"art",flags:{"hk-rpg":{contentId:registry.find(r=>r.type==="art"&&r.name===i.name)?.id}}}));
 const accepted=candidates.filter(fixedArtPaymentSpec);
 assert.equal(accepted.length,14);
 assert.equal(accepted.filter(i=>fixedArtPaymentSpec(i).breather).length,1);
 assert.equal(accepted.filter(i=>fixedArtPaymentSpec(i).activation==="normal").length,9);
 assert.equal(accepted.filter(i=>fixedArtPaymentSpec(i).activation==="special").length,5);
 assert.equal(candidates.filter(i=>exceptionalArtManualReason(i)&&!fixedArtPaymentSpec(i)).length,3);
});
test("Glory Stamina payment is separate and cannot exceed its live grant",()=>{
 const f=fixture();f.c.turns=[f.own,f.enemy];
 f.a.flags["hk-rpg"].gloryStamina=[{sourceId:"test-grant",value:2,window:{combatId:f.c.id,casterCombatantId:f.own.id,expiresRound:2}}];
 const previous=globalThis.game;
 try{
  globalThis.game={combat:f.c};
  const p=planFixedArtPayment(f.a,f.i,f.c,{gmConfirmed:true,glorySpend:2});
  assert(p.ok,p.reason);assert.equal(p.updates["system.pools.stam.value"],3);
  assert.equal(p.updates["flags.hk-rpg.gloryStamina"].length,0);
  assert.equal(planFixedArtPayment(f.a,f.i,f.c,{gmConfirmed:true,glorySpend:3}).ok,false);
 }finally{globalThis.game=previous;}
});
test("paid Art consumes a ready Focus but does not prepare its Item",()=>{
 const f=fixture({prepared:false});f.c.round=2;
 f.a.flags["hk-rpg"].soulFocus={kind:"art",phase:"ready",actorUuid:f.a.uuid,combatId:f.c.id,combatantId:f.own.id,round:1,itemId:f.i.id,name:f.i.name};
 const p=paid(f);assert(p.ok,p.reason);assert.equal(p.updates["flags.hk-rpg.soulFocus"],null);assert.equal(p.updates["system.pools.stam.value"],1);
 f.save(p);assert.equal(f.i.system.prepared,false);assert.equal(paid(f).ok,false);
});
