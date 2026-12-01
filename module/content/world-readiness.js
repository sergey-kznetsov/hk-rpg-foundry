/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// MP-03/04: GM-led, read-only Foundry world preflight.
// This is a snapshot report, NOT a live Foundry 13 E2E verdict or a write plan.
// Never attempts an update, settings write, automatic migration, or icon repair.
import {collectExplicitItems} from "./library-sync.js";
import {sourceDescriptionTargets,planApprovedDescriptionRestore} from "./approved-description-plan.js";
import {planApprovedIconRepair} from "./approved-icon-plan.js";
import {summarizeWorldReadiness} from "./world-readiness-summary.js";
import {buildLocalConflictReview} from "./world-conflict-review.js";
const DATA="systems/hk-rpg/data/";

function sourceReviewQueue(registry,seeds) {
 const explicit=collectExplicitItems(seeds),warnings=[];
 for(const record of registry.records??[]) {
  if(["npc","creature","journal","scene"].includes(record.type))continue;
  const item=explicit.get(record.legacyKey);
  if(!item)continue;
  if(!record.locator&&!item.system?.sourceLocator&&
    !/источник\s*:/i.test(String(item.system?.description??"")))
   warnings.push({contentId:record.id,name:record.name,reason:"source-locator-unverified"});
  if(record.type==="trait"&&item.system?.traitSpec?.costMode==="unprinted")
   warnings.push({contentId:record.id,name:record.name,reason:"hunger-unprinted"});
  if(record.type==="charm"&&item.system?.rarity===null&&item.system?.priceMode==="unspecified"&&record.state==="PARTIAL")
   warnings.push({contentId:record.id,name:record.name,reason:"rarity-unprinted"});
 }
 return warnings;
}
const identityFlags=raw=>raw?.flags?.["hk-rpg"]??{};

// A sourceKey-less or unknown-key Item is invisible to the description/icon
// planners, even if its contentId claims to be an imported HKRPG source.
// Surface only that blind spot. Valid importedAt+sourceKey legacy Items may
// lack contentId until a separately reviewed migration: do not block them.
function inspectUnmatchedManagedProvenance(documents,targets) {
 const issues=[];
 for(const {raw,parentId} of documents) {
  const flags=identityFlags(raw);
  const sourceKey=typeof flags.sourceKey==="string"?flags.sourceKey.trim():"";
  const contentId=typeof flags.contentId==="string"?flags.contentId.trim():"";
  const hasMarker=Boolean(sourceKey||contentId||flags.importedAt||flags.sourceSynced===true);
  if(!hasMarker)continue;
  let reason=null;
  if(!sourceKey)reason=contentId?"missing-managed-source-key":"unanchored-managed-provenance";
  else if(!targets.has(sourceKey))reason="unknown-managed-source-key";
  // Known keys are already inspected by the existing conservative planners.
  if(reason)issues.push({stage:"provenance",reason,documentId:raw?._id??null,parentId});
 }
 return issues;
}
export function inspectWorldReadiness(registry,seeds,world,{templates=null}={}) {
 if(!Array.isArray(registry?.records)||!world||!Array.isArray(world.items)||!Array.isArray(world.actors))
  throw Error("HKRPG: world preflight requires registry, Item snapshots and Actor snapshots");
 const sources=sourceDescriptionTargets(registry,seeds);
 const description=planApprovedDescriptionRestore(registry,seeds,world,{templates});
 const icons=planApprovedIconRepair(registry,seeds,world);
 const indexed=[
  ...world.items.map(raw=>({raw,parentId:null})),
  ...world.actors.flatMap(a=>(a.items??[]).map(raw=>({raw,parentId:a._id??null})))
 ];
 const docs=indexed.map(d=>d.raw);
 const provenanceIssues=inspectUnmatchedManagedProvenance(indexed,sources.targets);
 const flagged=docs.filter(d=>identityFlags(d).sourceKey&&identityFlags(d).contentId).length;
 const proven=docs.filter(d=>{
  const f=identityFlags(d),target=sources.targets.get(f.sourceKey);
  return Boolean(d?._id&&target&&f.contentId===target.id&&d.name===target.name&&d.type===target.type&&
    (f.importedAt||(f.sourceSynced===true&&f.contentId===target.id)));
 }).length;
 const sourceIssues=[...sources.errors];
 const warnings=sourceReviewQueue(registry,seeds);
 // Do not mistake an unimported world for a proven migrated world.
 // Protected custom fields are informational; unresolved provenance must be reviewed.
 const blockingReasons=new Set(["unproven-identity","duplicate-world-identity",
  "invalid-sync-baseline","source-item-seed-mismatch","missing-source-description",
  "approved-icon-seed-mismatch","duplicate-approved-target","duplicate-identity"]);
 const blockers=[
  ...provenanceIssues,
  ...sourceIssues.map(issue=>({...issue,stage:"source"})),
  ...description.conflicts.filter(c=>blockingReasons.has(c.reason)).map(c=>({...c,stage:"description"})),
  ...icons.conflicts.filter(c=>blockingReasons.has(c.reason)).map(c=>({...c,stage:"icon"}))
 ];
 return {
  dryRun:true,writeOperations:0,foundryE2EVerified:false,
  source:{itemCards:sources.targets.size,approvedIcons:sources.approved,
   unresolvedBookFacts:warnings.length,reviewQueue:warnings,sourceErrors:sourceIssues},
  world:{libraryItems:world.items.length,actors:world.actors.length,
   embeddedItems:docs.length-world.items.length,flaggedContentItems:flagged,provenManagedItems:proven,
   unmatchedManagedItems:provenanceIssues.length},
  migration:{
   descriptions:{inspected:description.inspected,planned:description.planned,
    protectedDescriptions:description.protectedDescriptions,conflicts:description.conflicts},
   icons:{approved:icons.approved,planned:icons.planned,conflicts:icons.conflicts},
   blockers
  },
  requiresWorldBackupBeforeApply:true,
  liveFoundryVerificationRequired:true
 };
}
async function read(name) {
 const res=await fetch(DATA+name+".json",{cache:"no-cache"});
 if(!res.ok)throw Error("HKRPG preflight: "+name+" "+res.status);
 return res.json();
}
export async function previewWorldReadiness({summaryOnly=false,localConflicts=false}={}) {
 if(summaryOnly&&localConflicts)throw Error("HKRPG: conflicting readiness modes");
 if(!globalThis.game?.user?.isGM||
    (game.users?.activeGM&&game.users.activeGM.id!==game.user.id))
  return {dryRun:true,skipped:"not-active-gm",writeOperations:0};
 const [registry,items,rules,templateResponse]=await Promise.all([
  read("content-registry"),read("items-core"),read("rules-core"),
  fetch("systems/hk-rpg/template.json",{cache:"no-cache"})
 ]);
 if(!templateResponse.ok)throw Error("HKRPG preflight: template.json "+templateResponse.status);
 const templates=await templateResponse.json();
 const world={items:Array.from(game.items,i=>i.toObject(true)),
  actors:Array.from(game.actors,a=>a.toObject(true))};
 const report=inspectWorldReadiness(registry,{"items-core":items,"rules-core":rules},world,{templates});
 // The local review intentionally includes names/IDs; never log or publish it.
 if(localConflicts)return buildLocalConflictReview(report,world);
 if(summaryOnly){
  const summary=summarizeWorldReadiness(report);
  console.log("HKRPG | shareable read-only world readiness summary",summary);
  return summary;
 }
 console.log("HKRPG | read-only world readiness preflight",report);
 return report;
}
