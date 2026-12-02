import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {planArtFocus,planArtFocusTurn,artFocusStatus,planManualArtUse,planDiscardArtFocus,ART_TURN_PATH,ART_REACTION_PATH} from "../module/mechanics/art-focus.js";
import {readSoulFocus,SOUL_FOCUS_PATH} from "../module/mechanics/soul-focus.js";
import {planResourceDebit} from "../module/mechanics/resource-plans.js";
import {previewDamagePools} from "../module/mechanics/damage-pools.js";
import {planRestPreparation,actorInStartedCombat,preparedTechniques} from "../module/mechanics/technique-kind.js";
const seed=JSON.parse(readFileSync(new URL("../data/rules-core.json",import.meta.url),"utf8"));
const ns="hk-rpg";
function fixture(){
 const a={uuid:"Actor.a",isOwner:true,items:[],flags:{[ns]:{}},system:{kind:"character",derived:{techSlots:1},pools:{heart:{value:5,max:7},stam:{value:4,max:4},soul:{value:3,max:3}},combat:{statuses:{}}},getFlag(n,k){return this.flags[n]?.[k];}};
 const make=(type,name,prepared=false)=>{const s=seed.items[type].find(i=>i.name===name);const i={id:type+"-"+a.items.length,name,type,parent:a,isOwner:true,system:{...structuredClone(s.system),prepared}};a.items.push(i);return i;};
 const art=make("art","Передышка"),other=make("art","Великий Удар",true),reaction=make("art","Хватка Бальдра",true),spell=make("spell","Целебная Пыльца");
 const own={id:"a-c",actor:a,tokenId:"a-token"},enemy={id:"b-c",actor:{uuid:"Actor.b"},tokenId:"b-token"};
 const c={id:"battle",started:true,round:1,turn:0,combatant:own,combatants:[own,enemy]};
 const save=p=>{assert(p.ok,p.reason);for(const [path,v] of Object.entries(p.updates))if(path.startsWith("flags."))a.flags[ns][path.split(".").at(-1)]=structuredClone(v);return p;};
 const next=()=>{c.round++;c.turn=0;c.combatant=own;};
 const enemyTurn=()=>{c.turn=1;c.combatant=enemy;};
 const globals=fn=>{const before=globalThis.game;try{globalThis.game={combat:c};return fn();}finally{globalThis.game=before;}};
 return {a,art,other,reaction,spell,c,own,enemy,make,save,next,enemyTurn,globals};
}
test("focus selects one known unprepared Art without preparing or debiting",()=>{
 const f=fixture(),{a,art,other,spell,c}=f;const before=JSON.stringify(a.system);
 const plan=f.save(planArtFocus(a,art,c));assert.equal(plan.focus.phase,"waiting");assert.equal(readSoulFocus(a).itemId,art.id);
 assert.deepEqual(Object.keys(plan.updates),[SOUL_FOCUS_PATH]);assert.equal(art.system.prepared,false);assert.equal(JSON.stringify(a.system),before);
 assert.equal(planArtFocus(a,other,c).ok,false);assert.equal(planArtFocus(a,spell,c).ok,false);assert.equal(planArtFocus(a,art,c).ok,false);
 assert.equal(planManualArtUse(a,art,c).ok,false);assert.equal(planManualArtUse(a,other,c).reason,"focus-waiting");
});
test("focus needs exact own turn and unambiguous owned combatant",()=>{
 const f=fixture();f.enemyTurn();assert.equal(planArtFocus(f.a,f.art,f.c).ok,false);
 f.c.combatant=f.own;f.c.combatants.push({...f.own,id:"duplicate"});assert.equal(planArtFocus(f.a,f.art,f.c).ok,false);
 f.c.combatants.pop();f.a.isOwner=false;assert.equal(planArtFocus(f.a,f.art,f.c).ok,false);
});
test("only beginning next own turn grants one focused use; no repeat or prepared slot",()=>{
 const f=fixture();f.save(planArtFocus(f.a,f.art,f.c));assert.equal(planArtFocusTurn(f.a,f.c).ok,false);f.enemyTurn();assert.equal(planArtFocusTurn(f.a,f.c).ok,false);f.next();
 f.save(planArtFocusTurn(f.a,f.c));assert.equal(artFocusStatus(f.a,f.art,f.c),"ready");assert.equal(planArtFocusTurn(f.a,f.c).ok,false);
 const plan=f.save(planManualArtUse(f.a,f.art,f.c));assert.equal(plan.focused,true);assert.equal(readSoulFocus(f.a),null);
 assert.equal(f.art.system.prepared,false);assert.equal(planManualArtUse(f.a,f.art,f.c).ok,false);assert.equal(planManualArtUse(f.a,f.other,f.c).reason,"art-already-recorded-this-turn");
 assert.equal(plan.updates[ART_TURN_PATH].itemId,f.art.id);
});
test("ordinary expenditure before next own turn interrupts, zero cost does not",()=>{
 const f=fixture();f.save(planArtFocus(f.a,f.art,f.c));f.enemyTurn();
 f.globals(()=>{
  assert.equal(planResourceDebit(f.a,{soul:0,stam:0}).updates[SOUL_FOCUS_PATH],undefined);
  const spend=planResourceDebit(f.a,{soul:1});assert.equal(spend.updates[SOUL_FOCUS_PATH].phase,"interrupted");f.save(spend);
 });
 f.next();f.save(planArtFocusTurn(f.a,f.c));assert.equal(readSoulFocus(f.a),null);assert.equal(planManualArtUse(f.a,f.art,f.c).ok,false);
});
test("defense expenditure interrupts; incoming damage without spending does not",()=>{
 const f=fixture();f.save(planArtFocus(f.a,f.art,f.c));f.enemyTurn();
 f.globals(()=>{
  const hit=previewDamagePools(f.a,{damage:1});assert(hit.allowed,hit.reason);assert.equal(hit.updates[SOUL_FOCUS_PATH],undefined);
  const defend=previewDamagePools(f.a,{damage:1,defenseCost:1});assert(defend.allowed,defend.reason);assert.equal(defend.updates[SOUL_FOCUS_PATH].phase,"interrupted");
 });
});
test("existing Soul Focus prevents Art Focus and cancellation never discards Soul Focus",()=>{
 const f=fixture();f.a.flags[ns].soulFocus={phase:"waiting",actorUuid:f.a.uuid};assert.equal(planArtFocus(f.a,f.art,f.c).reason,"focus-already-exists");assert.equal(planDiscardArtFocus(f.a).ok,false);
});
test("deleted or replaced Art cannot mature; explicit discard only clears flag",()=>{
 const f=fixture();f.save(planArtFocus(f.a,f.art,f.c));f.a.items=f.a.items.filter(i=>i!==f.art);f.next();
 const p=planArtFocusTurn(f.a,f.c);assert.equal(p.ready,false);f.save(p);assert.equal(readSoulFocus(f.a),null);
 const g=fixture();g.save(planArtFocus(g.a,g.art,g.c));g.save(planDiscardArtFocus(g.a));assert.equal(readSoulFocus(g.a),null);
});
test("one ordinary Art per own turn, separate repeated reactions require confirmed trigger",()=>{
 const f=fixture();f.save(planManualArtUse(f.a,f.other,f.c));assert.equal(planManualArtUse(f.a,f.other,f.c).ok,false);
 f.enemyTurn();assert.equal(planManualArtUse(f.a,f.reaction,f.c,{reaction:true}).ok,false);
 assert.equal(planManualArtUse(f.a,f.other,f.c,{reaction:true,triggerConfirmed:true}).ok,false);
 const p=f.save(planManualArtUse(f.a,f.reaction,f.c,{reaction:true,triggerConfirmed:true}));assert.equal(p.updates[ART_REACTION_PATH].count,1);
 const q=f.save(planManualArtUse(f.a,f.reaction,f.c,{reaction:true,triggerConfirmed:true}));assert.equal(q.updates[ART_REACTION_PATH].count,2);assert.equal(q.updates[ART_TURN_PATH],undefined);
 f.next();assert(planManualArtUse(f.a,f.other,f.c).ok);
});
test("ready focus is scoped to its exact combat and selected Art",()=>{
 const f=fixture();f.save(planArtFocus(f.a,f.art,f.c));f.next();f.save(planArtFocusTurn(f.a,f.c));
 assert.equal(planManualArtUse(f.a,f.art,{...f.c,id:"other-combat"}).ok,false);
 assert.equal(planManualArtUse(f.a,f.other,f.c).focused,false);
 f.c.started=false;assert.equal(planManualArtUse(f.a,f.art,f.c).ok,false);
});
test("rest selection shares slots, unprepares before preparing, no resource changes",()=>{
 const f=fixture();const initial=JSON.stringify(f.a.system),p=planRestPreparation(f.a,[f.spell.id],{restConfirmed:true});
 assert(p.ok);assert.equal(p.max,1);assert.deepEqual(p.updates,[{id:f.other.id,prepared:false},{id:f.reaction.id,prepared:false},{id:f.spell.id,prepared:true}]);assert.equal(JSON.stringify(f.a.system),initial);
 for(const step of p.updates)f.a.items.find(i=>i.id===step.id).system.prepared=step.prepared;
 assert.deepEqual(preparedTechniques(f.a.items).map(i=>i.id),[f.spell.id]);assert.equal(planRestPreparation(f.a,[f.spell.id],{restConfirmed:true}).updates.length,0);
});
test("rest refuses unconfirmed/active combat/foreign or duplicate IDs and path abilities",()=>{
 const f=fixture(),ability=f.make("art","Пробитие защиты");
 assert.equal(actorInStartedCombat(f.a,[f.c]),true);
 assert.equal(planRestPreparation(f.a,[f.art.id]).ok,false);
 assert.equal(planRestPreparation(f.a,[f.art.id],{restConfirmed:true,duringCombat:true}).ok,false);
 for(const ids of [[f.art.id,f.spell.id],[f.art.id,f.art.id],["foreign"],[ability.id]])assert.equal(planRestPreparation(f.a,ids,{restConfirmed:true}).ok,false);
 assert(planRestPreparation(f.a,[],{restConfirmed:true}).ok);
});
test("prepared Reaction can interrupt waiting Focus with explicit confirmation of manual spending",()=>{
 const f=fixture();f.save(planArtFocus(f.a,f.art,f.c));f.enemyTurn();
 assert.equal(planManualArtUse(f.a,f.reaction,f.c,{reaction:true,triggerConfirmed:true}).reason,"confirm-manual-focus-interruption");
 const before=JSON.stringify(f.a.system.pools);
 const p=f.save(planManualArtUse(f.a,f.reaction,f.c,{reaction:true,triggerConfirmed:true,focusSpendConfirmed:true}));
 assert.equal(p.interruptsFocus,true);assert.equal(readSoulFocus(f.a).phase,"interrupted");assert.equal(JSON.stringify(f.a.system.pools),before);
 f.next();f.save(planArtFocusTurn(f.a,f.c));assert.equal(readSoulFocus(f.a),null);
});
