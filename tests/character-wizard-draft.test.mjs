import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {isWizardSimpleTrait,starterWizardCatalog,wizardDraftPreview,wizardActorData}
 from "../module/mechanics/character-wizard-draft.js";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const items=JSON.parse(read("data/items-core.json")).items;
const rules=JSON.parse(read("data/rules-core.json")).items;
const book=[...Object.entries(items),...Object.entries(rules)].flatMap(([type,entries])=>
 entries.map((x,i)=>({
  _id:type+"-"+i,id:type+"-"+i,name:x.name,type,system:structuredClone(x.system),
  img:x.img??"",flags:{"hk-rpg":{sourceKey:type+":rule:"+x.name,contentId:type+"-"+i,importedAt:"2026-11-29"}},
  toObject(){return {id:this.id,_id:this.id,name:this.name,type:this.type,system:structuredClone(this.system),
    flags:structuredClone(this.flags),img:this.img};}
 })));
const templates={
 small:{key:"small",label:"Мелкий",size:"small",stats:{pow:2,grace:4,shell:3,insight:3},
 pools:{heart:6,stam:3,soul:3},meta:{speed:7,hunger:-1,hungerStart:-1,hungerMax:15,fright:1,appeal:1.5}},
 medium:{key:"medium",label:"Средний",size:"medium",stats:{pow:3,grace:3,shell:3,insight:3},
 pools:{heart:7,stam:3,soul:3},meta:{speed:6,hunger:4,hungerStart:4,hungerMax:20,fright:1,appeal:1}},
 large:{key:"large",label:"Большой",size:"large",stats:{pow:4,grace:2,shell:4,insight:3},
 pools:{heart:8,stam:3,soul:3},meta:{speed:5,hunger:9,hungerStart:9,hungerMax:25,fright:1.5,appeal:1}}
};
const catalog=starterWizardCatalog(book);
const lookup=(type,pred)=>catalog.find(x=>x.type===type&&pred(x));
const path=lookup("path",x=>x.name==="Гвоздь");
const weapon=lookup("weapon",x=>x.name==="Гвоздь");
const armor=lookup("armor",x=>x.name==="Легкая броня");
const one=lookup("charm",x=>x.system.rarity==="uncommon"&&x.system.marks<=4);
const commons=catalog.filter(x=>x.type==="charm"&&x.system.rarity==="common"&&x.system.marks<=2);
const base=()=>({name:"Мотылёк",size:"medium",traits:[],path:path.id,primary:weapon.id,
 secondary:armor.id,charms:[one.id],appearance:"Белые крылья",history:"Странник"});
test("catalogue uses provenance flags and excludes traits with unprinted Hunger",()=>{
 assert.equal(catalog.length>100,true);
 assert(catalog.every(x=>!!x.flags["hk-rpg"].contentId));
 const complex=book.find(x=>x.type==="trait"&&x.system.traitSpec?.costMode==="unprinted");
 assert(complex);
 assert(!isWizardSimpleTrait(complex));
 assert(!catalog.some(x=>x.id===complex.id));
 const wrong={...weapon,flags:{}};
 assert(!starterWizardCatalog([wrong]).length);
 const hidden={...weapon,system:{...weapon.system,description:""}};
 assert(!starterWizardCatalog([hidden]).length);
});
test("source medium starter follows a real Path 1 and 200 Geo with only confirmed equipment",()=>{
 const draft=base(),preview=wizardDraftPreview(draft,templates,catalog);
 assert.equal(preview.valid,true,preview.errors.join("\n"));
 assert.equal(preview.pathRank,1);assert.equal(preview.starterGeo,200);
 assert.equal(preview.marks,4);assert.equal(preview.marksUsed,one.system.marks);
 assert.equal(preview.hunger,4);assert.equal(preview.maxHunger,20);
 const data=wizardActorData(draft,templates,catalog);
 assert.equal(data.name,"Мотылёк");assert.equal(data.type,"bug");
 assert.equal(data.system.stats.pow.value,3);
 assert.equal(data.system.currency.geo,200);
 assert.equal(data.system.pools.heart.value,7);
 assert.equal(data.items.length,4);
 assert(data.items.every(x=>!Object.hasOwn(x,"_id")));
 assert.equal(data.items.find(x=>x.type==="path").system.rank,1);
 assert.equal(data.items.find(x=>x.type==="weapon").system.equipped,true);
 assert.equal(data.items.find(x=>x.type==="armor").system.equipped,true);
 assert.equal(data.items.find(x=>x.type==="charm").system.equipped,true);
 assert.equal(data.system.profile.history,"Странник");
 assert.equal(data.system.profile.appearance,"Белые крылья");
});
test("no actor or Item in source catalogue is ever mutated by preview/creation plan",()=>{
 const draft=base(),snapshot=JSON.stringify({draft,templates,weapon,armor,one,path});
 for(let i=0;i<5;i++){
  assert(wizardDraftPreview(draft,templates,catalog).valid);
  assert.equal(wizardActorData(draft,templates,catalog).items.length,4);
 }
 assert.equal(JSON.stringify({draft,templates,weapon,armor,one,path}),snapshot);
});
test("two common charms are valid only when Marks permit them",()=>{
 const draft=base();draft.charms=commons.slice(0,2).map(x=>x.id);
 assert.equal(wizardDraftPreview(draft,templates,catalog).valid,true);
 draft.charms=commons.slice(0,3).map(x=>x.id);
 assert.equal(wizardDraftPreview(draft,templates,catalog).valid,false);
 assert(wizardDraftPreview(draft,templates,catalog).errors.some(x=>x.includes("амулет")));
});
test("name, Path, primary and secondary equipment cannot be omitted",()=>{
 for(const field of ["name","path","primary","secondary"]){
  const draft=base();draft[field]=null;
  const p=wizardDraftPreview(draft,templates,catalog);
  assert.equal(p.valid,false,field);assert(p.errors.length>0);
  assert.throws(()=>wizardActorData(draft,templates,catalog),/not valid/);
 }
});
test("unknown IDs, duplicates, wrong Item types and unknown sizes fail closed",()=>{
 const draft=base();draft.charms=[one.id,"unknown"];
 assert.equal(wizardDraftPreview(draft,templates,catalog).valid,false);
 draft.charms=[one.id,one.id];
 assert(wizardDraftPreview(draft,templates,catalog).errors.some(x=>x.includes("несколько раз")));
 draft.charms=[one.id];draft.primary=armor.id;
 assert.equal(wizardDraftPreview(draft,templates,catalog).valid,false);
 draft.primary=weapon.id;draft.size="giant";
 assert.equal(wizardDraftPreview(draft,templates,catalog).valid,false);
});
test("eligible simple main traits contribute Hunger and are capped at seven",()=>{
 const trait=lookup("trait",x=>x.system.hunger>0);
 assert(trait);
 const draft=base();draft.traits=[trait.id];
 const p=wizardDraftPreview(draft,templates,catalog);
 assert.equal(p.traitCount,1);
 assert.equal(p.hunger,4+trait.system.hunger);
 assert.equal(p.valid,true,p.errors.join("; "));
 const selected=catalog.filter(x=>x.type==="trait").slice(0,8);
 assert.equal(selected.length,8);
 draft.traits=selected.map(x=>x.id);
 assert.equal(wizardDraftPreview(draft,templates,catalog).valid,false);
});
test("template changes resources and excessive equipment load is rejected",()=>{
 const draft=base();draft.size="small";
 let p=wizardDraftPreview(draft,templates,catalog);
 assert.equal(p.maxHunger,15);
 const heavy=lookup("weapon",x=>Number(x.system.weight)>4);
 if(heavy){
  draft.primary=heavy.id;
  p=wizardDraftPreview(draft,templates,catalog);
  assert.equal(p.valid,false);
  assert(p.errors.some(x=>x.includes("Нагрузку")));
 }
});
test("trait with missing required choices is never silently assigned or copied",()=>{
 const draft=base();
 const strange=book.find(x=>x.type==="trait"&&x.system.traitSpec?.requiresParent);
 assert(strange);
 draft.traits=[strange.id];
 const p=wizardDraftPreview(draft,templates,catalog);
 assert.equal(p.valid,false);
 assert(p.errors.some(x=>x.includes("родительскую")||x.includes("каталоге")));
});
test("public wizard entry point and Foundry sheet control exist, dice subsystem unchanged",()=>{
 const hk=read("module/hk.js"),sheet=read("module/sheets/actor-sheet.js");
 const template=read("templates/actor-bug-sheet.hbs"),ui=read("module/ui/character-wizard.js");
 assert(hk.includes("openCharacterWizard: () => openCharacterWizard(HK)"));
 assert(sheet.includes("hk-open-character-wizard"));
 assert(template.includes("Создать жука пошагово"));
 assert(ui.includes("Actor.create(data,{renderSheet:false})"));
 assert(ui.includes("defaultYes:false"));
 assert(!ui.includes("game.settings.set("));
 assert(!ui.includes("new Roll("));
});

test("owner campaign profile defaults to one simple weapon, no charms and permits no armor",()=>{
 const draft={...base(),startMode:"campaign",charms:[],secondary:null,skipSecondary:true};
 const p=wizardDraftPreview(draft,templates,catalog);
 assert.equal(p.valid,true,p.errors.join("; "));
 assert.equal(p.starterGeo,100);
 assert.equal(p.starterWeaponMaxPrice,100);
 assert.equal(p.starterCharms,"none");
 assert.equal(p.secondaryRequired,false);
 const data=wizardActorData(draft,templates,catalog);
 assert.equal(data.system.currency.geo,100);
 assert.equal(data.items.length,2); // Path and weapon, no starter armor or charm
 assert(data.items.every(i=>i.type!=="armor"&&i.type!=="charm"));
 assert.equal(data.system.pools.satiety.max,10);
});
test("simple campaign cannot choose expensive weapon or free charms and needs explicit no-armor choice",()=>{
 const draft={...base(),startMode:"campaign",charms:[],secondary:null,skipSecondary:true};
 const rich=lookup("weapon",i=>i.system.price>100);
 assert(rich);
 draft.primary=rich.id;
 assert(wizardDraftPreview(draft,templates,catalog).errors.some(e=>e.includes("ограничению цены")));
 draft.primary=weapon.id;draft.charms=[one.id];
 assert(wizardDraftPreview(draft,templates,catalog).errors.some(e=>e.includes("приобретаются в игре")));
 draft.charms=[];draft.skipSecondary=false;
 assert(wizardDraftPreview(draft,templates,catalog).errors.some(e=>e.includes("Подтвердите старт без брони")));
 draft.secondary=armor.id;draft.skipSecondary=true;
 assert(wizardDraftPreview(draft,templates,catalog).errors.some(e=>e.includes("одновременно")));
});
test("source medium recommendation remains available as a separate GM world mode",()=>{
 const draft={...base(),startMode:"book-medium"};
 assert.equal(wizardDraftPreview(draft,templates,catalog).valid,true);
 const high=lookup("weapon",i=>i.system.price>100&&i.system.price<300);
 draft.primary=high.id;
 assert.equal(wizardDraftPreview(draft,templates,catalog).valid,true,
  wizardDraftPreview(draft,templates,catalog).errors.join("; "));
 draft.secondary=null;
 assert(wizardDraftPreview(draft,templates,catalog).errors.some(e=>e.includes("Выберите броню")));
});
test("seven traits remain the book's upper limit, not a mandatory number",()=>{
 const draft={...base(),startMode:"campaign",charms:[],secondary:null,skipSecondary:true,traits:[]};
 const p=wizardDraftPreview(draft,templates,catalog);
 assert.equal(p.traitCount,0);
 assert.equal(p.valid,true,p.errors.join("; "));
 const ui=read("module/ui/character-wizard.js"),sheet=read("templates/actor-bug-sheet.hbs");
 assert(ui.includes("до СЕМИ основных черт"));
 assert(ui.includes("Что такое Голод и Сытость"));
 assert(sheet.includes("Как работает Голод и Сытость"));
 assert(ui.includes("data-field=\"skipSecondary\""));
 const hk=read("module/hk.js");
 assert(hk.includes('game.settings.register("hk-rpg","wizardStartMode"'));
});

test("owner may tighten the campaign's initial seven-trait book ceiling to five",()=>{
 const traits=catalog.filter(i=>i.type==="trait"&&i.system.traitSpec?.requiresParent!==true).slice(0,6);
 assert.equal(traits.length,6);
 const draft={...base(),startMode:"campaign",traitLimit:5,charms:[],secondary:null,
  skipSecondary:true,traits:traits.map(t=>t.id)};
 const result=wizardDraftPreview(draft,templates,catalog);
 assert.equal(result.traitLimit,5);
 assert(result.errors.some(e=>e.includes("не более 5 основных черт")));
 draft.traitLimit=8;
 assert(wizardDraftPreview(draft,templates,catalog).errors.some(e=>e.includes("от 1 до 7")));
 draft.traitLimit=7;draft.startMode="book-medium";draft.charms=[one.id];draft.secondary=armor.id;draft.skipSecondary=false;
 assert.equal(wizardDraftPreview(draft,templates,catalog).traitLimit,7);
 const hk=read("module/hk.js");
 assert.match(hk,/game.settings.register\("hk-rpg","wizardCampaignTraitLimit"/);
 assert.match(read("module/ui/character-wizard.js"),/Лимит этой кампании/);
});
