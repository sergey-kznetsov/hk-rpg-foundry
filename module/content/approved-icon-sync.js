/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
/* GM-only, one-time-per-legacy-icon upgrade with persisted rollback records. */
import {planApprovedIconRepair} from "./approved-icon-plan.js";
import {migrationContext,migrationAuthorized,migrationBackupPresent,persistMigrationHistory,migrationPatchConfirmed,migrationSnapshotMatches,acquireWorldMutation} from "./world-migration-guards.js";
const BASE="systems/hk-rpg/data/";
const NS="hk-rpg";
const BACKUPS="approvedIconBackups";
let running=false;
async function read(name){
  const response=await fetch(BASE+name+".json",{cache:"no-cache"});
  if(!response.ok)throw Error("HKRPG: "+name+" "+response.status);
  return response.json();
}
function snapshot(){
  return {items:Array.from(game.items,d=>d.toObject(true)),
    actors:Array.from(game.actors,d=>d.toObject(true))};
}
function liveItem(op){
  return op.parentId?game.actors.get(op.parentId)?.items.get(op.documentId):game.items.get(op.documentId);
}
function unchanged(doc,op){
  if(!doc||doc.img!==op.before.img||doc.getFlag(NS,"sourceKey")!==op.before.sourceKey)return false;
  if((doc.getFlag(NS,"contentId")??null)!==op.before.contentId)return false;
  return (doc.getFlag(NS,"syncBaseline")??null)===op.before.syncBaseline;
}
export async function syncApprovedIcons({apply=false,auto=false}={}){
  if(typeof apply!=="boolean")return {skipped:"invalid-apply",dryRun:true,updated:0};
  const context=migrationContext(game);
  if(!context)return {skipped:"not-active-gm",updated:0};
  if(running)return {skipped:"already-running",updated:0};
  const release=acquireWorldMutation("approved-icons");
  if(!release)return {skipped:"world-mutation-busy",updated:0};
  running=true;
  try{
    const [registry,items,rules]=await Promise.all(
      ["content-registry","items-core","rules-core"].map(read));
    const plan=planApprovedIconRepair(registry,{"items-core":items,"rules-core":rules},snapshot());
    const report={dryRun:!apply,approved:plan.approved,planned:plan.planned,
      updated:0,conflicts:[...plan.conflicts],changes:plan.operations.map(o=>({
        contentId:o.id,documentId:o.documentId,parentId:o.parentId,from:o.before.img,to:o.img
      }))};
    console.log("HKRPG | approved icon sync",report);
    if(!apply||!plan.planned)return report;
    // Backup FIRST, before touching any document. A world setting stores the
    // exact two fields this routine modifies, including every embedded item.
    const previous=game.settings.get(NS,BACKUPS);
    const entries=plan.operations.map(o=>({
      contentId:o.id,documentId:o.documentId,parentId:o.parentId,
      oldImg:o.before.img,oldSyncBaseline:o.before.syncBaseline,
      newImg:o.img
    }));
    const backup={date:new Date().toISOString(),
      systemVersion:context.systemVersion,world:context.world,entries};
    if(!migrationAuthorized(game,context))
      throw Error("HKRPG: active GM or world changed before icon backup");
    await persistMigrationHistory(game.settings,NS,BACKUPS,previous,backup,{limit:10});
    for(const op of plan.operations){
      if(!migrationAuthorized(game,context)||!migrationBackupPresent(game.settings,NS,BACKUPS,backup)){
        report.stopped=true;
        report.conflicts.push({id:op.id,reason:"migration-authority-or-backup-changed"});
        break;
      }
      const doc=liveItem(op);
      if(!unchanged(doc,op)){
        report.conflicts.push({id:op.id,documentId:op.documentId,
          parentId:op.parentId,reason:"document-changed-during-icon-sync"});
        continue;
      }
      try{
        await doc.update(op.patch);
        if(!migrationPatchConfirmed(doc,op.patch)){
          report.stopped=true;
          report.conflicts.push({id:op.id,documentId:op.documentId,
            parentId:op.parentId,reason:"icon-update-not-confirmed"});
          break;
        }
        report.updated++;
      }catch(e){
        report.stopped=true;
        report.conflicts.push({id:op.id,documentId:op.documentId,
          parentId:op.parentId,reason:"update-uncertain",detail:String(e)});
        break;
      }
    }
    console.log("HKRPG | approved icon sync completed",report);
    if(report.updated)ui.notifications.info("HKRPG: восстановлены согласованные изображения: "+
      report.updated+". Пользовательские изображения сохранены.");
    if(report.conflicts.some(c=>!["custom-art-preserved"].includes(c.reason)))
      ui.notifications.warn("HKRPG: некоторые изображения не изменены; подробности в консоли.");
    return report;
  }catch(error){
    console.error("HKRPG | approved icon sync failed; no unbacked-up writes",error);
    if(!auto)ui.notifications.error("HKRPG: обновление изображений не удалось. См. консоль.");
    throw error;
  }finally{running=false;release();}
}
export function registerApprovedIconBackups(){
  game.settings.register(NS,BACKUPS,{
    name:"Резервные копии миграции иконок HKRPG",
    hint:"До десяти резервных записей исходных путей и баз синхронизации, созданных перед автоматическим обновлением иконок.",
    scope:"world",config:false,type:Array,default:[]
  });
}
