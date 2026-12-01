/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// MP-03: conservative field-level reverse merge. No document creation or deletion.
// Schema 1 lacks the expected post-sync values and cannot be safely reversed.
import {readPath,equal,protectedPath} from "./sync-plan.js";
const record=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const safePath=p=>typeof p==="string"&&p.length<=500&&p.split(".").every(k=>
  /^[A-Za-z0-9_-]+$/.test(k)&&!["__proto__","prototype","constructor"].includes(k));
const flags=new Set(["flags.hk-rpg.contentId","flags.hk-rpg.syncBaseline"]);
// Parent object replacement cannot bypass protected leaf fields.
const protectedAncestors=p=>/^(system\.(pools(\.[^.]+)?|meta(\.marks)?|profile|defense(\.durability)?))$/.test(p);
const eligible=p=>safePath(p)&&!protectedPath(p)&&!protectedAncestors(p)&&
  (flags.has(p)||p==="img"||p==="prototypeToken.texture.src"||p.startsWith("system."));
const validState=s=>record(s)&&typeof s.exists==="boolean"&&Object.hasOwn(s,"value")&&
  (s.exists||s.value===null);
const sameState=(a,b)=>a.exists===b.exists&&(!a.exists||equal(a.value,b.value));
const clone=x=>JSON.parse(JSON.stringify(x));
export function restorePatchConfirmed(raw,checks){
  return checks.every(({path,state})=>sameState(readPath(raw,path),state));
}
export function planWorldSyncRestore(backup,documents,{world,systemVersion}={}){
  const report={operations:[],conflicts:[],unchanged:0,blocked:null};
  if(backup?.schema!==2){report.blocked="legacy-or-invalid-backup";return report;}
  if(!world||!systemVersion||backup.world!==world||backup.systemVersion!==systemVersion){
    report.blocked="world-or-version-mismatch";return report;
  }
  if(!Array.isArray(backup.documents)||!backup.documents.length||!Array.isArray(documents)){
    report.blocked="invalid-backup-documents";return report;
  }
  // Reject duplicates and malformed/protected paths BEFORE any write.
  const key=d=>JSON.stringify([d.documentName,d.parentId??null,d.documentId]);
  const seen=new Set();
  for(const entry of backup.documents){
    if(!entry||!["Actor","Item"].includes(entry.documentName)||
       typeof entry.documentId!=="string"||!entry.documentId||
       (entry.parentId!=null&&(entry.documentName!=="Item"||typeof entry.parentId!=="string"))||
       !record(entry.previous)||!record(entry.expected)){
      report.blocked="invalid-backup-entry";return report;
    }
    const paths=Object.keys(entry.previous);
    if(!paths.length||paths.length!==Object.keys(entry.expected).length||
      paths.some(p=>!eligible(p)||!validState(entry.previous[p])||
        !Object.hasOwn(entry.expected,p)||!validState(entry.expected[p])||!entry.expected[p].exists||
        (entry.parentId!=null&&p==="system.rank"))||
      paths.some(p=>paths.some(q=>q!==p&&q.startsWith(p+".")))||
      seen.has(key(entry))){
      report.blocked="unsafe-backup-path-or-duplicate";return report;
    }
    seen.add(key(entry));
  }
  for(const entry of backup.documents){
    const conflict=(reason,paths=[])=>report.conflicts.push({contentId:entry.contentId,documentId:entry.documentId,parentId:entry.parentId??null,reason,paths});
    const matches=documents.filter(d=>key(d)===key(entry));
    if(matches.length!==1){conflict("missing-or-ambiguous-document");continue;}
    const raw=matches[0].raw;
    if(!raw||raw._id!==entry.documentId||raw.type!==entry.documentType||
       (raw.flags?.["hk-rpg"]?.sourceKey??null)!==entry.sourceKey){
      conflict("document-identity-mismatch");continue;
    }
    const actualId=readPath(raw,"flags.hk-rpg.contentId");
    const previousId=entry.previous["flags.hk-rpg.contentId"];
    const expectedId=entry.expected["flags.hk-rpg.contentId"];
    if(!entry.contentId||!(actualId.value===entry.contentId||
      (entry.sourceKey&&previousId&&expectedId&&sameState(actualId,previousId)&&expectedId.value===entry.contentId))){
      conflict("content-identity-mismatch");continue;
    }
    const patch={},checks=[],changed=[];
    for(const [path,state] of Object.entries(entry.previous)){
      const actual=readPath(raw,path),expected=entry.expected[path];
      if(sameState(actual,state))continue;
      if(!sameState(actual,expected)){changed.push(path);continue;}
      // Foundry deletion syntax; schema fields which reappear as defaults will
      // fail the post-write check. No guessed defaults or whole-object updates.
      if(state.exists)patch[path]=clone(state.value);
      else {
        const parts=path.split("."),last=parts.pop();
        patch[parts.length?parts.join(".")+".-="+last:"-="+last]=null;
      }
      checks.push({path,state:clone(state)});
    }
    // A changed managed field prevents the entire document rollback, including
    // its baseline/identity flags. Unrelated user edits are preserved.
    if(changed.length){conflict("managed-fields-changed",changed);continue;}
    if(!checks.length){report.unchanged++;continue;}
    report.operations.push({contentId:entry.contentId,documentId:entry.documentId,parentId:entry.parentId??null,
      documentName:entry.documentName,before:clone(raw),patch,checks});
  }
  return report;
}
