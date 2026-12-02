/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 pp.11,13,26,46–47,91–93. Source-linked permanent awards;
// no generated natural attack Item, no automatic repair/usage/spending.
import {inspectTraitSelections} from "./trait-selection.js";
import {masteryProfiles} from "./mastery-rules.js";
import {WEAPON_MODIFICATIONS} from "./weapon-modifications.js";
const text=v=>typeof v==="string"&&v.trim().length>0;
const naturalIds=new Set([1,4,6,16,18,19,20,21,22,23,25,26].map(n=>"trait-src-"+String(n).padStart(3,"0")));
const singleWeaponIds=new Set([1,4,6,20,21,23,25].map(n=>"trait-src-"+String(n).padStart(3,"0")));
const tool="trait-src-014",arms="trait-src-121",pheromones="trait-src-077",projectile="trait-src-006";
const supportedMods=new Set(["weapon-heavy","weapon-lightweight","weapon-elegant","weapon-blade","weapon-balanced"]);
const modNames=Object.fromEntries(WEAPON_MODIFICATIONS.map(m=>[m.id,m.name]));
const idOf=i=>i?.id??i?._id;
const eligibleQuality=id=>naturalIds.has(id)||id===tool||id===arms;
const baseKeys=["kind","targetId","sourceId","label"];
const keys=(a,extra)=>Object.keys(a).every(k=>[...baseKeys,...extra].includes(k));
export function validSpecialMinorAward(a){
 if(!a||!text(a.targetId)||!text(a.sourceId)||!text(a.label))return false;
 if(a.kind==="naturalQuality")return eligibleQuality(a.sourceId)&&keys(a,[]);
 if(a.kind==="naturalModification")return singleWeaponIds.has(a.sourceId)&&supportedMods.has(a.modification)&&
  (a.modification!=="weapon-balanced"||a.sourceId===projectile)&&keys(a,["modification"]);
 if(a.kind==="limitedUse")return (a.sourceId===pheromones||a.sourceId==="mastery-etiquette"&&a.targetId==="mastery-etiquette")&&keys(a,[]);
 return false;
}
const isSpecial=a=>["naturalQuality","naturalModification","limitedUse"].includes(a?.kind);
function normalMinor(a){
 return a&&(["speed","carry","tech"].includes(a.kind)&&Object.keys(a).length===1||a.kind==="stat"&&["pow","grace","shell","insight"].includes(a.stat)&&Object.keys(a).length===2||validSpecialMinorAward(a));
}
// The existing two ledgers remain authoritative; strip only the Path's
// atRank envelope. Reject malformed or duplicate special records.
export function specialMinorHistory(actor){
 const rows=[],raw=actor?.getFlag?.("hk-rpg","milestoneProgression")??actor?.flags?.["hk-rpg"]?.milestoneProgression;
 if(raw!=null){
  if(!Number.isSafeInteger(raw.base)||raw.base<0||!Number.isSafeInteger(raw.last)||raw.last<raw.base||!Array.isArray(raw.awards)||raw.awards.length!==raw.last-raw.base)return {ok:false,awards:[]};
  for(const [i,row] of raw.awards.entries()){
   if(row?.milestone!==raw.base+i+1||!row.award)return {ok:false,awards:[]};
   if(row.milestone%2===1){
    if(!normalMinor(row.award))return {ok:false,awards:[]};
    if(isSpecial(row.award))rows.push(row.award);
   }else if(isSpecial(row.award))return {ok:false,awards:[]};
  }
 }
 for(const i of actor?.items??[]){
  if(i.type!=="path")continue;
  const r=i.flags?.["hk-rpg"]?.pathAdvancement;
  if(!r||!Array.isArray(r.minorAwards)||!r.minorAwards.some(isSpecial))continue;
  const rank=i.system?.rank;
  if(!["martial","mystic"].includes(i.system?.category)||!String(i.system?.sourceLocator??"").includes("RUS v1.8")||![1,2,3].includes(rank)||
   !Number.isSafeInteger(r.waivedPoolRanks)||r.waivedPoolRanks<0||r.waivedPoolRanks>rank||
   !Number.isSafeInteger(r.pendingMinorAdvancements)||r.pendingMinorAdvancements<0||
   r.minorAwards.length+r.pendingMinorAdvancements!==r.waivedPoolRanks)return {ok:false,awards:[]};
  for(const a of r.minorAwards){
   const {atRank,...award}=a??{};
   if((atRank!==undefined&&(!Number.isSafeInteger(atRank)||atRank<1||atRank>rank))||!normalMinor(award))return {ok:false,awards:[]};
   if(isSpecial(award))rows.push(award);
  }
 }
 const mods=rows.filter(a=>a.kind==="naturalModification").map(a=>a.targetId);
 const quality=new Map();
 for(const a of rows.filter(a=>a.kind==="naturalQuality"))quality.set(a.targetId,(quality.get(a.targetId)??0)+1);
 if(new Set(mods).size!==mods.length||[...quality.values()].some(n=>n>2))return {ok:false,awards:[]};
 return {ok:true,awards:rows};
}
function targets(actor){
 if(actor?.system?.kind!=="character")return [];
 const selection=inspectTraitSelections(actor);
 const rows=selection.rows;
 return Array.from(actor.items??[]).filter(i=>i.type==="trait"&&text(idOf(i))&&text(i.name)&&String(i.system?.sourceLocator??"").includes("RUS v1.8")).flatMap(i=>{
  const id=idOf(i),sourceId=i.system?.traitSpec?.sourceId,row=rows.find(r=>r.id===id);
  if(!row||row.parentId||row.subtrait||rows.filter(r=>r.id===id).length!==1||!eligibleQuality(sourceId)&&sourceId!==pheromones)return [];
  // Do not turn an unresolved variant, parent or duplicate into an award.
  if(selection.warnings.some(w=>w.itemId===id))return [];
  return [{id,sourceId,name:i.name,item:i}];
 });
}
function baseQuality(actor,target){
 if(target.sourceId!==arms)return 1;
 const s=actor?.system?.effective?.stats?.shell;
 if(!Number.isFinite(s?.value)||![0,1].includes(s.half))return null;
 return Math.ceil((s.value+s.half/2)/2);
}
export function specialMinorProfiles(actor){
 const history=specialMinorHistory(actor);
 if(!history.ok||actor?.system?.kind!=="character")return [];
 const result=targets(actor).map(t=>{
  const awards=history.awards.filter(a=>a.targetId===t.id&&a.sourceId===t.sourceId);
  const qualityBonus=awards.filter(a=>a.kind==="naturalQuality").length;
  const base=eligibleQuality(t.sourceId)?baseQuality(actor,t):null;
  const modification=awards.find(a=>a.kind==="naturalModification")?.modification??null;
  const limit=t.sourceId===pheromones?1+awards.filter(a=>a.kind==="limitedUse").length:null;
  // Base Blocking Arms can exceed 3 without advancement. Never lower it.
  const qualityMax=base===null?null:Math.max(base,Math.min(3,base+qualityBonus));
  return {id:t.id,sourceId:t.sourceId,name:t.name,base,qualityBonus,qualityMax,modification,modificationName:modNames[modification]??null,limit,
   detail:[qualityMax!==null?"Макс. Качество "+qualityMax+" (Износ вручную)":"",modification?"Модификация: "+modNames[modification]+(modification==="weapon-heavy"?"; не входит в Нагрузку":""):"",limit!==null?limit+" применений за сцену (учёт Мастером)":""].filter(Boolean).join("; ")};
 });
 const mastery=masteryProfiles(actor).find(p=>p.active&&p.key==="etiquette");
 if(mastery)result.push({id:"mastery-etiquette",sourceId:"mastery-etiquette",name:"Мастерство: Этичность",limit:1+history.awards.filter(a=>a.kind==="limitedUse"&&a.targetId==="mastery-etiquette"&&a.sourceId==="mastery-etiquette").length,qualityMax:null,qualityBonus:0,modification:null});
 return result;
}
export function specialMinorOptions(actor){
 const history=specialMinorHistory(actor);
 if(!history.ok)return [];
 const options=[];
 for(const p of specialMinorProfiles(actor)){
  const make=(key,label,award)=>options.push({key,label,award:{...award,targetId:p.id,sourceId:p.sourceId,label:p.name}});
  const temporaryShell=actor.system?.effective?.effects?.some(e=>e.key?.startsWith("stats.shell.")&&["condition","hunger"].includes(e.sourceType));
  if(p.qualityMax!==null&&p.qualityMax<3&&p.qualityBonus<2&&!(p.sourceId===arms&&temporaryShell))
   make("naturalQuality:"+p.id,"+1 макс. Качество: "+p.name+" ("+p.qualityMax+" → "+(p.qualityMax+1)+")"+(p.sourceId===tool?" — обычный инструмент с базой 1":""),{kind:"naturalQuality"});
  // Only unambiguous single weapon traits, no duplicate modifier or Threaded.
  // Multi-weapon and special initial modifiers must be identified by the GM
  // outside this route; no automatic attack profile is invented.
  if(singleWeaponIds.has(p.sourceId)&&!p.modification){
   for(const mod of supportedMods){
    if(mod==="weapon-balanced"&&p.sourceId!==projectile)continue;
    make("naturalModification:"+p.id+":"+mod,"Модификация: "+p.name+" — "+modNames[mod],{kind:"naturalModification",modification:mod});
   }
  }
  if(p.limit!==null&&p.limit!==undefined)make("limitedUse:"+p.id,"+1 применение за сцену: "+p.name+" ("+p.limit+" → "+(p.limit+1)+")",{kind:"limitedUse"});
 }
 return options;
}
export function describeSpecialMinor(a){
 if(!validSpecialMinorAward(a))return null;
 return a.kind==="naturalQuality"?"+1 Качество: "+a.label:a.kind==="naturalModification"?a.label+" — "+modNames[a.modification]:"+1 применение: "+a.label;
}
