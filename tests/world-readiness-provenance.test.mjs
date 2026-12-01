import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {inspectWorldReadiness} from "../module/content/world-readiness.js";
import {summarizeWorldReadiness} from "../module/content/world-readiness-summary.js";
import {sourceDescriptionTargets} from "../module/content/approved-description-plan.js";

const json=path=>JSON.parse(readFileSync(new URL("../"+path,import.meta.url),"utf8"));
const registry=json("data/content-registry.json");
const seeds={"items-core":json("data/items-core.json"),"rules-core":json("data/rules-core.json")};
const templates=json("template.json");
const [key,source]=[...sourceDescriptionTargets(registry,seeds).targets][0];
const managed=(id,overrides={})=>({
 _id:id,name:source.name,type:source.type,
 img:source.img??"icons/svg/item-bag.svg",
 system:{...structuredClone(templates.Item[source.type]??{}),description:""},
 flags:{"hk-rpg":{sourceKey:key,contentId:source.id,importedAt:"2026-11-28"}},
 ...overrides
});
const inspect=world=>inspectWorldReadiness(registry,seeds,world,{templates});
const reasons=r=>r.migration.blockers.filter(x=>x.stage==="provenance").map(x=>x.reason);

test("unknown managed sourceKey cannot disappear behind trusted-looking contentId",()=>{
 const item=managed("SECRET_ITEM",{flags:{"hk-rpg":{
   sourceKey:"trait:SECRET_SOURCE:PRIVATE_ITEM",contentId:source.id,importedAt:"2026-11-28"
 }}});
 const world={items:[item],actors:[]},before=JSON.stringify(world);
 const report=inspect(world);
 assert.deepEqual(reasons(report),["unknown-managed-source-key"]);
 assert.equal(report.world.flaggedContentItems,1);
 assert.equal(report.world.provenManagedItems,0);
 assert.equal(report.world.unmatchedManagedItems,1);
 assert.equal(report.migration.descriptions.planned,0);
 assert.equal(report.migration.icons.planned,0);
 assert.equal(report.migration.blockers.some(x=>x.reason==="unknown-managed-source-key"),true);
 assert.equal(JSON.stringify(world),before);
});
test("embedded managed contentId without sourceKey needs review rather than name-based adoption",()=>{
 const item=managed("SECRET_EMBEDDED",{flags:{"hk-rpg":{
   contentId:source.id,importedAt:"2026-11-28"
 }}});
 const world={items:[],actors:[{_id:"SECRET_ACTOR",items:[item]}]};
 const report=inspect(world);
 assert.deepEqual(reasons(report),["missing-managed-source-key"]);
 assert.equal(report.world.embeddedItems,1);
 assert.equal(report.world.unmatchedManagedItems,1);
 assert.equal(report.world.provenManagedItems,0);
 assert.equal(report.migration.descriptions.planned,0);
 const [issue]=report.migration.blockers;
 assert.equal(issue.stage,"provenance");
 assert.equal(issue.parentId,"SECRET_ACTOR");
});
test("orphaned importedAt/sourceSynced evidence with neither identity key is surfaced",()=>{
 const a=managed("old",{flags:{"hk-rpg":{importedAt:"2026-11-28"}}});
 const b=managed("new",{flags:{"hk-rpg":{sourceSynced:true}}});
 const r=inspect({items:[a,b],actors:[]});
 assert.deepEqual(reasons(r),["unanchored-managed-provenance","unanchored-managed-provenance"]);
 assert.equal(r.world.unmatchedManagedItems,2);
});
test("sourceKey-only authentic legacy imports remain eligible for reviewed migration",()=>{
 const legacy=managed("legacy",{flags:{"hk-rpg":{
   sourceKey:key,importedAt:"2026-11-28"
 }}});
 const report=inspect({items:[legacy],actors:[]});
 assert.equal(report.world.unmatchedManagedItems,0);
 assert.equal(reasons(report).length,0);
 assert.equal(report.world.provenManagedItems,0,"missing contentId is not proven provenance");
 assert(report.migration.descriptions.inspected>=1);
});
test("unmanaged homebrew, unknown auxiliary flags and empty actor have no provenance blockers",()=>{
 const custom=managed("custom",{name:"Custom",flags:{}});
 const notes=managed("notes",{flags:{"hk-rpg":{gmNote:"Private"}}});
 const report=inspect({items:[custom,notes],actors:[{_id:"actor",items:[]}]});
 assert.equal(report.world.unmatchedManagedItems,0);
 assert.equal(report.migration.blockers.filter(x=>x.stage==="provenance").length,0);
});
test("a document without _id is never counted as provably managed",()=>{
 const withoutId=managed("temp");
 delete withoutId._id;
 const report=inspect({items:[withoutId],actors:[]});
 assert.equal(report.world.flaggedContentItems,1);
 assert.equal(report.world.provenManagedItems,0);
 assert(report.migration.blockers.some(x=>x.reason==="unproven-identity"));
});
test("shareable summary reports only fixed new reason labels and integer counts",()=>{
 const world={items:[
  managed("SECRET_1",{flags:{"hk-rpg":{sourceKey:"PRIVATE_SECRET_KEY",contentId:source.id,importedAt:"2026-11-29"}}}),
  managed("SECRET_2",{flags:{"hk-rpg":{contentId:"PRIVATE_CONTENT_ID"}}})
 ],actors:[{_id:"PRIVATE_ACTOR",items:[managed("SECRET_3",{flags:{"hk-rpg":{sourceSynced:true}}})]}]};
 const report=inspect(world),summary=summarizeWorldReadiness(report),serialized=JSON.stringify(summary);
 assert.equal(summary.privacySafe,true);
 assert.equal(summary.dryRun,true);
 assert.equal(summary.writeOperations,0);
 assert.equal(summary.world.unmatchedManagedItems,3);
 assert.equal(summary.migration.blockerReasons["unknown-managed-source-key"],1);
 assert.equal(summary.migration.blockerReasons["missing-managed-source-key"],1);
 assert.equal(summary.migration.blockerReasons["unanchored-managed-provenance"],1);
 for(const secret of ["SECRET_1","SECRET_2","SECRET_3","PRIVATE_ACTOR",
   "PRIVATE_SECRET_KEY","PRIVATE_CONTENT_ID"])
  assert(!serialized.includes(secret),"cannot share "+secret);
 assert(!serialized.includes("documentId"));
 assert(!serialized.includes("parentId"));
 assert(!serialized.includes("sourceKey"));
});
test("unknown non-string, whitespace-only keys fail closed; no source text is logged",()=>{
 const malformed=managed("malformed",{flags:{"hk-rpg":{sourceKey:{bad:"PRIVATE"},contentId:source.id}}});
 const empty=managed("empty",{flags:{"hk-rpg":{sourceKey:" ",contentId:source.id}}});
 const report=inspect({items:[malformed,empty],actors:[]});
 assert.deepEqual(reasons(report),["missing-managed-source-key","missing-managed-source-key"]);
 assert.equal(report.world.unmatchedManagedItems,2);
});
