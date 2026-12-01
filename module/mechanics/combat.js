/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8: p.5 (rerolls), ch.9 (weapon quality), p.96 (armor), p.119 (damage).
import {damageAfterAbsorption} from "./effects.js";
import {modifiedArmorStats} from "./equipment-modifications.js";
import {normalizeDamageCategory,matchesDamageTag} from "./damage-tags.js";
const int=(v)=>Number.isFinite(Number(v))?Math.max(0,Math.floor(Number(v))):0;
export function attackDice({stat=0,skill=0,quality=0,invested=0,modifier=0,rangePenalty=0}={}){
  return Math.max(0,Math.floor(int(stat)+int(skill)+int(quality)+int(invested)+(Number(modifier)||0)-int(rangePenalty)));
}
export function attackDamage(base,successes,invested,capBonus=0){
  base=int(base);successes=int(successes);
  const cap=Math.max(base,int(invested))+int(capBonus),extra=successes?Math.min(successes-1,cap):0;
  return {hit:successes>0,base,extra,cap,amount:successes?base+extra:0};
}
/* RUS v1.8 p.93: Cruel grants +1 damage if the defender voluntarily
 * invests extra Stamina to defend. The bonus cannot revive a fully parried
 * attack, and the base attack payload remains unchanged for other targets. */
export function resolvedParryDamage({baseDamage=0,attackSuccesses=0,parrySuccesses=0,
  attackerInvestment=0,capBonus=0,cruel=false,defenderExtraStamina=0}={}){
  const remaining=Math.max(0,int(attackSuccesses)-int(parrySuccesses));
  const result=attackDamage(baseDamage,remaining,attackerInvestment,capBonus);
  const cruelBonus=cruel===true&&remaining>0&&int(defenderExtraStamina)>0?1:0;
  return {...result,remaining,cruelBonus,amount:result.amount+cruelBonus};
}
export function defenseProfile({damageType="physical",damageSubtype="",armor=null,shell=0,shellHalf=0,modifier=0,ignoreDR=0,ignoreArmorAbsorb=false,softBody=false,soakPenalty=0,resistanceDice=0}={}){
  const valid=armor?.equipped===true&&int(armor.defense?.durability?.value)>0;
  const d=valid?armor.defense:{};
  const effective=valid?modifiedArmorStats(armor):null;
  const physical=normalizeDamageCategory(damageType)==="physical";
  const drAllowed=physical||(Array.isArray(d.drTypes)&&d.drTypes.some(tag=>
    matchesDamageTag(tag,{category:damageType,subtype:damageSubtype})));
  const dr=drAllowed?Math.max(0,int(effective?.dr)-int(ignoreDR)):0;
  const armorDice=physical&&!ignoreArmorAbsorb?int(effective?.absorbBonus):0;
  const armorRerolls=physical&&!ignoreArmorAbsorb?int(effective?.absorbRerolls):0;
  const ordinaryDice=physical?Math.max(0,(softBody?0:int(shell))+armorDice+(Number(modifier)||0)-int(soakPenalty)):0;
  // Source-based resistance works even where ordinary Shell cannot soak.
  // Never grant Shell half-stat rerolls to a magical/natural resistance roll.
  const dice=ordinaryDice+int(resistanceDice);
  const rerolls=physical?(softBody?0:int(shellHalf))+armorRerolls:0;
  return {dr,dice,rerolls,armorDice,armorRerolls};
}
export function resolveDamage({amount=0,dr=0,successes=0,absorption=0}={}){
  const raw=int(amount),afterDR=raw?Math.max(1,raw-int(dr)):0;
  const afterShell=Math.max(0,afterDR-int(successes));
  const finalDamage=damageAfterAbsorption(afterShell,int(absorption));
  return {raw,afterDR,afterShell,finalDamage,absorbed:afterShell-finalDamage};
}
// Automatic policy: prefer failed dice, each original die at most once.
export function rerollIndices(values,count,successAt=5){
  return values.map((value,index)=>({value,index})).filter(x=>x.value<int(successAt)).sort((a,b)=>a.value-b.value||a.index-b.index).slice(0,int(count)).map(x=>x.index);
}
