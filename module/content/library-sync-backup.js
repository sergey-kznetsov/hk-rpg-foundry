/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
/* MP-03: durable, minimal rollback records for general world-library sync.
 * Back up EXACTLY the paths that would be written, including absent fields.
 * These records are for GM-led reconciliation, not automatic rollback. */
import {readPath,equal} from "./sync-plan.js";
const NS="hk-rpg",KEY="worldContentBackups";
const clone=value=>value===undefined?null:JSON.parse(JSON.stringify(value));
export const WORLD_SYNC_BACKUP_KEY=KEY;
export function createWorldSyncBackup(operations,{world,systemVersion,createdAt}={}){
  if(!Array.isArray(operations)||!operations.length)
    throw Error("HKRPG: nothing to back up");
  const documents=operations.map(op=>{
    if(!op||!op.before||!op.documentId||!["Item","Actor"].includes(op.documentName)||
      !op.patch||!Object.keys(op.patch).length)throw Error("HKRPG: invalid sync operation");
    const previous={},expected={};
    for(const path of Object.keys(op.patch)){
      const old=readPath(op.before,path);
      previous[path]={exists:old.exists,value:old.exists?clone(old.value):null};
      expected[path]={exists:true,value:clone(op.patch[path])};
    }
    return {
      contentId:op.id,documentId:op.documentId,
      parentId:op.parentId??null,documentName:op.documentName,
      documentType:op.before.type??null,
      sourceKey:op.before.flags?.["hk-rpg"]?.sourceKey??null,
      previous,expected
    };
  });
  return {schema:2,world,systemVersion,createdAt,documents};
}
export function registerWorldContentBackups(){
  game.settings.register(NS,KEY,{
    name:"HKRPG — резервные записи полной синхронизации библиотеки",
    hint:"До пяти наборов предыдущих и ожидаемых полей мира. Формат 2 допускает консервативный откат; старый формат — только ручную сверку. Не является полной копией мира.",
    scope:"world",config:false,type:Array,default:[]
  });
}
export async function persistWorldSyncBackup(settings,operations,context){
  const stored=settings.get(NS,KEY);
  if(!Array.isArray(stored))throw Error("HKRPG: invalid world sync backup history");
  const backup=createWorldSyncBackup(operations,context);
  // Persist FIRST: never allow library document writes on failed storage.
  const expected=[...stored,backup].slice(-5);
  await settings.set(NS,KEY,expected);
  // A resolved write is not enough: verify the exact stored history before mutating documents.
  if(!equal(settings.get(NS,KEY),expected))
    throw Error("HKRPG: world sync backup readback mismatch");
  return backup;
}

export function worldSyncBackupPresent(settings,backup){
  const stored=settings.get(NS,KEY);
  return Array.isArray(stored)&&stored.some(entry=>equal(entry,backup));
}
