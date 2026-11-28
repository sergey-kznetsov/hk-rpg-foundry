/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
import { sourceKey, flatten, parseBaseline, planMerge, matchManaged, indexSeeds, newManagedData } from "./sync-plan.js";
import { defaultActorSystem } from "./importer.js";

const PATH="systems/hk-rpg/data/manual-actors-core.json";
const NS="hk-rpg";
let running=false;
function snapshot(d){return {id:d.id,key:d.getFlag(NS,"sourceKey"),raw:d.toObject(true),doc:d};}
function oldFlag(d,key){return d.getFlag(NS,key);}
function legacyActor(seed){
  return flatten({system:{...defaultActorSystem(seed.system.source,seed.system.kind),
    profile:{description:"",role:"",tactics:"",attacks:""}}});
}
function seedActor(seed){return {...seed,type:seed.type??"bug"};}
function planDocument(existing,seed,legacy={}){
  const previous=parseBaseline(oldFlag(existing.doc,"syncBaseline"));
  const result=planMerge(existing.raw,seed,previous,legacy);
  const patch={...result.patch};
  const baseline=JSON.stringify(result.baseline);
  if(baseline!==oldFlag(existing.doc,"syncBaseline"))patch["flags.hk-rpg.syncBaseline"]=baseline;
  if(oldFlag(existing.doc,"sourceSynced")!==true)patch["flags.hk-rpg.sourceSynced"]=true;
  return {patch,conflicts:result.conflicts};
}
function actorPlan(seed,world){
  const key=sourceKey(seed),match=matchManaged(world,key,seed);
  if(match.kind==="conflict")return {key,seed,conflicts:[{reason:match.reason}],blocked:true};
  const source=seed.system?.source??"actor content";
  const items=(seed.items??[]).map(i=>({...i,system:{...i.system,source:i.system?.source||source}}));
  indexSeeds(items);
  if(match.kind==="create"){
    const data=newManagedData(seed,key);
    data.items=items.map(i=>newManagedData(i));
    data.flags[NS].syncEmbeddedKeys=JSON.stringify(items.map(i=>sourceKey(i)));
    return {key,seed,create:data,conflicts:[],items:[]};
  }
  const existing=match.document;
  const legacy=oldFlag(existing.doc,"importedAt")&&!oldFlag(existing.doc,"sourceSynced")?legacyActor(seed):{};
  const update=planDocument(existing,seed,legacy);
  const itemWorld=Array.from(existing.doc.items,snapshot);
  const previousKeys=oldFlag(existing.doc,"syncEmbeddedKeys");
  const known=new Set(previousKeys?JSON.parse(previousKeys):[]);
  // Legacy synced actors lack a roster. Missing items may have been deliberately removed.
  const legacySynced=!previousKeys&&oldFlag(existing.doc,"sourceSynced")===true;
  const operations=[];
  for(const item of items){
    const itemKey=sourceKey(item),m=matchManaged(itemWorld,itemKey,item);
    if(m.kind==="conflict"){update.conflicts.push({item:item.name,reason:m.reason});continue;}
    if(m.kind==="create"){
      if(known.has(itemKey)||legacySynced){update.conflicts.push({item:item.name,reason:"possibly-removed-by-user"});known.add(itemKey);continue;}
      operations.push({key:itemKey,create:newManagedData(item)});
    }else{
      const p=planDocument(m.document,item);
      update.conflicts.push(...p.conflicts.map(c=>({...c,item:item.name})));
      if(Object.keys(p.patch).length)operations.push({key:itemKey,id:m.document.id,patch:p.patch});
    }
    known.add(itemKey);
  }
  const roster=JSON.stringify([...known]);
  if(roster!==previousKeys)update.patch["flags.hk-rpg.syncEmbeddedKeys"]=roster;
  return {key,seed,id:existing.id,patch:update.patch,items:operations,conflicts:update.conflicts};
}
function preview(plan){
  return plan.map(p=>({key:p.key,id:p.id,create:!!p.create,blocked:!!p.blocked,
    fields:Object.keys(p.patch??{}),changes:p.patch??{},embedded:p.items?.map(i=>({key:i.key,create:!!i.create,changes:i.patch??{}}))??[],
    conflicts:p.conflicts}));
}
function downloadBackup(plan,world){
  const save=foundry.utils.saveDataToFile??globalThis.saveDataToFile;
  if(typeof save!=="function")throw new Error("Невозможно создать резервную копию. Синхронизация отменена.");
  const ids=new Set(plan.filter(p=>p.id&&(Object.keys(p.patch??{}).length||p.items.length)).map(p=>p.id));
  const backup={world:game.world.id,systemVersion:game.system.version,date:new Date().toISOString(),
    actors:world.filter(a=>ids.has(a.id)).map(a=>a.raw),plannedCreates:plan.filter(p=>p.create).map(p=>p.key)};
  save(JSON.stringify(backup,null,2),"application/json","hk-rpg-sync-backup-"+Date.now()+".json");
}
export async function syncManualActors({apply=false}={}){
  if(!game.user.isGM)return ui.notifications.warn("Синхронизация HKRPG доступна только Мастеру.");
  if(running)throw new Error("Синхронизация уже выполняется.");
  running=true;
  try{
    const response=await fetch(PATH,{cache:"no-cache"});
    if(!response.ok)throw new Error("Не удалось загрузить документные данные: "+response.status);
    const raw=await response.json();
    const seeds=indexSeeds((Array.isArray(raw)?raw:raw.actors??[]).map(seedActor));
    const world=Array.from(game.actors,snapshot),plan=seeds.map(s=>actorPlan(s,world));
    const report={dryRun:!apply,sourceActors:seeds.length,createdActors:0,updatedActors:0,embeddedCreated:0,embeddedUpdated:0,
      conflicts:plan.reduce((sum,p)=>sum+p.conflicts.length,0),preview:preview(plan)};
    console.log("HKRPG | sync preview",report);
    if(!apply){ui.notifications.info("HKRPG: предварительный просмотр в консоли. Изменений нет.");return report;}
    if(plan.some(p=>p.create||Object.keys(p.patch??{}).length||p.items?.length))downloadBackup(plan,world);
    for(const p of plan){
      if(p.blocked)continue;
      if(p.create){
        await Actor.create(p.create);
        report.createdActors++;report.embeddedCreated+=p.create.items.length;continue;
      }
      const actor=game.actors.get(p.id);
      if(!actor||actor.getFlag(NS,"sourceKey")!==p.key)throw new Error("Актёр изменился после предпросмотра: "+p.key);
      for(const op of p.items){
        if(op.create){await actor.createEmbeddedDocuments("Item",[op.create]);report.embeddedCreated++;}
        else{await actor.updateEmbeddedDocuments("Item",[{_id:op.id,...op.patch}]);report.embeddedUpdated++;}
      }
      if(Object.keys(p.patch).length){await actor.update(p.patch);report.updatedActors++;}
    }
    console.log("HKRPG | sync result",report);
    ui.notifications.info("HKRPG: синхронизация завершена. Конфликтов: "+report.conflicts+". Подробности в консоли.");
    return report;
  }finally{running=false;}
}
export const enrichActors=syncManualActors;
Hooks.once("ready",()=>{
  game.hk=game.hk??{};
  game.hk.syncManualActors=syncManualActors;
  game.hk.enrichActors=enrichActors;
});
