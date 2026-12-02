import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {attackTurnScope,previewAttackTurnTax,sameAttackTurnTax,attackStaminaSpend,endedAttackTurnRecords}
 from "../module/mechanics/attack-turn-tax.js";
const bug=(id="Actor.bug",record=null,owner=true)=>({
 uuid:id,isOwner:owner,flags:{"hk-rpg":record?{turnAttackTax:record}:{}}
});
const fight=(a,opts={})=>{
 const c={id:opts.id??"Combat.1",round:opts.round??1,turn:opts.turn??0,
  combatant:{id:opts.combatantId??"Combatant.1",tokenId:opts.tokenId??"Token.1",isOwner:opts.combatantOwner??true,defeated:opts.defeated??false,actor:opts.otherActor??a}};
 c.combatants=opts.combatants??[c.combatant];
 return c;
};
const token=id=>({document:{id}});
test("first, second, third attack costs +0, +1, +2 tax",()=>{
 const a=bug(),c=fight(a);let p=previewAttackTurnTax(a,c,token("Token.1"));
 assert.equal(p.tax,0);assert.equal(p.nextCount,1);
 a.flags["hk-rpg"].turnAttackTax=p.record;
 p=previewAttackTurnTax(a,c,token("Token.1"));
 assert.equal(p.tax,1);assert.equal(p.nextCount,2);
 a.flags["hk-rpg"].turnAttackTax=p.record;
 p=previewAttackTurnTax(a,c,token("Token.1"));
 assert.equal(p.tax,2);assert.equal(p.nextCount,3);
});
test("tax is spent but never invested",()=>{
 assert.equal(attackStaminaSpend({invested:2,turnTax:2,surcharge:1}),5);
 assert.equal(attackStaminaSpend({invested:1,turnTax:0}),1);
 for(const v of [-1,NaN,1.5,"2",Infinity])
   assert.equal(attackStaminaSpend({invested:v}),null);
});
test("new round and different combat ignore an old attack count",()=>{
 const a=bug("Actor.bug",{scope:"Combat.1:1:Combatant.1",count:4}),c=fight(a);
 assert.equal(previewAttackTurnTax(a,c).tax,4);
 assert.equal(previewAttackTurnTax(a,fight(a,{round:2})).tax,0);
 assert.equal(previewAttackTurnTax(a,fight(a,{id:"Combat.2"})).tax,0);
});
test("different combatant has independent count and checks token",()=>{
 const a=bug("Actor.a",{scope:"Combat.1:1:Combatant.1",count:4});
 const c=fight(a,{combatantId:"Combatant.2",tokenId:"Token.2"});
 assert.equal(previewAttackTurnTax(a,c,token("Token.2")).tax,0);
 assert.equal(previewAttackTurnTax(a,c,token("Token.1")).reason,"token-mismatch");
});
test("foreign or unowned combatant cannot use own-turn counter",()=>{
 const a=bug(),b=bug("Actor.other");
 assert.equal(previewAttackTurnTax(a,fight(a,{otherActor:b})).reason,"not-own-turn");
 const unowned=bug("Actor.no",null,false);
 assert.equal(previewAttackTurnTax(unowned,fight(unowned)).reason,"actor-unavailable");
 assert.equal(previewAttackTurnTax(a,fight(a,{combatantOwner:false})).reason,"combatant-unavailable");
 assert.equal(previewAttackTurnTax(a,fight(a,{defeated:true})).reason,"combatant-unavailable");
});
test("two combatants for same Actor without selected token are ambiguous",()=>{
 const a=bug(),c=fight(a);
 c.combatants.push({...c.combatant,id:"Combatant.2",tokenId:"Token.2"});
 assert.equal(previewAttackTurnTax(a,c).reason,"ambiguous-combatant");
 assert.equal(previewAttackTurnTax(a,c,token("Token.1")).tax,0);
});
test("corrupted current count blocks; foreign-turn count cannot leak",()=>{
 for(const count of [-1,"2",1.5,10000,Infinity,NaN]){
  const a=bug("Actor.bug",{scope:"Combat.1:1:Combatant.1",count});
  assert.equal(previewAttackTurnTax(a,fight(a)).reason,"invalid-attack-count");
 }
 const a=bug("Actor.bug",{scope:"Combat.999:9:Combatant.999",count:"invalid"});
 assert.equal(previewAttackTurnTax(a,fight(a)).tax,0);
});
test("out-of-combat attack never records fictional turns",()=>{
 const a=bug();
 assert.deepEqual(previewAttackTurnTax(a,null),{
  allowed:true,mode:"outside-combat",scope:null,count:0,tax:0,nextCount:null,
  reason:null,writeCounter:false
 });
});
test("setup combat and no first round are invalid",()=>{
 const a=bug();
 assert.equal(previewAttackTurnTax(a,fight(a,{round:0})).reason,"combat-unready");
 assert.equal(previewAttackTurnTax(a,fight(a,{turn:-1})).reason,"combat-unready");
});
test("snapshot rejects another attack or round change during dialog",()=>{
 const a=bug(),c=fight(a),p=previewAttackTurnTax(a,c);
 assert.equal(sameAttackTurnTax(p,previewAttackTurnTax(a,c)),true);
 a.flags["hk-rpg"].turnAttackTax=p.record;
 assert.equal(sameAttackTurnTax(p,previewAttackTurnTax(a,c)),false);
 assert.equal(sameAttackTurnTax(p,previewAttackTurnTax(a,fight(a,{round:2}))),false);
});
test("end-turn cleanup touches only past-turn Actors from same combat",()=>{
 const a=bug("Actor.a",{scope:"Combat.1:1:Combatant.a",count:2});
 const b=bug("Actor.b",{scope:"Combat.1:1:Combatant.b",count:1});
 const other=bug("Actor.other",{scope:"Combat.2:1:Combatant.x",count:3});
 const c=fight(b,{combatantId:"Combatant.b",tokenId:"Token.b",combatants:[
  {id:"Combatant.a",actor:a},{id:"Combatant.b",actor:b},{id:"Combatant.x",actor:other}]});
 assert.deepEqual(endedAttackTurnRecords(c).map(x=>x.actor.uuid),["Actor.a"]);
});
test("end turn does not clear active actor or mutate combat",()=>{
 const a=bug("Actor.a",{scope:"Combat.1:1:Combatant.a",count:2});
 const c=fight(a,{combatantId:"Combatant.a"}),before=JSON.stringify({a,c});
 assert.deepEqual(endedAttackTurnRecords(c),[]);
 assert.equal(JSON.stringify({a,c}),before);
});
test("preview and scope are pure",()=>{
 const a=bug(),c=fight(a),before=JSON.stringify({a,c});
 assert.equal(attackTurnScope(a,c).allowed,true);
 assert.deepEqual(previewAttackTurnTax(a,c),previewAttackTurnTax(a,c));
 assert.equal(JSON.stringify({a,c}),before);
});
test("Foundry integration uses per-turn tax and no manual field",()=>{
 const hk=readFileSync(new URL("../module/hk.js",import.meta.url),"utf8");
 assert.match(hk,/const taxPreview=documented\?previewAttackTurnTax\(actor,combatContext,attackerToken\)/);
 assert.match(hk,/sameAttackTurnTax\(taxPreview,rechecked\)/);
 assert.match(hk,/pendingAttackStamina/);
 assert.match(hk,/planResourceDebit\(actor,\{stam:spend\}/);
 assert.match(hk,/if\(documented&&rechecked\.writeCounter\)update\["flags.hk-rpg.turnAttackTax"\]=rechecked.record/);
 assert.match(hk,/Object\.keys\(update\)\.length\?updateResourceFields\(actor,update\):null/);
 assert.match(hk,/endedAttackTurnRecords\(combat\)/);
 assert.doesNotMatch(hk,/id="hkTurnTax"/);
 assert.doesNotMatch(hk,/stamTax\+=/);
});
