import test from "node:test";
import assert from "node:assert/strict";
import {reflectionReceipt} from "../module/mechanics/art-reactions.js";
import {publishArtReflection} from "../module/actions/art-reflection-action.js";
async function fixture(fn){
 const prior={game:globalThis.game,ChatMessage:globalThis.ChatMessage};
 const actor={uuid:"Actor.reflector",name:"Жук",isOwner:true,flags:{},getFlag(n,k){return this.flags[k]}};
 const receipt=reflectionReceipt(actor,{attackerUuid:"Actor.enemy",successes:3,amount:5,baseDamage:3,damageType:"physical"},
  "original","reply","0123456789ABCDEF",1);
 actor.flags.artReflections={original:receipt};
 const messages=new Map();let calls=0,mode="normal";
 globalThis.game={user:{id:"gm",isGM:true},users:{activeGM:{id:"gm"}},messages:{get:id=>messages.get(id),[Symbol.iterator]:()=>messages.values()}};
 globalThis.ChatMessage={getSpeaker:()=>({}),create:async(data,options)=>{
  calls++;assert.equal(options.keepId,true);
  const id=mode==="wrong-id"?"different":data._id;
  const message={id,getFlag:(n,k)=>data.flags?.[n]?.[k]};
  messages.set(id,message);
  if(mode==="uncertain")throw Error("saved but reply lost");
  return message;
 }};
 try{await fn({actor,receipt,messages,calls:()=>calls,mode:v=>mode=v,publish:()=>publishArtReflection(actor,"original","reply")})}
 finally{globalThis.game=prior.game;globalThis.ChatMessage=prior.ChatMessage}
}
test("reflection cannot be published before original damage stamp or by inactive GM",async()=>fixture(async f=>{
 assert.equal((await f.publish()).reason,"no-confirmed-reflection");
 f.actor.flags.appliedDamage={original:true};globalThis.game.users.activeGM.id="other";
 assert.equal((await f.publish()).reason,"gm-only");assert.equal(f.calls(),0);
}));
test("one saved reflection card and repeated retry never create another",async()=>fixture(async f=>{
 f.actor.flags.appliedDamage={original:true};
 assert((await f.publish()).ok);const second=await f.publish();assert(second.ok);assert(second.duplicate);
 assert.equal(f.calls(),1);assert.equal(f.messages.size,1);
}));
test("uncertain publication after creation is recovered by the fixed message ID",async()=>fixture(async f=>{
 f.actor.flags.appliedDamage={original:true};f.mode("uncertain");
 assert.equal((await f.publish()).reason,"publication-uncertain");
 const result=await f.publish();assert(result.ok);assert(result.duplicate);assert.equal(f.calls(),1);
}));
test("ID collision or Foundry ignoring keepId fails closed without another publication",async()=>{
 await fixture(async f=>{
  f.actor.flags.appliedDamage={original:true};f.messages.set(f.receipt.reflectionId,{id:f.receipt.reflectionId,getFlag:()=>null});
  assert.equal((await f.publish()).reason,"id-conflict");assert.equal(f.calls(),0);
 });
 await fixture(async f=>{
  f.actor.flags.appliedDamage={original:true};f.mode("wrong-id");
  assert.equal((await f.publish()).reason,"publication-unconfirmed");
  assert.equal((await f.publish()).reason,"publication-id-mismatch");assert.equal(f.calls(),1);
 });
});
