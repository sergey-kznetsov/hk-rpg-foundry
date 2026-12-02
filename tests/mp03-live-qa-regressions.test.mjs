/* MP-03: regressions from Foundry 13 / world hn UI report 2026-12-01. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {verifiedWizardSourceItems} from "../module/mechanics/character-wizard-source-catalog.js";
import {starterWizardCatalog,wizardDraftPreview,wizardActorData} from "../module/mechanics/character-wizard-draft.js";
import {confirmedEquipmentToggle,planEquipmentToggle} from "../module/mechanics/equipment-toggle.js";
import {planAttackDebitWrite} from "../module/mechanics/resource-plans.js";
const read=path=>JSON.parse(readFileSync(new URL("../"+path,import.meta.url),"utf8"));
const registry=read("data/content-registry.json");
const books=[{seed:"items-core",data:read("data/items-core.json")},
 {seed:"rules-core",data:read("data/rules-core.json")}];
const candidates=(worldItems=[])=>verifiedWizardSourceItems({registry,books,worldItems});
const templates={medium:{key:"medium",label:"Средний",size:"medium",
 stats:{pow:3,grace:3,shell:3,insight:3},pools:{heart:7,stam:3,soul:3},
 meta:{speed:6,hungerStart:4,hungerMax:20,fright:1,appeal:1}}};

test("MP03-02: canonical source exposes Path Гвоздь, selectable traits and charms without imported world Items",()=>{
 const catalog=starterWizardCatalog(candidates());
 const path=catalog.find(i=>i.type==="path"&&i.name==="Гвоздь");
 assert(path,"missing canonical Path 1");assert.equal(path.system.rank,1);
 assert.equal(path.system.category,"martial");
 assert(catalog.some(i=>i.type==="trait"&&typeof i.system.hunger==="number"));
 assert(catalog.some(i=>i.type==="charm"&&i.system.rarity==="uncommon"));
 assert(catalog.some(i=>i.type==="charm"&&i.system.rarity==="common"));
 assert(catalog.every(i=>i.flags["hk-rpg"].contentId));
});
test("MP03-02: a valid source-only preview produces exactly the selected Actor Items",()=>{
 const catalog=starterWizardCatalog(candidates());
 const find=(type,p)=>catalog.find(i=>i.type===type&&p(i));
 const path=find("path",i=>i.name==="Гвоздь");
 const weapon=find("weapon",i=>i.name==="Гвоздь");
 const armor=find("armor",i=>i.system.weight<=3);
 const charm=find("charm",i=>i.system.rarity==="uncommon"&&i.system.marks<=4);
 assert(path&&weapon&&armor&&charm);
 const draft={name:"MP03-Жук-Регрессия",size:"medium",traits:[],traitSelections:{},
  path:path.id,primary:weapon.id,secondary:armor.id,charms:[charm.id],
  appearance:"Крылья",history:"Из тестового мира"};
 const before=JSON.stringify({draft,registry,books});
 const preview=wizardDraftPreview(draft,templates,catalog);
 assert.equal(preview.valid,true,preview.errors.join("; "));
 assert.equal(preview.pathRank,1);assert.equal(preview.marks,4);
 const actorData=wizardActorData(draft,templates,catalog);
 assert.equal(actorData.type,"bug");assert.equal(actorData.name,draft.name);
 assert.deepEqual(actorData.items.map(i=>i.type),["path","weapon","armor","charm"]);
 assert.equal(actorData.items.find(i=>i.type==="path").system.rank,1);
 assert.equal(actorData.items.find(i=>i.type==="weapon").system.equipped,true);
 assert.equal(actorData.items.find(i=>i.type==="charm").system.equipped,true);
 assert.equal(actorData.system.pools.heart.value,7);
 assert.equal(actorData.system.profile.history,draft.history);
 assert.equal(JSON.stringify({draft,registry,books}),before,"preview must not mutate bundled sources");
});
test("MP03-02: unverified or duplicate world copies are not adopted by source-only wizard",()=>{
 const baseline=candidates().find(i=>i.type==="path"&&i.name==="Гвоздь");
 const world={...baseline,id:"world-existing",system:{...baseline.system,description:"Настроенный Путь"},
  flags:{"hk-rpg":{...baseline.flags["hk-rpg"],sourceSynced:false,importedAt:"2026-11-29"}}};
 const trusted=candidates([world]).find(i=>i.type==="path"&&i.name==="Гвоздь");
 assert.equal(trusted.id,"world-existing");
 const forged={...world,flags:{"hk-rpg":{...world.flags["hk-rpg"],contentId:"path-forged"}}};
 assert.equal(candidates([forged]).find(i=>i.type==="path"&&i.name==="Гвоздь").id,baseline.id);
 assert.equal(candidates([world,{...world,id:"world-duplicate"}]).find(i=>i.type==="path"&&i.name==="Гвоздь").id,baseline.id);
 const badRegistry={records:registry.records.map(r=>r.id==="path-0001"?{...r,name:"Неверный Путь"}:r)};
 assert(!verifiedWizardSourceItems({registry:badRegistry,books,worldItems:[]}).some(i=>i.type==="path"&&i.name==="Гвоздь"));
});
test("MP03-04: confirmed embedded item after update is not a false warning",()=>{
 const actor={uuid:"Actor.MP03",isOwner:true,id:"MP03",items:{get:()=>saved}};
 const stale={id:"weapon-one",type:"weapon",parent:actor,isOwner:true,system:{equipped:false}};
 const saved={...stale,system:{equipped:true}};
 const plan=planEquipmentToggle(stale,actor);
 assert.equal(plan.ok,true);
 assert.equal(confirmedEquipmentToggle(stale,actor,plan,undefined),true);
 assert.equal(confirmedEquipmentToggle(stale,actor,plan,saved),true);
});
test("MP03-04: unconfirmed, stale or foreign equipment updates still fail closed",()=>{
 const actor={uuid:"Actor.MP03",isOwner:true,id:"MP03",items:{get:()=>stale}};
 const stale={id:"weapon-one",type:"weapon",parent:actor,isOwner:true,system:{equipped:false}};
 const plan=planEquipmentToggle(stale,actor);
 assert.equal(confirmedEquipmentToggle(stale,actor,plan,null),false);
 assert.equal(confirmedEquipmentToggle(stale,actor,plan,{...stale,id:"other",system:{equipped:true}}),false);
 assert.equal(confirmedEquipmentToggle(stale,actor,plan,{...stale,parent:{id:"other"},system:{equipped:true}}),false);
 assert.equal(confirmedEquipmentToggle(stale,actor,{...plan,after:"true"},{...stale,system:{equipped:true}}),false);
});
test("MP03-03: equipment card choose control has a bounded width",()=>{
 const css=readFileSync(new URL("../styles/hk.css",import.meta.url),"utf8");
 assert.match(css,/\.hk-wizard-root \.hk-wz-item > \.hk-wz-pick \{[^}]*width:94px/);
});

test("MP03-05: custom attack with zero cost never tries to persist unchanged Stamina",()=>{
 assert.deepEqual(planAttackDebitWrite(3,0),{});
 assert.deepEqual(planAttackDebitWrite(0,0),{});
 const source=readFileSync(new URL("../module/hk.js",import.meta.url),"utf8");
 assert.match(source,/const debit=planResourceDebit\(actor,\{stam:spend\}/);
 assert.match(source,/Object\.keys\(update\)\.length\?updateResourceFields\(actor,update\):null/);
});
test("MP03-05: real attack cost and turn tax still demand verified writes",()=>{
 assert.deepEqual(planAttackDebitWrite(3,2),{"system.pools.stam.value":1});
 const record={scope:"test-combat:round1",count:1};
 assert.deepEqual(planAttackDebitWrite(3,0,{turnRecord:record}),
  {"flags.hk-rpg.turnAttackTax":record});
 assert.deepEqual(planAttackDebitWrite(3,1,{turnRecord:record}),
  {"system.pools.stam.value":2,"flags.hk-rpg.turnAttackTax":record});
 for(const input of [[3,4],[-1,0],[3,-1],[3,0.5]])
  assert.equal(planAttackDebitWrite(...input),null);
 assert.equal(planAttackDebitWrite(3,0,{turnRecord:"untrusted"}),null);
});
