/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
/* GM-only, conservative automatic content repair. A settings backup is
 * successfully persisted before any update. Custom edits are never forced. */
import {planDocumentedEquipmentUpgrade,backupDocumentedPatch} from "./documented-equipment-plan.js";
import {validateRegistry,checkSeedCoverage} from "./registry.js";
import {migrationContext,migrationAuthorized,migrationBackupPresent,persistMigrationHistory,migrationPatchConfirmed,migrationSnapshotMatches,acquireWorldMutation} from "./world-migration-guards.js";
const NS="hk-rpg",KEY="documentedEquipmentBackups",BASE="systems/hk-rpg/data/";
const FILES=["items-core","rules-core","actors-npcs","actors-creatures","manual-actors-core"];
let running=false;
async function read(name){
  const r=await fetch(BASE+name+".json",{cache:"no-cache"});
  if(!r.ok)throw Error("HKRPG: "+name+" "+r.status);
  return r.json();
}
function snapshot(){
  return {
    items:Array.from(game.items,item=>item.toObject(true)),
    actors:Array.from(game.actors,actor=>actor.toObject(true))
  };
}
function itemFor(op){
  if(op.parentId)return game.actors.get(op.parentId)?.items.get(op.documentId);
  return game.items.get(op.documentId);
}
const same=migrationSnapshotMatches;
export function registerDocumentedEquipmentBackups(){
  game.settings.register(NS,KEY,{
    name:"HKRPG — резервные копии обновлений документной экипировки",
    hint:"До пяти наборов прежних значений полей до безопасной миграции описаний и механик.",
    scope:"world",config:false,type:Array,default:[]
  });
}
export async function syncDocumentedEquipment({apply=false,auto=false}={}){
  if(typeof apply!=="boolean")return {skipped:"invalid-apply",dryRun:true,updated:0};
  const context=migrationContext(game);
  if(!context)return {skipped:"not-active-gm",updated:0};
  if(running)return {skipped:"already-running",updated:0};
  const release=acquireWorldMutation("documented-equipment");
  if(!release)return {skipped:"world-mutation-busy",updated:0};
  running=true;
  try{
    const [registry,legacy,...data]=await Promise.all(
      ["content-registry","legacy-item-baseline-0.4.12",...FILES].map(read));
    const seeds=Object.fromEntries(FILES.map((name,i)=>[name,data[i]]));
    const validation=validateRegistry(registry);
    const coverage=checkSeedCoverage(registry,seeds);
    if(validation.errors.length||coverage.length)throw Error(
      "HKRPG: реестр/состав контента не прошёл проверку.");
    if(legacy.version!=="0.4.12"||!legacy.byKey||!Array.isArray(legacy.values))
      throw Error("HKRPG: неверная исходная версия миграции.");
    const plan=planDocumentedEquipmentUpgrade(registry,seeds,legacy,snapshot());
    const report={dryRun:!apply,eligible:plan.eligible,planned:plan.operations.length,
      updated:0,conflicts:[...plan.conflicts],
      changes:plan.operations.map(o=>({id:o.id,documentId:o.documentId,
        parentId:o.parentId??null,fields:Object.keys(o.patch)}))};
    console.log("HKRPG | documented equipment sync preview",report);
    if(!apply||!plan.operations.length)return report;

    // Persist rollback data synchronously with await. Never update a document
    // when the backup operation fails.
    const history=game.settings.get(NS,KEY);
    if(!Array.isArray(history))throw Error("HKRPG: неверный формат резервных копий.");
    const backup={world:context.world,systemVersion:context.systemVersion,
      createdAt:new Date().toISOString(),
      documents:plan.operations.map(backupDocumentedPatch)};
    if(!migrationAuthorized(game,context))
      throw Error("HKRPG: active GM or world changed before documented equipment backup");
    await persistMigrationHistory(game.settings,NS,KEY,history,backup);
    for(const op of plan.operations){
      if(!migrationAuthorized(game,context)||!migrationBackupPresent(game.settings,NS,KEY,backup)){
        report.stopped=true;
        report.conflicts.push({id:op.id,reason:"migration-authority-or-backup-changed"});
        break;
      }
      const live=itemFor(op);
      if(!live||!same(live.toObject(true),op.before)){
        report.conflicts.push({id:op.id,documentId:op.documentId,
          parentId:op.parentId??null,reason:"document-changed-during-sync"});
        continue;
      }
      try{
        await live.update(op.patch);
        if(!migrationPatchConfirmed(live,op.patch)){
          report.stopped=true;
          report.conflicts.push({id:op.id,documentId:op.documentId,
            parentId:op.parentId??null,reason:"equipment-update-not-confirmed"});
          break;
        }
        report.updated++;
      }catch(error){
        report.stopped=true;
        report.conflicts.push({id:op.id,documentId:op.documentId,
          parentId:op.parentId??null,reason:"update-uncertain",detail:String(error)});
        break;
      }
    }
    console.log("HKRPG | documented equipment sync result",report);
    if(report.updated)ui.notifications.info("HKRPG: восстановлены документные описания и правила: "+
      report.updated+" предметов. Пользовательские изменения сохранены.");
    return report;
  }catch(error){
    console.error("HKRPG | documented equipment sync failed",error);
    if(!auto)ui.notifications.error("HKRPG: не удалось синхронизировать экипировку.");
    throw error;
  }finally{running=false;release();}
}
