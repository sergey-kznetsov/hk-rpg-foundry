#!/usr/bin/env node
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
 "noUnlicensedThirdPartyArtOrLongSourceText"])
 assert.equal(c.runtimeRules[k],true,"contract must retain "+k);
for(const p of ["AGENTS.md","docs/PROJECT_BOOTSTRAP.md",
 "docs/PROJECT_INSTRUCTIONS_FOR_CHATGPT.txt",
 "docs/extensions/MP-09A-ICON-STYLE-REFERENCE.md","docs/IMPLEMENTATION_STATUS.md"])
 assert(existsSync(new URL("../"+p,import.meta.url)),"missing project context file "+p);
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
assert.equal(c.visualStyle.currentlyApprovedStyleCount,95);
assert.equal(c.visualStyle.technicalPublishedAssetCount,99);
assert.equal(registry.assets.length,99);
const active=registry.assets.filter(a=>a.visualReviewStatus==="APPROVED");
const revoked=registry.assets.filter(a=>a.visualReviewStatus==="REWORK");
assert.equal(active.length,95);
assert.equal(revoked.length,4);
assert.equal(Object.keys(c.visualStyle.frozenApprovedReferences??{}).length,41);
for(const a of active.filter(a=>!a.contentId.startsWith("charm-"))){
 assert.equal(c.visualStyle.frozenApprovedReferences[a.path],a.sha256,"original style reference hash changed: "+a.path);
 const bytes=readFileSync(new URL("../"+a.path,import.meta.url));
 assert.equal(createHash("sha256").update(bytes).digest("hex"),a.sha256,"actual approved image was overwritten: "+a.path);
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
assert.equal(targets.targets.size,95,"revoked graphics must NOT be considered approved");
for(const id of revokedIDs){
 const asset=revoked.find(a=>a.contentId===id);
 assert(asset&&asset.status==="VERIFIED","keep legacy bytes, never confuse byte verification with artist approval");
 assert(asset.visualReviewDecision.includes("отозвано"));
 const item=items.items.focus.find(x=>registry.records.some(r=>r.id===id&&r.name===x.name));
 assert(item&&!Object.hasOwn(item,"img"),"revoked art must not be used by new imports");
 assert(!targets.targets.has(registry.records.find(r=>r.id===id).legacyKey));
 const path=new URL("../"+asset.path,import.meta.url);
 assert(existsSync(path),"keep legacy binary file used by existing worlds");
 assert.equal(createHash("sha256").update(readFileSync(path)).digest("hex"),asset.sha256);
}
for(const id of c.visualStyle.historicIcons.F2.contentIds){
 const row=registry.records.find(r=>r.id===id);
 assert(row&&row.assets.length===0,"F2 still needs new consistent-style approval");
}
for(const a of active){
 assert(a.contentId.startsWith("weapon-")||a.contentId.startsWith("shield-")||a.contentId.startsWith("armor-")||a.contentId.startsWith("charm-"),
   "new published icon requires explicit update of cross-chat contract and tests");
}
assert.equal(c.runtimeRules.noDuplicateItemArt,true);
assert.equal(c.visualStyle.duplicatePrevention.required,true);
const trackedItemArt=execFileSync("git",["ls-files","-z","--","assets/items/"],{encoding:"utf8"}).split("\0").filter(Boolean);
assert.deepEqual(itemArtErrors(registry,c.visualStyle.pendingApprovedBatches,trackedItemArt,p=>createHash("sha256").update(readFileSync(new URL("../"+p,import.meta.url))).digest("hex")),[],"duplicate or unaccounted item artwork");
console.log("Project contract valid: 41 frozen references, 54 linked charms, 4 revoked foci, uniqueness guard active.");
