/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// MP-03: shared guards for first-party approved icon, description and equipment migrations.
// Client readback and active GM checks do not constitute a server transaction.
import {readPath,equal} from "./sync-plan.js";
const isRecord=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
// One browser client must not overlap any first-party world migration,
// even when each entry point has its own local running flag.
let worldMutation=null;
export function acquireWorldMutation(owner){
  if(typeof owner!=="string"||!owner||worldMutation!==null)return null;
  worldMutation=owner;
  let released=false;
  return ()=>{
    if(released)return false;
    released=true;
    if(worldMutation===owner)worldMutation=null;
    return true;
  };
}
export function migrationContext(game){
  const u=game?.user,gm=game?.users?.activeGM;
  if(u?.isGM!==true||!u.id||gm?.id!==u.id||!game.world?.id||!game.system?.version)
    return null;
  return {gmId:u.id,world:game.world.id,systemVersion:game.system.version};
}
export function migrationAuthorized(game,ctx){
  return Boolean(ctx&&isRecord(ctx)&&game?.user?.isGM===true&&
    game.user.id===ctx.gmId&&game.users?.activeGM?.id===ctx.gmId&&
    game.world?.id===ctx.world&&game.system?.version===ctx.systemVersion);
}
export function migrationBackupPresent(settings,ns,key,entry){
  const history=settings.get(ns,key);
  return Boolean(entry&&Array.isArray(history)&&history.some(saved=>equal(saved,entry)));
}
export async function persistMigrationHistory(settings,ns,key,history,entry,{limit=5}={}){
  if(!Array.isArray(history)||!isRecord(entry)||!Number.isSafeInteger(limit)||limit<1)
    throw Error("HKRPG: invalid migration backup history");
  const expected=[...history,entry].slice(-limit);
  await settings.set(ns,key,expected);
  if(!equal(settings.get(ns,key),expected))
    throw Error("HKRPG: migration backup readback mismatch");
  return entry;
}
export function migrationSnapshotMatches(actual,expected){return equal(actual,expected);}
export function migrationPatchConfirmed(document,patch){
  const raw=document?.toObject?.(true);
  if(!isRecord(raw)||!isRecord(patch))return false;
  return Object.entries(patch).every(([path,value])=>{
    const current=readPath(raw,path);
    return current.exists&&equal(current.value,value);
  });
}
