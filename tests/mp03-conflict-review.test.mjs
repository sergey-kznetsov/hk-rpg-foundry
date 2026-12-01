/* MP-03: read-only, on-device, paginated review of real-world migration conflicts. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {buildLocalConflictReview} from "../module/content/world-conflict-review.js";
import {foundationConflictHtml,openFoundationConflictReview,registerFoundationReadinessMenu}
 from "../module/ui/foundation-check.js";
import {previewWorldReadiness} from "../module/content/world-readiness.js";
const read=path=>JSON.parse(readFileSync(new URL("../"+path,import.meta.url),"utf8"));
const registry=read("data/content-registry.json");
const items=read("data/items-core.json"),rules=read("data/rules-core.json"),templates=read("template.json");
const item={_id:"abc123",name:'Имя <img src=x onerror="alert(1)">',type:"weapon",
 img:"secret/image-private.png",system:{description:"CONFIDENTIAL_DESCRIPTION"},
 flags:{"hk-rpg":{sourceKey:"not-an-actual-source"}}};
const world=()=>({items:[structuredClone(item)],actors:[{_id:"actor1",name:"Жук Мастера",items:[
 {...structuredClone(item),_id:"embedded1",name:"Свой амулет"}]}]});
const report=()=>({
 dryRun:true,writeOperations:0,foundryE2EVerified:false,requiresWorldBackupBeforeApply:true,
 migration:{
  blockers:[{stage:"provenance",reason:"unknown-managed-source-key",documentId:"abc123",parentId:null},
   {stage:"description",reason:"unproven-identity",documentId:"embedded1",parentId:"actor1"}],
  descriptions:{conflicts:[
   {id:"weapon-0001",documentId:"abc123",parentId:null,reason:"custom-description-preserved",path:"system.description"},
   {id:"charm-0001",documentId:"embedded1",parentId:"actor1",reason:"custom-rule-field-preserved",path:"system.attack.damageBase"}]},
  icons:{conflicts:[{id:"weapon-0001",documentId:"abc123",reason:"custom-art-preserved"}]}
 }
});
test("private review lists document-specific blocker, field and image reasons but not user content",()=>{
 const w=world(),r=report(),before=JSON.stringify({w,r});
 const view=buildLocalConflictReview(r,w),serialized=JSON.stringify(view);
 assert.equal(view.format,"HKRPG_LOCAL_CONFLICT_REVIEW_V1");
 assert.equal(view.localOnly,true);assert.equal(view.privacySafeToShare,false);
 assert.equal(view.dryRun,true);assert.equal(view.writeOperations,0);
 assert.deepEqual(view.counts,{blockers:2,descriptions:2,icons:1,totalRows:5});
 assert.equal(view.rows[0].documentName,item.name);
 assert.equal(view.rows[1].parentName,"Жук Мастера");
 assert.equal(view.rows[3].field,"system.attack.damageBase");
 assert(serialized.includes("Авторское описание сохранено"));
 for(const secret of ["CONFIDENTIAL_DESCRIPTION","secret/image-private.png","not-an-actual-source"])
  assert(!serialized.includes(secret),"private content leaked: "+secret);
 assert.equal(JSON.stringify({w,r}),before);
});
test("read-only diagnostic fails closed on write plans, untrusted snapshots and incomplete report",()=>{
 assert.throws(()=>buildLocalConflictReview({...report(),dryRun:false},world()),/read-only/);
 assert.throws(()=>buildLocalConflictReview({...report(),writeOperations:1},world()),/read-only/);
 assert.throws(()=>buildLocalConflictReview({...report(),foundryE2EVerified:true},world()),/read-only/);
 assert.throws(()=>buildLocalConflictReview(report(),{items:null,actors:[]}),/read-only/);
 const malformed=report();delete malformed.migration.descriptions.conflicts;
 assert.throws(()=>buildLocalConflictReview(malformed,world()),/read-only/);
});
test("local review does not expose arbitrary untrusted reasons or unsafe fields",()=>{
 const r=report();
 r.migration.blockers=[{reason:'<img onerror=alert(1)>',documentId:"abc123",path:"system.__proto__.evil"}];
 const v=buildLocalConflictReview(r,world());
 assert(!JSON.stringify(v).includes("<img onerror"));
 assert.equal(v.rows[0].field,null);
 assert.match(v.rows[0].reason,/Неизвестный тип/);
});
test("HTML escapes document names and paginates 1044 existing-world description conflicts",()=>{
 const r=report();
 r.migration.descriptions.conflicts=Array.from({length:1044},(_,i)=>({
  id:"weapon-0001",documentId:"abc123",reason:"custom-description-preserved",path:"system.description",ordinal:i
 }));
 const v=buildLocalConflictReview(r,world());
 assert.equal(v.counts.descriptions,1044);
 assert.equal(v.counts.totalRows,1047);
 const first=foundationConflictHtml(v,{page:0});
 assert.match(first,/1044/);assert.match(first,/Страница 1 \/ 18/);
 assert.match(first,/&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;/);
 assert.doesNotMatch(first,/<img src=x onerror|CONFIDENTIAL_DESCRIPTION|secret\/image-private/);
 const last=foundationConflictHtml(v,{page:17});
 assert.match(last,/Страница 18 \/ 18/);
 assert.throws(()=>foundationConflictHtml(v,{page:18}),/outside report/);
});
function mockUi({gm=true,skipped=null,fail=false,view=null}={}){
 const calls={dialogs:[],previews:0,writes:0,menu:null,warnings:[],errors:[]};
 globalThis.game={user:{isGM:gm},hk:{previewWorldConflictReview:async()=>{
  calls.previews++;if(fail)throw Error("synthetic-conflict-failure");
  return skipped?{skipped}:view??buildLocalConflictReview(report(),world());
 }},settings:{registerMenu:(...args)=>{calls.menu=args;},set:()=>{calls.writes++;throw Error("write");}}};
 globalThis.ui={notifications:{warn:x=>calls.warnings.push(x),error:x=>calls.errors.push(x)}};
 class DialogV2{constructor(config){this.config=config;calls.dialogs.push(config);}
  render(){return this;}}
 globalThis.foundry={applications:{api:{DialogV2}}};
 return calls;
}
test("GM settings offers local document audit and 60-row navigation, never a write button",async()=>{
 const v=buildLocalConflictReview(report(),world());
 v.rows=Array.from({length:121},(_,i)=>({...v.rows[0],documentId:"x"+i}));
 v.counts={blockers:121,descriptions:0,icons:0,totalRows:121};
 const c=mockUi({view:v});registerFoundationReadinessMenu();
 const menu=new c.menu[2].type();
 assert.equal(menu.config.buttons[2].action,"review-conflicts");
 assert.equal(c.menu[2].restricted,true);
 await menu.config.buttons[2].callback();
 assert.equal(c.previews,1);assert.equal(c.dialogs.length,2);
 assert.match(c.dialogs[1].content,/Страница 1 \/ 3/);
 assert(c.dialogs[1].buttons.some(x=>x.action==="next"));
 c.dialogs[1].buttons.find(x=>x.action==="next").callback();
 assert.equal(c.dialogs.length,3);
 assert.match(c.dialogs[2].content,/Страница 2 \/ 3/);
 const third=c.dialogs[2].buttons.find(x=>x.action==="next");
 third.callback();assert.match(c.dialogs[3].content,/Страница 3 \/ 3/);
 assert.deepEqual(c.dialogs[3].buttons.map(x=>x.action),["previous","close"]);
 assert.equal(c.writes,0);
 assert.deepEqual(c.dialogs[1].buttons.map(x=>x.action),["next","close"]);
});
test("player, skipped GM and invalid reports cannot open private document view",async()=>{
 const player=mockUi({gm:false});
 assert.equal((await openFoundationConflictReview()).skipped,"not-gm");
 assert.equal(player.previews,0);assert.equal(player.dialogs.length,0);
 const skipped=mockUi({skipped:"not-active-gm"});
 assert.equal((await openFoundationConflictReview()).skipped,"not-active-gm");
 assert.equal(skipped.dialogs.length,0);
 const invalid=mockUi({view:{format:"BOGUS"}}),prior=console.error;
 console.error=()=>{};
 try{assert.equal((await openFoundationConflictReview()).error,"conflict-review-failed");}
 finally{console.error=prior;}
 assert.equal(invalid.dialogs.length,0);assert.equal(invalid.writes,0);
});
test("real source-backed GM preview yields local report without logging or document writes",async()=>{
 const saved={game:globalThis.game,fetch:globalThis.fetch,log:console.log};
 let writes=0,logs=0;
 const sourceWorld=world();
 globalThis.game={user:{id:"gm",isGM:true},users:{activeGM:{id:"gm"}},
  items:sourceWorld.items.map(i=>({toObject:()=>structuredClone(i),update:()=>{writes++;}})),
  actors:sourceWorld.actors.map(i=>({toObject:()=>structuredClone(i),update:()=>{writes++;}})),
  settings:{set:()=>{writes++;}}};
 globalThis.fetch=async url=>{
  const file=String(url).match(/\/data\/([a-z-]+)\.json$/)?.[1];
  const val=file==="content-registry"?registry:file==="items-core"?items:
   file==="rules-core"?rules:String(url).endsWith("/template.json")?templates:null;
  return val?{ok:true,json:async()=>structuredClone(val)}:{ok:false,status:404};
 };
 console.log=()=>{logs++;};
 try{
  const result=await previewWorldReadiness({localConflicts:true});
  assert.equal(result.localOnly,true);assert.equal(result.writeOperations,0);
  assert(result.counts.blockers>=1);assert.equal(logs,0);assert.equal(writes,0);
  await assert.rejects(previewWorldReadiness({summaryOnly:true,localConflicts:true}),/conflicting readiness/);
  globalThis.game.user={id:"player",isGM:false};
  globalThis.fetch=async()=>{throw Error("unauthorized source access");};
  assert.equal((await previewWorldReadiness({localConflicts:true})).skipped,"not-active-gm");
 }finally{
  if(saved.game===undefined)delete globalThis.game;else globalThis.game=saved.game;
  if(saved.fetch===undefined)delete globalThis.fetch;else globalThis.fetch=saved.fetch;
  console.log=saved.log;
 }
});
