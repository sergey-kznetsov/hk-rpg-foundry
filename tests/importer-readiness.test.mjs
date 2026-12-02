/* MP-03/04: name-only index records must never be given guessed game stats. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {HKContentImporter,registerImportCreationBackups} from "../module/content/importer.js";
const load=name=>JSON.parse(readFileSync(new URL("../data/"+name+".json",import.meta.url),"utf8"));
const fixtures=Object.fromEntries(["items-core","rules-core","actors-npcs","actors-creatures","content-registry"].map(n=>[n,load(n)]));
let nextId=0;
function merge(original,additional){
  const out=structuredClone(original);
  for(const [k,v]of Object.entries(additional)){
    if(v&&typeof v==="object"&&!Array.isArray(v)&&
      out[k]&&typeof out[k]==="object"&&!Array.isArray(out[k]))out[k]=merge(out[k],v);
    else out[k]=structuredClone(v);
  }
  return out;
}
function wrap(raw){
  const source=structuredClone(raw);
  return {...source,id:source._id,folder:source.folder
    ?{id:source.folder}:null,
    getFlag(ns,key){return source.flags?.[ns]?.[key];}};
}
function environment({activeGM=true,manualCount=4,foreignItems=[],failBackup=false,onBackup=null}={}){
  const old={game:globalThis.game,foundry:globalThis.foundry,ui:globalThis.ui,
    fetch:globalThis.fetch,Item:globalThis.Item,Actor:globalThis.Actor,
    Folder:globalThis.Folder,ChatMessage:globalThis.ChatMessage};
  const items=foreignItems.map(wrap),actors=[],folders=[],calls=[],warns=[],notes=[];
  const gm={id:"gm",isGM:true};
  let importedManual=false;
  const manual=async({apply}={})=>{
    calls.push({type:"manual",apply});
    if(!apply)return {sourceActors:manualCount,createdActors:0,updatedActors:0,
      embeddedCreated:0,embeddedUpdated:0,conflicts:0,
      preview:Array.from({length:manualCount},(_,i)=>({key:"npc-"+i,create:true,blocked:false}))};
    const createdActors=importedManual?0:manualCount;
    importedManual=true;
    return {sourceActors:manualCount,createdActors,updatedActors:0,
      embeddedCreated:createdActors===0?0:11,embeddedUpdated:0,conflicts:0};
  };
  const storage=new Map(),settingsWrites=[];
  globalThis.game={
    items,actors,folders,user:activeGM?gm:{id:"other",isGM:true},
    users:{activeGM:gm},world:{id:"import-world"},system:{version:"0.4.98"},
    settings:{
      register(ns,key,cfg){storage.set(ns+"."+key,structuredClone(cfg.default));},
      get(ns,key){return structuredClone(storage.get(ns+"."+key));},
      async set(ns,key,v){
        if(failBackup)throw Error("simulated import backup failure");
        storage.set(ns+"."+key,structuredClone(v));settingsWrites.push({ns,key});
        if(onBackup)onBackup({storage,items,actors,folders});
      }
    },
    hk:{syncManualActors:manual}
  };
  globalThis.foundry={utils:{mergeObject:(a,b)=>merge(a,b),deepClone:structuredClone}};
  globalThis.ui={notifications:{warn:v=>{warns.push(v);return v;},
    info:v=>notes.push(v)}};
  globalThis.fetch=async url=>{
    const m=/^systems\/hk-rpg\/data\/([a-z0-9-]+)\.json$/.exec(url);
    if(!m||!Object.hasOwn(fixtures,m[1]))return {ok:false,status:404};
    return {ok:true,json:async()=>structuredClone(fixtures[m[1]])};
  };
  globalThis.Item={
    async createDocuments(entries){
      calls.push({type:"items-create",count:entries.length});
      const made=entries.map(entry=>wrap({...entry,_id:"new-"+(++nextId)}));
      items.push(...made);return made;
    },
    async updateDocuments(entries){calls.push({type:"items-move",count:entries.length});}
  };
  globalThis.Actor={
    async createDocuments(entries){
      calls.push({type:"actors-create",count:entries.length});
      const made=entries.map(entry=>wrap({...entry,_id:"actor-"+(++nextId)}));
      actors.push(...made);return made;
    },
    async updateDocuments(entries){calls.push({type:"actors-move",count:entries.length});}
  };
  globalThis.Folder={async create(data){
    const folder={...data,id:"folder-"+(++nextId),_source:{folder:data.folder}};
    folders.push(folder);return folder;
  }};
  globalThis.ChatMessage={create:data=>calls.push({type:"chat",data})};
  registerImportCreationBackups();
  return {items,actors,folders,calls,warns,notes,storage,settingsWrites,restore(){
    for(const [k,v] of Object.entries(old)){
      if(v===undefined)delete globalThis[k];else globalThis[k]=v;
    }
  }};
}
test("source fixture: 0 index-only items, 523 documented items, 73 NPC names and 89 creature names",()=>{
  const structured=Object.values(fixtures["items-core"].items).flat().filter(x=>typeof x==="object").length+
    Object.values(fixtures["rules-core"].items).flat().filter(x=>typeof x==="object").length;
  const index=Object.values(fixtures["items-core"].items).flat().filter(x=>typeof x==="string").length+
    Object.values(fixtures["rules-core"].items).flat().filter(x=>typeof x==="string").length;
  assert.equal(structured,523);
  assert.equal(index,0);
  assert.equal(fixtures["actors-npcs"].actors.length,73);
  assert.equal(fixtures["actors-creatures"].actors.length,89);
});
test("item import creates 523 source-backed records and zero guessed index-only items",async()=>{
  const e=environment();
  try{
    const result=await HKContentImporter.importItems();
    assert.equal(result.created,523);
    assert.equal(result.partialPlanned,482);
    assert.equal(result.indexOnly,0);
    assert.equal(result.conflicts,0);
    assert.equal(e.items.length,523);
    assert(e.items.every(i=>i.type&&i.getFlag("hk-rpg","sourceKey")&&i.getFlag("hk-rpg","contentId")));
    assert.equal(e.items.filter(i=>i.getFlag("hk-rpg","contentState")==="DATA_READY").length,41);
    assert.equal(e.items.filter(i=>i.getFlag("hk-rpg","contentState")==="PARTIAL").length,482);
    assert(e.items.every(i=>i.system?.source));
    assert(e.items.some(i=>i.name==="Талисман"&&i.type==="focus"));
    assert(e.items.some(i=>i.name==="Сырые растения"&&i.type==="consumable"));
    const poisonFolder=e.folders.find(f=>f.name==="Яды");
    assert(poisonFolder,"dedicated poison folder");
    const poisons=e.items.filter(i=>i.type==="consumable"&&i.system.kind==="poison");
    assert.equal(poisons.length,12);
    assert(poisons.every(i=>i.folder?.id===poisonFolder.id&&i.system.manualResolution===true&&i.system.poisonRules?.doses>0));
    assert.equal(new Set(poisons.map(i=>i.getFlag("hk-rpg","contentId"))).size,12);
    for(const [kind,folderName,expected] of [["tool","Инструменты",10],["treasure","Сокровища",17],["find","Находки",4],["belt","Предметы пояса",12]]){
      const folder=e.folders.find(f=>f.name===folderName);
      assert(folder,folderName);
      const group=e.items.filter(i=>i.type==="gear"&&i.system.kind===kind);
      assert.equal(group.length,expected);
      assert(group.every(i=>i.folder?.id===folder.id&&i.system.manualResolution===true));
    }
    const marks=e.items.find(i=>i.name==="Ячейка для Метки");
    assert.equal(marks.system.price,null);
    assert.equal(marks.system.weight,null);
    const charmFolder=e.folders.find(f=>f.name==="Амулеты");
    assert(charmFolder);
    const charms=e.items.filter(i=>i.type==="charm");
    assert.equal(charms.length,116);
    assert(charms.every(i=>i.folder?.id===charmFolder.id&&i.system.manualResolution===true&&!i.system.equipped&&i.system.effects.length===0));
    assert.equal(new Set(charms.map(i=>i.getFlag("hk-rpg","contentId"))).size,116);
    const death=charms.filter(i=>i.system.charmRules.category==="death");
    assert.equal(death.length,4);
    assert(death.every(i=>i.system.rarity===null&&i.system.price===null&&i.system.charmRules.example===true));
    for(const [kind,folderName,expected] of [["flask","Склянки",22],["trap","Ловушки",13]]){
      const folder=e.folders.find(f=>f.name===folderName);
      assert(folder,folderName);
      const group=e.items.filter(i=>i.type==="consumable"&&i.system.kind===kind);
      assert.equal(group.length,expected);
      assert(group.every(i=>i.folder?.id===folder.id&&i.system.manualResolution===true));
    }
    for(const entry of fixtures["content-registry"].records.filter(r=>r.state==="INDEX_ONLY"&&!["npc","creature"].includes(r.type))){
      assert(!e.items.some(i=>i.getFlag("hk-rpg","contentId")===entry.id),"Index-only item imported: "+entry.id);
    }
    assert.equal(e.calls.filter(c=>c.type==="items-create").length,1);
    const second=await HKContentImporter.importItems();
    assert.equal(second.created,0);
    assert.equal(second.indexOnly,0);
    assert.equal(e.items.length,523);
  }finally{e.restore();}
});
test("name-only creatures remain index entries, no fake Actor or folder created",async()=>{
  const e=environment();
  try{
    const result=await HKContentImporter.importCreatures();
    assert.deepEqual({created:result.created,indexOnly:result.indexOnly},{created:0,indexOnly:89});
    assert.equal(e.actors.length,0);
    assert.equal(e.folders.length,0);
    assert(!e.calls.some(c=>c.type==="actors-create"));
  }finally{e.restore();}
});
test("NPC import delegates four documented actors to protected sync, not 73 default-stat blocks",async()=>{
  const e=environment();
  try{
    const result=await HKContentImporter.importNpcs();
    assert.equal(result.created,4);
    assert.equal(result.indexOnly,69);
    assert.equal(result.embeddedCreated,11);
    assert.equal(e.calls.filter(c=>c.type==="manual").length,1);
    assert(!e.calls.some(c=>c.type==="actors-create"));
    const repeat=await HKContentImporter.importNpcs();
    assert.equal(repeat.created,0);
    assert.equal(repeat.indexOnly,69);
  }finally{e.restore();}
});
test("managed item already moved by GM stays in the user-chosen folder",async()=>{
  const e=environment();
  try{
    await HKContentImporter.importItems();
    const item=e.items.find(i=>i.name==="Гвоздь"&&i.type==="weapon");
    assert(item);
    item.folder={id:"personal-group"};
    const before=e.items.length;
    const result=await HKContentImporter.importItems();
    assert.equal(result.moved,0);
    assert.equal(e.items.length,before);
    assert.equal(item.folder.id,"personal-group");
    assert(!e.calls.some(c=>c.type==="items-move"));
  }finally{e.restore();}
});
test("unrelated same-name items are not silently adopted or overwritten",async()=>{
  const name="Гвоздь";
  const foreign={_id:"custom",name,type:"weapon",system:{description:"Original GM text"},
    flags:{},folder:"worlds-custom"};
  const e=environment({foreignItems:[foreign]});
  try{
    const before=structuredClone(e.items[0].system);
    const result=await HKContentImporter.importItems();
    assert(result.conflicts>=1);
    assert.equal(e.items.filter(i=>i.name===name&&i.type==="weapon").length,1);
    assert.deepEqual(e.items[0].system,before);
    assert.equal(e.items[0].folder.id,"worlds-custom");
  }finally{e.restore();}
});
test("source key that points to a different content ID is a conflict, not an accepted import",async()=>{
  const source=fixtures["content-registry"].records.find(x=>x.type==="weapon"&&x.name==="Гвоздь");
  assert(source);
  const old={_id:"legacy",name:source.name,type:"weapon",
    system:{description:"GM edited"},flags:{"hk-rpg":{sourceKey:source.legacyKey,contentId:"weapon-9999"}}};
  const e=environment({foreignItems:[old]});
  try{
    const result=await HKContentImporter.importItems();
    assert(result.conflicts>=1);
    assert.equal(e.items.filter(i=>i.name===source.name&&i.type==="weapon").length,1);
    assert.equal(e.items[0].getFlag("hk-rpg","contentId"),"weapon-9999");
  }finally{e.restore();}
});
test("only active GM may import any content or produce side effects",async()=>{
  const e=environment({activeGM:false});
  try{
    await HKContentImporter.importItems();
    await HKContentImporter.importCreatures();
    await HKContentImporter.importNpcs();
    assert.equal(e.calls.length,0);
    assert.equal(e.items.length,0);
    assert.equal(e.actors.length,0);
    assert(e.warns.length>=3);
  }finally{e.restore();}
});
test("one-click import summary differentiates documented content from the index",async()=>{
  const e=environment();
  try{
    await HKContentImporter.importAll();
    const call=e.calls.find(c=>c.type==="chat");
    assert(call);
    assert.match(call.data.content,/из них PARTIAL: 482/);
    assert.match(call.data.content,/индекс без полных данных: 0/);
    assert.match(call.data.content,/индекс без статблоков: 89/);
    assert.match(call.data.content,/индекс без статблоков: 69/);
    assert.match(call.data.content,/НИПы пока PARTIAL/);
  }finally{e.restore();}
});

test("previewImportContent is side-effect-free, including folders and embedded NPCs",async()=>{
  const e=environment();
  try{
    const preview=await HKContentImporter.previewAll();
    assert.equal(preview.dryRun,true);
    assert.deepEqual([preview.items.planned,preview.creatures.planned??0,preview.npcs.planned],[523,0,4]);
    assert.equal(preview.items.partialPlanned,482);
    assert.deepEqual([preview.items.indexOnly,preview.creatures.indexOnly,preview.npcs.indexOnly],[0,89,69]);
    assert.equal(e.items.length,0);
    assert.equal(e.actors.length,0);
    assert.equal(e.folders.length,0);
    assert.equal(e.calls.length,1,"only the preview callback for documented NPCs");
    assert.deepEqual(e.calls[0],{type:"manual",apply:false});
    assert.equal(e.calls.filter(c=>c.type==="items-create").length,0);
    assert.equal(e.calls.filter(c=>c.type==="chat").length,0);
  }finally{e.restore();}
});
test("registry row removal prevents orphan item import instead of inventing an ID",async()=>{
  const e=environment(),fetchOriginal=globalThis.fetch;
  try{
    globalThis.fetch=async url=>{
      if(url.endsWith("/content-registry.json")){
        const copy=structuredClone(fixtures["content-registry"]);
        copy.records=copy.records.filter(r=>r.id!=="weapon-0001");
        return {ok:true,json:async()=>structuredClone(copy)};
      }
      return fetchOriginal(url);
    };
    const result=await HKContentImporter.importItems();
    assert.equal(result.created,522);
    assert(result.conflicts>=1);
    assert(!e.items.some(i=>i.type==="weapon"&&i.name==="Гвоздь"));
    assert(e.items.every(i=>i.getFlag("hk-rpg","contentId")));
  }finally{e.restore();}
});
test("preview API is exposed to GM without importing content",()=>{
  const src=readFileSync(new URL("../module/hk.js",import.meta.url),"utf8");
  assert.match(src,/previewImportContent:\s*\(\)\s*=>\s*HKContentImporter\.previewAll\(\)/);
});

test("partial Item sheets show an explicit source-readiness warning; ready equipment is not mislabelled",()=>{
  const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
  const script=read("module/sheets/item-sheets.js");
  assert.match(script,/getFlag\?\.\("hk-rpg","contentState"\)==="PARTIAL"/);
  for(const p of ["item-generic-sheet.hbs","item-weapon-sheet.hbs","item-armor-sheet.hbs"]){
    const t=read("templates/"+p);
    assert.match(t,/\{\{#if isPartialContent\}\}/);
    assert.match(t,/PARTIAL — документная запись не завершена/);
  }
});

test("initial import persists a manifest before creating documents",async()=>{
 const e=environment();try{
  const p=await HKContentImporter.importItems();
  assert.equal(p.created,523);
  const saved=e.storage.get("hk-rpg.importCreationBackups");
  assert.equal(saved.length,1);assert.equal(saved[0].creations.length,523);
  assert(saved[0].creations.every(x=>x.contentId&&x.sourceKey&&Array.isArray(x.folderPath)));
  const again=await HKContentImporter.importItems();
  assert.equal(again.created,0);assert.equal(e.settingsWrites.length,1);
 }finally{e.restore();}
});
test("failed backup prevents folders and items",async()=>{
 const e=environment({failBackup:true});try{
  await assert.rejects(HKContentImporter.importItems(),/simulated import backup failure/);
  assert.equal(e.items.length,0);assert.equal(e.folders.length,0);
 }finally{e.restore();}
});
test("backup readback mismatch prevents creation",async()=>{
 const e=environment({onBackup:({storage})=>storage.set("hk-rpg.importCreationBackups",[])});try{
  await assert.rejects(HKContentImporter.importItems(),/backup readback mismatch/);
  assert.equal(e.folders.length,0);assert.equal(e.items.length,0);
 }finally{e.restore();}
});
test("active GM handover during backup prevents creation",async()=>{
 const e=environment({onBackup:()=>{game.users.activeGM={id:"new-gm",isGM:true};}});try{
  const r=await HKContentImporter.importItems();
  assert.equal(r.stopped,true);assert.equal(r.created,0);
  assert.equal(e.folders.length,0);assert.equal(e.items.length,0);
 }finally{e.restore();}
});
test("lost bulk response is not counted and repeat is idempotent",async()=>{
 const e=environment();try{
  const original=globalThis.Item.createDocuments;
  globalThis.Item.createDocuments=async rows=>{await original(rows);return undefined;};
  const r=await HKContentImporter.importItems();
  assert.equal(r.created,0);assert.equal(r.reason,"import-create-not-confirmed");
  assert.equal(e.items.length,523);
  const again=await HKContentImporter.importItems();
  assert.equal(again.created,0);assert.equal(e.items.length,523);
 }finally{e.restore();}
});
test("string apply never creates records or folders",async()=>{
 const e=environment();try{
  assert.equal((await HKContentImporter.importItems({apply:"false"})).skipped,"invalid-apply");
  assert.equal((await HKContentImporter.importNpcs({apply:"true"})).skipped,"invalid-apply");
  assert.equal(e.items.length,0);assert.equal(e.folders.length,0);
  assert.equal(e.settingsWrites.length,0);
 }finally{e.restore();}
});

test("an Item created by another client after journal persistence stops our import before folders",async()=>{
 const e=environment({onBackup:({items})=>{
  const r=fixtures["content-registry"].records.find(x=>x.id==="weapon-0001");
  items.push(wrap({_id:"concurrent-nail",name:r.name,type:r.type,
    flags:{"hk-rpg":{sourceKey:r.legacyKey,contentId:r.id}},system:{}}));
 }});
 try{
  const result=await HKContentImporter.importItems();
  assert.equal(result.stopped,true);
  assert.equal(result.reason,"world-changed-after-preview");
  assert.equal(result.created,0);
  assert.equal(e.folders.length,0);
  assert.equal(e.items.length,1);
 }finally{e.restore();}
});
