import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {starterWizardCatalog,wizardDraftPreview,wizardActorData} from "../module/mechanics/character-wizard-draft.js";
import {wizardEligibleTrait,wizardBlockedTraitReason,wizardTraitRows,wizardTraitChoiceErrors,wizardPathSummary}
 from "../module/mechanics/character-wizard-trait-choices.js";
const source=JSON.parse(readFileSync(new URL("../data/rules-core.json",import.meta.url),"utf8")).items;
const baseItems=JSON.parse(readFileSync(new URL("../data/items-core.json",import.meta.url),"utf8")).items;
const world=[...Object.entries(source),...Object.entries(baseItems)].flatMap(([type,arr])=>arr.map((x,n)=>({
 id:type+n,_id:type+n,type,name:x.name,system:structuredClone(x.system),
 flags:{"hk-rpg":{sourceKey:type+":RUS:"+x.name,contentId:type+"-"+n,importedAt:"2026-12-01"}},
 toObject(){return {_id:this._id,name:this.name,type:this.type,system:structuredClone(this.system),flags:structuredClone(this.flags)};}
})));
const catalog=starterWizardCatalog(world);
const byName=(type,name)=>{const r=catalog.find(x=>x.type===type&&x.name===name);assert(r,"missing "+name);return r;};
const templates={medium:{key:"medium",size:"medium",label:"Средний",stats:{pow:3,grace:3,shell:3,insight:3},
 pools:{heart:7,soul:3,stam:3},meta:{hungerStart:4,hungerMax:20,speed:6,fright:1,appeal:1}}};
const draft=()=>({name:"Жук",size:"medium",traits:[],traitSelections:{},
 path:byName("path","Гвоздь").id,primary:byName("weapon","Гвоздь").id,
 secondary:byName("armor","Легкая броня").id,
 charms:[catalog.find(x=>x.type==="charm"&&x.system.rarity==="uncommon"&&x.system.marks<=4).id]});
test("stage 1: all 131 traits and 15 Paths still exist, sourced wizard exposes 113 safe traits",()=>{
 assert.equal(source.trait.length,131);
 assert.equal(source.path.length,15);
 const accepted=catalog.filter(x=>x.type==="trait");
 assert.equal(accepted.length,113);
 assert(accepted.every(wizardEligibleTrait));
 assert.equal(131-accepted.length,18);
 const invalid=source.trait.filter(t=>!wizardEligibleTrait({type:"trait",system:t.system}));
 assert.equal(invalid.length,18);
 assert(invalid.some(x=>x.system.traitSpec.costMode==="unprinted"));
});
test("printed parent dependency: subtrait becomes zero-limit child, never an extra main trait",()=>{
 const parent=byName("trait","Дробящие Челюсти"),child=byName("trait","Огромные Челюсти"),d=draft();
 d.traits=[child.id];
 assert.equal(wizardDraftPreview(d,templates,catalog).valid,false);
 assert(wizardDraftPreview(d,templates,catalog).errors.some(x=>x.includes("родительскую")));
 d.traits=[parent.id,child.id];
 const p=wizardDraftPreview(d,templates,catalog);
 assert.equal(p.valid,true,p.errors.join("; "));
 assert.equal(p.traitCount,1);
 assert.equal(p.subtraitCount,1);
 assert.equal(p.hunger,7);
 const rows=wizardTraitRows(d,catalog);
 assert.equal(rows[1].system.traitSelection.parentId,parent.id);
 assert.equal(rows[1].system.isSubtrait,true);
});
test("embedded child points to a newly generated Actor Item ID, not the old world ID",()=>{
 const parent=byName("trait","Дробящие Челюсти"),child=byName("trait","Огромные Челюсти"),d=draft();
 d.traits=[parent.id,child.id];
 let number=0;
 const data=wizardActorData(d,templates,catalog,{makeId:()=>String(++number).padStart(16,"0")});
 const p=data.items.find(x=>x.name===parent.name),c=data.items.find(x=>x.name===child.name);
 assert(p&&c);assert.notEqual(p._id,parent.id);
 assert.equal(c.system.traitSelection.parentId,p._id);
 assert.equal(c.system.isSubtrait,true);
 assert.equal(p.system.isSubtrait,false);
 assert.equal(new Set(data.items.filter(x=>x.type==="trait").map(x=>x._id)).size,2);
});
test("wrong parent IDs and injected parent paths do not pass preflight",()=>{
 const p=byName("trait","Дробящие Челюсти"),c=byName("trait","Огромные Челюсти");
 const d=draft();d.traits=[p.id,c.id];d.traitSelections[c.id]={parentId:"not-a-world-id"};
 assert.equal(wizardDraftPreview(d,templates,catalog).valid,false);
 assert(wizardTraitChoiceErrors(d,catalog).some(x=>x.includes("не подходит")));
});
test("source variant changes Hunger without inventing absent prices",()=>{
 const item=byName("trait","Пожиратель"),d=draft();d.traits=[item.id];
 assert(!wizardDraftPreview(d,templates,catalog).valid);
 d.traitSelections[item.id]={variant:"Выносливость"};
 const p=wizardDraftPreview(d,templates,catalog);
 assert.equal(p.valid,true,p.errors.join(" | "));
 assert.equal(p.hunger,5);
 const created=wizardActorData(d,templates,catalog,{makeId:()=> "1234567890ABCDEF"});
 assert.equal(created.items.find(x=>x.type==="trait").system.traitSelection.variant,"Выносливость");
 d.traitSelections[item.id]={variant:"Неизвестное"};
 assert.equal(wizardDraftPreview(d,templates,catalog).valid,false);
});
test("social choice is a real player field and persists only if explicitly chosen",()=>{
 const item=byName("trait","Коллективный разум"),d=draft();d.traits=[item.id];
 assert.equal(wizardDraftPreview(d,templates,catalog).valid,false);
 d.traitSelections[item.id]={social:"fright"};
 const p=wizardDraftPreview(d,templates,catalog);
 assert.equal(p.valid,true,p.errors.join("|"));
 const data=wizardActorData(d,templates,catalog,{makeId:()=> "1234567890ABCDEF"});
 assert.equal(data.items.find(x=>x.type==="trait").system.traitSelection.social,"fright");
 d.traitSelections[item.id]={social:"both"};
 assert.equal(wizardDraftPreview(d,templates,catalog).valid,false);
});
test("source choice options are validated rather than accepted as arbitrary text",()=>{
 const item=byName("trait","Книжный Червь"),d=draft();d.traits=[item.id];
 d.traitSelections[item.id]={choice:"Несуществующий параметр"};
 assert.equal(wizardDraftPreview(d,templates,catalog).valid,false);
 d.traitSelections[item.id]={choice:"Мощь"};
 assert.equal(wizardDraftPreview(d,templates,catalog).valid,true);
});
test("all 15 seeded Paths expose source rank 1 and visible category/resource explanations",()=>{
 const p=catalog.filter(x=>x.type==="path");
 assert.equal(p.length,15);
 assert(p.every(x=>wizardPathSummary(x)?.rank===1));
 assert(p.every(x=>wizardPathSummary(x)?.marksIncrease===1));
 assert(p.every(x=>wizardPathSummary(x)?.poolIncrease===1));
 assert(p.filter(x=>wizardPathSummary(x).pool==="stam").length>0);
 assert(p.filter(x=>wizardPathSummary(x).pool==="soul").length>0);
 const d=draft();d.path=byName("path","Шпиль").id;
 assert.equal(wizardDraftPreview(d,templates,catalog).pathSummary.pool,"soul");
});
test("unknown parent ancestry cannot be copied, even when the immediate parent exists",()=>{
 const parent=world.find(x=>x.type==="trait"&&x.name==="Мягкое Тело");
 const child=byName("trait","Внешний Панцирь"),d=draft();
 assert(parent&&!wizardEligibleTrait(parent));
 d.traits=[parent.id,child.id];
 assert.equal(wizardDraftPreview(d,templates,catalog).valid,false);
 assert.throws(()=>wizardActorData(d,templates,catalog),/not valid/);
});
test("duplicate generated IDs are rejected; no copies mutate source Items",()=>{
 const parent=byName("trait","Дробящие Челюсти"),child=byName("trait","Огромные Челюсти");
 const d=draft();d.traits=[parent.id,child.id];
 const before=JSON.stringify({d,parent,child});
 assert.throws(()=>wizardActorData(d,templates,catalog,{makeId:()=>"AAAAAAAAAAAAAAAA"}),/duplicate/);
 assert.throws(()=>wizardActorData(d,templates,catalog),/generator required/);
 assert.equal(JSON.stringify({d,parent,child}),before);
});
test("all 18 unavailable traits have honest source reasons, without becoming selectable",()=>{
 const blocked=world.filter(x=>x.type==="trait"&&!wizardEligibleTrait(x));
 assert.equal(blocked.length,18);
 for(const t of blocked){
  const reason=wizardBlockedTraitReason(t);
  assert.equal(typeof reason,"string");
  assert(reason.length>20);
  assert(!catalog.some(x=>x.id===t.id));
 }
 assert.equal(wizardBlockedTraitReason(byName("trait","Пожиратель")),null);
});
test("blocked traits are visible as source-only explanations, not hidden or auto-selected",()=>{
 const ui=readFileSync(new URL("../module/ui/character-wizard.js",import.meta.url),"utf8");
 assert(ui.includes("wizardBlockedTraitReason"));
 assert(ui.includes("blockedTraits.length"));
 assert(ui.includes("только с Мастером"));
 assert(ui.includes("documentedItems"));
 assert(ui.includes("loadDocumentedSourceItems"));
 const source=readFileSync(new URL("../module/mechanics/character-wizard-source-catalog.js",import.meta.url),"utf8");
 assert(source.includes("flags.contentId!==record.id"));
 assert(source.includes("record.name!==item.name"));
 assert(source.includes("record.type!==item.type"));
 assert(source.includes("record.seed!==seed"));
 assert(source.includes("sourceSynced:true"));
 assert(!source.includes("Actor.create("));
});
test("wizard has source selection controls; actor creation defers all writes to confirmed final action",()=>{
 const ui=readFileSync(new URL("../module/ui/character-wizard.js",import.meta.url),"utf8");
 for(const field of ["choice","variant","social","parentId"])
  assert(ui.includes('data-option="'+field+'"'));
 assert(ui.includes("makeId:()=>foundry.utils.randomID(16)"));
 assert(ui.includes("Dialog.confirm("));
 assert(ui.includes("defaultYes:false"));
 assert(ui.includes("Actor.create(data,{renderSheet:false})"));
});
