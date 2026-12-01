/* MP-03: settings-accessible GM-only read-only world preflight. */
import test from "node:test";
import assert from "node:assert/strict";
import {foundationReadinessHtml,foundationImportHtml,openFoundationReadiness,openFoundationImportPreview,registerFoundationReadinessMenu} from "../module/ui/foundation-check.js";
const importSummary=()=>({dryRun:true,
 items:{planned:459,partialPlanned:418,indexOnly:0,conflicts:0,skipped:0,created:0,moved:0},
 creatures:{planned:0,indexOnly:89,conflicts:0,skipped:0,created:0,moved:0},
 npcs:{planned:4,indexOnly:69,conflicts:0,skipped:0,created:0,moved:0,updated:0,embeddedCreated:0,embeddedUpdated:0}});
const summary=()=>({
 format:"HKRPG_READINESS_SUMMARY_V1",privacySafe:true,dryRun:true,writeOperations:0,
 foundryE2EVerified:false,source:{itemCards:459,approvedIcons:281,unresolvedBookFacts:15},
 world:{libraryItems:5,actors:2,embeddedItems:3,provenManagedItems:4,unmatchedManagedItems:0},
 migration:{descriptions:{planned:0,conflicts:0},icons:{planned:0,conflicts:0},blockers:0}
});
function install({gm=true,skipped=null,fail=false}={}){
 const calls={menu:null,dialogs:[],notifications:[],previews:0,importPreviews:0,writes:0};
 class DialogV2{
  constructor(options){this.options=options;calls.dialogs.push(options);}
  render(options){this.rendered=options;return this;}
 }
 globalThis.foundry={applications:{api:{DialogV2}}};
 globalThis.game={user:{isGM:gm},settings:{registerMenu:(...args)=>{calls.menu=args;}},hk:{previewWorldReadinessSummary:async()=>{
  calls.previews++;if(fail)throw Error("failed");return skipped?{skipped}:summary();
 },previewImportContent:async()=>{
  calls.importPreviews++;if(fail)throw Error("failed");return importSummary();
 }}};
 globalThis.ui={notifications:{warn:m=>calls.notifications.push(["warn",m]),error:m=>calls.notifications.push(["error",m])}};
 return calls;
}
test("readiness screen renders only checked numeric counts and explicit Foundry warning",()=>{
 const s=summary(),out=foundationReadinessHtml(s);
 assert.match(out,/459/);assert.match(out,/281/);assert.match(out,/не подтверждает успешную работу Foundry 13/);
 assert.match(out,/только чтение/);assert.doesNotMatch(out,/<script|apply:true|game\.settings\.set/);
});
test("readiness screen rejects unverified, altered or non-numeric summaries",()=>{
 for(const field of ["privacySafe","dryRun","writeOperations","foundryE2EVerified","format"]){
  const s=summary();s[field]="bogus";assert.throws(()=>foundationReadinessHtml(s),/private-safe/);
 }
 const s=summary();s.world.libraryItems="<img src=x onerror=alert(1)>";
 assert.throws(()=>foundationReadinessHtml(s),/invalid readiness count/);
});
test("reported blockers and unknown source provenance are visibly flagged, not applied",()=>{
 const s=summary();s.migration.blockers=2;s.world.unmatchedManagedItems=1;
 assert.match(foundationReadinessHtml(s),/Найдены вопросы для ручной проверки/);
 assert.doesNotMatch(foundationReadinessHtml(s),/Результат PASS/);
});
test("menu registers a restricted GM Settings submenu with a native Foundry 13 DialogV2",()=>{
 const c=install();registerFoundationReadinessMenu();
 assert.equal(c.menu[0],"hk-rpg");assert.equal(c.menu[1],"foundationReadiness");
 assert.equal(c.menu[2].restricted,true);
 const instance=new c.menu[2].type();assert.equal(c.dialogs.length,1);
 assert.equal(instance.options.buttons.length,4);
 assert.equal(instance.options.buttons[2].action,"review-conflicts");
 assert.equal(instance.options.buttons[0].action,"run");
 assert.match(instance.options.content,/без записи данных/);
});
test("clicking the UI action runs existing summary API and shows no write controls",async()=>{
 const c=install();registerFoundationReadinessMenu();const menu=new c.menu[2].type();
 await menu.options.buttons[0].callback();
 assert.equal(c.previews,1);assert.equal(c.dialogs.length,2);
 assert.match(c.dialogs[1].content,/Предметов в библиотеке мира/);
 assert.deepEqual(c.dialogs[1].buttons.map(b=>b.action),["close"]);
 assert.equal(c.writes,0);
});
test("plan of 459 source-backed Item and four NPC can be read inside Foundry Settings",async()=>{
 const c=install();registerFoundationReadinessMenu();const menu=new c.menu[2].type();
 await menu.options.buttons[1].callback();
 assert.equal(c.importPreviews,1);assert.equal(c.dialogs.length,2);
 const content=c.dialogs[1].content;
 for(const val of ["459","418","89","69","4"])assert.match(content,new RegExp(val));
 assert.deepEqual(c.dialogs[1].buttons.map(b=>b.action),["close"]);
 assert.equal(c.writes,0);
});
test("import preview rejects invalid/altered result instead of showing success",()=>{
 const p=importSummary();p.items.planned="<script>";
 assert.throws(()=>foundationImportHtml(p),/invalid readiness count/);
 p.items.planned=459;p.dryRun=false;
 assert.throws(()=>foundationImportHtml(p),/expected a read-only/);
});
test("GM-only check applies independently to import preview",async()=>{
 const c=install({gm:false});const result=await openFoundationImportPreview();
 assert.equal(result.skipped,"not-gm");assert.equal(c.importPreviews,0);assert.equal(c.dialogs.length,0);
});
test("import preview errors are not mistaken for an import plan",async()=>{
 const c=install({fail:true});const orig=console.error;console.error=()=>{};
 try{const r=await openFoundationImportPreview();assert.equal(r.error,"import-preview-failed");}
 finally{console.error=orig;}
 assert.equal(c.dialogs.length,0);
});
test("a non-GM cannot initiate the preflight from UI API",async()=>{
 const c=install({gm:false});const result=await openFoundationReadiness();
 assert.equal(result.skipped,"not-gm");assert.equal(c.previews,0);assert.equal(c.dialogs.length,0);
 assert.equal(c.notifications[0][0],"warn");
});
test("existing active-GM requirement is honored instead of treating skipped report as PASS",async()=>{
 const c=install({skipped:"not-active-gm"});const result=await openFoundationReadiness();
 assert.equal(result.skipped,"not-active-gm");assert.equal(c.dialogs.length,0);
 assert.equal(c.notifications[0][0],"warn");
});
test("missing/failed preflight fails closed and never displays a fabricated report",async()=>{
 const c=install({fail:true});const orig=console.error;console.error=()=>{};
 let result;try{result=await openFoundationReadiness();}finally{console.error=orig;}
 assert.equal(result.error,"preflight-failed");assert.equal(c.dialogs.length,0);
 assert.equal(c.notifications[0][0],"error");
});

test("MP03-01: filled world with 318 skipped Items still opens a read-only import summary",async()=>{
 const p=importSummary();p.items.planned=141;p.items.partialPlanned=141;p.items.skipped=318;
 const html=foundationImportHtml(p);
 assert.match(html,/Новых документных Item/);
 assert.match(html,/141/);
 assert.match(html,/План импорта: только чтение/);
 assert.doesNotMatch(html,/apply:true|game\\.settings\\.set|Actor\\.create|Item\\.create/);
 const calls=install();
 game.hk.previewImportContent=async()=>{calls.importPreviews++;return p;};
 // Exercise the real UI callback with the precise populated-world counters.
 await openFoundationImportPreview();await openFoundationImportPreview();
 assert.equal(calls.importPreviews,2);assert.equal(calls.dialogs.length,2);
 assert.match(calls.dialogs[0].content,/141/);
 assert.match(calls.dialogs[1].content,/141/);
 assert.equal(calls.writes,0);
});
test("MP03-01: preview refuses nonnumeric skipped reasons and any write counters",()=>{
 const fields=[["items","skipped","not-active-gm"],["items","skipped",-1],
  ["items","skipped",0.5],["items","created",1],["items","moved",1],
  ["npcs","updated",1],["npcs","embeddedCreated",1],["npcs","embeddedUpdated",1],
  ["creatures","created",1]];
 for(const [section,key,value] of fields){
  const p=importSummary();p[section][key]=value;
  assert.throws(()=>foundationImportHtml(p),/expected a read-only/,section+"."+key);
 }
 const p=importSummary();p.stopped=true;
 assert.throws(()=>foundationImportHtml(p),/expected a read-only/);
});

test("MP03: GM summary separates 1044 rule/description conflicts without leaking Item names",()=>{
 const v=summary();v.migration.descriptions.conflicts=1044;
 v.migration.descriptions.reasonCounts={
  "custom-description-preserved":100,"custom-rule-field-preserved":944,
  "unproven-identity":0,"duplicate-world-identity":0,"invalid-sync-baseline":0,
  "source-item-seed-mismatch":0,"missing-source-description":0,
  "missing-approved-description":0,"duplicate-approved-target":0,other:0
 };
 v.migration.icons.reasonCounts={
  "custom-art-preserved":0,"image-edited-after-sync":0,"unproven-identity":0,
  "duplicate-identity":0,"invalid-baseline":0,"approved-icon-seed-mismatch":0,
  "duplicate-approved-target":0,other:0
 };
 const html=foundationReadinessHtml(v);
 assert.match(html,/Расхождений игровых полей и описаний/);
 assert.match(html,/Пользовательские изменения игровых полей сохранены: <b>944<\/b>/);
 assert.match(html,/Авторские описания сохранены: <b>100<\/b>/);
 assert.doesNotMatch(html,/PRIVATE_ITEM_ID|conflict\.documentId|<script/);
 const broken=structuredClone(v);broken.migration.descriptions.reasonCounts["custom-rule-field-preserved"]=943;
 assert.throws(()=>foundationReadinessHtml(broken),/inconsistent fixed reason counts/);
 const injected=structuredClone(v);injected.migration.descriptions.reasonCounts['<img src=x onerror=alert(1)>']=1;
 assert.throws(()=>foundationReadinessHtml(injected),/invalid fixed reason counts/);
});
