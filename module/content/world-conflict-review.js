/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// MP-03: private, on-device, read-only per-document conflict review.
// Unlike the shareable counts-only readiness summary, this contains local
// document names and identifiers. NEVER send it to chat, telemetry or logs.
export const WORLD_CONFLICT_REVIEW_FORMAT="HKRPG_LOCAL_CONFLICT_REVIEW_V1";
const reasons=Object.freeze({
 "unproven-identity":"Не подтверждено происхождение документа",
 "duplicate-world-identity":"Повторяющийся документ библиотеки",
 "invalid-sync-baseline":"Повреждён исходный снимок синхронизации",
 "invalid-baseline":"Некорректный снимок изображения",
 "source-item-seed-mismatch":"Карточка источника расходится с реестром",
 "missing-source-description":"Нет описания в исходнике",
 "missing-approved-description":"Нет одобренного описания в исходнике",
 "approved-icon-seed-mismatch":"Одобренная иконка расходится с исходником",
 "duplicate-approved-target":"Несколько одобренных целей",
 "duplicate-identity":"Дублируется идентичность источника",
 "missing-managed-source-key":"Нет ключа происхождения",
 "unknown-managed-source-key":"Ключ происхождения отсутствует в источниках",
 "unanchored-managed-provenance":"Нет проверяемой привязки к источнику",
 "custom-description-preserved":"Авторское описание сохранено",
 "custom-rule-field-preserved":"Изменённое игровое поле сохранено",
 "custom-art-preserved":"Авторская иллюстрация сохранена",
 "image-edited-after-sync":"Иконка была изменена после синхронизации"
});
export function localConflictReasonLabel(reason){
 return Object.hasOwn(reasons,reason)?reasons[reason]:"Неизвестный тип расхождения — нужна ручная проверка";
}
const string=v=>typeof v==="string"?v:"";
const id=v=>string(v).slice(0,160);
function safeField(path){
 if(typeof path!=="string"||!/^(?:img|system\.[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,160})$/.test(path))
  return null;
 return path.split(".").some(part=>["__proto__","constructor","prototype",""].includes(part))
  ?null:path;
}
export function buildLocalConflictReview(report,world){
 const m=report?.migration;
 if(report?.dryRun!==true||report?.writeOperations!==0||
    report?.foundryE2EVerified!==false||report?.requiresWorldBackupBeforeApply!==true||
    !Array.isArray(m?.blockers)||!Array.isArray(m?.descriptions?.conflicts)||
    !Array.isArray(m?.icons?.conflicts)||!Array.isArray(world?.items)||
    !Array.isArray(world?.actors))
  throw Error("HKRPG: expected an unmodified world snapshot and read-only conflict report");
 const index=new Map(),key=(parent,document)=>JSON.stringify([parent??null,document??null]);
 for(const item of world.items){
  if(typeof item?._id==="string")index.set(key(null,item._id),{item,actor:null});
 }
 for(const actor of world.actors){
  for(const item of actor?.items??[]){
   if(typeof item?._id==="string")
    index.set(key(actor._id,item._id),{item,actor});
  }
 }
 const list=[
  ...m.blockers.map(issue=>({stage:"blocker",issue})),
  ...m.descriptions.conflicts.map(issue=>({stage:"description",issue})),
  ...m.icons.conflicts.map(issue=>({stage:"icon",issue}))
 ];
 const rows=list.map(({stage,issue})=>{
  const documentId=id(issue?.documentId),parentId=id(issue?.parentId);
  const found=index.get(key(parentId||null,documentId));
  return {
   stage,reason:localConflictReasonLabel(issue?.reason),
   documentId,parentId,contentId:id(issue?.id),
   documentName:string(found?.item?.name).slice(0,180),
   parentName:string(found?.actor?.name).slice(0,180),
   itemType:string(found?.item?.type).slice(0,40),
   field:safeField(issue?.path),
   sourceStage:stage==="blocker"&&["source","description","icon","provenance"].includes(issue?.stage)
    ?issue.stage:null
  };
 });
 const counts={blockers:m.blockers.length,descriptions:m.descriptions.conflicts.length,
  icons:m.icons.conflicts.length,totalRows:rows.length};
 const byReason={};
 for(const row of rows){
  const k=row.stage+" · "+row.reason;
  byReason[k]=(byReason[k]??0)+1;
 }
 return {
  format:WORLD_CONFLICT_REVIEW_FORMAT,localOnly:true,privacySafeToShare:false,
  dryRun:true,writeOperations:0,foundryE2EVerified:false,
  requiresWorldBackupBeforeApply:true,counts,byReason,rows
 };
}
