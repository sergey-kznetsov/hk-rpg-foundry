import {readFileSync} from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import {
 weaponUpgradeBalance,weaponUpgradePermission,previewOwnedWeaponUpgrade,
 purchaseWeaponUpgrade,recoverWeaponUpgrade
} from "../module/mechanics/weapon-upgrade-purchase.js";

let seq=0;
function fixture({geo=1000,paleOre=10,stage="",price=100}={}){
 const flags={"hk-rpg":{}};
 const actor={
  uuid:"Actor.test"+(++seq),isOwner:true,system:{currency:{geo,paleOre}},flags,updates:[],
  getFlag(ns,key){return this.flags?.[ns]?.[key];},
  async update(patch){
   if(this.failUpdate?.(patch))throw new Error("mock actor update failed");
   this.updates.push(patch);
   for(const [key,value] of Object.entries(patch)){
    if(key==="system.currency.geo")this.system.currency.geo=value;
    else if(key==="system.currency.paleOre")this.system.currency.paleOre=value;
    else if(key.startsWith("flags.hk-rpg."))
      this.flags["hk-rpg"][key.slice("flags.hk-rpg.".length)]=value;
    else throw new Error("Unexpected patch "+key);
   }
  }
 };
 const weapon={id:"w1",uuid:actor.uuid+".Item.w1",parent:actor,type:"weapon",
  system:{price,quality:1,modifications:[],upgradeStage:stage},updates:[],
  async update(patch){
   if(this.failUpdate?.(patch))throw new Error("mock item update failed");
   this.updates.push(patch);
   this.system.upgradeStage=patch["system.upgradeStage"];
  }
 };
 return {actor,weapon};
}
async function asGM(fn){
 const prevGame=globalThis.game,prevFoundry=globalThis.foundry;
 globalThis.game={user:{id:"gm",isGM:true},users:{activeGM:{id:"gm"}}};
 globalThis.foundry={utils:{randomID:()=>String("TX"+(++seq))}};
 try{return await fn();}
 finally{globalThis.game=prevGame;globalThis.foundry=prevFoundry;}
}
test("GM purchase debits both resources and records a single durable receipt",()=>asGM(async()=>{
 const {actor,weapon}=fixture();
 assert.equal(weaponUpgradeBalance(actor).valid,true);
 const preview=previewOwnedWeaponUpgrade(actor,weapon,"weapon-sharpened");
 assert.deepEqual(preview.remaining,{geo:800,paleOre:9});
 const bought=await purchaseWeaponUpgrade(actor,weapon,"weapon-sharpened",{smithConfirmed:true});
 assert.equal(bought.ok,true);
 assert.equal(weapon.system.upgradeStage,"weapon-sharpened");
 assert.deepEqual(actor.system.currency,{geo:800,paleOre:9});
 assert.equal(actor.getFlag("hk-rpg","weaponUpgradePending"),null);
 assert.equal(actor.getFlag("hk-rpg","weaponUpgradeHistory").length,1);
 assert.equal(actor.getFlag("hk-rpg","weaponUpgradeHistory")[0].cost.geo,200);
 assert.equal(actor.getFlag("hk-rpg","weaponUpgradeHistory")[0].smithConfirmed,true);
 assert.equal((await purchaseWeaponUpgrade(actor,weapon,"weapon-sharpened",{smithConfirmed:true})).reason,"wrong-prerequisite");
 assert.deepEqual(actor.system.currency,{geo:800,paleOre:9});
}));
test("GM must explicitly allow purchase; world items and other actors are rejected",()=>asGM(async()=>{
 const {actor,weapon}=fixture();
 globalThis.game.user.isGM=false;
 assert.equal(weaponUpgradePermission(actor,weapon),false);
 assert.equal((await purchaseWeaponUpgrade(actor,weapon,"weapon-sharpened",{smithConfirmed:true})).reason,"not-authorized");
 globalThis.game.user.isGM=true;globalThis.game.users.activeGM.id="another-gm";
 assert.equal(weaponUpgradePermission(actor,weapon),false);
 globalThis.game.users.activeGM.id="gm";
 assert.equal(weaponUpgradePermission(actor,{...weapon,parent:null}),false);
}));
test("no debit for missing wallet, insufficient resources or skipped stage",()=>asGM(async()=>{
 const {actor,weapon}=fixture({geo:199,paleOre:0});
 assert.equal((await purchaseWeaponUpgrade(actor,weapon,"weapon-sharpened",{smithConfirmed:true})).reason,"insufficient-resources");
 assert.equal((await purchaseWeaponUpgrade(actor,weapon,"weapon-pure",{smithConfirmed:true})).reason,"wrong-prerequisite");
 assert.equal(actor.updates.length,0);
 delete actor.system.currency;
 assert.equal((await purchaseWeaponUpgrade(actor,weapon,"weapon-sharpened",{smithConfirmed:true})).reason,"uninitialized-currency");
 assert.equal(actor.updates.length,0);
}));
test("item update failure refunds balance and clears pending, without stage change",()=>asGM(async()=>{
 const {actor,weapon}=fixture();
 weapon.failUpdate=()=>true;
 const result=await purchaseWeaponUpgrade(actor,weapon,"weapon-sharpened",{smithConfirmed:true});
 assert.deepEqual([result.ok,result.reason,result.recovery],[false,"weapon-update-failed","refunded"]);
 assert.deepEqual(actor.system.currency,{geo:1000,paleOre:10});
 assert.equal(weapon.system.upgradeStage,"");
 assert.equal(actor.getFlag("hk-rpg","weaponUpgradePending"),null);
 assert.equal(actor.getFlag("hk-rpg","weaponUpgradeHistory"),undefined);
}));
test("failure to finalize leaves durable pending record; recovery never debits twice",()=>asGM(async()=>{
 const {actor,weapon}=fixture();
 actor.failUpdate=patch=>Object.hasOwn(patch,"flags.hk-rpg.weaponUpgradeHistory");
 const purchased=await purchaseWeaponUpgrade(actor,weapon,"weapon-sharpened",{smithConfirmed:true});
 assert.equal(purchased.reason,"pending-finalization");
 assert.equal(actor.system.currency.geo,800);
 assert.equal(weapon.system.upgradeStage,"weapon-sharpened");
 assert(actor.getFlag("hk-rpg","weaponUpgradePending"));
 assert.equal((await purchaseWeaponUpgrade(actor,weapon,"weapon-grooved",{smithConfirmed:true})).reason,"pending-transaction");
 actor.failUpdate=null;
 const recovered=await recoverWeaponUpgrade(actor,weapon);
 assert.equal(recovered.reason,"finalized");
 assert.deepEqual(actor.system.currency,{geo:800,paleOre:9});
 assert.equal(actor.getFlag("hk-rpg","weaponUpgradeHistory").length,1);
 assert.equal((await recoverWeaponUpgrade(actor,weapon)).reason,"nothing-to-recover");
}));
test("interrupted debit with pending record can be refunded after a restart",()=>asGM(async()=>{
 const {actor,weapon}=fixture();
 actor.failUpdate=patch=>Object.hasOwn(patch,"flags.hk-rpg.weaponUpgradePending")&&patch["flags.hk-rpg.weaponUpgradePending"]!==null;
 const result=await purchaseWeaponUpgrade(actor,weapon,"weapon-sharpened",{smithConfirmed:true});
 assert.equal(result.reason,"debit-failed");
 assert.deepEqual(actor.system.currency,{geo:1000,paleOre:10});
 actor.failUpdate=null;
 await actor.update({"system.currency.geo":800,"system.currency.paleOre":9,
  "flags.hk-rpg.weaponUpgradePending":{
   id:"previous",weaponId:weapon.id,weaponUuid:weapon.uuid,
   previousStage:"",nextStage:"weapon-sharpened",
   before:{geo:1000,paleOre:10},after:{geo:800,paleOre:9},
   cost:{geo:200,paleOre:1},createdAt:"2026-11-28T00:00:00.000Z"
  }});
 assert.equal((await recoverWeaponUpgrade(actor,weapon)).reason,"refunded");
 assert.deepEqual(actor.system.currency,{geo:1000,paleOre:10});
}));
test("recovery refuses changed wallet, weapon or stage rather than guessing",()=>asGM(async()=>{
 const {actor,weapon}=fixture();
 actor.failUpdate=patch=>Object.hasOwn(patch,"flags.hk-rpg.weaponUpgradeHistory");
 await purchaseWeaponUpgrade(actor,weapon,"weapon-sharpened",{smithConfirmed:true});
 actor.failUpdate=null;
 actor.system.currency.geo=801;
 assert.equal((await recoverWeaponUpgrade(actor,weapon)).reason,"manual-reconciliation-required");
 assert(actor.getFlag("hk-rpg","weaponUpgradePending"));
 actor.system.currency.geo=800;
 weapon.system.upgradeStage="weapon-pure";
 assert.equal((await recoverWeaponUpgrade(actor,weapon)).reason,"manual-reconciliation-required");
}));
test("fractional source prices cannot be silently rounded to Geo",()=>asGM(async()=>{
 const {actor,weapon}=fixture({price:100.5});
 assert.equal(previewOwnedWeaponUpgrade(actor,weapon,"weapon-sharpened").reason,"fractional-cost-requires-gm-decision");
 assert.equal(actor.updates.length,0);
}));

test("late item update error is reconciled as completed, never refunded",()=>asGM(async()=>{
 const {actor,weapon}=fixture();
 weapon.update=async patch=>{
   weapon.system.upgradeStage=patch["system.upgradeStage"];
   throw new Error("response lost after update");
 };
 const result=await purchaseWeaponUpgrade(actor,weapon,"weapon-sharpened",{smithConfirmed:true});
 assert.equal(result.ok,true);
 assert.equal(result.reason,"recovered-finalized");
 assert.deepEqual(actor.system.currency,{geo:800,paleOre:9});
 assert.equal(actor.getFlag("hk-rpg","weaponUpgradeHistory").length,1);
}));
test("invalid pending journal is never interpreted as permission to refund",()=>asGM(async()=>{
 const {actor,weapon}=fixture();
 await actor.update({"flags.hk-rpg.weaponUpgradePending":{
   id:"damaged",weaponId:weapon.id,weaponUuid:weapon.uuid,
   previousStage:"",nextStage:"weapon-sharpened",
   before:{geo:1000,paleOre:10},after:{geo:800,paleOre:9},
   cost:{geo:999,paleOre:1},createdAt:"2026-11-28"
 }});
 actor.system.currency.geo=800;actor.system.currency.paleOre=9;
 assert.equal((await recoverWeaponUpgrade(actor,weapon)).reason,"manual-reconciliation-required");
 assert.deepEqual(actor.system.currency,{geo:800,paleOre:9});
}));

test("character and embedded weapon sheets expose wallet, checkout and recovery without hidden auto-debit",()=>{
 const file=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
 const schema=JSON.parse(file("template.json"));
 assert.deepEqual(schema.Actor.bug.currency,{geo:0,paleOre:0});
 const actor=file("templates/actor-bug-sheet.hbs");
 const weapon=file("templates/item-weapon-sheet.hbs");
 const actorScript=file("module/sheets/actor-sheet.js");
 const weaponScript=file("module/sheets/item-sheets.js");
 assert.match(actor,/system\.currency\.geo/);
 assert.match(actor,/system\.currency\.paleOre/);
 assert.match(actor,/hk-recover-weapon-upgrade/);
 assert.match(weapon,/hk-buy-weapon-upgrade/);
 assert.match(weapon,/Подтвердить покупку через мастера/);
 assert.match(actorScript,/recoverWeaponUpgrade/);
 assert.match(weaponScript,/purchaseWeaponUpgrade/);
 assert.match(weapon,/ручная настройка для мастера/);
});

test("book p.93: a weaponsmith acknowledgement is required before any debit",()=>asGM(async()=>{
 const {actor,weapon}=fixture();
 const result=await purchaseWeaponUpgrade(actor,weapon,"weapon-sharpened");
 assert.equal(result.ok,false);
 assert.equal(result.reason,"weaponsmith-not-confirmed");
 assert.equal(actor.updates.length,0);
 assert.equal(weapon.updates.length,0);
 assert.deepEqual(actor.system.currency,{geo:1000,paleOre:10});
}));
test("concurrent GM session overwrites pending ownership: no weapon update or unsafe refund",()=>asGM(async()=>{
 const {actor,weapon}=fixture(),update=actor.update.bind(actor);
 actor.update=async (patch,options)=>{
   await update(patch,options);
   if(patch["flags.hk-rpg.weaponUpgradePending"]?.id){
     actor.flags["hk-rpg"].weaponUpgradePending={
       ...actor.flags["hk-rpg"].weaponUpgradePending,id:"otherSession"
     };
   }
 };
 const result=await purchaseWeaponUpgrade(actor,weapon,"weapon-sharpened",{smithConfirmed:true});
 assert.equal(result.ok,false);
 assert.equal(result.reason,"pending-owner-or-balance-changed");
 assert.equal(weapon.updates.length,0);
 assert.deepEqual(actor.system.currency,{geo:800,paleOre:9});
 assert.equal(actor.getFlag("hk-rpg","weaponUpgradePending").id,"otherSession");
 // A rival pending record is never silently cleared or refunded.
}));
test("weapon stage changes between debit and item update: no second stage write",()=>asGM(async()=>{
 const {actor,weapon}=fixture(),update=actor.update.bind(actor);
 actor.update=async (patch,options)=>{
   await update(patch,options);
   if(patch["flags.hk-rpg.weaponUpgradePending"]?.id)
     weapon.system.upgradeStage="weapon-pure";
 };
 const result=await purchaseWeaponUpgrade(actor,weapon,"weapon-sharpened",{smithConfirmed:true});
 assert.equal(result.reason,"weapon-stage-changed-during-purchase");
 assert.equal(weapon.updates.length,0);
 assert.equal(actor.getFlag("hk-rpg","weaponUpgradePending")?.nextStage,"weapon-sharpened");
 assert.deepEqual(actor.system.currency,{geo:800,paleOre:9});
}));
test("finalization refuses an unexpected stage after document update",()=>asGM(async()=>{
 const {actor,weapon}=fixture();
 weapon.update=async patch=>{
   weapon.updates.push(patch);
   weapon.system.upgradeStage="weapon-pure";
 };
 const result=await purchaseWeaponUpgrade(actor,weapon,"weapon-sharpened",{smithConfirmed:true});
 assert.equal(result.ok,false);
 assert.equal(result.reason,"pending-or-balance-changed");
 assert.equal(actor.getFlag("hk-rpg","weaponUpgradePending")?.nextStage,"weapon-sharpened");
 assert.equal(actor.getFlag("hk-rpg","weaponUpgradeHistory"),undefined);
 assert.deepEqual(actor.system.currency,{geo:800,paleOre:9});
}));
test("GM dialog requires explicit weaponsmith statement and does not claim inventory consumption",()=>{
 const file=readFileSync(new URL("../module/sheets/item-sheets.js",import.meta.url),"utf8");
 assert.match(file,/мастер-оружейник/);
 assert.match(file,/smithConfirmed:true/);
 assert.match(file,/отдельные предметы руды в инвентаре не расходуются автоматически/);
});
