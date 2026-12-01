/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// MP-03/04: intentionally information-minimal snapshot for sharing outside a world.
// Only explicit numeric counts and fixed reason labels leave this function.
// No actor/item IDs, names, custom notes, descriptions, URLs, image paths or patches.
const REVIEW_REASONS=["hunger-unprinted","rarity-unprinted","source-locator-unverified"];
// Fixed, privacy-safe buckets. A "description" plan includes ALL managed
// system rule fields: its conflicts are NOT all actual text descriptions.
const DESCRIPTION_REASONS=[
 "custom-description-preserved","custom-rule-field-preserved",
 "unproven-identity","duplicate-world-identity","invalid-sync-baseline",
 "source-item-seed-mismatch","missing-source-description",
 "missing-approved-description","duplicate-approved-target"
];
const ICON_REASONS=[
 "custom-art-preserved","image-edited-after-sync","unproven-identity",
 "duplicate-identity","invalid-baseline","approved-icon-seed-mismatch",
 "duplicate-approved-target"
];
const BLOCKER_REASONS=[
  "unproven-identity","duplicate-world-identity","invalid-sync-baseline",
  "source-item-seed-mismatch","missing-source-description",
  "approved-icon-seed-mismatch","duplicate-approved-target","duplicate-identity",
  "missing-managed-source-key","unknown-managed-source-key","unanchored-managed-provenance"
];
function count(value,label){
  if(!Number.isSafeInteger(value)||value<0)throw Error("HKRPG: invalid readiness count "+label);
  return value;
}
function entries(value,label){
  if(!Array.isArray(value))throw Error("HKRPG: missing readiness entries "+label);
  return value;
}
function reasonCounts(rows,reasons){
  const out=Object.fromEntries([...reasons,"other"].map(key=>[key,0]));
  for(const row of rows){
    const reason=row?.reason;
    out[reasons.includes(reason)?reason:"other"]++;
  }
  return out;
}
export function summarizeWorldReadiness(report){
  if(!report||report.dryRun!==true||report.writeOperations!==0||
    report.foundryE2EVerified!==false||!report.source||!report.world||!report.migration)
    throw Error("HKRPG: expected a read-only, unverified readiness report");
  const {source,world,migration}=report;
  if(!migration.descriptions||!migration.icons)throw Error("HKRPG: incomplete readiness migration sections");
  const review=entries(source.reviewQueue,"reviewQueue");
  const blockers=entries(migration.blockers,"blockers");
  const descriptionConflicts=entries(migration.descriptions.conflicts,"description conflicts");
  const iconConflicts=entries(migration.icons.conflicts,"icon conflicts");
  const sourceErrors=entries(source.sourceErrors,"source errors");
  return {
    format:"HKRPG_READINESS_SUMMARY_V1",privacySafe:true,
    dryRun:true,writeOperations:0,foundryE2EVerified:false,
    source:{
      itemCards:count(source.itemCards,"itemCards"),
      approvedIcons:count(source.approvedIcons,"approvedIcons"),
      unresolvedBookFacts:count(source.unresolvedBookFacts,"unresolvedBookFacts"),
      reviewReasons:reasonCounts(review,REVIEW_REASONS),
      sourceErrors:sourceErrors.length
    },
    world:{
      libraryItems:count(world.libraryItems,"libraryItems"),
      actors:count(world.actors,"actors"),
      embeddedItems:count(world.embeddedItems,"embeddedItems"),
      flaggedContentItems:count(world.flaggedContentItems,"flaggedContentItems"),
      provenManagedItems:count(world.provenManagedItems,"provenManagedItems"),
      unmatchedManagedItems:count(world.unmatchedManagedItems,"unmatchedManagedItems")
    },
    migration:{
      descriptions:{
        inspected:count(migration.descriptions.inspected,"descriptions.inspected"),
        planned:count(migration.descriptions.planned,"descriptions.planned"),
        protectedDescriptions:count(migration.descriptions.protectedDescriptions,"protectedDescriptions"),
        conflicts:descriptionConflicts.length,
        reasonCounts:reasonCounts(descriptionConflicts,DESCRIPTION_REASONS)
      },
      icons:{
        approved:count(migration.icons.approved,"icons.approved"),
        planned:count(migration.icons.planned,"icons.planned"),
        conflicts:iconConflicts.length,
        reasonCounts:reasonCounts(iconConflicts,ICON_REASONS)
      },
      blockers:blockers.length,blockerReasons:reasonCounts(blockers,BLOCKER_REASONS)
    },
    requiresWorldBackupBeforeApply:true,
    liveFoundryVerificationRequired:true
  };
}
