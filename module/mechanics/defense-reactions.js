/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// MP-07: RUS v1.8 printed pp. 118–119. Pure reaction previews.
// No document writes, forced token movement, dice rolls or target adoption.
import {checkStatDice,effectiveStat,effectiveStatHalf,selectEquippedArmor,sumActiveConditionModifier} from "./effects.js";
import {shieldUsable,shieldParryProfile} from "./equipment.js";
import {effectiveWeaponStats} from "./weapon-modifications.js";
import {activeEntanglement} from "./entanglement.js";
import {staminaAvailability} from "./glory-stamina.js";
import {canActIndependently} from "./damage-pools.js";
import {artWaitingPenalty} from "./art-augment-state.js";
import {defenseArtPlan,reactionArtSpec} from "./art-reactions.js";
const nat=v=>Number.isSafeInteger(v)&&v>=0?v:0;
const num=v=>typeof v==="number"&&Number.isFinite(v)?v:0;
export function defenseReactionPreview(actor={},attack={},request={}){
 const s=actor?.system??{},items=Array.from(actor?.items??[]),owned=actor?.isOwner!==false;
 const stamina=staminaAvailability(actor),invest=nat(request.invested);
 const armor=selectEquippedArmor(items),armortax=nat(armor?.system?.defense?.reactionStamTax);
 const loadtax=nat(s.derived?.staminaSurcharge),baseCost=1+armortax+loadtax;
 const status=s.combat?.statuses??{};
 const immobilized=Boolean(status.grappled||status.immobilized||activeEntanglement(actor));
 const method=request.method??"none",sourceSuccesses=nat(attack.successes);
 const base={method,sourceSuccesses,attackMessageId:request.attackMessageId??null,
  rollsPerformed:0,writeOperations:0,cost:0,dice:0,rerolls:0,
  invested:0,reason:null,allowed:false,description:"",
  gmMustConfirm:true};
 if(method==="none")return {...base,allowed:owned,description:"Не защищаться. Мастер применяет оставшийся урон, ПУ и Впитывание."};
 if(!owned)return {...base,reason:"not-owned"};
 if(!canActIndependently(actor))return {...base,reason:"actor-cannot-defend"};
 if(!Number.isSafeInteger(request.invested)||request.invested<0)return {...base,reason:"invalid-investment"};
 const artMethod=["baldur","aspid-weapon","aspid-shield"].includes(method);
 const art=artMethod?defenseArtPlan(actor,attack,request,{armorTax:armortax,loadTax:loadtax}):null;
 if(artMethod&&!art.allowed)return {...base,reason:art.reason};
 const cost=art?.cost??baseCost+invest;
 const glory=request.glorySpend??0;
 if(!Number.isSafeInteger(glory)||glory<0||glory>stamina.glory||glory>cost)
  return {...base,reason:"invalid-glory-stamina"};
 const current=request.allowGlory===true?stamina.total:nat(stamina.normal)+glory;
 if(current<cost)return {...base,reason:"insufficient-stamina",cost};
 const conditions=sumActiveConditionModifier(items,"defenseDiceDelta");
 // checkStatDice() already incorporates encumbrance for Grace/Power.
 const penalty=conditions-(status.grappled?1:0)+artWaitingPenalty(actor);
 if(artMethod){
  const common={...base,allowed:true,cost,invested:invest,artItemId:request.artItemId,artScope:art.scope,art};
  if(method==="baldur")return {...common,soakBonus:art.soakBonus,
   description:"Хватка Бальдра: принять удар, +"+art.soakBonus+" кубиков Впитывания. Расход при разрешении урона."};
  if(method==="aspid-weapon")return {...common,weaponId:request.weaponId,
   dice:Math.max(0,Math.floor(checkStatDice(actor,"pow")+penalty+art.parryBonus)),
   rerolls:nat(effectiveStatHalf(actor,"pow")),description:"Аспид: парирование без штрафа дистанционной атаки; перенаправление при успехе."};
  const shield=items.find(i=>i.id===request.shieldId);
  const profile=shieldParryProfile({shield:shield.system,pow:effectiveStat(actor,"pow"),powHalf:effectiveStatHalf(actor,"pow"),
   grace:effectiveStat(actor,"grace"),graceHalf:effectiveStatHalf(actor,"grace"),powDice:checkStatDice(actor,"pow"),
   invested:0,ranged:false,modifier:penalty+art.parryBonus});
  return profile.allowed?{...common,shieldId:shield.id,dice:profile.dice,rerolls:profile.rerolls,description:"Аспид: парирование щитом и перенаправление."}:{...base,reason:"shield-unavailable"};
 }
 if(method==="dodge"){
  if(immobilized)return {...base,reason:"immobilized",description:"Обездвиженный жук не может уклоняться."};
  const weight=num(attack.attackWeaponWeight);
  if(invest>0&&(!Number.isFinite(attack.attackWeaponWeight)||weight<0))
   return {...base,reason:"attacker-weight-unknown"};
  const dice=Math.max(0,Math.floor(checkStatDice(actor,"grace")+invest*Math.floor(weight)+penalty));
  return {...base,allowed:true,invested:invest,cost:baseCost+invest,dice,
   rerolls:nat(effectiveStatHalf(actor,"grace")),
   description:"Уклонение (Грация): каждый успех снимает успех атаки. Перемещение на 1 клетку даёт Дисбаланс; для площадной атаки перемещение обязательно и выполняется вручную."};
 }
 if(method==="weapon"){
  if(attack.area===true||attack.parryable!==true)return {...base,reason:"unparryable"};
  const weapon=items.find(i=>i.id===request.weaponId&&i.type==="weapon"&&i.system?.equipped===true);
  if(!weapon)return {...base,reason:"weapon-unavailable"};
  const effective=effectiveWeaponStats(weapon.system??{});
  if(!effective.valid||!Number.isSafeInteger(effective.quality)||invest>effective.quality)
   return {...base,reason:"weapon-parry-investment-exceeds-quality"};
  const rangedPenalty=attack.ranged===true?1:0;
  // Printed p.118: only shield parry adds Quality dice. For a WEAPON,
  // Quality caps invested Stamina, but is not itself a dice bonus.
  const dice=Math.max(0,Math.floor(checkStatDice(actor,"pow")+2*invest+
   penalty-rangedPenalty));
  return {...base,allowed:true,invested:invest,cost:baseCost+invest,dice,
   rerolls:nat(effectiveStatHalf(actor,"pow")),weaponId:weapon.id,
   description:"Парирование оружием: Мощь. Каждая дополнительно вложенная Выносливость даёт 2 кубика, максимум вложений равен Качеству. Дистанционные атаки: −1 кубик."};
 }
 if(method==="shield"){
  if(attack.area===true||attack.parryable!==true)return {...base,reason:"unparryable",description:"Площадные атаки и некоторые заклинания нельзя парировать обычным щитом."};
  const shield=items.find(i=>i.id===request.shieldId&&i.type==="shield"&&shieldUsable(i.system));
  if(!shield)return {...base,reason:"shield-unavailable"};
  const profile=shieldParryProfile({
    shield:shield.system,pow:effectiveStat(actor,"pow"),powHalf:effectiveStatHalf(actor,"pow"),
    grace:effectiveStat(actor,"grace"),graceHalf:effectiveStatHalf(actor,"grace"),
    powDice:checkStatDice(actor,"pow"),invested:invest,ranged:attack.ranged===true,
    armorTax:armortax,encumbranceTax:loadtax,modifier:penalty
  });
  if(!profile.allowed||profile.cost>current)return {...base,reason:"shield-unavailable"};
  return {...base,allowed:true,invested:invest,cost:profile.cost,dice:profile.dice,
   rerolls:profile.rerolls,shieldId:shield.id,
   description:"Парирование щитом (Мощь + Качество). Каждый успех снимает успех атаки. Особые условия и движение разрешает Мастер."};
 }
 return {...base,reason:"unknown-method"};
}
export function availableDefenseMethods(actor={},attack={},{allowGlory=false}={}){
 const options=[{value:"none",label:"Не защищаться"}];
 const dodge=defenseReactionPreview(actor,attack,{method:"dodge",invested:0,allowGlory});
 if(dodge.allowed)options.push({value:"dodge",label:"Уклонение — Грация",cost:dodge.cost,dice:dodge.dice});
 for(const weapon of Array.from(actor?.items??[]).filter(i=>i.type==="weapon"&&i.system?.equipped===true)){
  const p=defenseReactionPreview(actor,attack,{method:"weapon",weaponId:weapon.id,invested:0,allowGlory});
  if(p.allowed)options.push({value:"weapon",weaponId:weapon.id,label:"Парировать оружием: "+weapon.name,cost:p.cost,dice:p.dice});
 }
 for(const shield of Array.from(actor?.items??[]).filter(i=>i.type==="shield"&&shieldUsable(i.system))){
  const p=defenseReactionPreview(actor,attack,{method:"shield",shieldId:shield.id,invested:0,allowGlory});
  if(p.allowed)options.push({value:"shield",shieldId:shield.id,label:"Парировать: "+shield.name,cost:p.cost,dice:p.dice});
 }
 for(const item of Array.from(actor?.items??[])){
  const spec=reactionArtSpec(item);
  if(!spec?.integrated)continue;
  const add=(method,equipment=null)=>{
   const request={method,artItemId:item.id,invested:0,allowGlory,
    ...(equipment?.type==="weapon"?{weaponId:equipment.id}:equipment?.type==="shield"?{shieldId:equipment.id}:{})};
   const p=defenseReactionPreview(actor,attack,request);
   if(p.allowed)options.push({value:method,artItemId:item.id,
    ...(p.weaponId?{weaponId:p.weaponId}:p.shieldId?{shieldId:p.shieldId}:{}),
    label:spec.name+(equipment?" — "+equipment.name:""),cost:p.cost,dice:p.dice,soakBonus:p.soakBonus});
  };
  if(spec.trigger==="incoming-soak")add("baldur");
  else for(const e of Array.from(actor.items??[]))if(["weapon","shield"].includes(e.type))add("aspid-"+e.type,e);
 }
 return options;
}
// GM validates *recorded* d6 outcomes rather than trusting a user supplied
// successes number. Supports one documented reroll per half stat and shield
// rerolls, each on a distinct failed original die.
export function verifyDefenseRolls(rolls=[],response={},maxRerolls=0){
 const original=rolls?.[0]?.terms?.find?.(t=>Array.isArray(t?.results))?.results?.map(r=>r.result);
 if(!Array.isArray(original)||!original.every(n=>Number.isSafeInteger(n)&&n>=1&&n<=6))return null;
 const order=response.rerollIndices;
 if(!Array.isArray(order)||order.length!==rolls.length-1||order.length>maxRerolls||
    new Set(order).size!==order.length)return null;
 const values=[...original];
 for(let i=0;i<order.length;i++){
  const index=order[i],newDie=rolls[i+1]?.terms?.find?.(t=>Array.isArray(t?.results))?.results?.map(r=>r.result);
  if(!Number.isSafeInteger(index)||index<0||index>=values.length||
   original[index]>=5||newDie?.length!==1||
   !Number.isSafeInteger(newDie[0])||newDie[0]<1||newDie[0]>6)return null;
  values[index]=Math.max(values[index],newDie[0]);
 }
 return values.filter(n=>n>=5).length;
}
