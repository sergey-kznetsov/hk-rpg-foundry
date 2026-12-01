/* MP-03: one client cannot run unrelated world migrations in parallel.
 * This is not a distributed lock across Foundry clients. */
import test from "node:test";
import assert from "node:assert/strict";
import {acquireWorldMutation} from "../module/content/world-migration-guards.js";
import {readFileSync} from "node:fs";
const oldHooks=globalThis.Hooks;
globalThis.Hooks={once(){}};
const [{syncWorldContent,restoreWorldContent},{syncApprovedIcons},{syncApprovedDescriptions},
 {syncDocumentedEquipment},{syncManualActors}] = await Promise.all([
 import("../module/content/library-sync-api.js"),
 import("../module/content/approved-icon-sync.js"),
 import("../module/content/approved-description-sync.js"),
 import("../module/content/documented-equipment-sync.js"),
 import("../module/content/actor-enrichment.js")
]);
if(oldHooks===undefined)delete globalThis.Hooks;else globalThis.Hooks=oldHooks;
test("lock rejects overlapping mutations, releases exactly once and can be reacquired",()=>{
 assert.equal(acquireWorldMutation(""),null);
 const release=acquireWorldMutation("first");
 assert.equal(typeof release,"function");
 assert.equal(acquireWorldMutation("second"),null);
 assert.equal(release(),true);
 assert.equal(release(),false);
 const next=acquireWorldMutation("second");
 assert.equal(typeof next,"function");
 assert.equal(next(),true);
});
test("all six migration entry points fail closed before fetch while a world mutation owns the client",async()=>{
 const saved={game:globalThis.game,fetch:globalThis.fetch,ui:globalThis.ui};
 let fetched=0;
 const gm={id:"gm",isGM:true};
 globalThis.game={user:gm,users:{activeGM:gm},world:{id:"world"},system:{version:"0.4.98"},settings:{get(){throw Error("must not access settings");}}};
 globalThis.fetch=async()=>{fetched++;throw Error("must not fetch");};
 globalThis.ui={notifications:{warn(){},info(){},error(){}}};
 const release=acquireWorldMutation("held");
 try{
  assert.equal((await syncApprovedIcons({apply:true})).skipped,"world-mutation-busy");
  assert.equal((await syncApprovedDescriptions({apply:true})).skipped,"world-mutation-busy");
  assert.equal((await syncDocumentedEquipment({apply:true})).skipped,"world-mutation-busy");
  assert.equal((await syncManualActors({apply:true})).skipped,"world-mutation-busy");
  assert.equal((await syncWorldContent({apply:true})).blocked,"world-mutation-busy");
  assert.equal((await restoreWorldContent({apply:true,createdAt:"now"})).blocked,"world-mutation-busy");
  assert.equal(fetched,0);
 }finally{
  release();
  for(const [k,v]of Object.entries(saved)){if(v===undefined)delete globalThis[k];else globalThis[k]=v;}
 }
});
test("initial importer also uses the shared lock and rechecks managed identities",()=>{
 const source=readFileSync(new URL("../module/content/importer.js",import.meta.url),"utf8");
 assert.match(source,/acquireWorldMutation\("initial-import-"\+documentName\)/);
 assert.match(source,/sourceWorldChanged\(\)/);
});
