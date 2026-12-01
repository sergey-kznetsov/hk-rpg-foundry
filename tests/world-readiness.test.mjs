import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {inspectWorldReadiness,previewWorldReadiness} from "../module/content/world-readiness.js";
import {summarizeWorldReadiness} from "../module/content/world-readiness-summary.js";
import {sourceDescriptionTargets} from "../module/content/approved-description-plan.js";
const json=p=>JSON.parse(readFileSync(new URL("../"+p,import.meta.url),"utf8"));
const registry=json("data/content-registry.json");
const seeds={"items-core":json("data/items-core.json"),"rules-core":json("data/rules-core.json")};
const templates=json("template.json");
const targets=sourceDescriptionTargets(registry,seeds);
const clone=x=>structuredClone(x);
const make=(key,t,id,overrides={})=>({
 _id:id,type:t.type,name:t.name,img:t.img??"icons/svg/item-bag.svg",
 system:{...clone(templates.Item[t.type]??{}),description:"",
  notes:"Пользовательские заметки остаются",equipped:true},
 flags:{"hk-rpg":{sourceKey:key,contentId:t.id,importedAt:"2026-11-29"}},
 ...overrides
});
const first=[...targets.targets.entries()][0];
const fixture=()=>{
 const all=[...targets.targets.entries()].map(([key,t],i)=>make(key,t,"item-"+i));
 return {items:all,actors:[]};
};
test("all 459 Item targets and 281 approved icons get a write-free source preflight",()=>{
 const world=fixture(),before=JSON.stringify(world);
 const report=inspectWorldReadiness(registry,seeds,world,{templates});
 assert.equal(report.dryRun,true);assert.equal(report.writeOperations,0);
 assert.equal(report.foundryE2EVerified,false);
 assert.equal(report.source.itemCards,459);
 assert.equal(report.source.approvedIcons,281);
 assert.deepEqual(report.source.sourceErrors,[]);
 assert.equal(report.world.libraryItems,459);
 assert.equal(report.world.actors,0);
 assert.equal(report.world.provenManagedItems,459);
 assert.equal(report.migration.descriptions.inspected,459);
 assert.equal(report.migration.descriptions.planned,459);
 assert.equal(report.migration.icons.planned,0);
 assert.equal(report.migration.blockers.length,0);
 assert.equal(report.requiresWorldBackupBeforeApply,true);
 assert.equal(report.liveFoundryVerificationRequired,true);
 assert.equal(JSON.stringify(world),before);
});
test("preflight preserves the exact 15 open book questions, never guesses rarity or Hunger",()=>{
 const r=inspectWorldReadiness(registry,seeds,{items:[],actors:[]},{templates});
 assert.equal(r.source.unresolvedBookFacts,15);
 const q=r.source.reviewQueue;
 assert.equal(q.filter(x=>x.reason==="hunger-unprinted").length,10);
 assert.equal(q.filter(x=>x.reason==="rarity-unprinted").length,4);
 assert.equal(q.filter(x=>x.reason==="source-locator-unverified").length,1);
 assert.deepEqual(q.filter(x=>x.reason==="rarity-unprinted").map(x=>x.contentId),
   ["charm-0113","charm-0114","charm-0115","charm-0116"]);
 assert(q.some(x=>x.contentId==="condition-0007"&&x.name==="Сбит с ног"));
 assert(q.some(x=>x.contentId==="trait-0116"&&x.name==="Воздушный"));
 assert.equal(r.migration.descriptions.planned,0);
 assert.equal(r.migration.icons.planned,0);
});
test("world preflight counts untrusted custom Items, duplicate identities and custom descriptions without modifying any",()=>{
 const [key,t]=first;
 const original=make(key,t,"one");
 const custom=make(key,t,"copy");
 custom.system.description="Авторский текст Мастера";
 const independent={_id:"homebrew",name:"Свой предмет",type:"trait",system:{notes:"don't touch"}};
 const mismatch=make(key,t,"invalid");
 mismatch.flags["hk-rpg"].contentId="trait-9999";
 const world={items:[original,independent],actors:[
  {_id:"bug-a",items:[custom,mismatch]}
 ]};
 const before=JSON.stringify(world);
 const r=inspectWorldReadiness(registry,seeds,world,{templates});
 assert.equal(r.world.libraryItems,2);
 assert.equal(r.world.embeddedItems,2);
 assert.equal(r.world.flaggedContentItems,3);
 assert.equal(r.world.provenManagedItems,2); // forged contentId is never treated as proven
 assert(r.migration.descriptions.protectedDescriptions>=1);
 assert(r.migration.blockers.some(c=>c.reason==="unproven-identity"));
 assert.equal(JSON.stringify(world),before);
});
test("approved image changed by a GM stays untouched and is reported, no auto-repair",()=>{
 const found=[...targets.targets.entries()].find(([,t])=>t.img);
 assert(found);
 const [key,t]=found,edited=make(key,t,"edited",{img:"my-campaign/art-custom.webp"});
 const r=inspectWorldReadiness(registry,seeds,{items:[edited],actors:[]},{templates});
 assert.equal(r.migration.icons.planned,0);
 assert(r.migration.icons.conflicts.some(x=>x.reason==="custom-art-preserved"));
 assert.equal(edited.img,"my-campaign/art-custom.webp");
});
test("GM-only API performs fetches and snapshot reads but no settings or document writes",async()=>{
 const prior={game:globalThis.game,fetch:globalThis.fetch};
 let reads=0,updates=0,settings=0;
 const docs=[...targets.targets.entries()].slice(0,2).map(([key,t],i)=>make(key,t,"doc-"+i));
 globalThis.game={user:{id:"gm",isGM:true},users:{activeGM:{id:"gm"}},
  items:docs.map(x=>({toObject(){reads++;return clone(x);},update(){updates++;throw Error("should never write");}})),
  actors:[],settings:{set(){settings++;throw Error("should never back up or write");}}};
 globalThis.fetch=async url=>{
  const name=String(url).match(/\/data\/([a-z-]+)\.json$/)?.[1];
  const obj=name==="content-registry"?registry:name==="items-core"?seeds["items-core"]:
    name==="rules-core"?seeds["rules-core"]:String(url).endsWith("/template.json")?templates:null;
  return obj?{ok:true,json:async()=>clone(obj)}:{ok:false,status:404};
 };
 try{
  const r=await previewWorldReadiness();
  assert.equal(r.dryRun,true);assert.equal(r.writeOperations,0);assert.equal(reads,2);
  assert.equal(r.source.itemCards,459);assert.equal(updates,0);assert.equal(settings,0);
  globalThis.game.user={id:"player",isGM:false};
  globalThis.fetch=async()=>{throw Error("unauthorized fetch");};
  assert.equal((await previewWorldReadiness()).skipped,"not-active-gm");
 }finally{
  if(prior.game===undefined)delete globalThis.game;else globalThis.game=prior.game;
  if(prior.fetch===undefined)delete globalThis.fetch;else globalThis.fetch=prior.fetch;
 }
});
test("invalid world snapshot fails closed without mutations",()=>{
 assert.throws(()=>inspectWorldReadiness(registry,seeds,{items:null,actors:[]}),/requires registry/);
 assert.throws(()=>inspectWorldReadiness(registry,seeds,null),/requires registry/);
});
test("public Foundry API only exposes an explicit preview, not automatic startup preflight",()=>{
 const hk=readFileSync(new URL("../module/hk.js",import.meta.url),"utf8");
 assert(hk.includes("previewWorldReadiness: () => previewWorldReadiness()"));
 assert(hk.includes("previewWorldReadinessSummary: () => previewWorldReadiness({summaryOnly:true})"));
 assert(!hk.includes("await previewWorldReadiness({apply:true"));
});

test("shareable world readiness summary contains only counts and fixed reason labels",()=>{
 const [key,target]=first;
 const userItem=make(key,target,"SECRET_ITEM_ID");
 userItem.system.description="PRIVATE MASTER NOTES";
 userItem.img="private/campaign/portrait-secret.webp";
 const report=inspectWorldReadiness(registry,seeds,{items:[userItem],actors:[]},{templates});
 report.migration.blockers.push({id:"SECRET_ACTOR_ID",reason:"secret-custom-conflict"});
 report.source.reviewQueue.push({name:"PRIVATE EXTRA SOURCE",reason:"private-reason"});
 const summary=summarizeWorldReadiness(report),packed=JSON.stringify(summary);
 assert.equal(summary.format,"HKRPG_READINESS_SUMMARY_V1");
 assert.equal(summary.privacySafe,true);
 assert.equal(summary.dryRun,true);
 assert.equal(summary.writeOperations,0);
 assert.equal(summary.foundryE2EVerified,false);
 assert.equal(summary.source.itemCards,459);
 assert.equal(summary.source.approvedIcons,281);
 assert.equal(summary.source.reviewReasons["hunger-unprinted"],10);
 assert.equal(summary.source.reviewReasons["rarity-unprinted"],4);
 assert.equal(summary.source.reviewReasons["source-locator-unverified"],1);
 assert.equal(summary.source.reviewReasons.other,1);
 assert.equal(summary.migration.blockerReasons.other,1);
 for(const secret of ["SECRET_ITEM_ID","SECRET_ACTOR_ID","PRIVATE MASTER NOTES",
    "portrait-secret","PRIVATE EXTRA SOURCE","private-reason","secret-custom-conflict"])
   assert.equal(packed.includes(secret),false,"must not disclose: "+secret);
 assert.equal(packed.includes("reviewQueue"),false);
 assert.equal(packed.includes("documentId"),false);
 assert.equal(packed.includes("patch"),false);
});
test("shareable summary rejects non-dry-run, inconsistent or incomplete reports",()=>{
 const report=inspectWorldReadiness(registry,seeds,{items:[],actors:[]},{templates});
 assert.throws(()=>summarizeWorldReadiness({...report,writeOperations:1}),/read-only/);
 assert.throws(()=>summarizeWorldReadiness({...report,foundryE2EVerified:true}),/unverified/);
 assert.throws(()=>summarizeWorldReadiness({...report,world:{...report.world,actors:-1}}),/invalid readiness count/);
 assert.throws(()=>summarizeWorldReadiness({...report,migration:{...report.migration,blockers:null}}),/missing readiness entries/);
});
test("GM shareable API never logs raw conflicts or changes world documents",async()=>{
 const prior={game:globalThis.game,fetch:globalThis.fetch,log:console.log};
 const [key,target]=first;
 const item=make(key,target,"SECRET_ITEM_ID");
 item.system.description="PRIVATE MASTER NOTES";
 item.img="private/portrait-secret.webp";
 let writes=0,fetches=0;
 const logs=[];
 globalThis.game={user:{id:"gm",isGM:true},users:{activeGM:{id:"gm"}},
  items:[{toObject(){return clone(item);},update(){writes++;throw Error("forbidden");}}],
  actors:[],settings:{set(){writes++;throw Error("forbidden");}}};
 globalThis.fetch=async url=>{
  fetches++;
  const name=String(url).match(/\/data\/([a-z-]+)\.json$/)?.[1];
  const obj=name==="content-registry"?registry:name==="items-core"?seeds["items-core"]:
    name==="rules-core"?seeds["rules-core"]:String(url).endsWith("/template.json")?templates:null;
  return obj?{ok:true,json:async()=>clone(obj)}:{ok:false,status:404};
 };
 console.log=(...args)=>logs.push(args);
 try{
  const shared=await previewWorldReadiness({summaryOnly:true});
  assert.equal(shared.privacySafe,true);
  assert.equal(shared.writeOperations,0);
  assert.equal(writes,0);
  assert.equal(fetches,4);
  assert.equal(JSON.stringify(logs).includes("PRIVATE MASTER NOTES"),false);
  assert.equal(JSON.stringify(logs).includes("portrait-secret"),false);
  assert.equal(JSON.stringify(logs).includes("SECRET_ITEM_ID"),false);
  globalThis.game.user={id:"player",isGM:false};
  globalThis.fetch=async()=>{throw Error("player must not load source");};
  assert.equal((await previewWorldReadiness({summaryOnly:true})).skipped,"not-active-gm");
 }finally{
  if(prior.game===undefined)delete globalThis.game;else globalThis.game=prior.game;
  if(prior.fetch===undefined)delete globalThis.fetch;else globalThis.fetch=prior.fetch;
  console.log=prior.log;
 }
});

test("MP03: 1044 field-plan conflicts are NOT automatically 1044 broken descriptions",()=>{
 const r=inspectWorldReadiness(registry,seeds,{items:[],actors:[]},{templates});
 r.migration.descriptions.conflicts=Array.from({length:1044},(_,i)=>({
  reason:i<920?"custom-rule-field-preserved":i<1020?"custom-description-preserved":"unproven-identity",
  documentId:"PRIVATE_WORLD_ID_"+i,
  current:"PRIVATE CAMPAIGN RULE VALUE",
  path:i<920?"system.attack.quality":"system.description"
 }));
 r.migration.icons.conflicts=[
  {reason:"custom-art-preserved",img:"PRIVATE_PORTRAIT_URL"},
  {reason:"unknown-private-reason",img:"PRIVATE_PORTRAIT_URL"}
 ];
 const sum=summarizeWorldReadiness(r);
 assert.equal(sum.migration.descriptions.conflicts,1044);
 assert.equal(sum.migration.descriptions.reasonCounts["custom-rule-field-preserved"],920);
 assert.equal(sum.migration.descriptions.reasonCounts["custom-description-preserved"],100);
 assert.equal(sum.migration.descriptions.reasonCounts["unproven-identity"],24);
 assert.equal(sum.migration.icons.reasonCounts["custom-art-preserved"],1);
 assert.equal(sum.migration.icons.reasonCounts.other,1);
 for(const privateText of ["PRIVATE_WORLD_ID","PRIVATE CAMPAIGN RULE","PRIVATE_PORTRAIT_URL","unknown-private-reason"]){
  assert.equal(JSON.stringify(sum).includes(privateText),false);
 }
});
