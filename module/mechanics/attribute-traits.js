/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 pp. 15–16. These rules modify BASE attributes before other effects.
import {bodyTraits} from "./body-traits.js";
// Explicit rule keys only; fixed NPC statblocks retain their existing values.
const finite=v=>typeof v==="number"&&Number.isFinite(v);
const stat=(s,k)=>finite(s.stats?.[k]?.value)?s.stats[k].value+(finite(s.stats[k].half)?s.stats[k].half/2:0):null;
const normalize=v=>({value:Math.floor(v),half:Math.round((v-Math.floor(v))*2)});
const choiceMap={"мощь":"pow","панцирь":"shell","грация":"grace","скорость":"speed"};
const rules={
 bookworm:{target:"insight",choices:["pow","shell"]},
 "heavy-shell":{target:"shell",choices:["grace","speed"]},
 "concentrated-power":{target:"pow",donor:"grace"},
 scholar:{target:"insight"},
 "fine-grace":{target:"grace",donor:"pow"}
};
const tagged=items=>Array.from(items??[]).filter(i=>i.type==="trait"&&i.system?.traitRuleKey);
export function attributeTraitBase(actor={}){
 const system=actor.system??{},base=Object.fromEntries(["pow","grace","shell","insight"].map(k=>[k,stat(system,k)]));
 base.speed=finite(system.meta?.speed)?system.meta.speed:null;
 const warnings=[],effects=[],items=tagged(actor.items),plans=[];
 if(["npc","creature"].includes(system.kind))return {stats:{},speed:null,carryBonus:0,bodyWeightBonus:0,warnings,effects};
 const warn=(i,detail)=>warnings.push(i.name+": "+detail);
 for(const i of items){
  const rule=rules[i.system.traitRuleKey];if(!rule)continue;
  const donor=rule.choices?choiceMap[String(i.system.traitSelection?.choice??"").trim().toLowerCase()]:rule.donor;
  if(rule.choices&&!rule.choices.includes(donor)){warn(i,"Выберите предусмотренную источником характеристику для обмена.");continue;}
  if(!finite(base[rule.target])||(donor&&!finite(base[donor]))){warn(i,"Не хватает базовых значений для обмена характеристик.");continue;}
  const gain=Math.max(0,4-base[rule.target]);
  if(donor&&base[donor]-gain<0){warn(i,"Обмен привёл бы к отрицательной характеристике; требуется решение Мастера.");continue;}
  plans.push({i,target:rule.target,donor,gain,keys:[rule.target,...(donor?[donor]:[])]});
 }
 // Source sets all these before ordinary trait modifiers; it does not
 // establish precedence between overlapping base exchanges.
 const touched=new Map();
 for(const p of plans)for(const k of p.keys)touched.set(k,(touched.get(k)??0)+1);
 const changed={};
 for(const p of plans){
  if(p.keys.some(k=>touched.get(k)>1)){warn(p.i,"Пересекающиеся базовые обмены; порядок должен определить Мастер.");continue;}
  if(p.gain){changed[p.target]=base[p.target]+p.gain;if(p.donor)changed[p.donor]=base[p.donor]-p.gain;}
  if(p.gain)effects.push({label:p.i.name+": базовый обмен",sourceType:"trait",gain:p.gain,target:p.target,donor:p.donor??null});
 }
 const haulers=items.filter(i=>i.system.traitRuleKey==="hauler").length;
 if(haulers>3)warnings.push("Жук-тягач: больше трёх экземпляров; лишние не увеличивают Нагрузку.");
 return {stats:Object.fromEntries(Object.entries(changed).filter(([k])=>k!=="speed").map(([k,v])=>[k,normalize(v)])),speed:changed.speed??null,carryBonus:Math.min(3,haulers)+(bodyTraits(actor.items,system).extraLegs?1:0),bodyWeightBonus:items.some(i=>i.system.traitRuleKey==="heavy-shell")?1:0,warnings,effects};
}
export function initiativeTraitDice(actor={}){
 if(["npc","creature"].includes(actor.system?.kind))return 0;
 const keys=new Set(tagged(actor.items).map(i=>i.system.traitRuleKey));
 return (keys.has("eager")?2:0)-(keys.has("dreamer")?2:0);
}
