/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
/* GM-only, backup-first source field restoration for all 361 existing Items.
 * Never writes a world's descriptions based on names or temporary image URLs.
 */
import {planApprovedDescriptionRestore} from "./approved-description-plan.js";
import {readPath,equal} from "./sync-plan.js";
import {migrationContext,migrationAuthorized,migrationBackupPresent,persistMigrationHistory,migrationPatchConfirmed,migrationSnapshotMatches,acquireWorldMutation} from "./world-migration-guards.js";
const BASE="systems/hk-rpg/data/",NS="hk-rpg",BACKUPS="approvedDescriptionBackups";
let running=false;
async function read(name){
  const response=await fetch(BASE+name+".json",{cache:"no-cache"});
  if(!response.ok)throw Error("HKRPG: "+name+" "+response.status);
  return response.json();
}
function snapshot(){
  return {items:Array.from(game.items,doc=>doc.toObject(true)),
    actors:Array.from(game.actors,doc=>doc.toObject(true))};
}
function liveItem(op){
  return op.parentId?game.actors.get(op.parentId)?.items.get(op.documentId):
    game.items.get(op.documentId);
}
function unchanged(doc,op){
  if(!doc||doc.name!==op.before.name||doc.type!==op.before.type||
     doc.getFlag(NS,"sourceKey")!==op.before.sourceKey||
     (doc.getFlag(NS,"contentId")??null)!==op.before.contentId||
     (doc.getFlag(NS,"syncBaseline")??null)!==op.before.syncBaseline)return false;
  const raw=doc.toObject(true);
  return Object.entries(op.before.fields).every(([path,old])=>{
    const now=readPath(raw,path);
    return now.exists===old.exists&&(!old.exists||equal(now.value,old.value));
  });
}
export function registerApprovedDescriptionBackups(){
  game.settings.register(NS,BACKUPS,{
    name:"Резервные копии восстановления описаний HKRPG",
    hint:"До пяти подтверждённо сохранённых наборов прежних текстов и baseline перед восстановлением описаний предметов с утверждёнными изображениями.",
    scope:"world",config:false,type:Array,default:[]
  });
}
export async function syncApprovedDescriptions({apply=false,auto=false}={}){
  if(typeof apply!=="boolean")return {skipped:"invalid-apply",dryRun:true,updated:0};
  const context=migrationContext(game);
  if(!context)return {skipped:"not-active-gm",updated:0};
  if(running)return {skipped:"already-running",updated:0};
  const release=acquireWorldMutation("approved-descriptions");
  if(!release)return {skipped:"world-mutation-busy",updated:0};
  running=true;
  try{
    const [registry,items,rules,templateResponse]=await Promise.all([
      ...["content-registry","items-core","rules-core"].map(read),
      fetch("systems/hk-rpg/template.json",{cache:"no-cache"})
    ]);
    if(!templateResponse.ok)throw Error("HKRPG: template.json "+templateResponse.status);
    const templates=await templateResponse.json();
    const plan=planApprovedDescriptionRestore(registry,
      {"items-core":items,"rules-core":rules},snapshot(),{templates});
    const report={dryRun:!apply,approved:plan.approved,eligible:plan.eligible,
      inspected:plan.inspected,alreadyCurrent:plan.alreadyCurrent,
      protectedDescriptions:plan.protectedDescriptions,planned:plan.planned,
      updated:0,conflicts:[...plan.conflicts],
      changes:plan.operations.map(op=>({contentId:op.id,documentId:op.documentId,
        parentId:op.parentId,fields:Object.keys(op.before.fields)}))};
    console.log("HKRPG | approved descriptions preview",report);
    // If canonical seeds or registry disagree, never apply a partial restoration.
    if(plan.conflicts.some(c=>["missing-approved-description",
      "approved-icon-seed-mismatch","duplicate-approved-target",
      "missing-source-description","source-item-seed-mismatch"].includes(c.reason))){
      report.skipped="invalid-approved-source";
      if(apply)throw Error("HKRPG: реестр одобренных изображений и описание не совпадают.");
      return report;
    }
    if(!apply||!plan.planned)return report;
    const history=game.settings.get(NS,BACKUPS);
    if(!Array.isArray(history))throw Error("HKRPG: некорректный архив описаний; запись отменена.");
    const entries=plan.operations.map(op=>({
      contentId:op.id,documentId:op.documentId,parentId:op.parentId,
      previousFields:op.before.fields,
      oldSyncBaseline:op.before.syncBaseline,
      newFields:Object.fromEntries(Object.entries(op.patch).filter(([path])=>path!=="flags.hk-rpg.syncBaseline"))
    }));
    // Persist the entire rollback snapshot before the first write.
    const backup={world:context.world,systemVersion:context.systemVersion,
      createdAt:new Date().toISOString(),entries};
    if(!migrationAuthorized(game,context))
      throw Error("HKRPG: active GM or world changed before description backup");
    await persistMigrationHistory(game.settings,NS,BACKUPS,history,backup);
    for(const op of plan.operations){
      if(!migrationAuthorized(game,context)||!migrationBackupPresent(game.settings,NS,BACKUPS,backup)){
        report.stopped=true;report.conflicts.push({reason:"migration-authority-or-backup-changed",id:op.id});break;
      }
      const live=liveItem(op);
      if(!unchanged(live,op)){
        report.conflicts.push({id:op.id,documentId:op.documentId,
          parentId:op.parentId,reason:"document-changed-during-description-sync"});
        continue;
      }
      try{
        await live.update(op.patch);
        if(!migrationPatchConfirmed(live,op.patch)){
          report.stopped=true;
          report.conflicts.push({id:op.id,documentId:op.documentId,
            parentId:op.parentId,reason:"description-update-not-confirmed"});
          break;
        }
        report.updated++;
      }catch(error){
        report.stopped=true;
        report.conflicts.push({id:op.id,documentId:op.documentId,
          parentId:op.parentId,reason:"description-update-uncertain",detail:String(error)});
        break;
      }
    }
    console.log("HKRPG | approved descriptions result",report);
    if(report.updated)ui.notifications.info("HKRPG: восстановлены описания и поля: "+report.updated+
      " предметов. Редкость, Метки и другие подтверждённые поля сверены; пользовательские правки сохранены.");
    if(report.conflicts.length&&!auto)
      ui.notifications.warn("HKRPG: некоторые описания защищены или конфликтуют; подробности в консоли.");
    return report;
  }catch(error){
    console.error("HKRPG | approved description sync failed",error);
    if(!auto)ui.notifications.error("HKRPG: описания не обновлены. Проверьте резервную копию и консоль.");
    throw error;
  }finally{running=false;release();}
}
