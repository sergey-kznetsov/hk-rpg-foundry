/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
/* MP-03/04/09: conservative, source-backed description restoration for the
 * 225 approved Item icons, including PARTIAL charms and embedded inventory.
 * User-authored descriptions and intentional deletions are never overwritten.
 */
import {approvedIconTargets} from "./approved-icon-plan.js";
import {collectExplicitItems} from "./library-sync.js";
import {parseBaseline,planMerge,flatten,readPath,protectedPath} from "./sync-plan.js";
const NS="hk-rpg",PATH="system.description";


export function approvedDescriptionTargets(registry,seeds){
  const approved=approvedIconTargets(registry,seeds);
  const items=collectExplicitItems(seeds),targets=new Map(),errors=[...approved.errors];
  for(const [key,asset] of approved.targets){
    const item=items.get(key),description=item?.system?.description;
    if(typeof description!=="string"||!description.trim()){
      errors.push({id:asset.id,reason:"missing-approved-description"});
      continue;
    }
    targets.set(key,{...asset,description,system:item.system});
  }
  return {targets,errors,approved:approved.targets.size};
}

// Extend repair to ALL book-backed Item seeds, including those still awaiting
// artist approval. No image changes are performed here.
export function sourceDescriptionTargets(registry,seeds){
  const approved=approvedDescriptionTargets(registry,seeds);
  const items=collectExplicitItems(seeds);
  const targets=new Map(approved.targets),errors=[...approved.errors];
  const relevant=new Set(["weapon","shield","armor","focus","charm","consumable","gear",
    "path","condition","trait","art","spell"]);
  for(const record of registry.records??[]){
    if(!relevant.has(record.type))continue;
    const item=items.get(record.legacyKey);
    if(!item||item.name!==record.name||item.type!==record.type){
      errors.push({id:record.id,reason:"source-item-seed-mismatch"});continue;
    }
    const description=item.system?.description;
    if(typeof description!=="string"||!description.trim()){
      errors.push({id:record.id,reason:"missing-source-description"});continue;
    }
    if(!targets.has(record.legacyKey))
      targets.set(record.legacyKey,{id:record.id,name:record.name,type:record.type,
        description,system:item.system,img:item.img??null});
  }
  return {targets,errors,approved:approved.approved};
}

export function planApprovedDescriptionRestore(registry,seeds,world,{templates=null}={}){
  const selected=sourceDescriptionTargets(registry,seeds);
  const operations=[],conflicts=[...selected.errors],counts=new Map();
  const root=world.items??[],actors=world.actors??[];
  let inspected=0,alreadyCurrent=0,protectedDescriptions=0;
  // Duplicate global library identities are ambiguous. Embedded copies are
  // intentionally independent even when an actor owns two identical charms.
  for(const raw of root){
    const key=raw.flags?.[NS]?.sourceKey;
    if(selected.targets.has(key))counts.set(key,(counts.get(key)??0)+1);
  }
  const queue=[
    ...root.map(raw=>({raw,parentId:null})),
    ...actors.flatMap(actor=>(actor.items??[]).map(raw=>({raw,parentId:actor._id})))
  ];
  for(const {raw,parentId} of queue){
    const flags=raw.flags?.[NS]??{},target=selected.targets.get(flags.sourceKey);
    if(!target)continue;
    inspected++;
    const identity={id:target.id,documentId:raw._id,parentId};
    if(!raw._id||raw.type!==target.type||raw.name!==target.name||
       (flags.contentId&&flags.contentId!==target.id)||
       (!flags.importedAt&&!(flags.sourceSynced&&flags.contentId===target.id))){
      conflicts.push({...identity,reason:"unproven-identity"});continue;
    }
    if(parentId===null&&counts.get(flags.sourceKey)!==1){
      conflicts.push({...identity,reason:"duplicate-world-identity"});continue;
    }
    let baseline;
    try{baseline=parseBaseline(flags.syncBaseline);}
    catch(error){
      conflicts.push({...identity,reason:"invalid-sync-baseline"});continue;
    }
    // Old managed imports often have generic Foundry template defaults instead
    // of source rules (common rarity / 1 mark / empty description). The exact
    // generic defaults are safe known prior values, never guesses.
    const defaults=templates?.Item?.[target.type]??{description:""};
    const fallback=Object.fromEntries(
      Object.entries(flatten({system:defaults})).filter(([path])=>!protectedPath(path))
    );
    // New reference metadata may be absent from older raw documents. A schema
    // default is not evidence that the field ever existed. A real sync baseline
    // still wins, including when a user intentionally removed a previous value.
    for(const path of ["system.traitRuleKey","system.techniqueKind","system.foodRules.dietCategory",...Object.keys(fallback).filter(p=>p.startsWith("system.traitSpec."))])
      if(!readPath(raw,path).exists)delete fallback[path];
    // Source-backed fields are reference data; equip state, notes and current
    // resource values are expressly excluded by managedFields()/protectedPath().
    const result=planMerge(raw,{system:target.system},baseline,
      (flags.importedAt||(flags.sourceSynced===true&&flags.contentId===target.id))?fallback:{});
    for(const conflict of result.conflicts){
      if(conflict.path===PATH)protectedDescriptions++;
      conflicts.push({...identity,reason:conflict.path===PATH
        ?"custom-description-preserved":"custom-rule-field-preserved",
        path:conflict.path});
    }
    const patch={...result.patch};
    if(!Object.keys(patch).length){
      alreadyCurrent++;
      continue;
    }
    patch["flags.hk-rpg.syncBaseline"]=JSON.stringify(result.baseline);
    const previousFields={};
    for(const path of Object.keys(result.patch)){
      const old=readPath(raw,path);
      previousFields[path]={exists:old.exists,value:old.exists?old.value:null};
    }
    operations.push({...identity,before:{
      description:raw.system?.description,
      fields:previousFields,
      syncBaseline:flags.syncBaseline??null,
      sourceKey:flags.sourceKey,
      contentId:flags.contentId??null,
      name:raw.name,type:raw.type
    },patch});
  }
  return {approved:selected.approved,eligible:selected.targets.size,
    inspected,alreadyCurrent,protectedDescriptions,planned:operations.length,
    operations,conflicts};
}
