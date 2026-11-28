/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
export const TYPES = new Set(["weapon","shield","armor","focus","consumable","gear","charm","path","condition","trait","art","spell","npc","creature","location","scene","journal","table","recipe","equipment-modification"]);
export const STATES = new Set(["INDEX_ONLY","PARTIAL","DATA_READY","VERIFIED","DONE","BLOCKED"]);
const idOk=x=>typeof x==="string"&&/^[a-z][a-z0-9-]*$/.test(x);
const nonempty=x=>typeof x==="string"&&x.trim().length>0;
const pathOk=x=>typeof x==="string"&&/^assets\/[a-zA-Z0-9_/-]+\.(webp|png|jpg|jpeg|svg)$/.test(x)&&!x.split("/").includes("..");
const issue=(code,id,detail)=>({code,id,detail});

export function validateRegistry(registry) {
  const errors=[],pending=[];
  if(!registry||registry.schemaVersion!==1||!Array.isArray(registry.sources)||!Array.isArray(registry.records)||!Array.isArray(registry.assets))
    return {errors:[issue("SCHEMA","registry","Expected schemaVersion 1 and sources/records/assets arrays")],pending};
  const sourceIds=new Set(),ids=new Set(),keys=new Set(),assets=new Map(),assetPaths=new Set();
  for(const s of registry.sources){
    if(!s||!idOk(s.id)||!nonempty(s.title)||!nonempty(s.rights)){errors.push(issue("SOURCE_SCHEMA",s?.id,"Invalid source"));continue;}
    if(sourceIds.has(s.id))errors.push(issue("DUPLICATE_SOURCE",s.id,"Duplicate source ID"));
    sourceIds.add(s.id);
  }
  for(const a of registry.assets){
    if(!a||!idOk(a.id)||!pathOk(a.path)||!idOk(a.contentId)||!["portrait","token","icon","map","illustration"].includes(a.kind)){errors.push(issue("ASSET_SCHEMA",a?.id,"Invalid asset"));continue;}
    if(assets.has(a.id)||assetPaths.has(a.path))errors.push(issue("DUPLICATE_ASSET",a.id,"Duplicate asset ID or path"));
    assets.set(a.id,a);assetPaths.add(a.path);
    if(!["COMMITTED","LINKED","VERIFIED"].includes(a.status)||!["APPROVED","REWORK"].includes(a.visualReviewStatus)||!nonempty(a.approval)||!nonempty(a.rights)||a.rights==="review-required"||!/^[a-f0-9]{64}$/.test(a.sha256??"")||!nonempty(a.provenance))
      errors.push(issue("ASSET_APPROVAL",a.id,"Published asset needs approval, provenance, rights and SHA-256"));
  }
  for(const r of registry.records){
    if(!r||!idOk(r.id)||!TYPES.has(r.type)||!nonempty(r.name)||!nonempty(r.legacyKey)||!nonempty(r.seed)||!STATES.has(r.state)||!Array.isArray(r.assets)){errors.push(issue("RECORD_SCHEMA",r?.id,"Invalid record"));continue;}
    if(ids.has(r.id)||keys.has(r.legacyKey))errors.push(issue("DUPLICATE_RECORD",r.id,"Duplicate content ID or legacy key"));
    ids.add(r.id);keys.add(r.legacyKey);
    if(!sourceIds.has(r.source))errors.push(issue("UNKNOWN_SOURCE",r.id,r.source));
    if(r.locator!==null&&!nonempty(r.locator))errors.push(issue("LOCATOR_SCHEMA",r.id,"Locator must be null or a nonempty string"));
    const required=["npc","creature"].includes(r.type)?["portrait","token"]:["location","scene"].includes(r.type)?["map"]:["journal","table"].includes(r.type)?[]:["icon"];
    const kinds=new Set();
    for(const aId of r.assets){
      const a=assets.get(aId);
      if(!a||a.contentId!==r.id)errors.push(issue("ASSET_REFERENCE",r.id,aId));
      else if(a.status==="VERIFIED"&&a.visualReviewStatus==="APPROVED")kinds.add(a.kind);
    }
    const missing=required.filter(k=>!kinds.has(k));
    if(!r.locator)pending.push(issue("NO_SOURCE_LOCATOR",r.id,"Exact source page or section not verified"));
    if(missing.length)pending.push(issue("MISSING_VERIFIED_ASSET",r.id,missing.join(", ")));
    if(r.state!=="DONE")pending.push(issue("NOT_DONE",r.id,r.state));
    if(["DATA_READY","VERIFIED","DONE"].includes(r.state)&&!r.locator)errors.push(issue("MISSING_LOCATOR",r.id,"Data readiness requires a source locator"));
    if(r.state==="DONE"&&(missing.length||!nonempty(r.verification)||!nonempty(r.mechanicsVerification)))errors.push(issue("PREMATURE_DONE",r.id,"Missing asset or verification evidence"));
  }
  for(const a of assets.values())if(!ids.has(a.contentId)||!registry.records.some(r=>r.id===a.contentId&&r.assets?.includes(a.id)))errors.push(issue("ORPHAN_ASSET",a.id,a.contentId));
  return {errors,pending};
}
export function checkSeedCoverage(registry,seeds){
  const errors=[],expected=new Map();
  function add(key,type,name,seed,state){
    if(expected.has(key))errors.push(issue("DUPLICATE_SEED",key,seed));
    expected.set(key,{type,name,seed,state});
  }
  for(const file of ["items-core","rules-core"]){
    const j=seeds[file];
    if(!j||!j.items){errors.push(issue("MISSING_SEED",file,"Missing items"));continue;}
    for(const [group,entries] of Object.entries(j.items))for(const e of entries){
      const type=e.type??group,name=typeof e==="string"?e:e.name;
      add(type+":"+(e.source??j.source)+":"+name,type,name,file,typeof e==="string"?"INDEX_ONLY":"PARTIAL");
    }
  }
  for(const [file,type] of [["actors-npcs","npc"],["actors-creatures","creature"]]){
    const j=seeds[file];
    if(!j||!Array.isArray(j.actors)){errors.push(issue("MISSING_SEED",file,"Missing actors"));continue;}
    for(const e of j.actors){const name=typeof e==="string"?e:e.name,source=e.system?.source??j.source;add("bug:"+source+":"+name,type,name,file,typeof e==="string"?"INDEX_ONLY":"PARTIAL");}
  }
  const manual=new Set();
  for(const e of seeds["manual-actors-core"]?.actors??[]){
    const key="bug:"+e.system?.source+":"+e.name;
    if(manual.has(key))errors.push(issue("DUPLICATE_MANUAL_SEED",key,"manual-actors-core"));
    manual.add(key);
    if(!expected.has(key))errors.push(issue("UNINDEXED_MANUAL_ACTOR",key,"Missing actor index"));
  }
  const lookup=new Map(registry.records.map(r=>[r.legacyKey,r]));
  for(const [key,e] of expected){
    const r=lookup.get(key);
    if(!r){errors.push(issue("UNREGISTERED_SEED",key,e.seed));continue;}
    if(r.type!==e.type||r.name!==e.name||r.seed!==e.seed)errors.push(issue("SEED_MISMATCH",r.id,key));
    if(manual.has(key)!==(r.manualSeed==="manual-actors-core"))errors.push(issue("MANUAL_LINK_MISMATCH",r.id,key));
    if(e.state==="INDEX_ONLY"&&!manual.has(key)&&!["INDEX_ONLY","BLOCKED"].includes(r.state))errors.push(issue("UNSUPPORTED_READINESS",r.id,"Name-only seed"));
  }
  for(const r of registry.records)if(["items-core","rules-core","actors-npcs","actors-creatures"].includes(r.seed)&&!expected.has(r.legacyKey))errors.push(issue("STALE_REGISTRY_RECORD",r.id,r.legacyKey));
  return errors;
}
export function summarizeRegistry(registry){
  const byType={},byState={};
  for(const r of registry.records){byType[r.type]=(byType[r.type]??0)+1;byState[r.state]=(byState[r.state]??0)+1;}
  return {scope:registry.scope,total:registry.records.length,byType,byState,assets:registry.assets.length,done:byState.DONE??0};
}
