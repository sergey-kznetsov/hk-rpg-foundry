/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 pp. 25–27. Pure previews; never spend Stamina/Soul, edit Actors,
// decide sight/terrain/poison triggers, or apply temporary defenses automatically.
import {inspectTraitSelections} from "./trait-selection.js";
const norm=v=>String(v??"").trim().toLocaleLowerCase("ru-RU").replaceAll("ё","е");
const traitsOf=a=>Array.from(a?.items??[]).filter(x=>x?.type==="trait");
export function movementDefenseTraits(actor={}) {
 const fixed=["npc","creature"].includes(actor.system?.kind);
 const traits=fixed?[]:traitsOf(actor);
 const rows=fixed?[]:inspectTraitSelections(actor).rows;
 const supported=(sourceId,needsParent=false)=>rows.some(r=>r.sourceId===sourceId&&(!needsParent||r.parentId));
 const item=id=>traits.find(t=>t.system?.traitSpec?.sourceId===id);
 const aerial=supported("trait-src-116",true);
 const elytra=item("trait-src-114");
 const elytraDeployed=supported("trait-src-114",true)&&elytra?.system?.traitSelection?.active===true;
 return {
  aerial,
  groundSpeedDelta:aerial?-2:0,
  flightSpeedBonus:aerial?2:0, // Preview only; flight movement is GM-controlled.
  elytraDeployed,
  deployedShellDelta:elytraDeployed?-1:0,
  flight:item("trait-src-113")!==undefined,
  swimming:item("trait-src-117")!==undefined,
  underwaterBreathing:item("trait-src-120")!==undefined,
  waterWalking:item("trait-src-119")!==undefined,
  defensiveBall:item("trait-src-125")!==undefined,
  activeCamouflage:supported("trait-src-124",true)
 };
}
export function stealthRerollsPreview(actor={},terrain="") {
 if(!norm(terrain)||["npc","creature"].includes(actor.system?.kind))return 0;
 const traits=traitsOf(actor);
 const cam=traits.find(t=>t.system?.traitSpec?.sourceId==="trait-src-123");
 if(!cam)return 0;
 if(movementDefenseTraits(actor).activeCamouflage)return 2;
 const chosen=cam.system?.traitSelection?.choice;
 return norm(chosen)&&norm(chosen)===norm(terrain)?2:0;
}
export function resilientSoakPreview(actor={},damageType="") {
 if(!norm(damageType)||["npc","creature"].includes(actor.system?.kind))return 0;
 const resilience=traitsOf(actor).find(i=>i.system?.traitSpec?.sourceId==="trait-src-131");
 const chosen=resilience?.system?.traitSelection?.choice;
 return norm(chosen)&&norm(chosen)===norm(damageType)?4:0;
}
