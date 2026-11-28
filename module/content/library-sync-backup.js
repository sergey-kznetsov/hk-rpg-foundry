/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
/* MP-03: durable, minimal rollback records for general world-library sync.
 * Back up EXACTLY the paths that would be written, including absent fields.
 * These records are for GM-led reconciliation, not automatic rollback. */
import {readPath} from "./sync-plan.js";
const NS="hk-rpg",KEY="worldContentBackups";
const clone=value=>value===undefined?null:JSON.parse(JSON.stringify(value));
export const WORLD_SYNC_BACKUP_KEY=KEY;
export function createWorldSyncBackup(operations,{world,systemVersion,createdAt}={}){
  if(!Array.isArray(operations)||!operations.length)
    throw Error("HKRPG: nothing to back up");
  const documents=operations.map(op=>{
    if(!op||!op.before||!op.documentId||!["Item","Actor"].includes(op.documentName)||
      !op.patch||!Object.keys(op.patch).length)throw Error("HKRPG: invalid sync operation");
    const previous={};
    for(const path of Object.keys(op.patch)){
      const old=readPath(op.before,path);
      previous[path]={exists:old.exists,value:old.exists?clone(old.value):null};
    }
    return {
      contentId:op.id,documentId:op.documentId,
      parentId:op.parentId??null,documentName:op.documentName,previous
    };
  });
  return {schema:1,world,systemVersion,createdAt,documents};
}
export function registerWorldContentBackups(){
  game.settings.register(NS,KEY,{
    name:"HKRPG — резервные записи полной синхронизации библиотеки",
    hint:"До пяти подтверждённо сохранённых перед обновлением наборов предыдущих полей мира. Не включают создание или удаление документов.",
    scope:"world",config:false,type:Array,default:[]
  });
}
export async function persistWorldSyncBackup(settings,operations,context){
  const stored=settings.get(NS,KEY);
  if(!Array.isArray(stored))throw Error("HKRPG: invalid world sync backup history");
  const backup=createWorldSyncBackup(operations,context);
  // Persist FIRST: never allow library document writes on failed storage.
  await settings.set(NS,KEY,[...stored,backup].slice(-5));
  return backup;
}
