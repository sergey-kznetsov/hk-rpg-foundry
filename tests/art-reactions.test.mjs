import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {reactionArtSpec,reactionCoverage,reactionTurn,defenseArtPlan,reflectionReceipt,validReflectionMessage,ART_REFLECTION_PATH} from "../module/mechanics/art-reactions.js";
import {defenseReactionPreview,availableDefenseMethods} from "../module/mechanics/defense-reactions.js";
import {rollDefenseAction,checkRecordedDefense} from "../module/actions/defense-action.js";
import {actionMessageFlag} from "../module/actions/action-engine.js";
import {previewDamagePools} from "../module/mechanics/damage-pools.js";
import {defenseProfile} from "../module/mechanics/combat.js";
import {confirmedDamageWrite} from "../module/mechanics/damage-transaction.js";
const seed=JSON.parse(readFileSync(new URL("../data/rules-core.json",import.meta.url),"utf8"));
const registry=JSON.parse(readFileSync(new URL("../data/content-registry.json",import.meta.url),"utf8")).records;
const ns="hk-rpg";
const source=name=>{
 const src=seed.items.art.find(x=>x.name===name);
 return {...structuredClone(src),type:"art",flags:{[ns]:{contentId:registry.find(x=>x.type==="art"&&x.name===name).id}}};
};
function fixture(name="Хватка Бальдра"){
 const actor={uuid:"Actor.defender",name:"Жук",isOwner:true,items:[],flags:{[ns]:{}},system:{kind:"character",
 stats:{pow:{value:3,half:0},grace:{value:4,half:0},shell:{value:3,half:0}},
 pools:{heart:{value:5},stam:{value:7},soul:{value:3}},combat:{statuses:{}},derived:{}},
 getFlag(n,k){return this.flags[n]?.[k]},testUserPermission(u){return u?.id==="player"}};
 const art={...source(name),id:"art",isOwner:true,parent:actor};art.system.prepared=true;actor.items.push(art);
 const weapon={type:"weapon",name:"Клык",id:"fang",system:{equipped:true,quality:2,weight:1,modifications:[],attack:{weaponTypes:["fang"],kind:"melee",range:1,damageBase:2}}};
 const shield={type:"shield",name:"Щит",id:"shield",system:{equipped:true,quality:2,weight:1,modifications:[],defense:{durability:{value:5,max:5}}}};
 actor.items.push(weapon,shield);
 const own={id:"def",actor},enemy={id:"enemy",actor:{uuid:"Actor.enemy"}};
 const combat={id:"fight",round:1,turn:1,started:true,combatant:enemy,combatants:[own,enemy],turns:[own,enemy]};
 const attack={amount:5,baseDamage:3,successes:3,invested:1,ranged:true,parryable:true,damageType:"physical",damageSubtype:"slashing",
  attackerUuid:enemy.actor.uuid,attackWeaponWeight:2,sourceName:"Игла",attackSixes:1,degradeArmor:true,soakPenalty:1,reactionTurn:reactionTurn(combat)};
 const req=(method="baldur",extra={})=>({method,artItemId:art.id,invested:0,...(method==="aspid-weapon"?{weaponId:weapon.id}:method==="aspid-shield"?{shieldId:shield.id}:{}),...extra});
 const env={combat,user:{id:"player"},users:{get:id=>({id})}};
 const withEnv=async fn=>{const before=globalThis.game,foundry=globalThis.foundry;globalThis.game=env;globalThis.foundry={utils:{randomID:()=>"0123456789ABCDEF"}};try{return await fn()}finally{globalThis.game=before;globalThis.foundry=foundry}};
 const preview=(method="baldur",extra={},hit=attack)=>defenseArtPlan(actor,hit,req(method,extra),{combat});
 const save=updates=>{for(const [path,v] of Object.entries(updates)){let o=actor;const keys=path.split("."),last=keys.pop();for(const k of keys)o=o[k]??(o[k]={});o[last]=structuredClone(v)}};
 return {actor,art,weapon,shield,own,enemy,combat,attack,req,env,withEnv,preview,save};
}
test("all eight source reaction cards have exact profiles; two integrated defenses",()=>{
 const cards=seed.items.art.map(i=>({...i,type:"art",flags:{[ns]:{contentId:registry.find(r=>r.type==="art"&&r.name===i.name)?.id}}}));
 const rows=reactionCoverage(cards);assert.equal(rows.length,8);assert.equal(rows.filter(x=>x.trigger==="unsupported").length,0);assert.equal(rows.filter(x=>x.integrated).length,2);
});
test("Baldur is replacement defense, base 1 and +3 soak; extra stamina gives one die each",()=>{
 const f=fixture(),base=f.preview();assert(base.allowed,base.reason);assert.equal(base.cost,1);assert.equal(base.soakBonus,3);
 const extra=f.preview("baldur",{invested:2});assert.equal(extra.cost,3);assert.equal(extra.soakBonus,5);
 assert.equal(defenseProfile({damageType:"physical",shell:3,modifier:extra.soakBonus}).dice,8);
});
test("Baldur does not pay heavy-armor dodge/parry tax; overload applies",()=>{
 const f=fixture(),p=defenseArtPlan(f.actor,f.attack,f.req("baldur",{invested:1}),{combat:f.combat,armorTax:1,loadTax:1});
 assert(p.allowed);assert.equal(p.cost,3);assert.equal(p.soakBonus,4);
});
test("source, prepared/focused ownership, target, attack kind and current turn are checked",()=>{
 const f=fixture();f.art.system.prepared=false;assert.equal(f.preview().allowed,false);f.art.system.prepared=true;
 for(const hit of [{...f.attack,damageType:"magical"},{...f.attack,damageType:"natural"},{...f.attack,grapple:true},{...f.attack,area:true},{...f.attack,successes:0},{...f.attack,restrictedTargetUuid:"Actor.other"},{...f.attack,reactionTurn:null}])
  assert.equal(f.preview("baldur",{},hit).allowed,false);
 f.combat.round++;assert.equal(f.preview().reason,"reaction-trigger-stale");f.combat.round--;
 f.art.system.cost.stam=2;assert.equal(reactionArtSpec(f.art),null);
});
test("reaction doesn't use ordinary art slot, multiple distinct attacks can be reacted to",()=>{
 const f=fixture();f.actor.flags[ns].artTurn={scope:"fight:1:def",itemId:"other"};
 const p=f.preview();assert(p.allowed);assert.equal(p.updates["flags.hk-rpg.artTurn"],undefined);
 f.save(p.updates);const second=f.preview();assert(second.allowed);assert.equal(second.updates["flags.hk-rpg.artReaction"].count,2);
});
test("Aspid requires a ranged parryable attack and a usable shield or Fang",()=>{
 const f=fixture("Уклонение Аспида");assert(f.preview("aspid-weapon").allowed);
 assert(f.preview("aspid-shield").allowed);assert.equal(f.preview("aspid-weapon",{}, {...f.attack,ranged:false}).allowed,false);
 assert.equal(f.preview("aspid-weapon",{}, {...f.attack,parryable:false}).allowed,false);
 f.weapon.system.attack.weaponTypes=["nail"];assert.equal(f.preview("aspid-weapon").reason,"wrong-parry-equipment");
 f.shield.system.equipped=false;assert.equal(f.preview("aspid-shield").allowed,false);
});
test("Aspid uses Art cost, actual equipment and +1 per additional stamina, not +2 weapon parry",async()=>{
 const f=fixture("Уклонение Аспида");await f.withEnv(()=>{
  const p=defenseReactionPreview(f.actor,f.attack,f.req("aspid-weapon",{invested:2}));assert(p.allowed,p.reason);assert.equal(p.cost,4);assert.equal(p.dice,6);
  const s=defenseReactionPreview(f.actor,f.attack,f.req("aspid-shield",{invested:2}));assert(s.allowed,s.reason);assert.equal(s.cost,4);assert.equal(s.dice,8);
  assert(availableDefenseMethods(f.actor,f.attack).some(o=>o.value==="aspid-shield"));
  f.actor.system.pools.stam.value=1;assert.equal(defenseReactionPreview(f.actor,f.attack,f.req("aspid-weapon")).reason,"insufficient-stamina");
 });
});
test("Baldur preserves the waiting Augment penalty exception for soaking and never rolls defense dice",async()=>{
 const f=fixture();await f.withEnv(()=>{
  const p=defenseReactionPreview(f.actor,f.attack,f.req("baldur",{invested:1}));assert(p.allowed,p.reason);assert.equal(p.dice,0);assert.equal(p.soakBonus,4);assert.equal(p.cost,2);
  assert(availableDefenseMethods(f.actor,f.attack).some(o=>o.value==="baldur"));
 });
});
test("reflection receipt keeps original attack successes/effects, locks recipient and rejects malformed IDs",()=>{
 const f=fixture("Уклонение Аспида"),r=reflectionReceipt(f.actor,f.attack,"hit","reply","0123456789ABCDEF",1);
 assert(r);assert.equal(r.payload.successes,3);assert.equal(r.payload.amount,5);assert.equal(r.payload.soakPenalty,1);
 assert.equal(r.payload.restrictedTargetUuid,f.enemy.actor.uuid);assert.equal(r.payload.attackerUuid,f.actor.uuid);
 assert.equal(reflectionReceipt(f.actor,f.attack,"hit","reply","0123456789ABCDEF",0),null);
 assert.equal(reflectionReceipt(f.actor,f.attack,"__proto__","reply","0123456789ABCDEF",1),null);
});
test("reflection publication is anchored to the saved Actor receipt and exact message ID",()=>{
 const f=fixture("Уклонение Аспида"),r=reflectionReceipt(f.actor,f.attack,"hit","reply","0123456789ABCDEF",1);
 const msg={id:r.reflectionId,getFlag:(n,k)=>k==="attackDamage"?r.payload:null};
 assert.equal(validReflectionMessage(f.actor,msg),false);
 f.save({[ART_REFLECTION_PATH+".hit"]:r,"flags.hk-rpg.appliedDamage.hit":true});
 assert(validReflectionMessage(f.actor,msg));assert.equal(validReflectionMessage(f.actor,{...msg,id:"other"}),false);
 assert.equal(validReflectionMessage(f.actor,{...msg,getFlag:()=>({...r.payload,amount:99})}),false);
});
test("readback covers reaction ledger, reflection receipt, ordinary resources and original damage stamp",()=>{
 const f=fixture("Уклонение Аспида"),r=reflectionReceipt(f.actor,f.attack,"hit","reply","0123456789ABCDEF",1);
 const p=f.preview("aspid-weapon");const dmg=previewDamagePools(f.actor,{damage:2,defenseCost:p.cost});
 const updates={...dmg.updates,...p.updates,[ART_REFLECTION_PATH+".hit"]:r,"flags.hk-rpg.appliedDamage.hit":true};
 assert.equal(confirmedDamageWrite(f.actor,updates,"hit"),false);
 f.save(updates);assert(confirmedDamageWrite(f.actor,updates,"hit"));assert.equal(f.actor.system.pools.stam.value,5);assert.equal(f.actor.system.pools.heart.value,3);
 f.actor.flags[ns].artReflections.hit.payload.amount=99;assert.equal(confirmedDamageWrite(f.actor,updates,"hit"),false);
});
const fakeRoll=values=>({terms:[{results:values.map(result=>({result}))}]});
async function recorded(f,method,successes=0){
 const attackMessage={id:"hit",getFlag:(n,k)=>k==="attackDamage"?f.attack:null};
 const roll=await rollDefenseAction({actor:f.actor,attackMessage,attack:f.attack,request:f.req(method),
  tokenUuid:"Scene.s.Token.t",evaluate:async dice=>fakeRoll(Array.from({length:dice},(_,i)=>i<successes?5:1))});
 assert(roll.ok,roll.reason);
 const reply={id:"reply",author:{id:"player"},rolls:roll.rolls,
  getFlag:(n,k)=>k==="defenseResponse"?roll.response:k==="action"?actionMessageFlag(roll.action):null};
 const verify=()=>checkRecordedDefense({actor:f.actor,attackMessage,attack:f.attack,messages:[reply],users:f.env.users});
 return {roll,reply,verify};
}
test("owner Baldur response is verified and commits only through damage settlement",async()=>{
 const f=fixture();await f.withEnv(async()=>{
  const {roll,verify}=await recorded(f,"baldur");assert.equal(roll.rolls.length,0);assert.equal(f.actor.system.pools.stam.value,7);
  const result=verify();assert.equal(result.kind,"resolved",result.reason);assert.equal(result.payload.amount,5);assert.equal(result.payload.defenseCost,1);
  assert.equal(result.artDefense.soakBonus,3);assert.equal(result.artDefense.reflection,null);
  assert.equal(result.artDefense.updates["flags.hk-rpg.artReaction"].count,1);
  f.combat.round++;assert.equal(verify().kind,"invalid");
 });
});
test("partial Aspid parry retains residual incoming damage and creates full-strength reflection",async()=>{
 const f=fixture("Уклонение Аспида");await f.withEnv(async()=>{
  const {verify}=await recorded(f,"aspid-weapon",1);const result=verify();
  assert.equal(result.kind,"resolved",result.reason);assert.equal(result.payload.amount,4);
  assert.equal(result.payload.defenseCost,2);assert.equal(result.artDefense.reflection.payload.amount,5);
  assert.equal(result.artDefense.reflection.payload.successes,3);
 });
});
test("full Aspid parry preserves reflection; zero-success Aspid pays but creates no reflection",async()=>{
 for(const successes of [0,3]){
  const f=fixture("Уклонение Аспида");await f.withEnv(async()=>{
   const {verify}=await recorded(f,"aspid-weapon",successes);const result=verify();assert.equal(result.kind,"resolved",result.reason);
   assert.equal(result.payload.amount,successes?0:5);assert.equal(Boolean(result.artDefense.reflection),Boolean(successes));
  });
 }
});
test("tampered reply and lost preparation fail closed",async()=>{
 const f=fixture("Уклонение Аспида");await f.withEnv(async()=>{
  const {roll,verify}=await recorded(f,"aspid-weapon",1);roll.response.artItemId="other";assert.equal(verify().kind,"invalid");
  roll.response.artItemId=f.art.id;f.art.system.prepared=false;assert.equal(verify().kind,"invalid");
 });
});
