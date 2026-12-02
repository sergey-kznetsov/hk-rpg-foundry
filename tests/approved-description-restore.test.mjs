/* MP-03/04/09: restored text for all owner-approved images, without data loss. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {approvedDescriptionTargets,sourceDescriptionTargets,planApprovedDescriptionRestore} from "../module/content/approved-description-plan.js";
import {syncApprovedDescriptions,registerApprovedDescriptionBackups} from "../module/content/approved-description-sync.js";
const load=name=>JSON.parse(readFileSync(new URL("../data/"+name+".json",import.meta.url),"utf8"));
const registry=load("content-registry");
const seeds={"items-core":load("items-core"),"rules-core":load("rules-core")};
const chosen=approvedDescriptionTargets(registry,seeds);
const template=JSON.parse(readFileSync(new URL("../template.json",import.meta.url),"utf8"));
const planning=world=>planApprovedDescriptionRestore(registry,seeds,world,{templates:template});
const refs=[...chosen.targets.entries()].map(([key,target])=>({key,...target}));
const clone=x=>JSON.parse(JSON.stringify(x));
const flags=t=>({"hk-rpg":{sourceKey:t.key,contentId:t.id,importedAt:"2026-11-29"}});
const old=t=>({
 _id:"world-"+t.id,type:t.type,name:t.name,img:t.img,
 system:{...clone(template.Item[t.type]??{}),description:"",notes:"Заметка игрока — сохранить",equipped:true},
 flags:flags(t)
});
const type=t=>refs.find(x=>x.type===t);
const pick=["charm","weapon","shield","armor","consumable","gear","focus"].map(type);
test("all 281 approved image targets have exact Russian descriptions",()=>{
 assert.deepEqual(chosen.errors,[]);
 assert.equal(chosen.approved,281);assert.equal(chosen.targets.size,281);
 for(const t of refs)assert(t.description.trim()&&t.img.includes("systems/hk-rpg/assets/"));
});
test("all 557 existing book-backed Item seeds, including unillustrated records, have complete source fields",()=>{
 const all=sourceDescriptionTargets(registry,seeds);
 assert.deepEqual(all.errors,[]);
 assert.equal(all.approved,281);
 assert.equal(all.targets.size,557);
 const noArt=[...all.targets.entries()]
  .filter(([key])=>!chosen.targets.has(key)).map(([key,target])=>({key,...target}));
 assert.equal(noArt.length,276);
 const plan=planning({items:noArt.map(old),actors:[]});
 assert.equal(plan.approved,281);
 assert.equal(plan.eligible,557);
 assert.equal(plan.planned,276);
 assert(plan.operations.every(op=>String(op.patch["system.description"]??"").trim()));
 assert(!plan.conflicts.some(v=>v.reason==="unproven-identity"));
});
test("all 557 known system items are recoverable in the same migration",()=>{
 const all=sourceDescriptionTargets(registry,seeds);
 const items=[...all.targets.entries()].map(([key,target])=>old({key,...target}));
 const plan=planning({items,actors:[]});
 assert.equal(plan.inspected,557);
 assert.equal(plan.planned,557);
 assert.equal(plan.conflicts.length,0);
 assert(plan.operations.every(op=>!Object.hasOwn(op.patch,"img")));
});
test("all 281 illustrated legacy world items can receive source-backed descriptions in one pass",()=>{
 const items=refs.map(old),plan=planning({items,actors:[]});
 assert.equal(plan.approved,281);
 assert.equal(plan.inspected,281);
 assert.equal(plan.planned,281);
 assert(!plan.conflicts.some(c=>c.path==="system.description"));
 for(const op of plan.operations){
  assert(op.patch["system.description"].length>0);
  assert(Object.keys(op.patch).includes("system.description"));
  assert(Object.keys(op.patch).includes("flags.hk-rpg.syncBaseline"));
  assert(!Object.keys(op.patch).some(p=>["img","system.notes","system.equipped"].includes(p)));
  assert.equal(JSON.parse(op.patch["flags.hk-rpg.syncBaseline"])["system.description"],
    op.patch["system.description"]);
 }
});
test("each item type, including a PARTIAL charm and an embedded actor item, is repaired",()=>{
 const items=pick.map(old);
 const extra={...old(type("charm")),_id:"actor-charm"};
 const plan=planning({
  items,actors:[{_id:"bug-123",items:[extra]}]
 });
 assert.equal(plan.planned,8);assert.equal(plan.conflicts.length,0);
 assert(plan.operations.some(op=>op.parentId==="bug-123"));
});
test("already synced text is idempotent and user's art and inventory fields are untouched",()=>{
 const doc=old(type("charm"));doc.system=clone(type("charm").system);
 doc.system.notes="Заметка игрока — сохранить";doc.system.equipped=true;
 const first=planning({items:[doc],actors:[]});
 assert.equal(first.planned,0);assert.equal(first.alreadyCurrent,1);
 doc.system.description="";
 const plan=planning({items:[doc],actors:[]});
 assert.equal(plan.planned,1);
 assert(!Object.keys(plan.operations[0].patch).includes("img"));
 assert(!Object.keys(plan.operations[0].patch).some(k=>k.includes("notes")||k.includes("equipped")));
});
test("manual descriptions, explicit intentional deletions, unrelated names and duplicates are protected",()=>{
 const t=type("charm");
 const custom=old(t);custom.system.description="Авторская трактовка Мастера";
 const cleared=old(t);cleared.flags["hk-rpg"].syncBaseline=JSON.stringify({"system.description":t.description});
 const unknown=old(t);unknown._id="unknown";unknown.flags={};
 const mismatch=old(t);mismatch.flags["hk-rpg"].contentId="wrong-id";
 const duplicates=[old(t),{...old(t),_id:"another"}];
 const plan=planning({items:[custom],actors:[]});
 assert.equal(plan.conflicts.find(c=>c.path==="system.description")?.reason,"custom-description-preserved");
 assert(!plan.operations.some(op=>Object.hasOwn(op.patch,"system.description")));
 const clearedPlan=planning({items:[cleared],actors:[]});
 assert.equal(clearedPlan.conflicts.find(c=>c.path==="system.description")?.reason,"custom-description-preserved");
 assert(!clearedPlan.operations.some(op=>Object.hasOwn(op.patch,"system.description")));
 assert.equal(planning({items:[unknown],actors:[]}).planned,0);
 assert.equal(planning({items:[mismatch],actors:[]}).conflicts[0].reason,"unproven-identity");
 assert.equal(planning({items:duplicates,actors:[]}).planned,0);
});
test("a known, unedited old baseline may be upgraded without touching other fields",()=>{
 const t=type("charm"),doc=old(t);
 doc.system.description="Старая базовая фраза";
 doc.flags["hk-rpg"].syncBaseline=JSON.stringify({"system.description":doc.system.description,"img":doc.img});
 const plan=planning({items:[doc],actors:[]});
 assert.equal(plan.planned,1);
 assert.equal(JSON.parse(plan.operations[0].patch["flags.hk-rpg.syncBaseline"]).img,doc.img);
 doc.system.description="Исправлено вручную";
 assert(!planning({items:[doc],actors:[]}).operations.some(op=>
   Object.hasOwn(op.patch,"system.description")));
});
function setPath(target,path,value){
 const keys=path.split("."),last=keys.pop();
 let node=target;
 for(const key of keys)node=node[key]??={};
 node[last]=value;
}
class Doc{
 constructor(raw){this.raw=clone(raw);this.updates=[];}
 get id(){return this.raw._id;}
 get name(){return this.raw.name;}
 get type(){return this.raw.type;}
 get system(){return this.raw.system;}
 get img(){return this.raw.img;}
 getFlag(ns,key){return this.raw.flags?.[ns]?.[key];}
 toObject(){return clone(this.raw);}
 async update(patch){
  for(const [path,value] of Object.entries(patch))setPath(this.raw,path,value);
  this.updates.push(clone(patch));return this;
 }
}
function collection(docs){
 const result=docs.map(raw=>new Doc(raw));
 result.get=id=>result.find(x=>x.id===id);
 return result;
}
function environment({items=[],actors=[],failBackup=false}={}){
 const previous={game:globalThis.game,fetch:globalThis.fetch,ui:globalThis.ui};
 const worldItems=collection(items);
 const worldActors=actors.map(a=>({...a,items:collection(a.items),
  toObject(){return {...a,items:this.items.map(doc=>doc.toObject(true))};}
 }));
 worldActors.get=id=>worldActors.find(a=>a._id===id);
 const storage=new Map(),settingsWrites=[];
 const user={isGM:true,id:"gm"};
 globalThis.game={items:worldItems,actors:worldActors,
  user,users:{activeGM:user},world:{id:"world-test"},system:{version:"0.4.57"},
  settings:{
   register(ns,key,config){if(!storage.has(ns+"."+key))storage.set(ns+"."+key,config.default);},
   get(ns,key){return storage.get(ns+"."+key);},
   async set(ns,key,value){
    if(failBackup)throw Error("simulated persistent backup failure");
    storage.set(ns+"."+key,clone(value));settingsWrites.push({key,value:clone(value)});return value;
   }
  }
 };
 globalThis.fetch=async url=>{
  const id=String(url).match(/data\/([a-z-]+)\.json/);
  const values={"content-registry":registry,"items-core":seeds["items-core"],"rules-core":seeds["rules-core"],"template":template};
  const key=String(url).endsWith("/template.json")?"template":id?.[1];
  return key&&values[key]?{ok:true,json:async()=>clone(values[key])}:{ok:false,status:404};
 };
 globalThis.ui={notifications:{info(){},warn(){},error(){}}};
 registerApprovedDescriptionBackups();
 return {worldItems,worldActors,storage,settingsWrites,restore(){
   globalThis.game=previous.game;globalThis.fetch=previous.fetch;globalThis.ui=previous.ui;
 }};
}
test("GM sync writes backup before every description, repairs actor copies and is idempotent",async()=>{
 const sample=pick.map(old),charmCopy={...old(type("charm")),_id:"embedded-copy"};
 const e=environment({items:sample,actors:[{_id:"bug-123",items:[charmCopy]}]});
 try{
  const preview=await syncApprovedDescriptions({apply:false});
  assert.equal(preview.planned,8);
  assert.equal(e.settingsWrites.length,0);
  assert(e.worldItems.every(x=>x.updates.length===0));
  const result=await syncApprovedDescriptions({apply:true});
  assert.equal(result.updated,8);
  assert.equal(e.settingsWrites.length,1);
  const target=type("charm"),actual=e.worldItems[0].system;
  assert.equal(actual.rarity,target.system.rarity);
  assert.equal(actual.marks,target.system.marks);
  assert.deepEqual(actual.charmRules,target.system.charmRules);
  assert.equal(e.storage.get("hk-rpg.approvedDescriptionBackups")[0].entries.length,8);
  for(const doc of [...e.worldItems,...e.worldActors[0].items]){
   assert(doc.system.description.trim());
   assert.equal(doc.system.notes,"Заметка игрока — сохранить");
   assert.equal(doc.system.equipped,true);
   assert.equal(doc.updates.length,1);
  }
  const again=await syncApprovedDescriptions({apply:true});
  assert.equal(again.updated,0);
  assert.equal(e.settingsWrites.length,1);
 }finally{e.restore();}
});
test("failed backup prevents ANY item updates",async()=>{
 const e=environment({items:pick.map(old),failBackup:true});
 try{
  await assert.rejects(syncApprovedDescriptions({apply:true}),/backup failure/);
  assert(e.worldItems.every(x=>x.system.description===""&&x.updates.length===0));
 }finally{e.restore();}
});
test("other GM session cannot write in a non-active GM context",async()=>{
 const e=environment({items:pick.map(old)});
 try{
  e.worldItems[0].raw.system.description="";
  globalThis.game.users.activeGM={id:"another"};
  const result=await syncApprovedDescriptions({apply:true});
  assert.equal(result.skipped,"not-active-gm");
  assert.equal(e.settingsWrites.length,0);
 }finally{e.restore();}
});

test("illustrated common/1-mark placeholders are corrected from source fields",()=>{
 for(const name of ["Великая Жадность","Великое Сердце","Вращающаяся Шестерня"]){
  const t=refs.find(t=>t.name===name);
  assert(t,"source-backed illustrated charm missing: "+name);
  const doc=old(t);
  doc.system.rarity="common";doc.system.marks=1;doc.system.charmRules={};
  const plan=planning({items:[doc],actors:[]});
  assert.equal(plan.planned,1);
  assert.equal(plan.operations[0].patch["system.description"],t.description);
  assert(plan.operations[0].patch["system.charmRules.effect"],"missing effect");
  if(t.system.rarity!=="common")
   assert.equal(plan.operations[0].patch["system.rarity"],t.system.rarity);
  if(t.system.marks!==1)
   assert.equal(plan.operations[0].patch["system.marks"],t.system.marks);
 }
});

test("new trait and technique metadata repairs proven older copies without changing personal state",()=>{
 const all=sourceDescriptionTargets(registry,seeds);
 const get=name=>{const [key,t]=[...all.targets.entries()].find(([,v])=>v.name===name);return {key,...t};};
 const slam=old(get("Удар"));slam.system.hunger=5;delete slam.system.traitRuleKey;
 const path=old(get("Боевая стойка"));path.system.prepared=true;delete path.system.techniqueKind;
 const custom=old(get("Подлый"));custom.system.traitRuleKey="custom-rule";
 const unproven=old(get("Цивилизованный"));unproven.flags={};
 const before=JSON.stringify([slam,path,custom,unproven]);
 const plan=planning({items:[slam,path,custom,unproven],actors:[]});
 const p=id=>plan.operations.find(x=>x.documentId===id)?.patch??{};
 assert.equal(p(slam._id)["system.traitRuleKey"],"size-slam");
 assert.equal(p(slam._id)["system.hunger"],undefined);
 assert.equal(p(path._id)["system.techniqueKind"],"pathAbility");
 assert.equal(p(path._id)["system.prepared"],undefined);
 assert.equal(p(custom._id)["system.traitRuleKey"],undefined);
 assert.ok(plan.conflicts.some(x=>x.documentId===custom._id&&x.path==="system.traitRuleKey"));
 assert.deepEqual(p(unproven._id),{});
 assert.equal(JSON.stringify([slam,path,custom,unproven]),before);
});
