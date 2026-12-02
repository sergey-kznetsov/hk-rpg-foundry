#!/usr/bin/env node
import {workStateErrors} from "./work-state-contract.mjs";
/* Canonical, fail-closed cross-chat governance (MP-00, MP-03, MP-09-A).
 * This checks repo files, not private conversation history or ChatGPT memory. */
import assert from "node:assert/strict";
import {itemArtErrors} from "./item-art-uniqueness.mjs";
import {readFileSync,existsSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {approvedIconTargets} from "../module/content/approved-icon-plan.js";
const text=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const json=p=>JSON.parse(text(p));
const c=json("docs/PROJECT_DECISIONS.json");
const system=json("system.json"),registry=json("data/content-registry.json");
const items=json("data/items-core.json"),rules=json("data/rules-core.json");
const masterGitBlob=execFileSync("git",["hash-object","MASTER_PLAN.md"],{encoding:"utf8"}).trim();
assert.equal(c.schemaVersion,1);
assert.equal(c.repository,"sergey-kznetsov/hk-rpg-foundry");
assert.equal(c.masterPlan.path,"MASTER_PLAN.md");
assert.equal(masterGitBlob,c.masterPlan.gitBlobSha,"MASTER_PLAN was changed without an explicit new foundation decision");
assert.equal(c.releaseVersion,system.version,"update live contract together with the package version");
assert.equal(c.branch,"main");
for(const k of ["allWorkOnMain","noBranches","noPR","noForcePush","largeIterations",
 "explicitOwnerArtApprovalBeforePublishing","noInventedGameStats",
 "preserveExistingWorldDataAndUserEdits","previewAndBackupBeforeRiskyMigration",
 "noFoundryE2EClaimsWithoutLiveWorld","noDONEWithoutVerifiedEndToEnd",
 "noUnlicensedThirdPartyArtOrLongSourceText","publishApprovedArtImmediately"])
 assert.equal(c.runtimeRules[k],true,"contract must retain "+k);
for(const p of ["AGENTS.md","docs/PROJECT_BOOTSTRAP.md",
 "docs/PROJECT_INSTRUCTIONS_FOR_CHATGPT.txt",
 "docs/extensions/MP-09A-ICON-STYLE-REFERENCE.md","docs/IMPLEMENTATION_STATUS.md"])
 assert(existsSync(new URL("../"+p,import.meta.url)),"missing project context file "+p);
assert.equal(c.masterPlan.gitBlobSha,"8b22390e47e6e8c27d893d6155d4aabd1d76603a","owner-approved 361 Item repair, controlled Actions release and 2026-12-01 combat addendum");
assert.match(text("MASTER_PLAN.md"),/Дополнение владельца 2026-12-01/);
assert.match(text("MASTER_PLAN.md"),/AUDIT-013–016/);
assert.match(text("MASTER_PLAN.md"),/обязательный аудит снаряжения, урона и Находок/);
assert.equal(c.ownerEquipmentDamageFindingsAudit20261201?.status,"OWNER_REQUIREMENTS_RECORDED_AUDIT_PENDING");
assert.equal(c.repositoryAccess?.canonicalRepository,"sergey-kznetsov/hk-rpg-foundry");
assert.equal(c.repositoryAccess?.canonicalUrl,"https://github.com/sergey-kznetsov/hk-rpg-foundry");
assert.equal(c.repositoryAccess?.cloneUrl,"https://github.com/sergey-kznetsov/hk-rpg-foundry.git");
assert.equal(c.repositoryAccess?.branch,"main");
assert.equal(c.repositoryAccess?.supersededIncorrectRepository,"sergey-kznetsov/hollow-knight-rpg");
assert(c.masterPlan.amendmentHistory?.some(x=>x.section==="MP-09"),"previous MP-09 amendment must remain in history");
assert(c.masterPlan.amendmentHistory?.some(x=>x.section==="MP-03/MP-04/MP-10/MP-11"),"controlled release owner amendment preserved");
assert(c.masterPlan.amendmentHistory?.some(x=>x.section==="MP-09/MP-11"),"preserve easy art approval decision");
assert.equal(c.runtimeRules.itemDescriptionRequiredWithArt,true);
assert.equal(c.runtimeRules.sourceBackedCompleteItemCard,true);
assert.equal(c.runtimeRules.verifyItemDescriptionInFoundry,true);
assert.equal(c.itemDescriptionContract?.togetherWithArt,true);
assert.equal(c.itemDescriptionContract?.githubActionsAllowed,true);
assert.equal(c.itemDescriptionContract?.staticAudit,"scripts/audit_icon_descriptions.mjs");
assert.equal(c.runtimeRules.allBookApplicableItemFieldsRequired,true);
assert.equal(c.runtimeRules.allItemTypesIncludedEvenWithoutArt,true);
assert.equal(c.runtimeRules.explicitBookPageCheckRequired,true);
assert.equal(c.runtimeRules.noAssumedValuesForMissingBookFacts,true);
assert.equal(c.itemDescriptionContract?.allItemFields?.allItemsNotOnlyIllustrated,true);
assert.equal(c.itemDescriptionContract?.allItemFields?.noInventedFields,true);
assert.equal(c.itemDescriptionContract?.allItemFields?.allowEmptyEffectsArrayWhenNoNumericModifiers,true);
assert.equal(c.itemDescriptionContract?.allItemFields?.staticAudit,"scripts/audit_all_item_fields.mjs");
assert.equal(c.itemDescriptionContract?.allItemFields?.checkpoints?.documentedItems,459);
assert.equal(c.itemDescriptionContract?.allItemFields?.checkpoints?.approvedIllustratedItems,281);
assert.equal(c.itemDescriptionContract?.allItemFields?.checkpoints?.foundryVerified,false);
assert.match(text("MASTER_PLAN.md"),/Полный перенос всех полей из книги/);
assert(existsSync(new URL("../scripts/audit_all_item_fields.mjs",import.meta.url)));
assert(text("scripts/verify_local.sh").includes("scripts/audit_all_item_fields.mjs"),"local verification MUST audit all Item fields");
for(const p of ["AGENTS.md","docs/PROJECT_BOOTSTRAP.md","docs/PROJECT_INSTRUCTIONS_FOR_CHATGPT.txt"])
 assert(text(p).includes("scripts/audit_all_item_fields.mjs"),"all-fields rule absent in "+p);
assert.match(text("MASTER_PLAN.md"),/Описание и полнота карточки/);
for(const p of ["AGENTS.md","docs/PROJECT_BOOTSTRAP.md","docs/PROJECT_INSTRUCTIONS_FOR_CHATGPT.txt"])
 assert(text(p).includes("system.description"),"description rule missing from "+p);
assert(text("scripts/verify_local.sh").includes("scripts/audit_icon_descriptions.mjs"),"local checks must include approved Item descriptions");
assert(c.masterPlan.amendmentHistory?.some(x=>x.section==="MP-00"),"canonical repository amendment must remain");
assert(c.masterPlan.amendmentHistory?.some(x=>x.section==="MP-03/MP-10/MP-11"),"no GitHub Actions amendment must remain");
assert.equal(c.runtimeRules.noGithubActions,false);
assert.equal(c.runtimeRules.controlledReleaseGitHubActionsAllowed,true);
assert.equal(c.runtimeRules.runCIOnlyOnSystemVersionChange,true);
assert.equal(c.runtimeRules.localValidationRequired,true);
assert.equal(c.runtimeRules.artApprovalFlexiblePresentation,true);
assert.equal(c.runtimeRules.noIntermediateArtTechnicalApprovals,true);
assert.equal(c.buildAndValidation.mode,"ONE_RELEASE_WORKFLOW_ON_VERSION_CHANGE");
assert.equal(c.buildAndValidation.githubActionsAllowed,true);
assert.deepEqual(c.buildAndValidation.activeWorkflowPaths,[".github/workflows/release.yml"]);
assert(existsSync(new URL("../.github/workflows/release.yml",import.meta.url)));
assert(text(".github/workflows/release.yml").includes("system.json"),"only release version changes trigger Actions");
for(const p of [".github/workflows/test.yml",".github/workflows/package.yml"])
 assert(!existsSync(new URL("../"+p,import.meta.url)),"legacy broad Actions workflow must stay disabled: "+p);
assert.equal(c.itemDescriptionContract.restorationImplementation.sourceBackedTargets,459);
assert(existsSync(new URL("../scripts/verify_local.sh",import.meta.url)));
assert.equal(c.visualStyle.quickApprovalWorkflow.noExtraApprovalForTechnicalPublication,true);
assert.equal(c.visualStyle.quickApprovalWorkflow.briefChat,true);
assert.equal(c.visualStyle.quickApprovalWorkflow.approvalNeededBeforePublish,true);
assert.match(c.visualStyle.quickApprovalWorkflow.rule,/Показал.*согласовано.*сохранил/i);
for(const p of ["MASTER_PLAN.md","AGENTS.md","docs/PROJECT_BOOTSTRAP.md","docs/PROJECT_INSTRUCTIONS_FOR_CHATGPT.txt"]){
 assert(text(p).includes(c.repositoryAccess.canonicalUrl),"canonical repository URL missing in "+p);
 assert(text(p).includes("GitHub Actions"),"updated Actions policy missing from "+p);
}
assert.match(text("MASTER_PLAN.md"),/Быстрый цикл графики/);
assert.match(text("docs/extensions/MP-09-asset-approval.md"),/три действия/);
assert.match(text("AGENTS.md"),/ПОКАЗАЛ/);
assert.match(text("docs/PROJECT_BOOTSTRAP.md"),/ПОКАЗАЛ/);
assert.match(text("MASTER_PLAN.md"),/Немедленная публикация после согласования/);
const immediate=c.visualStyle.immediatePublication;
assert.equal(immediate?.required,true);
assert.equal(immediate?.sameIteration,true);
assert.equal(immediate?.beforeNextArtBatch,true);
assert.equal(immediate?.doNotDelayUntilReleaseZip,true);
assert.equal(immediate?.ownerManualUploadRequired,false);
for(const p of ["AGENTS.md","docs/PROJECT_BOOTSTRAP.md","docs/PROJECT_INSTRUCTIONS_FOR_CHATGPT.txt","docs/extensions/MP-09-asset-approval.md"]){
 const rule=text(p);
 assert.match(rule,/2026-11-30/);
 assert.match(rule,/согласован|утвержден|утверждён/);
 assert.match(rule,/main/);
 assert.match(rule,/SHA256/);
}
for(const batch of c.visualStyle.pendingApprovedBatches){
 if(batch.visualReviewStatus!=="APPROVED")continue;
 assert.equal(batch.publicationStatus,"LINKED","approved artwork must not remain in main without binary publication: "+batch.batch);
 assert.equal(batch.linked,true,"approved artwork must be linked in same iteration: "+batch.batch);
}
const bootstrap=text("docs/PROJECT_BOOTSTRAP.md"),instructions=text("docs/PROJECT_INSTRUCTIONS_FOR_CHATGPT.txt"),
 agents=text("AGENTS.md");
for(const doc of [bootstrap,instructions,agents]){
 for(const required of ["MASTER_PLAN.md","PROJECT_DECISIONS.json"])
   assert(doc.includes(required),"new-chat instructions omitted "+required);
}
assert.deepEqual(
 [registry.records.length,...["DATA_READY","PARTIAL","INDEX_ONLY","DONE"].map(x=>registry.records.filter(r=>r.state===x).length)],
 [c.gameplayMechanics.currentContentRegistry.records,c.gameplayMechanics.currentContentRegistry.dataReady,
 c.gameplayMechanics.currentContentRegistry.partial,c.gameplayMechanics.currentContentRegistry.indexOnly,
 c.gameplayMechanics.currentContentRegistry.done],
 "contract statistics stale; update state together with source changes"
);
assert.equal(c.visualStyle.baselineApprovedCount,41);
const style=c.visualStyle;
const publication=style.currentReviewCheckpoint;
const linked=style.pendingApprovedBatches.filter(b=>b.publicationStatus==="LINKED").flatMap(b=>b.entries);
assert.equal(linked.length,publication.newIconsLinkedInSeeds);
assert.equal(linked.length,publication.currentlyInGit);
const active=registry.assets.filter(a=>a.visualReviewStatus==="APPROVED");
const revoked=registry.assets.filter(a=>a.visualReviewStatus==="REWORK");
assert.equal(active.length,style.baselineApprovedCount+linked.length);
assert.equal(style.currentlyApprovedStyleCount,active.length);
assert.equal(style.technicalPublishedAssetCount,registry.assets.length);
assert.equal(registry.assets.length,active.length+revoked.length);
assert.equal(revoked.length,4);
const frozen=Object.entries(style.frozenApprovedReferences);
assert.equal(frozen.length,97);
for(const [path,sha256] of frozen){
 assert.equal(active.find(a=>a.path===path)?.sha256,sha256,"original style reference hash changed: "+path);
 const bytes=readFileSync(new URL("../"+path,import.meta.url));
 assert.equal(createHash("sha256").update(bytes).digest("hex"),sha256,"actual approved image was overwritten: "+path);
}
for(const e of linked){
 const asset=active.find(a=>a.contentId===e.contentId);
 assert(asset&&asset.status==="VERIFIED");
 assert.equal(asset.path,e.path);
 assert.equal(asset.sha256,e.sha256);
 assert.equal(asset.gitBlob,e.gitBlob);
}
const revokedIDs=["focus-0001","focus-0002","focus-0003","focus-0004"];
assert.deepEqual(revoked.map(a=>a.contentId).sort(),revokedIDs);
assert.deepEqual([...c.visualStyle.historicIcons.F1.contentIds].sort(),revokedIDs);
assert.equal(c.visualStyle.historicIcons.F1.currentVisualDecision,"REWORK");
assert.equal(c.visualStyle.historicIcons.F1.eligibleForNewImport,false);
assert.equal(c.visualStyle.historicIcons.F1.eligibleForAutoIconSync,false);
assert.equal(c.visualStyle.historicIcons.F2.currentVisualDecision,"REWORK");
assert.equal(c.visualStyle.historicIcons.F2.published,false);
const targets=approvedIconTargets(registry,{"items-core":items,"rules-core":rules});
assert.deepEqual(targets.errors,[]);
assert.equal(targets.targets.size,active.length);
for(const id of revokedIDs){
 const asset=revoked.find(a=>a.contentId===id);
 assert(asset&&asset.status==="VERIFIED","keep legacy bytes, never confuse byte verification with artist approval");
 assert(asset.visualReviewDecision.includes("отозвано"));
 const record=registry.records.find(r=>r.id===id);
 const target=targets.targets.get(record.legacyKey);
 assert.equal(target?.assetId,id+"-v2-icon");
 assert.notEqual(target.img,"systems/hk-rpg/"+asset.path,"legacy artwork must not be selected");
 const path=new URL("../"+asset.path,import.meta.url);
 assert(existsSync(path),"keep legacy binary file used by existing worlds");
 assert.equal(createHash("sha256").update(readFileSync(path)).digest("hex"),asset.sha256);
}
for(const id of c.visualStyle.historicIcons.F2.contentIds){
 const row=registry.records.find(r=>r.id===id);
 const target=targets.targets.get(row.legacyKey);
 assert.equal(linked.find(e=>e.contentId===id)?.path,target?.img.replace("systems/hk-rpg/",""));
 assert(row.assets.length===1&&target,"only approved F2-v2 is available");
}
assert.equal(c.runtimeRules.noDuplicateItemArt,true);
assert.equal(c.visualStyle.duplicatePrevention.required,true);
const trackedItemArt=execFileSync("git",["ls-files","-z","--","assets/items/"],{encoding:"utf8"}).split("\0").filter(Boolean);
assert.deepEqual(itemArtErrors(registry,c.visualStyle.pendingApprovedBatches,trackedItemArt,p=>createHash("sha256").update(readFileSync(new URL("../"+p,import.meta.url))).digest("hex")),[],"duplicate or unaccounted item artwork");
console.log("Project contract valid: "+frozen.length+" frozen references, "+linked.length+
  " linked icons, "+revoked.length+" legacy foci, uniqueness guard active.");

assert.deepEqual(workStateErrors({state:json("docs/WORK_STATE.json"),decisions:c,manifest:system,exists:p=>existsSync(new URL("../"+p,import.meta.url))}),[],"cross-chat continuity contract");

for(const p of ["AGENTS.md","MASTER_PLAN.md","docs/PROJECT_BOOTSTRAP.md","docs/PROJECT_INSTRUCTIONS_FOR_CHATGPT.txt","docs/CHATGPT_HANDOFF.md","README.md"]){
 const active=text(p);
 assert(active.includes("WORK_STATE.json"),"missing current-state pointer: "+p);
 assert(!/^(?:\*\*)?(?:КОНТРОЛЬНАЯ ТОЧКА|Контрольная точка|Оперативная контрольная точка|Исторический релиз|Следующая незавершённая задача:)/m.test(active),"historical checkpoint in active instructions: "+p);
}
