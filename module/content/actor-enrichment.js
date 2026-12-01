/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
/* MP-03: conservative synchronization of source-backed manual NPC actors.
 * No update or creation occurs without durable, awaited backup of the plan. */
import {sourceKey,flatten,parseBaseline,planMerge,matchManaged,indexSeeds,newManagedData,equal,readPath} from "./sync-plan.js";
import {defaultActorSystem} from "./importer.js";
import {persistManualActorBackup,manualActorBackupPresent} from "./manual-actor-backup.js";
import {acquireWorldMutation} from "./world-migration-guards.js";

const PATH="systems/hk-rpg/data/manual-actors-core.json",NS="hk-rpg";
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
  if(!equal(previous,result.baseline))
    patch["flags.hk-rpg.syncBaseline"]=JSON.stringify(result.baseline);
  if(oldFlag(existing.doc,"sourceSynced")!==true)
    patch["flags.hk-rpg.sourceSynced"]=true;
  return {patch,conflicts:result.conflicts};
}
function actorPlan(seed,world){
  const key=sourceKey(seed),match=matchManaged(world,key,seed);
  if(match.kind==="conflict")
    return {key,seed,blocked:true,conflicts:[{reason:match.reason}],items:[]};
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
  // A reused legacy source key with a different Actor type/name is ambiguous.
  // Never "adopt" its data or overwrite it on that basis alone.
  if(existing.raw.type!==seed.type||existing.raw.name!==seed.name)
    return {key,seed,blocked:true,conflicts:[{reason:"actor-identity-mismatch"}],items:[]};
  const legacy=oldFlag(existing.doc,"importedAt")&&!oldFlag(existing.doc,"sourceSynced")
    ?legacyActor(seed):{};
  const update=planDocument(existing,seed,legacy);
  const itemWorld=Array.from(existing.doc.items,snapshot);
  const previousKeys=oldFlag(existing.doc,"syncEmbeddedKeys");
  const parsed=previousKeys?JSON.parse(previousKeys):[];
  if(!Array.isArray(parsed)||parsed.some(x=>typeof x!=="string"))
    return {key,seed,blocked:true,conflicts:[{reason:"invalid-embedded-roster"}],items:[]};
  const known=new Set(parsed);
  // A legacy actor whose roster was never recorded may have had items removed
  // intentionally; do not silently restore those absent from its inventory.
  const legacySynced=!previousKeys&&oldFlag(existing.doc,"sourceSynced")===true;
  const operations=[];
  for(const item of items){
    const itemKey=sourceKey(item),m=matchManaged(itemWorld,itemKey,item);
    if(m.kind==="conflict"){
      update.conflicts.push({item:item.name,reason:m.reason});continue;
    }
    if(m.kind==="create"){
      if(known.has(itemKey)||legacySynced){
        update.conflicts.push({item:item.name,reason:"possibly-removed-by-user"});
        known.add(itemKey);
        continue;
      }
      operations.push({key:itemKey,create:newManagedData(item)});
    }else{
      if(m.document.raw.type!==item.type||m.document.raw.name!==item.name){
        update.conflicts.push({item:item.name,reason:"embedded-identity-mismatch"});
        continue;
      }
      const p=planDocument(m.document,item);
      update.conflicts.push(...p.conflicts.map(c=>({...c,item:item.name})));
      if(Object.keys(p.patch).length)
        operations.push({key:itemKey,id:m.document.id,before:m.document.raw,patch:p.patch});
    }
    known.add(itemKey);
  }
  const roster=JSON.stringify([...known]);
  if(roster!==previousKeys)
    update.patch["flags.hk-rpg.syncEmbeddedKeys"]=roster;
  return {key,seed,id:existing.id,before:existing.raw,patch:update.patch,
    items:operations,conflicts:update.conflicts};
}
function preview(plan){
  return plan.map(p=>({key:p.key,id:p.id,create:!!p.create,blocked:!!p.blocked,
    fields:Object.keys(p.patch??{}),changes:p.patch??{},
    embedded:p.items?.map(i=>({key:i.key,create:!!i.create,changes:i.patch??{}}))??[],
    conflicts:p.conflicts}));
}
function issue(report,p,reason,detail={}){
  report.conflicts++;
  report.issues.push({key:p.key,reason,...detail});
}
function actorFields(raw){
  const copy={...raw};delete copy.items;
  return copy;
}
function activeGM(context=null){
  const app=globalThis.game,user=app?.user,gm=app?.users?.activeGM;
  return Boolean(user?.isGM===true&&user?.id&&gm?.id===user.id&&
    (!context||(context.gmId===user.id&&context.world===app.world?.id&&
      context.systemVersion===app.system?.version)));
}
function confirmedFields(doc,patch){
  const raw=doc?.toObject(true);
  return Boolean(raw&&Object.entries(patch).every(([path,value])=>{
    const found=readPath(raw,path);
    return found.exists&&equal(found.value,value);
  }));
}
function confirmedCreatedActor(result,source,seed){
  const live=result?.id&&game.actors.get(result.id);
  if(!live)return false;
  const raw=live.toObject(true);
  const items=Array.from(live.items??[],d=>d.toObject(true));
  const expected=(source.items??[]).map(i=>i.flags?.[NS]?.sourceKey).sort();
  const actual=items.map(i=>i.flags?.[NS]?.sourceKey).sort();
  return raw._id===result.id&&raw.type===source.type&&raw.name===seed.name&&
    raw.flags?.[NS]?.sourceKey===source.flags?.[NS]?.sourceKey&&
    equal(actual,expected)&&items.every(i=>i?._id&&i.flags?.[NS]?.sourceSynced===true);
}
function confirmedCreatedItem(actor,created,source,key){
  const result=Array.isArray(created)&&created.length===1?created[0]:null;
  const live=result?.id&&actor.items.get(result.id);
  const raw=live?.toObject(true);
  return Boolean(raw&&raw._id===result.id&&raw.type===source.type&&
    raw.name===source.name&&raw.flags?.[NS]?.sourceKey===key);
}
function manualSyncWritable(context,backup){
  return activeGM(context)&&manualActorBackupPresent(game.settings,backup);
}
export async function syncManualActors({apply=false}={}){
  if(typeof apply!=="boolean")return {dryRun:true,skipped:"invalid-apply",updatedActors:0,createdActors:0};
  if(!activeGM())return {skipped:"not-active-gm",updatedActors:0,createdActors:0};
  if(running)throw Error("HKRPG: manual actor sync already running");
  const release=acquireWorldMutation("manual-actors");
  if(!release)return {skipped:"world-mutation-busy",createdActors:0,updatedActors:0};
  const context={gmId:game.user.id,world:game.world.id,systemVersion:game.system.version};
  running=true;
  try{
    const response=await fetch(PATH,{cache:"no-cache"});
    if(!response.ok)throw Error("HKRPG: manual actor source "+response.status);
    const raw=await response.json();
    const seeds=indexSeeds((Array.isArray(raw)?raw:raw.actors??[]).map(seedActor));
    const world=Array.from(game.actors,snapshot);
    const plan=seeds.map(seed=>{
      try{return actorPlan(seed,world);}
      catch(error){return {key:sourceKey(seed),seed,blocked:true,items:[],
        conflicts:[{reason:"invalid-source-or-sync-metadata",detail:String(error)}]};}
    });
    const report={dryRun:!apply,sourceActors:seeds.length,
      createdActors:0,updatedActors:0,embeddedCreated:0,embeddedUpdated:0,
      conflicts:plan.reduce((sum,p)=>sum+p.conflicts.length,0),
      issues:plan.flatMap(p=>p.conflicts.map(c=>({key:p.key,...c}))),
      preview:preview(plan)};
    console.log("HKRPG | manual actor sync preview",report);
    if(!apply)return report;
    const actionable=plan.filter(p=>!p.blocked&&(
      p.create||Object.keys(p.patch??{}).length||p.items?.length));
    if(!actionable.length)return report;
    // Persist BEFORE any Actor.create, Item.create or document update.
    if(!activeGM(context))throw Error("HKRPG: active GM or world changed before manual backup");
    const backup=await persistManualActorBackup(game.settings,actionable,{
      world:context.world,systemVersion:context.systemVersion,
      createdAt:new Date().toISOString()
    });
    for(const p of actionable){
      if(!manualSyncWritable(context,backup)){
        report.stopped=true;issue(report,p,"manual-sync-authority-or-backup-changed");
        break;
      }
      if(p.create){
        const current=Array.from(game.actors,snapshot);
        if(matchManaged(current,p.key,p.seed).kind!=="create"){
          issue(report,p,"actor-created-or-renamed-during-sync");
          continue;
        }
        try{
          const created=await Actor.create(p.create);
          if(!confirmedCreatedActor(created,p.create,p.seed)){
            report.stopped=true;issue(report,p,"actor-create-not-confirmed");break;
          }
          report.createdActors++;report.embeddedCreated+=p.create.items.length;
        }catch(error){
          report.stopped=true;issue(report,p,"actor-create-uncertain",{detail:String(error)});break;
        }
        continue;
      }
      const actor=game.actors.get(p.id);
      if(!actor||actor.getFlag(NS,"sourceKey")!==p.key||
        !equal(actor.toObject(true),p.before)){
        issue(report,p,"actor-changed-during-sync");
        continue;
      }
      let failedEmbedded=false;
      for(const op of p.items){
        if(!manualSyncWritable(context,backup)||actor.getFlag(NS,"sourceKey")!==p.key){
          report.stopped=true;issue(report,p,"manual-sync-authority-or-backup-changed",{itemKey:op.key});
          failedEmbedded=true;break;
        }
        if(op.create){
          const current=Array.from(actor.items,snapshot);
          if(matchManaged(current,op.key,op.create).kind!=="create"){
            issue(report,p,"embedded-created-or-renamed-during-sync",{itemKey:op.key});
            failedEmbedded=true;continue;
          }
          try{
            const created=await actor.createEmbeddedDocuments("Item",[op.create]);
            if(!confirmedCreatedItem(actor,created,op.create,op.key)){
              report.stopped=true;issue(report,p,"embedded-create-not-confirmed",{itemKey:op.key});
              failedEmbedded=true;break;
            }
            report.embeddedCreated++;
          }catch(error){
            report.stopped=true;issue(report,p,"embedded-create-failed",{itemKey:op.key,detail:String(error)});
            failedEmbedded=true;break;
          }
        }else{
          const current=actor.items.get(op.id);
          if(!current||current.getFlag(NS,"sourceKey")!==op.key||
            !equal(current.toObject(true),op.before)){
            issue(report,p,"embedded-changed-during-sync",{itemKey:op.key});
            failedEmbedded=true;continue;
          }
          try{
            await actor.updateEmbeddedDocuments("Item",[{_id:op.id,...op.patch}]);
            if(!confirmedFields(actor.items.get(op.id),op.patch)){
              report.stopped=true;issue(report,p,"embedded-update-not-confirmed",{itemKey:op.key});
              failedEmbedded=true;break;
            }
            report.embeddedUpdated++;
          }catch(error){
            report.stopped=true;issue(report,p,"embedded-update-failed",{itemKey:op.key,detail:String(error)});
            failedEmbedded=true;break;
          }
        }
      }
      // A failed embedded write must not mark the entire roster as synced,
      // or a subsequent run would silently suppress the missing item.
      if(failedEmbedded){
        if(Object.keys(p.patch??{}).length)
          issue(report,p,"actor-update-deferred-due-to-embedded-failure");
        if(report.stopped)break;
        continue;
      }
      if(Object.keys(p.patch??{}).length){
        if(!manualSyncWritable(context,backup)){
          report.stopped=true;issue(report,p,"manual-sync-authority-or-backup-changed");
          break;
        }
        if(!equal(actorFields(actor.toObject(true)),actorFields(p.before))){
          issue(report,p,"actor-fields-changed-during-sync");
          continue;
        }
        try{
          await actor.update(p.patch);
          if(!confirmedFields(actor,p.patch)){
            report.stopped=true;issue(report,p,"actor-update-not-confirmed");break;
          }
          report.updatedActors++;
        }catch(error){
          report.stopped=true;issue(report,p,"actor-update-failed",{detail:String(error)});break;
        }
      }
    }
    console.log("HKRPG | manual actor sync result",report);
    ui.notifications.info("HKRPG: синхронизация актёров. Создано "+
      report.createdActors+", обновлено "+report.updatedActors+
      ", конфликтов "+report.conflicts+". См. консоль.");
    return report;
  }finally{running=false;release();}
}
export const enrichActors=syncManualActors;
Hooks.once("ready",()=>{
  game.hk=game.hk??{};
  game.hk.syncManualActors=syncManualActors;
  game.hk.enrichActors=enrichActors;
});
