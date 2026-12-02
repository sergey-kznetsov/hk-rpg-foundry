import test from "node:test";
import assert from "node:assert/strict";
import {readStandardOD,planStandardOD,sameStandardODPlan,STANDARD_OD_PATH} from "../module/mechanics/standard-delayed-state.js";
// Inject the small existing preview contracts; integration with real previews is separate.
const rules={merge:(a,b)=>({allowed:Number.isSafeInteger(b)&&b>=0,after:Math.max(a,b)}),
  tick:({stacks})=>({allowed:stacks>0,after:stacks-1}),
  burn:(a,b,c)=>({allowed:Number.isSafeInteger(b)&&b>0&&b<=a&&b<=c,after:a-b})};
function fixture(){
  const a={uuid:"Actor.a",isOwner:true,flags:{},getFlag(_n,k){return this.flags[k];}};
  const other={id:"b",actor:{uuid:"Actor.b"}},own={id:"a",actor:a};
  const c={id:"combat",started:true,round:1,turn:0,combatant:other,combatants:[own,other]};
  const plan=(type,operation,amount=0,available=0)=>planStandardOD(a,c,{type,operation,amount,available,confirmed:true},rules);
  const save=p=>{assert.equal(p.ok,true,p.reason);a.flags.standardDelayedDamage=structuredClone(p.updates[STANDARD_OD_PATH]);return p;};
  const ownTurn=()=>{c.combatant=own;c.turn=1;};
  return {a,c,own,other,plan,save,ownTurn};
}
test("same type uses maximum and types remain separate",()=>{const f=fixture();f.save(f.plan("fire","merge",2));f.save(f.plan("fire","merge",3));f.save(f.plan("fire","merge",1));f.save(f.plan("poison","merge",2));assert.equal(readStandardOD(f.a).fire.value,3);assert.equal(readStandardOD(f.a).poison.value,2);});
test("3 damage decays 3/2/1 and does not repeat",()=>{const f=fixture();f.save(f.plan("fire","merge",3));f.ownTurn();for(let i=3;i>0;i--){const p=f.save(f.plan("fire","tick"));assert.equal(p.rawDamage,i);assert.equal(p.after.fire.value,i-1);assert.equal(f.plan("fire","tick").ok,false);f.c.round++;}assert.equal(f.plan("fire","tick").ok,false);});
test("different damage types tick independently",()=>{const f=fixture();f.save(f.plan("fire","merge",2));f.save(f.plan("poison","merge",3));f.ownTurn();assert.equal(f.save(f.plan("fire","tick")).rawDamage,2);assert.equal(f.save(f.plan("poison","tick")).rawDamage,3);});
test("fresh application during own turn waits",()=>{const f=fixture();f.ownTurn();f.save(f.plan("poison","merge",1));assert.equal(f.plan("poison","tick").ok,false);f.c.round++;assert.equal(f.plan("poison","tick").rawDamage,1);});
test("burn requires turn and prior tick, checks amount",()=>{const f=fixture();f.save(f.plan("fire","merge",4));assert.equal(f.plan("fire","burn",1,3).ok,false);f.ownTurn();assert.equal(f.plan("fire","burn",1,3).ok,false);f.save(f.plan("fire","tick"));for(const n of [0,-1,1.5,4])assert.equal(f.plan("fire","burn",n,3).ok,false);assert.equal(f.plan("fire","burn",2,1).ok,false);assert.equal(f.save(f.plan("fire","burn",2,2)).after.fire.value,1);});
test("clear leaves last tick intact",()=>{const f=fixture();f.save(f.plan("poison","merge",3));f.ownTurn();f.save(f.plan("poison","tick"));f.save(f.plan("poison","clear"));f.save(f.plan("poison","merge",2));assert.equal(f.plan("poison","tick").ok,false);});
test("rollback to earlier round is rejected",()=>{const f=fixture();f.save(f.plan("fire","merge",3));f.ownTurn();f.c.round=3;f.save(f.plan("fire","tick"));f.c.round=2;assert.equal(f.plan("fire","tick").ok,false);});
test("new combat has independent stamp",()=>{const f=fixture();f.save(f.plan("fire","merge",3));f.ownTurn();f.save(f.plan("fire","tick"));f.c.id="next";assert.equal(f.plan("fire","tick").rawDamage,2);});
test("duplicate linked actors fail closed",()=>{const f=fixture();f.save(f.plan("fire","merge",3));f.ownTurn();f.c.combatants.push({id:"linked",actor:f.a});assert.equal(f.plan("fire","tick").ok,false);});
test("malformed flags and unconfirmed inputs do not write",()=>{const f=fixture();assert.equal(f.plan("__proto__","merge",1).ok,false);assert.equal(f.plan("fire","merge",NaN).ok,false);assert.equal(planStandardOD(f.a,f.c,{type:"fire",operation:"merge",amount:1},rules).ok,false);f.a.flags.standardDelayedDamage={fire:{value:-1}};assert.equal(f.plan("fire","merge",1).ok,false);});
test("revalidation catches state and turn changes",()=>{const f=fixture();f.save(f.plan("fire","merge",3));f.ownTurn();const p=f.plan("fire","tick");assert.equal(sameStandardODPlan(p,f.plan("fire","tick")),true);f.save(f.plan("poison","merge",1));assert.equal(sameStandardODPlan(p,f.plan("fire","tick")),false);});
