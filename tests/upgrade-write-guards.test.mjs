import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {
  validateActorUpgradeWrite,validateWeaponUpgradeWrite
} from "../module/mechanics/weapon-upgrade-purchase.js";

const gm={id:"gm",isGM:true}, player={id:"player",isGM:false};
const actor=()=>({
  system:{currency:{geo:500,paleOre:3}},flags:{"hk-rpg":{}},
  getFlag(ns,key){return this.flags?.[ns]?.[key];}
});
const weapon=a=>({
  id:"weapon1",uuid:"Actor.a.Item.weapon1",parent:a,type:"weapon",
  system:{upgradeStage:"weapon-sharpened"}
});
function asActiveGM(run){
  const previous=globalThis.game;
  globalThis.game={users:{activeGM:gm}};
  try{return run();}finally{globalThis.game=previous;}
}
test("MP-03: unrelated actor updates remain available to player",()=>asActiveGM(()=>{
  const a=actor();
  assert.equal(validateActorUpgradeWrite(a,{"system.pools.heart.value":3},{},player).ok,true);
  assert.equal(validateActorUpgradeWrite(a,{system:{profile:{history:"Updated"}}},{},player).ok,true);
  // A full sheet submit with unchanged numeric values must not block other edits.
  assert.equal(validateActorUpgradeWrite(a,{"system.currency.geo":500,"system.currency.paleOre":3},{},player).ok,true);
}));
test("MP-03: player cannot change either currency field through dotted or nested payload",()=>asActiveGM(()=>{
  const a=actor();
  for(const payload of [
    {"system.currency.geo":510},
    {"system.currency.paleOre":99},
    {system:{currency:{geo:510}}},
    {"system.currency":{geo:510}},
    {"system.currency.geo":"510"}
  ])assert.equal(validateActorUpgradeWrite(a,payload,{},player).reason,"gm-required");
}));
test("MP-03: GM edits valid integer wallet, malformed wallet rejected",()=>asActiveGM(()=>{
  const a=actor();
  assert.equal(validateActorUpgradeWrite(a,{system:{currency:{geo:501,paleOre:2}}},{},gm).ok,true);
  for(const invalid of [-1,1.5,NaN,"",null,"5.2"]){
    assert.equal(validateActorUpgradeWrite(a,{"system.currency.geo":invalid},{},gm).reason,"invalid-currency");
  }
}));
test("MP-03: pending ledger stops manual spending even by GM",()=>asActiveGM(()=>{
  const a=actor();
  a.flags["hk-rpg"].weaponUpgradePending={id:"abc"};
  assert.equal(validateActorUpgradeWrite(a,{"system.currency.geo":499},{},gm).reason,"pending-transaction");
  assert.equal(validateActorUpgradeWrite(a,{"system.currency.geo":499},{hkRpgWeaponUpgrade:true},gm).ok,true);
  assert.equal(validateActorUpgradeWrite(a,{"system.currency.geo":499},{hkRpgWeaponUpgrade:true},player).reason,"gm-required");
}));
test("MP-03: transaction journal can only be updated by active GM purchase/recovery flow",()=>asActiveGM(()=>{
  const a=actor();
  for(const payload of [
    {"flags.hk-rpg.weaponUpgradePending":null},
    {flags:{"hk-rpg":{weaponUpgradeHistory:[{id:"fake"}]}}},
    {"flags.hk-rpg.weaponUpgradePending.id":"fake"}
  ]){
    assert.equal(validateActorUpgradeWrite(a,payload,{},gm).reason,"ledger-only-through-purchase");
    assert.equal(validateActorUpgradeWrite(a,payload,{hkRpgWeaponUpgrade:true},player).reason,"gm-required");
    assert.equal(validateActorUpgradeWrite(a,payload,{hkRpgWeaponUpgrade:true},gm).ok,true);
  }
  globalThis.game.users.activeGM={id:"different",isGM:true};
  assert.equal(validateActorUpgradeWrite(a,{"system.currency.geo":10},{},gm).reason,"gm-required");
}));
test("MP-03: player cannot set upgraded stage through Item.update; GM can correct manually",()=>asActiveGM(()=>{
  const a=actor(),w=weapon(a);
  for(const payload of [
    {"system.upgradeStage":"weapon-pure"},
    {system:{upgradeStage:"weapon-coiled"}}
  ]){
    assert.equal(validateWeaponUpgradeWrite(w,payload,{},player).reason,"gm-required");
    assert.equal(validateWeaponUpgradeWrite(w,payload,{},gm).ok,true);
  }
  assert.equal(validateWeaponUpgradeWrite(w,{"system.upgradeStage":"weapon-sharpened"},{},player).ok,true);
  assert.equal(validateWeaponUpgradeWrite(w,{"system.attack.damageBase":4},{},player).ok,true);
}));
test("MP-03: GM cannot override stage while purchase recovery is pending",()=>asActiveGM(()=>{
  const a=actor(),w=weapon(a);
  a.flags["hk-rpg"].weaponUpgradePending={id:"TX1",weaponId:w.id,weaponUuid:w.uuid,nextStage:"weapon-grooved"};
  assert.equal(validateWeaponUpgradeWrite(w,{"system.upgradeStage":"weapon-grooved"},{},gm).reason,"pending-transaction");
  assert.equal(validateWeaponUpgradeWrite(w,{"system.upgradeStage":"weapon-coiled"},{hkRpgWeaponUpgrade:true},gm).reason,"pending-transaction");
  assert.equal(validateWeaponUpgradeWrite(w,{"system.upgradeStage":"weapon-grooved"},{hkRpgWeaponUpgrade:true},gm).ok,true);
  assert.equal(validateWeaponUpgradeWrite(w,{"system.upgradeStage":"weapon-grooved"},{hkRpgWeaponUpgrade:true},player).reason,"gm-required");
}));
test("MP-03: lifecycle guards and client read-only affordances are wired",()=>{
  const text=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
  const actorModel=text("module/documents/actor.js"),itemModel=text("module/documents/item.js");
  const actorForm=text("templates/actor-bug-sheet.hbs");
  const itemForm=text("templates/item-weapon-sheet.hbs");
  const logic=text("module/mechanics/weapon-upgrade-purchase.js");
  assert.match(actorModel,/async _preUpdate\(changes,options,user\)/);
  assert.match(actorModel,/validateActorUpgradeWrite\(this,changes,options,user\)/);
  assert.match(itemModel,/validateWeaponUpgradeWrite\(this,changes,options,user\)/);
  assert.match(actorForm,/unless isActiveGM/);
  assert.match(itemForm,/<select name="system\.upgradeStage" \{\{#unless isActiveGM\}\}disabled/);
  assert.match(logic,/weapon\.update\(\{"system\.upgradeStage":nextStage\},\{hkRpgWeaponUpgrade:true\}\)/);
  assert.equal(JSON.parse(text("template.json")).Actor.bug.currency.geo,0);
});
