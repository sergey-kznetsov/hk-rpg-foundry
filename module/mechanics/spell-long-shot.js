/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 pp. 35, 57-59, 67. GM-assisted preview, NOT spellcasting.
// Seeded Bloom "Заряд" (Close range) has 2 targets and a special opposed
// Shell-vs-Insight check, which is NOT a generic attack roll.
// Never spend Soul or apply target effects from this preview.
import {slingLongShotPath,previewSlingLongShot} from "./sling-long-shot.js";
import {isBookBloomPath,isBookBloomSecret} from "./mystic-secret-awards.js";
export const BLOOM_CHARGE_ID = "spell-0003";

const validDistance=x=>typeof x==="number"&&Number.isFinite(x)&&x>=0;
const validStat=x=>typeof x==="number"&&Number.isFinite(x)&&x>=0;
const embedded=(actor,item)=>Array.from(actor?.items??[]).some(i=>i===item);
export function isSourceBloomCharge(actor,spell){
 return actor?.system?.kind==="character"&&embedded(actor,spell)&&
  spell?.name==="Заряд"&&spell.system?.manualResolution===true&&isBookBloomSecret(spell)&&
  Array.from(actor.items).some(path=>isBookBloomPath(path));
}
// Book "Близко" = ceil(Insight/2), based on the effective main stat,
// including its legitimate 0.5 advancement but excluding spell modifiers.
export function bloomChargeCloseRange(actor){
 const stat=actor?.system?.effective?.stats?.insight;
 if(!stat||!Number.isSafeInteger(stat.value)||stat.value<0||
  ![0,1].includes(stat.half))return null;
 const r=Math.ceil((stat.value+stat.half/2)/2);
 return Number.isSafeInteger(r)&&r>=1?r:null;
}
// target rows are measured from one caster token: {id,name,distance}.
// 1 selected target means the spell's two effects may choose the same target;
// 2 targets still require the GM to decide who is first and who is second.
export function previewBloomChargeLongShot(actor,spell,targets=[]){
 const base={allowed:false,reason:null,spellName:spell?.name??"",
  baseRange:null,extendedRange:null,targets:[],maxPenalty:null,
  soulCost:2,prepared:false,ritualRounds:null,manualOnly:true};
 if(!isSourceBloomCharge(actor,spell))return {...base,reason:"not-owned-source-bloom-charge"};
 if(!slingLongShotPath(actor))return {...base,reason:"source-sling-path-required"};
 const range=bloomChargeCloseRange(actor);
 if(range===null)return {...base,reason:"effective-insight-unavailable"};
 const expected={...base,baseRange:range,extendedRange:2*range,
  prepared:spell.system?.prepared===true,
  ritualRounds:spell.system?.prepared===true?0:20};
 const soul=actor?.system?.pools?.soul?.value;
 if(!Number.isFinite(soul)||soul<2)return {...expected,reason:"insufficient-soul"};
 if(!Array.isArray(targets)||targets.length<1||targets.length>2)
  return {...expected,reason:"select-one-or-two-targets"};
 const seen=new Set(),rows=[];
 for(const t of targets){
  if(!t||typeof t.id!=="string"||!t.id.trim()||seen.has(t.id)||
   typeof t.name!=="string"||!t.name.trim()||!validDistance(t.distance))
   return {...expected,reason:"invalid-target-or-distance"};
  seen.add(t.id);
  const check=previewSlingLongShot(actor,{kind:"ranged",baseRange:range,distance:t.distance});
  if(check.reason==="beyond-doubled-range")
   return {...expected,reason:"target-beyond-double-range"};
  if(!check.eligible&&check.reason!=="inside-original-range")
   return {...expected,reason:check.reason};
  rows.push({id:t.id,name:t.name,distance:t.distance,
   extraSquares:check.eligible?check.extraSquares:0,
   penalty:check.eligible?check.penalty:0,needsLongShot:check.eligible});
 }
 if(!rows.some(x=>x.needsLongShot))
  return {...expected,targets:rows,maxPenalty:0,reason:"no-extended-target"};
 return {...expected,allowed:true,reason:null,targets:rows,
  maxPenalty:Math.max(...rows.map(x=>x.penalty)),
  targetChoiceNote:rows.length===1?
   "Один выбранный жук может быть обеими целями Заряда; подтвердите у Мастера.":
   "Мастер определяет первую (тратит Сытость) и вторую (получает Выносливость Славы) цель.",
  resolutionNote:"Расчёт не является сотворением. Для сопротивляющейся первой цели применяется встречная проверка Панциря против Проницательности, а не универсальный бросок атаки."
 };
}
