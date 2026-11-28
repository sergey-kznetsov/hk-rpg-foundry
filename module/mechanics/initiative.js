/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 pp.87-88,116. Pure functions; no Foundry state.
const nat=v=>Number.isFinite(Number(v))?Math.max(0,Math.floor(Number(v))):0;
export function weaponInitiativeBonus(items){
 return Math.max(0,...Array.from(items??[]).filter(i=>i.type==="weapon"&&i.system?.equipped===true).map(i=>nat(i.system.attack?.initiativeBonus)));
}
export function lowerInitiativeRerolls(attack,own,target){
 return Number.isFinite(own)&&Number.isFinite(target)&&own>target?nat(attack?.lowerInitiativeRerolls):0;
}
export function weaponMode(attack,mode="melee"){
 if(mode==="ranged"&&nat(attack.rangedRange)>0)return {stat:"grace",kind:"ranged",range:nat(attack.rangedRange)};
 if(mode!=="melee")return null;
 return {stat:attack.stat??"pow",kind:attack.kind??"melee",range:nat(attack.range)};
}
export function initiativeTotal(values,bonus=0){return values.reduce((a,b)=>a+nat(b),0)+nat(bonus);}
export function lowestDieIndex(values){return values.length?values.reduce((best,v,i)=>v<values[best]?i:best,0):-1;}
