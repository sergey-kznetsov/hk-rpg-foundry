/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
import {sourceKey,planMerge,parseBaseline,readPath,equal} from "./sync-plan.js";
const NS="hk-rpg";
const own=(o,k)=>Object.hasOwn(o??{},k);
const ready=new Set(["DATA_READY","VERIFIED","DONE"]);
const actorType=r=>["npc","creature"].includes(r.type);
export function collectExplicitItems(seeds){
  const out=new Map();
  for(const file of ["items-core","rules-core"]){
    const raw=seeds[file];
    if(!raw?.items)throw Error("Missing "+file);
    for(const [group,entries] of Object.entries(raw.items))for(const e of entries){
      const type=e.type??group,name=typeof e==="string"?e:e.name;
      const key=[type,e.source??raw.source,name].join(":");
      if(out.has(key))throw Error("Duplicate item: "+key);
      if(typeof e==="string")out.set(key,null);
      else out.set(key,{name,type,system:{...(e.system??{})},...(e.img?{img:e.img}:{})});
    }
  }
  return out;
}
// Pure world-level planner. Never adopts a document by name; never creates or deletes.
export function planLibrary(registry,seeds,baseline,documents){
  const explicit=collectExplicitItems(seeds), operations=[],missing=[],conflicts=[];
  const idIndex=new Map(),keyIndex=new Map();
  function add(map,key,doc){if(!key)return;if(!map.has(key))map.set(key,[]);map.get(key).push(doc);}
  for(const doc of documents){
    const f=doc.raw.flags?.[NS]??{};
    add(idIndex,f.contentId,doc);add(keyIndex,f.sourceKey,doc);
  }
  for(const r of registry.records){
    const actor=actorType(r),expected=actor?"Actor":"Item";
    if(!actor&&!explicit.has(r.legacyKey))continue; // scenes and journals are not handled yet
    const candidates=[...new Set([...(idIndex.get(r.id)??[]),...(keyIndex.get(r.legacyKey)??[])])];
    if(!candidates.length){missing.push({id:r.id,name:r.name,documentName:expected});continue;}
    if(candidates.length!==1){conflicts.push({id:r.id,reason:"duplicate-identity"});continue;}
    const doc=candidates[0],f=doc.raw.flags?.[NS]??{};
    if(doc.documentName!==expected||doc.raw.type!==(actor?"bug":r.type)||(f.contentId&&f.contentId!==r.id)||
       (f.sourceKey&&f.sourceKey!==r.legacyKey)){
      conflicts.push({id:r.id,reason:"identity-mismatch"});continue;
    }
    const patch={};
    if(f.contentId!==r.id)patch["flags.hk-rpg.contentId"]=r.id;
    if(!actor){
      try{
        const previous=parseBaseline(f.syncBaseline);
        const legacy=f.importedAt&&f.sourceKey===r.legacyKey&&!f.sourceSynced&&own(baseline.byKey,r.legacyKey)
          ?baseline.values[baseline.byKey[r.legacyKey]]:{};
        // Freeze original legacy values even when the current record is incomplete.
        // Fields introduced in 0.4.15 have known schema defaults. This only
        // applies to older, proven library imports, not arbitrary custom items.
        const newArmorDefaults=r.type==="armor"&&f.importedAt&&f.sourceKey===r.legacyKey&&own(baseline.byKey,r.legacyKey)
          ?{"system.defense.dashJumpPenalty":0,"system.defense.reactionStamTax":0,"system.defense.equipStamCost":0,"system.defense.drTypes":[]}: {};
        const schemaDefaults=Object.fromEntries(Object.entries(newArmorDefaults).filter(([path])=>readPath(doc.raw,path).exists));
        const known={...legacy,...schemaDefaults,...previous};
        if(r.type==="weapon"&&f.importedAt&&f.sourceKey===r.legacyKey&&own(baseline.byKey,r.legacyKey)){
          const defaults={"system.attack.rerolls":0,"system.attack.afterMoveDamageBonus":0,"system.attack.documentRules":false,"system.attack.rangedRange":0,"system.attack.initiativeBonus":0,"system.attack.lowerInitiativeRerolls":0,"system.flags.selfPair":false,"system.attack.soakPenalty":0,"system.attack.hookShellReduction":0,"system.attack.sourceLimitMultiplier":0,"system.flags.pairAny":false,"system.flags.strictTwoHanded":false,"system.flags.freePoisonAtCombatStart":false,"system.attack.twoHandDamageBonus":0,"system.attack.preparedNoStamina":false,"system.attack.preparedManeuverPenalty":0,"system.attack.adjacentDodgePenalty":0,"system.attack.nonadjacentParryPenalty":0,"system.attack.returnOnGrace":false,"system.attack.ignoreCoverAndShields":false,"system.attack.bleedOnDamage":0,"system.attack.bleedStamCost":0,"system.attack.nextAttackOrDefensePenalty":0,"system.attack.extraSelfImbalance":0,"system.attack.targetImbalanceUnlessDodged":0,"system.attack.nearbyNextTurnSpeedLoss":0,"system.flags.staffMount":false,"system.flags.fireFromCover":false};
          for(const [path,value] of Object.entries(defaults))if(!own(known,path)&&readPath(doc.raw,path).exists)known[path]=value;
        }
        // Only a proven old import with the generic Foundry item icon can
        // adopt a first approved icon automatically. Never overwrite custom art.
        if(f.importedAt&&f.sourceKey===r.legacyKey&&!own(known,"img")&&doc.raw.img==="icons/svg/item-bag.svg")known.img=doc.raw.img;
        if(r.type==="shield"&&f.importedAt&&f.sourceKey===r.legacyKey&&own(baseline.byKey,r.legacyKey)){
          const defaults={"system.defense.parryGraceAtLeastPowBonus":0,"system.defense.rangedCoverFraction":0,"system.defense.ignoreRangedParryPenalty":false,"system.defense.wallMode":false,"system.defense.wallChangeStam":0,"system.defense.largeWeight":0,"system.defense.durabilityBase":0,"system.shieldBash.quality":0,"system.shieldBash.damageBase":2,"system.shieldBash.noExtraDamage":true,"system.shieldBash.pairable":true};
          for(const [path,value] of Object.entries(defaults))if(!own(known,path)&&readPath(doc.raw,path).exists)known[path]=value;
        }
        if(!f.syncBaseline&&Object.keys(known).length)patch["flags.hk-rpg.syncBaseline"]=JSON.stringify(known);
        // Only explicitly verified source fields enter the world. Defaults never become updates.
        if(ready.has(r.state)){
          const seed=explicit.get(r.legacyKey);
          if(!seed){conflicts.push({id:r.id,reason:"missing-explicit-data"});continue;}
          const result=planMerge(doc.raw,seed,known);
          Object.assign(patch,result.patch);
          const next=JSON.stringify(result.baseline);
          // JSON key insertion order is not meaningful. Compare parsed values
          // or old worlds repeatedly write a baseline at every login.
          if(!equal(previous,result.baseline))patch["flags.hk-rpg.syncBaseline"]=next;
          for(const conflict of result.conflicts)conflicts.push({id:r.id,...conflict});
        }
      }catch(error){conflicts.push({id:r.id,reason:"invalid-baseline",detail:String(error)});continue;}
    }
    if(Object.keys(patch).length)operations.push({id:r.id,documentId:doc.raw._id,documentName:expected,patch,before:doc.raw});
  }
  return {operations,missing,conflicts};
}

export function planEmbeddedLibrary(registry,seeds,baseline,actors){
  const operations=[],conflicts=[];
  const itemRegistry={...registry,records:registry.records.filter(r=>!actorType(r))};
  // Copies can share contentId, including two copies on the same actor.
  // Plan one copy at a time; never create missing equipment or adopt by name.
  for(const actor of actors)for(const item of actor.items??[]){
    const flags=item.flags?.[NS]??{};
    if(!flags.contentId&&!flags.sourceKey)continue;
    const plan=planLibrary(itemRegistry,seeds,baseline,[{documentName:"Item",raw:item}]);
    for(const op of plan.operations){
      // These are character progression/state, not reference data.
      delete op.patch["system.rank"];
      if(Object.keys(op.patch).length)operations.push({...op,parentId:actor._id});
    }
    conflicts.push(...plan.conflicts.map(c=>({...c,parentId:actor._id,itemId:item._id})));
  }
  return {operations,conflicts};
}
