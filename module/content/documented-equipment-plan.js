/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
/* Safe upgrades of documented weapon, armor and shield records in old worlds.
 * Source values come from the already-reviewed core seeds. */
import {planLibrary,planEmbeddedLibrary} from "./library-sync.js";
import {readPath} from "./sync-plan.js";
const NS="hk-rpg";
const READY=new Set(["DATA_READY","VERIFIED","DONE"]);
const TYPES=new Set(["weapon","armor","shield"]);
const clone=value=>value===undefined?null:JSON.parse(JSON.stringify(value));
export function documentedEquipmentRecords(registry){
  return (registry.records??[]).filter(r=>TYPES.has(r.type)&&READY.has(r.state));
}
function provenance(op,byId){
  const r=byId.get(op.id),f=op.before?.flags?.[NS]??{};
  return r&&f.sourceKey===r.legacyKey&&(
    !!f.importedAt||(f.sourceSynced===true&&f.contentId===r.id)
  )&&op.before.name===r.name&&op.before.type===r.type;
}
export function planDocumentedEquipmentUpgrade(registry,seeds,baseline,world){
  const records=documentedEquipmentRecords(registry),scoped={...registry,records};
  const itemDocs=(world.items??[]).map(raw=>({documentName:"Item",raw}));
  const library=planLibrary(scoped,seeds,baseline,itemDocs);
  const embedded=planEmbeddedLibrary(scoped,seeds,baseline,world.actors??[]);
  const byId=new Map(records.map(r=>[r.id,r]));
  const operations=[],conflicts=[...library.conflicts,...embedded.conflicts];
  for(const op of [...library.operations,...embedded.operations]){
    if(!provenance(op,byId)){
      conflicts.push({id:op.id,documentId:op.documentId,
        parentId:op.parentId??null,reason:"unproven-import"});
      continue;
    }
    // Existing three-way planner excludes mutable state, preserves manual
    // changes and adds only source-backed values.
    operations.push(op);
  }
  return {operations,conflicts,missing:library.missing,eligible:records.length};
}
export function backupDocumentedPatch(op){
  const beforeFields={};
  for(const path of Object.keys(op.patch)){
    const value=readPath(op.before,path);
    beforeFields[path]={exists:value.exists,value:clone(value.value)};
  }
  return {
    id:op.id,documentId:op.documentId,parentId:op.parentId??null,
    documentName:op.documentName,previous:beforeFields
  };
}
