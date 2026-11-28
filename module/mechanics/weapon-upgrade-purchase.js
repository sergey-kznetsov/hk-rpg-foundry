/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
/* MP-04: explicitly confirmed, GM-only weapon upgrade purchase for owned Items.
 * Two Foundry documents cannot be updated atomically. A durable actor-side
 * pending record is saved together with the debit, allowing safe recovery. */
import {previewWeaponUpgrade,WEAPON_UPGRADES} from "./weapon-modifications.js";
const NS="hk-rpg";
const busy=new Set();
const positiveInt=value=>Number.isSafeInteger(value)&&value>=0;
const wallet=actor=>actor?.system?.currency??{};
const pending=actor=>actor?.getFlag?.(NS,"weaponUpgradePending")??null;
const history=actor=>actor?.getFlag?.(NS,"weaponUpgradeHistory")??[];
const same=(a,b)=>a?.geo===b?.geo&&a?.paleOre===b?.paleOre;
const currentStage=weapon=>weapon?.system?.upgradeStage??"";
/* Foundry v13 calls _preUpdate on the requesting client. These guards
 * protect normal sheet/API workflows, not a tamper-proof server ledger.
 * Never identify the editing user from the Actor's owner flag alone. */
function flattenedChanges(changes,prefix="",out={}){
  if(!changes||typeof changes!=="object"||Array.isArray(changes))return out;
  for(const [key,value] of Object.entries(changes)){
    const path=prefix?prefix+"."+key:key;
    if(value&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).length)
      flattenedChanges(value,path,out);
    else out[path]=value;
  }
  return out;
}
function activeGM(user){
  const current=globalThis.game?.users?.activeGM;
  return Boolean(user?.isGM&&(!current||current.id===user.id));
}
function changedNumber(value,current){
  return value===""||value===null||Number(value)!==current;
}
export function validateActorUpgradeWrite(actor,changes,options={},user){
  const flat=flattenedChanges(changes);
  const walletKeys=Object.keys(flat).filter(key=>key==="system.currency"||key.startsWith("system.currency."));
  const editedWallet=walletKeys.some(key=>{
    if(key==="system.currency")return true;
    if(key==="system.currency.geo")return changedNumber(flat[key],actor?.system?.currency?.geo);
    if(key==="system.currency.paleOre")return changedNumber(flat[key],actor?.system?.currency?.paleOre);
    return true;
  });
  const editedLedger=Object.keys(flat).some(key=>
    key==="flags.hk-rpg.weaponUpgradePending"||
    key.startsWith("flags.hk-rpg.weaponUpgradePending.")||
    key==="flags.hk-rpg.weaponUpgradeHistory"||
    key.startsWith("flags.hk-rpg.weaponUpgradeHistory."));
  if(!editedWallet&&!editedLedger)return {ok:true};
  if(!activeGM(user))return {ok:false,reason:"gm-required"};
  for(const key of ["system.currency.geo","system.currency.paleOre"]){
    if(!Object.hasOwn(flat,key))continue;
    const value=flat[key];
    if(value===null||value===undefined||value===""||!Number.isSafeInteger(Number(value))||Number(value)<0)
      return {ok:false,reason:"invalid-currency"};
  }
  if(editedWallet&&pending(actor)&&options?.hkRpgWeaponUpgrade!==true)
    return {ok:false,reason:"pending-transaction"};
  if(editedLedger&&options?.hkRpgWeaponUpgrade!==true)
    return {ok:false,reason:"ledger-only-through-purchase"};
  return {ok:true};
}
export function validateWeaponUpgradeWrite(weapon,changes,options={},user){
  const flat=flattenedChanges(changes);
  const newStage=flat["system.upgradeStage"];
  if(!Object.hasOwn(flat,"system.upgradeStage"))return {ok:true};
  if(newStage===(weapon?.system?.upgradeStage??""))return {ok:true};
  if(!activeGM(user))return {ok:false,reason:"gm-required"};
  const pendingRecord=pending(weapon?.parent);
  if(pendingRecord&&(options?.hkRpgWeaponUpgrade!==true||
    pendingRecord.weaponId!==weapon?.id||pendingRecord.weaponUuid!==weapon?.uuid||
    pendingRecord.nextStage!==newStage))
    return {ok:false,reason:"pending-transaction"};
  return {ok:true};
}
export function weaponUpgradePermission(actor,weapon=null){
  const u=globalThis.game?.user,gm=globalThis.game?.users?.activeGM;
  if(!u?.isGM||(gm&&gm.id!==u.id)||!actor?.isOwner)return false;
  return !weapon||(weapon.type==="weapon"&&weapon.parent===actor&&!!weapon.id);
}
export function weaponUpgradeBalance(actor){
  const value=wallet(actor);
  return positiveInt(value.geo)&&positiveInt(value.paleOre)
    ?{valid:true,geo:value.geo,paleOre:value.paleOre}
    :{valid:false,reason:"uninitialized-currency"};
}
export function previewOwnedWeaponUpgrade(actor,weapon,nextStage){
  if(!weaponUpgradePermission(actor,weapon))return {ok:false,reason:"not-authorized"};
  if(pending(actor))return {ok:false,reason:"pending-transaction"};
  const balance=weaponUpgradeBalance(actor);
  if(!balance.valid)return {ok:false,reason:balance.reason};
  const result=previewWeaponUpgrade(weapon.system,nextStage,balance);
  if(!result.ok)return result;
  if(!positiveInt(result.cost.geo)||!positiveInt(result.cost.paleOre))
    return {ok:false,reason:"fractional-cost-requires-gm-decision"};
  return result;
}
function makeRecord(actor,weapon,preview,id){
  return {
    id,weaponId:weapon.id,weaponUuid:weapon.uuid,
    previousStage:currentStage(weapon),nextStage:preview.nextStage,
    cost:{geo:preview.cost.geo,paleOre:preview.cost.paleOre},
    before:{geo:wallet(actor).geo,paleOre:wallet(actor).paleOre},
    after:{geo:preview.remaining.geo,paleOre:preview.remaining.paleOre},
    smithConfirmed:true,
    createdAt:new Date().toISOString()
  };
}
function validPending(record){
  if(!record||typeof record.id!=="string"||!/^[A-Za-z0-9_-]+$/.test(record.id)||
    typeof record.weaponId!=="string"||typeof record.weaponUuid!=="string"||
    !positiveInt(record.before?.geo)||!positiveInt(record.before?.paleOre)||
    !positiveInt(record.after?.geo)||!positiveInt(record.after?.paleOre)||
    !positiveInt(record.cost?.geo)||!positiveInt(record.cost?.paleOre)||
    record.before.geo-record.after.geo!==record.cost.geo||
    record.before.paleOre-record.after.paleOre!==record.cost.paleOre)
    return false;
  const tier=WEAPON_UPGRADES.find(x=>x.id===record.nextStage);
  return Boolean(tier&&(tier.prerequisite??"")===(record.previousStage??""));
}
async function finalize(actor,weapon,record){
  if(!validPending(record)||pending(actor)?.id!==record.id||
    !same(wallet(actor),record.after)||!weapon||weapon.parent!==actor||
    weapon.id!==record.weaponId||weapon.uuid!==record.weaponUuid||
    currentStage(weapon)!==record.nextStage)
    return {ok:false,reason:"pending-or-balance-changed"};
  const old=history(actor);
  if(!Array.isArray(old))return {ok:false,reason:"history-invalid"};
  const entry={id:record.id,weaponId:record.weaponId,weaponUuid:record.weaponUuid,
    from:record.previousStage,to:record.nextStage,cost:record.cost,
    smithConfirmed:record.smithConfirmed===true,at:record.createdAt};
  const updated=old.some(x=>x?.id===record.id)?old:[...old,entry];
  await actor.update({
    "flags.hk-rpg.weaponUpgradeHistory":updated,
    "flags.hk-rpg.weaponUpgradePending":null
  },{hkRpgWeaponUpgrade:true});
  return {ok:true,reason:"finalized",entry};
}
async function recoverLocked(actor,weapon){
  const record=pending(actor);
  if(!record)return {ok:true,reason:"nothing-to-recover"};
  if(!validPending(record)||!weapon||record.weaponId!==weapon.id||record.weaponUuid!==weapon.uuid||
    weapon.parent!==actor||!same(wallet(actor),record.after))
    return {ok:false,reason:"manual-reconciliation-required"};
  if(currentStage(weapon)===record.nextStage){
    try{return await finalize(actor,weapon,record);}
    catch{return {ok:false,reason:"finalization-failed"};}
  }
  if(currentStage(weapon)!==record.previousStage)
    return {ok:false,reason:"manual-reconciliation-required"};
  try{
    await actor.update({
      "system.currency.geo":record.before.geo,
      "system.currency.paleOre":record.before.paleOre,
      "flags.hk-rpg.weaponUpgradePending":null
    },{hkRpgWeaponUpgrade:true});
    return {ok:true,reason:"refunded"};
  }catch{return {ok:false,reason:"refund-failed"};}
}
export async function recoverWeaponUpgrade(actor,weapon){
  if(!weaponUpgradePermission(actor,weapon))return {ok:false,reason:"not-authorized"};
  const key=actor.uuid;
  if(busy.has(key))return {ok:false,reason:"operation-in-progress"};
  busy.add(key);
  try{return await recoverLocked(actor,weapon);}
  finally{busy.delete(key);}
}
/* The book (RUS v1.8 p.93) explicitly requires a master weaponsmith.
 * This option is an acknowledgment of the in-world prerequisite, not a way
 * to deduct an inventory item or a substitute for the GM's adjudication. */
export async function purchaseWeaponUpgrade(actor,weapon,nextStage,{smithConfirmed=false}={}){
  if(!weaponUpgradePermission(actor,weapon))return {ok:false,reason:"not-authorized"};
  const key=actor.uuid;
  if(busy.has(key))return {ok:false,reason:"operation-in-progress"};
  busy.add(key);
  try{
    const preview=previewOwnedWeaponUpgrade(actor,weapon,nextStage);
    if(!preview.ok)return preview;
    if(smithConfirmed!==true)return {ok:false,reason:"weaponsmith-not-confirmed"};
    const id=globalThis.foundry?.utils?.randomID?.();
    if(!id)return {ok:false,reason:"no-transaction-id"};
    const record=makeRecord(actor,weapon,preview,id);
    try{
      await actor.update({
        "system.currency.geo":record.after.geo,
        "system.currency.paleOre":record.after.paleOre,
        "flags.hk-rpg.weaponUpgradePending":record
      },{hkRpgWeaponUpgrade:true});
    }catch{
      // The server might have committed the update before the client failed.
      // Never assume a refund is safe unless the pending record proves it.
      if(pending(actor)?.id===id){
        const recovered=await recoverLocked(actor,weapon);
        return {ok:false,reason:"debit-failed",recovery:recovered.reason};
      }
      return {ok:false,reason:"debit-failed"};
    }
    // A second GM browser can overwrite a pending record while the first
    // update is in flight. Do not mutate the weapon unless our debit still
    // owns the ledger and the weapon has not changed independently.
    if(pending(actor)?.id!==record.id||!same(wallet(actor),record.after))
      return {ok:false,reason:"pending-owner-or-balance-changed"};
    if(currentStage(weapon)!==record.previousStage)
      return {ok:false,reason:"weapon-stage-changed-during-purchase"};
    try{await weapon.update({"system.upgradeStage":nextStage},{hkRpgWeaponUpgrade:true});}
    catch{
      const recovered=await recoverLocked(actor,weapon);
      if(recovered.ok&&recovered.reason==="finalized")return {ok:true,reason:"recovered-finalized"};
      return {ok:false,reason:"weapon-update-failed",recovery:recovered.reason};
    }
    try{return await finalize(actor,weapon,record);}
    catch{return {ok:false,reason:"pending-finalization"};}
  }finally{busy.delete(key);}
}
