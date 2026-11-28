/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
import {planLibrary,planEmbeddedLibrary} from "./library-sync.js";
import {validateRegistry,checkSeedCoverage} from "./registry.js";
import {persistWorldSyncBackup} from "./library-sync-backup.js";
const names=["items-core","rules-core","actors-npcs","actors-creatures","manual-actors-core"];
const path="systems/hk-rpg/data/";
let running=false;
async function read(name){const r=await fetch(path+name+".json",{cache:"no-cache"});if(!r.ok)throw Error("HKRPG: "+name+" "+r.status);return r.json();}
function snapshot(){return [...Array.from(game.items,d=>({documentName:"Item",raw:d.toObject(true)})),...Array.from(game.actors,d=>({documentName:"Actor",raw:d.toObject(true)}))];}
function same(a,b){return JSON.stringify(a)===JSON.stringify(b);}
export async function syncWorldContent({apply=false}={}){
  if(!game.user.isGM||(game.users.activeGM&&game.users.activeGM.id!==game.user.id))return ui.notifications.warn("Синхронизация доступна активному Мастеру.");
  if(running)throw Error("Синхронизация уже выполняется.");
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
    // Embedded items first: their writes change actor snapshots; parent ID migration
    // can safely wait for a later pass if the actor snapshot changed.
    plan.operations.push(...embedded.operations);
    plan.conflicts.push(...embedded.conflicts);
    const report={dryRun:!apply,planned:plan.operations.length,updated:0,missing:plan.missing,conflicts:plan.conflicts,
      changes:plan.operations.map(({before,...op})=>op)};
    console.log("HKRPG | world sync preview",report);
    if(!apply||!plan.operations.length){ui.notifications.info("HKRPG: план "+report.planned+", конфликтов "+report.conflicts.length+". Изменений нет.");return report;}
    // Persist a field-level world-setting backup before the first document write.
    // Download-only backups cannot prove that the browser saved a file.
    // Abort the entire operation if the world setting is invalid or cannot be saved.
    await persistWorldSyncBackup(game.settings,plan.operations,{
      world:game.world.id,systemVersion:game.system.version,
      createdAt:new Date().toISOString()
    });
    for(const op of plan.operations){
      const doc=op.parentId?game.actors.get(op.parentId)?.items.get(op.documentId):(op.documentName==="Actor"?game.actors:game.items).get(op.documentId);
      if(!doc||!same(doc.toObject(true),op.before)){report.conflicts.push({id:op.id,reason:"document-changed-during-sync"});continue;}
      try{await doc.update(op.patch);report.updated++;}
      catch(error){report.conflicts.push({id:op.id,reason:"update-failed",detail:String(error)});}
    }
    console.log("HKRPG | world sync result",report);
    ui.notifications.info("HKRPG: обновлено "+report.updated+", конфликтов "+report.conflicts.length+". Подробности в консоли.");
    return report;
  }finally{running=false;}
}
Hooks.once("ready",()=>{game.hk=game.hk??{};game.hk.syncWorldContent=syncWorldContent;});
