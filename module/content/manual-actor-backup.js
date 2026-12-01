/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
/* MP-03: persist a precise journal of manual actor synchronization BEFORE
 * creating or updating Actor and embedded Item documents. GM recovery is manual. */
import {readPath,equal} from "./sync-plan.js";
const NS="hk-rpg",KEY="manualActorSyncBackups";
export const MANUAL_ACTOR_BACKUP_KEY=KEY;
const copy=value=>value===undefined?null:JSON.parse(JSON.stringify(value));
function priorFields(before,patch){
  if(!before||!patch)throw Error("HKRPG: invalid actor sync backup operation");
  const previous={};
  for(const path of Object.keys(patch)){
    const old=readPath(before,path);
    previous[path]={exists:old.exists,value:old.exists?copy(old.value):null};
  }
  return previous;
}
export function buildManualActorBackup(plan,{world,systemVersion,createdAt}={}){
  if(!Array.isArray(plan))throw Error("HKRPG: invalid manual actor sync plan");
  const changes=[];
  for(const p of plan){
    if(p.blocked)continue;
    if(p.create){
      changes.push({kind:"create-actor",sourceKey:p.key,name:p.seed?.name??null});
      continue;
    }
    if(!p.id)throw Error("HKRPG: missing actor ID in manual sync backup");
    if(Object.keys(p.patch??{}).length)
      changes.push({kind:"update-actor",actorId:p.id,sourceKey:p.key,
        previous:priorFields(p.before,p.patch)});
    for(const op of p.items??[]){
      if(op.create)changes.push({kind:"create-embedded",actorId:p.id,sourceKey:op.key});
      else changes.push({kind:"update-embedded",actorId:p.id,itemId:op.id,
        sourceKey:op.key,previous:priorFields(op.before,op.patch)});
    }
  }
  return {schema:1,world,systemVersion,createdAt,changes};
}
export function registerManualActorBackups(){
  game.settings.register(NS,KEY,{
    name:"HKRPG — резервные записи синхронизации документных актёров",
    hint:"Пять последних журналов изменяемых полей и запланированных созданий. Полный backup игрового мира храните отдельно.",
    scope:"world",config:false,type:Array,default:[]
  });
}
export async function persistManualActorBackup(settings,plan,context){
  const old=settings.get(NS,KEY);
  if(!Array.isArray(old))throw Error("HKRPG: invalid manual actor backup history");
  const data=buildManualActorBackup(plan,context);
  if(!data.changes.length)return null;
  const expected=[...old,data].slice(-5);
  await settings.set(NS,KEY,expected);
  // A resolved settings write is insufficient proof that the journal survived.
  if(!equal(settings.get(NS,KEY),expected))
    throw Error("HKRPG: manual actor backup readback mismatch");
  return data;
}
export function manualActorBackupPresent(settings,backup){
  const stored=settings.get(NS,KEY);
  return Boolean(backup&&Array.isArray(stored)&&stored.some(entry=>equal(entry,backup)));
}
