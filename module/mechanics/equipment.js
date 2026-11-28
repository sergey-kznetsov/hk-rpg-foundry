/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 pp.94–97,118. No Foundry globals.
import {modifiedArmorStats,modifiedShieldStats} from "./equipment-modifications.js";
import {effectiveWeaponStats} from "./weapon-modifications.js";
const num=(v,d=0)=>Number.isFinite(Number(v))?Number(v):d;
const nat=v=>Math.max(0,Math.floor(num(v)));
export function carriedItemWeight(item,size="medium"){
  const s=item?.system??{};
  if(!["weapon","shield","armor","focus","consumable","gear"].includes(item?.type))return 0;
  if(["light","л","легкий","лёгкий"].includes(String(s.weight).trim().toLowerCase())&&!["armor","shield","weapon"].includes(item.type))return 0;
  const quantity=["consumable","gear"].includes(item.type)?Math.max(0,num(s.quantity,1)):1;
  let weight=item.type==="armor"?modifiedArmorStats(s).weight:item.type==="shield"?modifiedShieldStats(s).weight:item.type==="weapon"?effectiveWeaponStats(s).weight:Math.max(0,num(s.weight));
  // The documented large shield has weight 3 instead of 2. Carry the size
  // difference through future weight modifications rather than resetting them.
  if(item.type==="shield"&&s.defense?.wallMode===true&&size==="large"&&num(s.defense.largeWeight)>0)
    weight=Math.max(0,weight+num(s.defense.largeWeight)-2);
  return weight*quantity;
}
export function shieldUsable(shield){
  return shield?.equipped===true&&(!shield.defense?.wallMode||nat(shield.defense?.durability?.value)>0);
}
export function shieldParryProfile({shield,pow=0,powHalf=0,grace=0,graceHalf=0,powDice=pow,invested=0,ranged=false,spell=false,armorTax=0,encumbranceTax=0,modifier=0}={}){
  if(!shieldUsable(shield))return {allowed:false,reason:"shield-unavailable"};
  const stats=modifiedShieldStats(shield);
  if(spell&&!stats.magicParry)return {allowed:false,reason:"spell-parry-needs-reflective-shield"};
  const d=shield.defense??{},bonus=num(grace)+num(graceHalf)/2>=num(pow)+num(powHalf)/2?nat(d.parryGraceAtLeastPowBonus):0;
  const rangePenalty=ranged&&!d.ignoreRangedParryPenalty?1:0;
  const tax=1+nat(armorTax)+nat(encumbranceTax),investment=nat(invested);
  return {allowed:true,dice:Math.max(0,Math.floor(nat(powDice)+stats.quality+bonus+investment-rangePenalty+num(modifier))),rerolls:nat(powHalf)+(spell?stats.magicParryRerolls:0),tax,investment,cost:tax+investment,bonus,rangePenalty};
}
export function shieldDurabilityMax(shield){
  const base=nat(shield?.defense?.durabilityBase);
  return base>0?Math.max(0,base+Math.floor(modifiedShieldStats(shield).quality)):nat(shield?.defense?.durability?.max);
}
export function remainingAttackSuccesses(attack,defense){
  return Math.max(0,nat(attack)-nat(defense));
}
