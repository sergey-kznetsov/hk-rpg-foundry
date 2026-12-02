import {workStateErrors} from "../scripts/work-state-contract.mjs";
/* Continuity must not depend on hidden memory or an older answer in a chat. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {validateRegistry} from "../module/content/registry.js";
import {approvedIconTargets,planApprovedIconRepair} from "../module/content/approved-icon-plan.js";
const text=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const json=p=>JSON.parse(text(p));
const c=json("docs/PROJECT_DECISIONS.json");
const registry=json("data/content-registry.json");
const items=json("data/items-core.json"),rules=json("data/rules-core.json");
const seeds={"items-core":items,"rules-core":rules};
test("MASTER_PLAN.md preserves MP-1.0 and explicit owner amendments, including canonical repository",()=>{
 const hash=execFileSync("git",["hash-object","MASTER_PLAN.md"],{encoding:"utf8"}).trim();
 assert.equal(hash,"8b22390e47e6e8c27d893d6155d4aabd1d76603a");
 assert.match(text("MASTER_PLAN.md"),/Дополнение владельца 2026-12-01/);
 assert.match(text("MASTER_PLAN.md"),/AUDIT-013–016/);
 assert.match(text("MASTER_PLAN.md"),/обязательный аудит снаряжения, урона и Находок/);
 assert.equal(c.masterPlan.gitBlobSha,hash);
 assert.match(text("MASTER_PLAN.md"),/MP-00/);
 assert.equal(c.masterPlan.immutableExceptSeparateExplicitOwnerDecision,true);
});
test("standalone release contract pins the current owner-approved MASTER_PLAN addendum",()=>{
 const check=text("scripts/check_project_contract.mjs");
 assert.match(check,/8b22390e47e6e8c27d893d6155d4aabd1d76603a/);
 assert.doesNotMatch(check,/0c431fe78a2b614d8e1bfb4d2520bfff8b2fbed9/);
 assert.match(check,/AUDIT-013–016/);
});

test("each project chat has a fixed repo-first bootstrap including the source books",()=>{
 const docs=[
  text("AGENTS.md"),
  text("docs/PROJECT_BOOTSTRAP.md"),
  text("docs/PROJECT_INSTRUCTIONS_FOR_CHATGPT.txt")];
 for(const s of docs){
  assert.match(s,/MASTER_PLAN\.md/);
  assert.match(s,/PROJECT_DECISIONS\.json/);
 }
 assert.equal(c.sources.length,7);
 assert.match(c.priorityOrder[0],/MASTER_PLAN/);
 assert.equal(c.runtimeRules.allWorkOnMain,true);
 assert.equal(c.runtimeRules.noBranches,true);
 assert.equal(c.runtimeRules.noPR,true);
 assert.equal(c.runtimeRules.largeIterations,true);
});
test("source, gameplay, release state and live Foundry blocker stay honest",()=>{
 const version=json("system.json").version;
 assert.equal(c.releaseVersion,version);
 const counts=json("docs/WORK_STATE.json").content;
 assert.equal(counts.records,registry.records.length);
 assert.equal(counts.dataReady,registry.records.filter(r=>r.state==="DATA_READY").length);
 assert.equal(counts.partial,registry.records.filter(r=>r.state==="PARTIAL").length);
 assert.equal(counts.indexOnly,registry.records.filter(r=>r.state==="INDEX_ONLY").length);
 assert.equal(counts.done,0);
 assert.equal(c.gameplayMechanics.liveFoundry13Status,"BLOCKED");
 assert.deepEqual(validateRegistry(registry).errors,[]);
});
test("historic F1 binaries stay unselected while approved replacements are eligible",()=>{
 const active=registry.assets.filter(a=>a.visualReviewStatus==="APPROVED");
 const f1=registry.assets.filter(a=>a.visualReviewStatus==="REWORK");
 assert.equal(active.length,281);assert.equal(f1.length,4);
 assert.equal(registry.assets.length,285);
 assert(f1.every(x=>x.kind==="icon"&&x.status==="VERIFIED"));
 const {targets,errors}=approvedIconTargets(registry,seeds);
 assert.deepEqual(errors,[]);assert.equal(targets.size,281);
 for(const a of f1){
  const r=registry.records.find(r=>r.id===a.contentId);
  assert.equal(targets.get(r.legacyKey).assetId,r.id+"-v2-icon");
  assert.notEqual(items.items.focus.find(x=>x.name===r.name).img,"systems/hk-rpg/"+a.path);
  const x={_id:"old-"+r.id,type:"focus",name:r.name,img:"systems/hk-rpg/"+a.path,
    flags:{"hk-rpg":{sourceKey:r.legacyKey,contentId:r.id,importedAt:"2026-11-28"}}};
  assert.equal(planApprovedIconRepair(registry,seeds,{items:[x],actors:[]}).planned,0);
 }
});
test("a future chat cannot silently restore F1 artistic approval in registry",()=>{
 const edited=structuredClone(registry);
 for(const a of edited.assets.filter(a=>a.contentId.startsWith("focus-")))
   a.visualReviewStatus="APPROVED";
 const a=approvedIconTargets(edited,seeds);
 assert(a.errors.length>0,"reactivating old graphics alongside approved F1-v2 must fail");
 assert.equal(c.visualStyle.historicIcons.F1.currentVisualDecision,"REWORK");
 assert.equal(c.visualStyle.historicIcons.F2.currentVisualDecision,"REWORK");
});
test("owner decision mandates immediate publication and no next art batch before Git upload",()=>{
 assert.equal(c.runtimeRules.publishApprovedArtImmediately,true);
 assert.equal(c.visualStyle.immediatePublication.required,true);
 assert.equal(c.visualStyle.immediatePublication.sameIteration,true);
 assert.equal(c.visualStyle.immediatePublication.beforeNextArtBatch,true);
 assert.equal(c.visualStyle.immediatePublication.ownerManualUploadRequired,false);
 assert(c.masterPlan.amendmentHistory.some(a=>a.section==="MP-03/MP-04/MP-10/MP-11"),"controlled release owner amendment preserved");
 assert(c.masterPlan.amendmentHistory.some(a=>a.section==="MP-09/MP-11"),"preserve easy-art-approval amendment");
 assert(c.masterPlan.amendmentHistory.some(a=>a.section==="MP-09"),"preserve immediate-publication amendment");
 assert(c.masterPlan.amendmentHistory.some(a=>a.section==="MP-00"),"preserve canonical-repo amendment");
 assert(c.masterPlan.amendmentHistory.some(a=>a.section==="MP-03/MP-10/MP-11"),"preserve no-actions amendment");
 for(const path of ["MASTER_PLAN.md","AGENTS.md","docs/PROJECT_BOOTSTRAP.md","docs/extensions/MP-09-asset-approval.md"]){
  const s=text(path);
  assert.match(s,/немедленн|Немедленн/);
  assert.match(s,/main/);
  assert.match(s,/SHA256/);
 }
 for(const batch of c.visualStyle.pendingApprovedBatches.filter(b=>b.visualReviewStatus==="APPROVED")){
  assert.equal(batch.publicationStatus,"LINKED");
  assert.equal(batch.linked,true);
 }
 assert.equal(c.visualStyle.currentReviewCheckpoint.currentlyInGit,240);
 assert.equal(c.visualStyle.currentReviewCheckpoint.approvedPreparedUnpublished,0);
});

test("controlled Actions release is authorized, version-gated, and runs all local checks",()=>{
 assert.equal(c.runtimeRules.noGithubActions,false);
 assert.equal(c.runtimeRules.controlledReleaseGitHubActionsAllowed,true);
 assert.equal(c.runtimeRules.runCIOnlyOnSystemVersionChange,true);
 assert.equal(c.buildAndValidation.mode,"ONE_RELEASE_WORKFLOW_ON_VERSION_CHANGE");
 assert.equal(c.buildAndValidation.githubActionsAllowed,true);
 assert.deepEqual(c.buildAndValidation.activeWorkflowPaths,[".github/workflows/release.yml"]);
 for(const p of [".github/workflows/test.yml",".github/workflows/package.yml"])
  assert(!existsSync(new URL("../"+p,import.meta.url)),"legacy broad workflow remains inactive");
 const workflow=text(".github/workflows/release.yml"),script=text("scripts/verify_local.sh");
 assert(workflow.includes("system.json")&&workflow.includes("scripts/verify_local.sh --build"));
 assert(workflow.includes("contents: write"));
 for(const rule of ["tests/*.test.mjs","scripts/check_registry.mjs","scripts/audit_import_readiness.mjs","scripts/check_project_contract.mjs","scripts/package_system.py"])
  assert(script.includes(rule),"local check required in release: "+rule);
 assert.match(text("MASTER_PLAN.md"),/[Рр]азрешены GitHub Actions/);
});
test("art presentation is flexible and approval immediately triggers silent commit workflow",()=>{
 assert.equal(c.runtimeRules.artApprovalFlexiblePresentation,true);
 assert.equal(c.runtimeRules.noIntermediateArtTechnicalApprovals,true);
 assert.equal(c.visualStyle.quickApprovalWorkflow.approvalNeededBeforePublish,true);
 assert.equal(c.visualStyle.quickApprovalWorkflow.noExtraApprovalForTechnicalPublication,true);
 assert.equal(c.visualStyle.quickApprovalWorkflow.briefChat,true);
 for(const b of c.visualStyle.currentReviewCheckpoint.charmReviewBatches.filter(b=>["C3","C4"].includes(b.batch))){
  assert.equal(b.presentation.startsWith("FLEXIBLE"),true);
  assert.equal(b.sheetCounts,undefined);
 }
 assert.match(text("AGENTS.md"),/ПОКАЗАЛ/);
 assert.match(text("docs/extensions/MP-09-asset-approval.md"),/три действия/);
});

test("canonical GitHub repo is pinned in the master plan and new-chat entrypoints",()=>{
 const url="https://github.com/sergey-kznetsov/hk-rpg-foundry";
 assert.equal(c.repository,"sergey-kznetsov/hk-rpg-foundry");
 assert.equal(c.repositoryAccess.canonicalRepository,c.repository);
 assert.equal(c.repositoryAccess.canonicalUrl,url);
 assert.equal(c.repositoryAccess.cloneUrl,url+".git");
 assert.equal(c.repositoryAccess.branch,"main");
 assert.equal(c.repositoryAccess.supersededIncorrectRepository,"sergey-kznetsov/hollow-knight-rpg");
 for(const path of ["MASTER_PLAN.md","AGENTS.md","docs/PROJECT_BOOTSTRAP.md","docs/PROJECT_INSTRUCTIONS_FOR_CHATGPT.txt"])
  assert(text(path).includes(url),"canonical URL missing from "+path);
});

test("approved item artwork must always have source-backed descriptions in imported Item seeds",()=>{
 assert.equal(c.runtimeRules.itemDescriptionRequiredWithArt,true);
 assert.equal(c.runtimeRules.sourceBackedCompleteItemCard,true);
 assert.equal(c.runtimeRules.verifyItemDescriptionInFoundry,true);
 assert.equal(c.itemDescriptionContract.togetherWithArt,true);
 assert.equal(c.itemDescriptionContract.githubActionsAllowed,true);
 assert.equal(c.itemDescriptionContract.verifiedGitSeedState.activeApprovedAssets,281);
 const out=execFileSync(process.execPath,["scripts/audit_icon_descriptions.mjs"],{
  cwd:new URL("../",import.meta.url),encoding:"utf8"
 });
 assert.match(out,/Approved icon descriptions: 281\/281/);
 assert.match(text("MASTER_PLAN.md"),/Описание и полнота карточки/);
 assert.match(text("AGENTS.md"),/system\.description/);
 assert.match(text("scripts/verify_local.sh"),/audit_icon_descriptions\.mjs/);
 assert.equal(c.itemDescriptionContract.verifiedGitSeedState.verifiedInLiveFoundry,false);
});

test("book-based fields are mandatory for all documented Items, not only illustrated ones",()=>{
 const rule=c.itemDescriptionContract.allItemFields;
 assert.equal(rule.allItemsNotOnlyIllustrated,true);
 assert.equal(rule.noInventedFields,true);
 assert.equal(rule.allowEmptyEffectsArrayWhenNoNumericModifiers,true);
 assert.equal(rule.checkpoints.documentedItems,459);
 assert.equal(rule.checkpoints.approvedIllustratedItems,281);
 assert.equal(rule.checkpoints.dataReady,41);
 assert.equal(rule.checkpoints.partial,418);
 assert.equal(rule.checkpoints.foundryVerified,false);
 assert.equal(c.runtimeRules.allBookApplicableItemFieldsRequired,true);
 assert.equal(c.runtimeRules.explicitBookPageCheckRequired,true);
 const report=execFileSync(process.execPath,["scripts/audit_all_item_fields.mjs"],{
  cwd:new URL("../",import.meta.url),encoding:"utf8"
 });
 assert.match(report,/"explicitCount":557/);
 assert.match(report,/"illustrated":281/);
 assert.match(report,/"errors":0/);
 assert.match(text("MASTER_PLAN.md"),/Полный перенос всех полей из книги/);
 for(const p of ["AGENTS.md","docs/PROJECT_BOOTSTRAP.md","docs/PROJECT_INSTRUCTIONS_FOR_CHATGPT.txt"])
  assert.match(text(p),/audit_all_item_fields\.mjs/);
 assert.match(text("scripts/verify_local.sh"),/audit_all_item_fields\.mjs/);
});
test("three screenshot charms retain the verified rules and book-expanded Russian descriptions",()=>{
 const expected={
  "Великая Жадность":{rarity:"uncommon",marks:2,price:200,words:/50 за каждый Ранг/},
  "Великое Сердце":{rarity:"uncommon",marks:2,price:200,words:/максимум Сердец/},
  "Вращающаяся Шестерня":{rarity:"common",marks:2,price:100,words:/2 Припаса Славы/}
 };
 for(const [name,v] of Object.entries(expected)){
  const item=items.items.charm.find(x=>x.name===name);
  assert(item,"missing source-verified charm "+name);
  assert.equal(item.system.rarity,v.rarity);
  assert.equal(item.system.marks,v.marks);
  assert.equal(item.system.price,v.price);
  assert.match(item.system.description,v.words);
  assert.match(item.system.description,/Источник: The Unofficial Hollow Knight RPG/);
  assert(item.system.charmRules.effect.length>5);
 }
});

test("book-verified Path rank 1–3 descriptions contain the real source rules",()=>{
 const paths=rules.items.path;
 const cases=[
  ["Гвоздь",/Ранг 1.*Пробитие защиты.*Ранг 2.*Боевая стойка.*Ранг 3.*Военный мастер/s,29],
  ["Игла",/Ранг 1.*Быстрые удары.*Ранг 2.*Боевой танец.*Ранг 3.*Неприкасаемый/s,30],
  ["Клык",/Ранг 1.*Силовая атака.*Ранг 2.*Второе дыхание.*Ранг 3.*Контролируемая сила/s,31]
 ];
 for(const [name,pattern,page] of cases){
  const item=paths.find(x=>x.name===name);
  assert(item,"missing Path "+name);
  assert.match(item.system.description,pattern);
  assert.match(item.system.sourceLocator,new RegExp("с\\. "+page));
  assert.equal(item.system.rank,1);
 }
});

test("all 15 book Paths have rank-by-rank full descriptions and exact source page",()=>{
 const sourcePage={"Гвоздь":29,"Игла":30,"Клык":31,"Крюк":32,"Чрево":33,"Ракушка":34,
  "Праща":35,"Склянка":36,"Шпиль":37,"Плащ":38,"Грёзы":39,"Кошмары":40,
  "Цветение":41,"Шип":42,"Пыль":43};
 assert.equal(rules.items.path.length,15);
 assert.equal(c.itemDescriptionContract.allItemFields.checkpoints.bookVerifiedPathDescriptions.length,15);
 for(const item of rules.items.path){
  const n=sourcePage[item.name];
  assert(n,"unknown Path name "+item.name);
  for(const rank of [1,2,3])
   assert.match(item.system.description,new RegExp("Ранг "+rank),"rank "+rank+" missing for "+item.name);
  assert(item.system.description.includes("Источник:")&&item.system.description.includes(String(n)),"source citation must include page "+n+" for "+item.name);
  assert.match(item.system.sourceLocator,new RegExp("с\\. "+n));
  assert(item.system.description.length>250,"description too short for all three ranks: "+item.name);
 }
 assert.equal(c.itemDescriptionContract.allItemFields.checkpoints.foundryVerified,false);
});

test("restoration targets all current source-backed Items and preserves release checkpoint",async()=>{
 const {sourceDescriptionTargets}=await import("../module/content/approved-description-plan.js");
 const selected=sourceDescriptionTargets(registry,seeds);
 assert.deepEqual(selected.errors,[]);
 assert.equal(selected.approved,281);
 assert.equal(selected.targets.size,557);
 assert.equal(c.itemDescriptionContract.restorationImplementation.sourceBackedTargets,459);
 const manifest=json("system.json");
 assert.equal(manifest.version,c.releaseVersion);
 assert.match(manifest.version,/^\d+\.\d+\.\d+$/);
 assert(manifest.download.endsWith("/dist/hk-rpg-"+manifest.version+".zip"));
});

test("C3 61-64 final approved sheet is published with exact icons, all book-backed fields and no placeholders",()=>{
 const expected=[
  ["charm-0061","Тяжёлый Выпад","uncommon",1,"7794af6e9f1032c0a0ffceadc51e1c62b3adf5c0"],
  ["charm-0062","Элегия Куколки","rare",3,"32b521e9cae0648672c0adfdf0818f0bed9977a3"],
  ["charm-0063","Слава Охотника","common",2,"a48df86937777097f4f5e20d35508235d00a91d3"],
  ["charm-0064","Радость Мясника","rare",4,"ba99f12759c3d377a39f2c4b1d5a3870f66ee57b"]
 ];
 for(const [id,name,rarity,marks,blob] of expected){
  const entry=registry.records.find(x=>x.id===id);
  const a=registry.assets.find(x=>x.contentId===id && x.visualReviewStatus==="APPROVED");
  const item=items.items.charm.find(x=>x.name===name);
  assert(entry&&a&&item,"missing C3 item "+id);
  assert.deepEqual(entry.assets,[id+"-icon"]);
  assert.equal(a.gitBlob,blob);
  assert.equal(item.img,"systems/hk-rpg/"+a.path);
  assert.equal(item.system.rarity,rarity);
  assert.equal(item.system.marks,marks);
  assert.equal(item.system.charmRules.category,"combat");
  assert(item.system.charmRules.effect.length>20);
  assert(item.system.description.length>400);
  assert.match(item.system.description,/Источник:.*RUS v1\.8.*81/);
  assert.equal(item.system.manualResolution,true);
 }
 assert.equal(c.visualStyle.currentReviewCheckpoint.approvedTotal,240);
 assert.equal(c.visualStyle.currentReviewCheckpoint.remainingUnapproved,0);
 assert.equal(c.visualStyle.currentReviewCheckpoint.nextReviewContentId,null);
 assert.equal(c.visualStyle.currentReviewCheckpoint.charmReviewBatches.find(x=>x.batch==="C3").linkedCount,30);
 assert.equal(c.visualStyle.pendingApprovedBatches.find(x=>x.batch==="C3-61-64-v2").sourceGitBlob,"218cb12f0a30126c453b0ee1393e29a390f57124");
});

test("C3 65-68 exact approved icons and source-backed cards",()=>{
 const expected=[["charm-0065","Отдача","2e6b0be7753b2e585c0d4f83bf2ec7d85f0fc1c3","common",1],["charm-0066","Доблесть Дикаря","a202dc5c75c0fa6b8dd5599a6942e877e25f1191","uncommon",3],["charm-0067","Теневой Гвоздь","5e265a2bc86a82be09ac469f857b51997571f805","rare",2],["charm-0068","Дань Убийце","1d9ec568101c33ecffc957483abe12c1569df824","rare",3]];
 for(const [id,name,blob,rarity,marks] of expected){
  const row=registry.records.find(x=>x.id===id),a=registry.assets.find(x=>x.contentId===id&&x.visualReviewStatus==="APPROVED"),item=items.items.charm.find(x=>x.name===name);
  assert(row&&a&&item);assert.equal(row.state,"PARTIAL");assert.deepEqual(row.assets,[id+"-icon"]);assert.equal(a.gitBlob,blob);assert.equal(item.img,"systems/hk-rpg/"+a.path);assert.equal(item.system.rarity,rarity);assert.equal(item.system.marks,marks);assert.equal(item.system.manualResolution,true);assert.match(item.system.description,/Источник:.*RUS v1\.8.*82/);assert(item.system.description.length>250);
 }
 assert.equal(c.visualStyle.pendingApprovedBatches.find(x=>x.batch==="C3-65-68-v1").sourceGitBlob,"5fb1f56a9927e1a3452e54857178b6ebfc3d761c");
});

test("C3 69-72 links the exact approved third sheet to four source-backed charm cards", () => {
 const batch = c.visualStyle.pendingApprovedBatches.find(x => x.batch === "C3-69-72-v3");
 assert.equal(batch.sourceGitBlob, "594d79656ef12cc24346485f0a363b59596650f6");
 assert.equal(batch.visualReviewStatus, "APPROVED");
 assert.equal(batch.publicationStatus, "LINKED");
 const expected = [
  ["Метка Гордости", "rare", 3, 300, { meleeRangeBonus: 1 }],
  ["Длинный Гвоздь", "uncommon", 2, 200, { grantsReach: true }],
  ["Быстрый Удар", "rare", 3, 300, { attackOrdinal: 2, extraStaminaReduction: 1 }],
  ["Удар Души", "uncommon", 2, 200, { maxSpentSoul: 2, range: 4, choiceRequired: true }],
 ];
 assert.deepEqual(batch.entries.map(x => x.contentId), ["charm-0069", "charm-0070", "charm-0071", "charm-0072"]);
 for (const [index, [name, rarity, marks, price, rules]] of expected.entries()) {
  const entry = batch.entries[index];
  const row = registry.records.find(x => x.id === entry.contentId);
  const item = items.items.charm.find(x => x.name === name);
  assert.equal(entry.name, name);
  assert.equal(row.state, "PARTIAL");
  assert.deepEqual(row.assets, [entry.contentId + "-icon"]);
  assert.equal(item.img, "systems/hk-rpg/" + entry.path);
  assert.deepEqual([item.system.rarity, item.system.marks, item.system.price], [rarity, marks, price]);
  assert.equal(item.system.priceMode, rarity === "rare" ? "gm-only" : "regular");
  assert.equal(item.system.manualResolution, true);
  assert.match(item.system.description, /Источник:.*RUS v1\.8.*82/);
  for (const [key, value] of Object.entries(rules)) assert.equal(item.system.charmRules[key], value);
 }
});

test("C3 73-82 keeps the exact approved 5-by-2 sheet and its ten source-backed links", () => {
 const batch = c.visualStyle.pendingApprovedBatches.find(x => x.batch === "C3-73-82-v1");
 assert.equal(batch.sourceGitBlob, "580b6ab7d48b4507fc11ab0be96b30be55a38b93");
 assert.equal(execFileSync("git", ["hash-object", batch.sourceFile], { encoding: "utf8" }).trim(), batch.sourceGitBlob);
 assert.equal(batch.visualReviewStatus, "APPROVED");
 assert.equal(batch.publicationStatus, "LINKED");
 assert.deepEqual(batch.entries.map(x => x.contentId),
  Array.from({ length: 10 }, (_, index) => "charm-" + String(73 + index).padStart(4, "0")));
 for (const [index, entry] of batch.entries.entries()) {
  const row = registry.records.find(x => x.id === entry.contentId);
  const item = items.items.charm.find(x => x.name === entry.name);
  assert.equal(row.name, entry.name);
  assert.deepEqual(row.assets, [entry.contentId + "-icon"]);
  assert.equal(row.state, "PARTIAL");
  assert.equal(item.img, "systems/hk-rpg/" + entry.path);
  assert.equal(item.system.manualResolution, true);
  assert.match(item.system.description, new RegExp("Источник: RUS v1\\.8, с\\. " + (index < 2 ? 82 : 83)));
  assert(item.system.description.length > 190);
 }
});

test("C3 83-90 links the final eight charms and advances the queue to C4", () => {
 const checkpoint = c.visualStyle.currentReviewCheckpoint;
 const c3 = checkpoint.charmReviewBatches.find(x => x.batch === "C3");
 assert.deepEqual([c3.approvedCount, c3.linkedCount, c3.remainingCount], [30, 30, 0]);
 assert.equal(c3.visualReviewStatus, "APPROVED");
 assert.equal(c3.lastContentId, "charm-0090");
 assert.equal(checkpoint.charmReviewBatches.find(x => x.batch === "C4").firstContentId, "charm-0091");
 const batch = c.visualStyle.pendingApprovedBatches.find(x => x.batch === "C3-83-90-v1");
 assert.equal(batch.sourceGitBlob, "74eb36a44570fb83103d7b09c53bebddb1c278c3");
 assert.equal(execFileSync("git", ["hash-object", batch.sourceFile], { encoding: "utf8" }).trim(), batch.sourceGitBlob);
 assert.equal(batch.visualReviewStatus, "APPROVED");
 assert.equal(batch.publicationStatus, "LINKED");
 assert.deepEqual(batch.entries.map(x => x.contentId),
  Array.from({ length: 8 }, (_, index) => "charm-" + String(83 + index).padStart(4, "0")));
 for (const [index, entry] of batch.entries.entries()) {
  const row = registry.records.find(x => x.id === entry.contentId);
  const item = items.items.charm.find(x => x.name === entry.name);
  assert.equal(row.name, entry.name);
  assert.equal(row.state, "PARTIAL");
  assert.deepEqual(row.assets, [entry.contentId + "-icon"]);
  assert.equal(item.img, "systems/hk-rpg/" + entry.path);
  assert.equal(item.system.manualResolution, true);
  assert.match(item.system.description, new RegExp("Источник: RUS v1\\.8, с\\. " + (index === 0 ? 83 : 84)));
 }
});

test("C4 91-100 publishes the exact first sheet and preserves the documented path requirements", () => {
 const batch = c.visualStyle.pendingApprovedBatches.find(x => x.batch === "C4-91-100-v1");
 assert.equal(batch.sourceGitBlob, "e80392a0ba9089afde2af0674ab7abad2c0d88d6");
 assert.equal(execFileSync("git", ["hash-object", batch.sourceFile], { encoding: "utf8" }).trim(), batch.sourceGitBlob);
 assert.equal(batch.visualReviewStatus, "APPROVED");
 assert.equal(batch.publicationStatus, "LINKED");
 assert.deepEqual(batch.entries.map(x => x.contentId),
  Array.from({ length: 10 }, (_, index) => "charm-" + String(91 + index).padStart(4, "0")));
 for (const [index, entry] of batch.entries.entries()) {
  const row = registry.records.find(x => x.id === entry.contentId);
  const item = items.items.charm.find(x => x.name === entry.name);
  assert.equal(row.name, entry.name);
  assert.deepEqual(row.assets, [entry.contentId + "-icon"]);
  assert.equal(row.state, "PARTIAL");
  assert.equal(item.img, "systems/hk-rpg/" + entry.path);
  assert.equal(item.system.manualResolution, true);
  assert.match(item.system.description, new RegExp("Источник: RUS v1\\.8, с\\. " + (index < 4 ? 84 : 85)));
 }
 const gift = items.items.charm.find(x => x.name === "Дар Святого").system;
 assert.deepEqual(gift.charmRules.requirements.paths, [{ label: "Исцеления", contentId: null }]);
 assert.match(gift.description, /1 Ранг Исцеления.*проверяет Мастер/);
});

test("C4 101-110 links the exact second sheet and keeps unspecified costs unresolved", () => {
 const batch = c.visualStyle.pendingApprovedBatches.find(x => x.batch === "C4-101-110-v1");
 assert.equal(batch.sourceGitBlob, "56fc3fa5e02e88da13e641a34ed3b2c74188cb55");
 assert.equal(execFileSync("git", ["hash-object", batch.sourceFile], { encoding: "utf8" }).trim(), batch.sourceGitBlob);
 assert.equal(batch.visualReviewStatus, "APPROVED");
 assert.equal(batch.publicationStatus, "LINKED");
 assert.deepEqual(batch.entries.map(x => x.contentId),
  Array.from({ length: 10 }, (_, index) => "charm-" + String(101 + index).padStart(4, "0")));
 const pages = [85, 85, 86, 86, 86, 86, 86, 75, 77, 78];
 for (const [index, entry] of batch.entries.entries()) {
  const row = registry.records.find(x => x.id === entry.contentId);
  const item = items.items.charm.find(x => x.name === entry.name);
  assert.equal(row.name, entry.name);
  assert.deepEqual(row.assets, [entry.contentId + "-icon"]);
  assert.equal(row.state, "PARTIAL");
  assert.equal(item.img, "systems/hk-rpg/" + entry.path);
  assert.equal(item.system.manualResolution, true);
  assert.match(item.system.description, new RegExp("Источник: RUS v1\\.8, с\\. " + pages[index]));
 }
 const impulse = items.items.charm.find(x => x.name === "Порыв Души").system;
 assert.equal(impulse.charmRules.essenceCost, null);
 assert.match(impulse.description, /Сущности в записи не указано/);
});

test("C4 111-116 links the final approved sheet, with death examples still resolved manually", () => {
 const checkpoint = c.visualStyle.currentReviewCheckpoint;
 const c4 = checkpoint.charmReviewBatches.find(x => x.batch === "C4");
 assert.deepEqual([c4.visualReviewStatus, c4.approvedCount, c4.linkedCount, c4.remainingCount], ["APPROVED", 26, 26, 0]);
 assert.equal(checkpoint.nextReviewBatch, null);
 assert.equal(checkpoint.nextReviewContentId, null);
 assert.deepEqual([checkpoint.approvedTotal, checkpoint.currentlyInGit, checkpoint.remainingUnapproved], [240, 240, 0]);
 const batch = c.visualStyle.pendingApprovedBatches.find(x => x.batch === "C4-111-116-v1");
 assert.equal(batch.sourceGitBlob, "2bac8e68f40d804238e4badc86e77eed07e30d01");
 assert.equal(execFileSync("git", ["hash-object", batch.sourceFile], { encoding: "utf8" }).trim(), batch.sourceGitBlob);
 assert.equal(batch.visualReviewStatus, "APPROVED");
 assert.equal(batch.publicationStatus, "LINKED");
 assert.deepEqual(batch.entries.map(x => x.contentId), Array.from({ length: 6 }, (_, index) => "charm-0" + (111 + index)));
 const pages = [80, 86, 74, 74, 74, 74];
 for (const [index, entry] of batch.entries.entries()) {
  const row = registry.records.find(x => x.id === entry.contentId);
  const item = items.items.charm.find(x => x.name === entry.name);
  assert.equal(row.name, entry.name);
  assert.deepEqual(row.assets, [entry.contentId + "-icon"]);
  assert.equal(row.state, "PARTIAL");
  assert.equal(item.img, "systems/hk-rpg/" + entry.path);
  assert.equal(item.system.manualResolution, true);
  assert.match(item.system.description, new RegExp("Источник: RUS v1\\.8, с\\. " + pages[index]));
  if (index >= 2) {
   assert.equal(item.system.charmRules.example, true);
   assert.deepEqual([item.system.rarity, item.system.price, item.system.priceMode], [null, null, "unspecified"]);
  }
 }
});

test("cross-chat continuity: current state and source pins match active policy",()=>{
 const state=json("docs/WORK_STATE.json"), manifest=json("system.json");
 const validate=()=>workStateErrors({state,decisions:c,manifest,exists:p=>existsSync(new URL("../"+p,import.meta.url))});
 assert.deepEqual(validate(),[]);
 state.blocks[0].status="ACCEPTED";delete state.blocks[0].acceptance;
 assert(validate().some(e=>e.includes("accepted block without acceptance evidence")));
});

test("active instructions point only to current state, not old checkpoints",()=>{
for(const p of ["AGENTS.md","MASTER_PLAN.md","docs/PROJECT_BOOTSTRAP.md","docs/PROJECT_INSTRUCTIONS_FOR_CHATGPT.txt","docs/CHATGPT_HANDOFF.md","README.md"]){
 const active=text(p);
 assert(active.includes("WORK_STATE.json"),"missing current-state pointer: "+p);
 assert(!/^(?:\*\*)?(?:КОНТРОЛЬНАЯ ТОЧКА|Контрольная точка|Оперативная контрольная точка|Исторический релиз|Следующая незавершённая задача:)/m.test(active),"historical checkpoint in active instructions: "+p);
}
});
