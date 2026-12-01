/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
import {planLibrary,planEmbeddedLibrary} from "./library-sync.js";
import {validateRegistry,checkSeedCoverage} from "./registry.js";
import {persistWorldSyncBackup,worldSyncBackupPresent} from "./library-sync-backup.js";
import {readPath,equal} from "./sync-plan.js";
import {planWorldSyncRestore,restorePatchConfirmed} from "./library-sync-restore.js";
import {WORLD_SYNC_BACKUP_KEY} from "./library-sync-backup.js";
import {acquireWorldMutation} from "./world-migration-guards.js";
const names=["items-core","rules-core","actors-npcs","actors-creatures","manual-actors-core"];
const path="systems/hk-rpg/data/";
let running=false;
async function read(name){const r=await fetch(path+name+".json",{cache:"no-cache"});if(!r.ok)throw Error("HKRPG: "+name+" "+r.status);return r.json();}
function snapshot(){return [...Array.from(game.items,d=>({documentName:"Item",raw:d.toObject(true)})),...Array.from(game.actors,d=>({documentName:"Actor",raw:d.toObject(true)}))];}
function hasWorldSyncAuthority(context){
  return Boolean(context?.gmId&&game.user?.isGM===true&&game.user.id===context.gmId&&
    game.users?.activeGM?.id===context.gmId&&game.world?.id===context.world&&
    game.system?.version===context.systemVersion);
}
function confirmedWorldSyncPatch(document,patch){
  const current=document.toObject(true);
  return Object.entries(patch).every(([path,value])=>{
    const actual=readPath(current,path);
    return actual.exists&&equal(actual.value,value);
  });
}
export async function syncWorldContent({apply=false}={}){
  if(typeof apply!=="boolean")return {dryRun:true,blocked:"invalid-apply",updated:0};
  if(!game.user.isGM||(game.users.activeGM&&game.users.activeGM.id!==game.user.id))return ui.notifications.warn("Синхронизация доступна активному Мастеру.");
  if(running)throw Error("Синхронизация уже выполняется.");
  const release=acquireWorldMutation("world-sync");
  if(!release)return {dryRun:!apply,blocked:"world-mutation-busy",updated:0};
  const context={gmId:game.user.id,world:game.world.id,systemVersion:game.system.version};
  running=true;
  try{
    const [registry,legacy,...data]=await Promise.all(["content-registry","legacy-item-baseline-0.4.12",...names].map(read));
    const seeds=Object.fromEntries(names.map((n,i)=>[n,data[i]]));
    const validation=validateRegistry(registry);
    if(validation.errors.length||checkSeedCoverage(registry,seeds).length)throw Error("Реестр не прошёл валидацию.");
    if(legacy.version!=="0.4.12"||!Array.isArray(legacy.values)||!legacy.byKey)throw Error("Неверная базовая версия.");
    const world=snapshot();
    const plan=planLibrary(registry,seeds,legacy,world);
    const embedded=planEmbeddedLibrary(registry,seeds,legacy,world.filter(d=>d.documentName==="Actor").map(d=>d.raw));
    // Parent identity-only patches first, then independent embedded item snapshots.
    plan.operations.push(...embedded.operations);
    plan.conflicts.push(...embedded.conflicts);
    const report={dryRun:!apply,planned:plan.operations.length,updated:0,missing:plan.missing,conflicts:plan.conflicts,
      changes:plan.operations.map(({before,...op})=>op)};
    console.log("HKRPG | world sync preview",report);
    if(!apply||!plan.operations.length){ui.notifications.info("HKRPG: план "+report.planned+", конфликтов "+report.conflicts.length+". Изменений нет.");return report;}
    // Persist a field-level world-setting backup before the first document write.
    // Download-only backups cannot prove that the browser saved a file.
    // Abort the entire operation if the world setting is invalid or cannot be saved.
    if(!hasWorldSyncAuthority(context))throw Error("HKRPG: active GM or world changed before backup");
    const backup=await persistWorldSyncBackup(game.settings,plan.operations,{
      world:context.world,systemVersion:context.systemVersion,
      createdAt:new Date().toISOString()
    });
    for(const op of plan.operations){
      if(!hasWorldSyncAuthority(context)||!worldSyncBackupPresent(game.settings,backup)){
        report.stopped=true;
        report.conflicts.push({id:op.id,reason:!hasWorldSyncAuthority(context)?"active-gm-or-world-changed":"backup-no-longer-present"});
        break;
      }
      const doc=op.parentId?game.actors.get(op.parentId)?.items.get(op.documentId):(op.documentName==="Actor"?game.actors:game.items).get(op.documentId);
      if(!doc||!equal(doc.toObject(true),op.before)){report.conflicts.push({id:op.id,reason:"document-changed-during-sync"});continue;}
      try{
        await doc.update(op.patch);
        if(!confirmedWorldSyncPatch(doc,op.patch)){
          report.stopped=true;
          report.conflicts.push({id:op.id,reason:"update-not-confirmed"});
          break;
        }
        report.updated++;
      }catch(error){
        report.stopped=true;
        report.conflicts.push({id:op.id,reason:"update-failed",detail:String(error)});
        break;
      }
    }
    console.log("HKRPG | world sync result",report);
    ui.notifications[report.stopped?"warn":"info"]("HKRPG: обновлено "+report.updated+", конфликтов "+report.conflicts.length+(report.stopped?". Синхронизация остановлена; проверьте резервную запись и конфликты.":". Подробности в консоли."));
    return report;
  }finally{running=false;release();}
}
function restoreSnapshot(){
  const rows=snapshot().map(d=>({...d,documentId:d.raw._id,parentId:null}));
  for(const row of rows.filter(d=>d.documentName==="Actor"))
    for(const raw of row.raw.items??[])rows.push({documentName:"Item",documentId:raw._id,parentId:row.raw._id,raw});
  return rows;
}
export async function restoreWorldContent({createdAt,apply=false}={}){
  if(typeof apply!=="boolean")return {dryRun:true,blocked:"invalid-apply",updated:0};
  const context={gmId:game.user?.id,world:game.world?.id,systemVersion:game.system?.version};
  if(!hasWorldSyncAuthority(context))return {blocked:"active-gm-required",updated:0};
  if(running)throw Error("Синхронизация или восстановление уже выполняется.");
  const release=acquireWorldMutation("world-restore");
  if(!release)return {dryRun:!apply,blocked:"world-mutation-busy",updated:0};
  running=true;
  try{
    const history=game.settings.get("hk-rpg",WORLD_SYNC_BACKUP_KEY);
    if(typeof createdAt!=="string"||!createdAt||!Array.isArray(history))
      return {blocked:"explicit-backup-required",updated:0};
    const matches=history.filter(b=>b?.createdAt===createdAt);
    if(matches.length!==1)return {blocked:"missing-or-ambiguous-backup",updated:0};
    const backup=matches[0];
    const plan=planWorldSyncRestore(backup,restoreSnapshot(),context);
    const report={dryRun:!apply,planned:plan.operations.length,updated:0,unchanged:plan.unchanged,
      blocked:plan.blocked,conflicts:plan.conflicts,
      changes:plan.operations.map(({before,...op})=>op)};
    if(!apply||report.blocked||!report.planned)return report;
    for(const op of plan.operations){
      if(!hasWorldSyncAuthority(context)||!worldSyncBackupPresent(game.settings,backup)){
        report.stopped=true;report.conflicts.push({documentId:op.documentId,reason:"authority-or-backup-changed"});break;
      }
      const doc=op.parentId?game.actors.get(op.parentId)?.items.get(op.documentId):
        (op.documentName==="Actor"?game.actors:op.documentName==="Item"?game.items:null)?.get(op.documentId);
      if(!doc||!equal(doc.toObject(true),op.before)){
        report.conflicts.push({documentId:op.documentId,reason:"document-changed-during-restore"});continue;
      }
      try{
        await doc.update(op.patch);
        if(!restorePatchConfirmed(doc.toObject(true),op.checks)){
          report.stopped=true;report.conflicts.push({documentId:op.documentId,reason:"restore-not-confirmed"});break;
        }
        report.updated++;
      }catch(error){
        report.stopped=true;report.conflicts.push({documentId:op.documentId,reason:"restore-write-uncertain",detail:String(error)});break;
      }
    }
    console.log("HKRPG | world restore result",report);
    return report;
  }finally{running=false;release();}
}
Hooks.once("ready",()=>{
  game.hk=game.hk??{};game.hk.syncWorldContent=syncWorldContent;game.hk.restoreWorldContent=restoreWorldContent;
});
