import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {counterattackGMRecipients,checkCounterattackRequest,requestCounterattackApproval,
 decideCounterattackApproval} from "../module/ui/counterattack-approval.js";
import {verifiedWeaponPickerCatalog,weaponPickerEmbeddedData,chooseWeaponFromSourceCatalog}
 from "../module/ui/source-weapon-picker.js";
import {wizardStartPolicy,allowedStarterItem} from "../module/mechanics/wizard-start-policy.js";
const text=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const seeded=JSON.parse(text("data/items-core.json")).items.weapon;
const weapon=name=>{
 const w=seeded.find(i=>i.name===name);
 assert(w);
 return {id:"test-weapon",name:w.name,type:"weapon",system:structuredClone(w.system),
  flags:{"hk-rpg":{sourceKey:"weapon:book:"+name,contentId:"record-weapon-"+name}},
  folder:"some-folder",ownership:{default:3}};
};
test("starter house-rule gate is explicit, never falsely labelled book-medium",()=>{
 const simple=wizardStartPolicy("campaign"),book=wizardStartPolicy("book-medium");
 assert.equal(simple.weaponPriceMax,100);assert.equal(simple.starterCharms,"none");
 assert.equal(simple.secondaryRequired,false);assert.equal(simple.starterGeo,100);
 assert.equal(book.weaponPriceMax,null);assert.equal(book.starterCharms,"medium");
 assert.equal(wizardStartPolicy("unknown"),null);
 assert.equal(allowedStarterItem(weapon("Гвоздь"),"primary",simple),true);
 assert.equal(allowedStarterItem(weapon("Ультраклык"),"primary",simple),false);
 assert.equal(allowedStarterItem(weapon("Ультраклык"),"primary",book),true);
 assert.equal(allowedStarterItem({type:"weapon",system:{}}, "primary",simple),false);
});
test("weapon chooser transfers actual provenance and documented attack, never a blank Item or free equipped status",()=>{
 const w=weapon("Гвоздь"),before=JSON.stringify(w);
 const filtered=verifiedWeaponPickerCatalog([w, {...w,flags:{}}, {...w,type:"armor"}]);
 assert.equal(filtered.length,1);
 const copy=weaponPickerEmbeddedData(w);
 assert.equal(copy.name,"Гвоздь");
 assert.equal(copy.system.attack.documentRules,true);
 assert.equal(copy.system.equipped,false);
 assert.equal(copy.flags["hk-rpg"].contentId,w.flags["hk-rpg"].contentId);
 assert(!Object.hasOwn(copy,"id"));assert(!Object.hasOwn(copy,"folder"));
 assert(!Object.hasOwn(copy,"ownership"));
 assert.equal(JSON.stringify(w),before);
 assert.throws(()=>weaponPickerEmbeddedData({...w,flags:{}}),/unverified/);
 const sheet=text("module/sheets/actor-sheet.js"),template=text("templates/actor-bug-sheet.hbs");
 assert.match(sheet,/hk-choose-source-weapon/);
 assert.match(template,/Выбрать оружие из библиотеки/);
});
test("player cannot self-award free weapon from source catalog",async()=>{
 const old={game:globalThis.game,ui:globalThis.ui};
 let writeCount=0;globalThis.game={user:{id:"player",isGM:false}};
 globalThis.ui={notifications:{warn:()=>false}};
 try{
  await chooseWeaponFromSourceCatalog({type:"bug",isOwner:true,
   async createEmbeddedDocuments(){writeCount++;}});
  assert.equal(writeCount,0);
 }finally{
  for(const [k,v]of Object.entries(old)){
   if(v===undefined)delete globalThis[k];else globalThis[k]=v;
  }
 }
});
function setup(){
 const saved={game:globalThis.game,ChatMessage:globalThis.ChatMessage,
  ui:globalThis.ui};
 const source={id:"atk001",getFlag:(ns,key)=>ns==="hk-rpg"&&key==="attackDamage"?
  {successes:2,amount:4}:null};
 const gm={id:"gm",isGM:true,active:true},player={id:"player",isGM:false,active:true};
 const list=[source],users=[gm,player];users.activeGM=gm;
 list.get=id=>list.find(x=>x.id===id);
 const created=[],warn=[];
 globalThis.game={user:player,users,messages:list};
 globalThis.ui={notifications:{warn:m=>warn.push(m)}};
 globalThis.ChatMessage={getSpeaker:()=>({alias:"Player"}),
  async create(payload){
   const msg={...payload,id:"msg"+(created.length+1),author:{id:globalThis.game.user.id},
    getFlag(ns,key){return this.flags?.[ns]?.[key];},
    async setFlag(ns,key,value){this.flags[ns][key]=structuredClone(value);return this;}
   };
   created.push(msg);list.push(msg);return msg;
  }};
 const actor={uuid:"Actor.target",name:"Тестовый защитник",isOwner:true};
 return {gm,player,source,list,actor,created,warn,restore(){
  for(const [k,v]of Object.entries(saved)){
   if(v===undefined)delete globalThis[k];else globalThis[k]=v;
  }
 }};
}
test("GM request is whispered to GM + requester and grants no damage or extra turn",async()=>{
 const e=setup();
 try{
  assert.deepEqual(counterattackGMRecipients(e.game?.users??[e.gm,e.player],"player"),["gm","player"]);
  const request=await requestCounterattackApproval(e.source,e.actor);
  assert(request);
  assert.deepEqual(request.whisper,["gm","player"]);
  assert.match(request.content,/Разрешить/);
  assert.match(request.content,/Отказать/);
  assert.deepEqual(request.getFlag("hk-rpg","counterattackRequest"),{
   attackMessageId:"atk001",actorUuid:e.actor.uuid,actionId:null,requesterId:"player",status:"pending"});
  assert.equal(e.created.length,1);
  assert.equal(await requestCounterattackApproval(e.source,e.actor),null);
  assert.equal(e.created.length,1);
 }finally{e.restore();}
});
test("only active GM may approve/deny, decision is private and cannot be replayed",async()=>{
 const e=setup();
 try{
  const request=await requestCounterattackApproval(e.source,e.actor);
  assert.equal((await decideCounterattackApproval(request,{allow:true})).reason,"gm-only");
  globalThis.game.user={id:"other-gm",isGM:true};
  assert.equal((await decideCounterattackApproval(request,{allow:true})).reason,"gm-only");
  globalThis.game.user=e.gm;
  const approved=await decideCounterattackApproval(request,{allow:true});
  assert.deepEqual(approved,{ok:true,status:"approved"});
  assert.equal(request.getFlag("hk-rpg","counterattackRequest").decidedBy,"gm");
  assert.equal(e.created.length,2);
  assert.deepEqual(e.created[1].whisper,["gm","player"]);
  assert.match(e.created[1].content,/не запускает бросок или урон/);
  assert.equal((await decideCounterattackApproval(request,{allow:false})).reason,"not-pending");
  assert.equal(e.created.length,2);
 }finally{e.restore();}
});
test("GM rejects invalid provenance without setting approval",async()=>{
 const e=setup();
 try{
  const request=await requestCounterattackApproval(e.source,e.actor);
  globalThis.game.user=e.gm;
  request.author={id:"another-user"};
  assert.equal((await decideCounterattackApproval(request,{allow:true})).reason,"invalid-origin");
  assert.equal(request.getFlag("hk-rpg","counterattackRequest").status,"pending");
  assert.equal(e.created.length,1);
 }finally{e.restore();}
});
test("reaction menu has no old redundant shield/Target damage actions on new attacks",()=>{
 const hk=text("module/hk.js");
 const start=hk.indexOf('const attackCard=await ChatMessage.create');
 const end=hk.indexOf('return { roll, succ, damage: rawDamage, targetActor };',start);
 const fragment=hk.slice(start,end);
 assert.match(fragment,/action:"attack-react"/);
 assert.match(fragment,/Мастер: применить к объявленной цели/);
 assert.doesNotMatch(fragment,/choose-parry|Нанести текущим Target|Нанести выбранному токену/);
 assert.match(hk,/bindCounterattackApproval\(message,root\)/);
});
