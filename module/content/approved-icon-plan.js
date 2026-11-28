/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
/* Conservative, image-only reconciliation for explicitly approved local art.
 * No filename guesses, external image URLs, name-only adoption or world-data resets. */
import {collectExplicitItems} from "./library-sync.js";
import {parseBaseline} from "./sync-plan.js";
const NS="hk-rpg";
const LEGACY_ICON="icons/svg/item-bag.svg";
// PARTIAL mechanics may still have a fully owner-approved icon. Art approval
// is independent of source-rule completeness; do not promote record state.
const ready=new Set(["PARTIAL","DATA_READY","VERIFIED","DONE"]);
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o??{},k);

export function approvedIconTargets(registry,seeds){
  const explicit=collectExplicitItems(seeds),assets=new Map((registry.assets??[]).map(a=>[a.id,a]));
  const targets=new Map(),errors=[];
  for(const r of registry.records??[]){
    if(!ready.has(r.state)||["npc","creature"].includes(r.type))continue;
    const icons=(r.assets??[]).map(id=>assets.get(id)).filter(a=>a?.kind==="icon"&&a.status==="VERIFIED"&&a.visualReviewStatus==="APPROVED");
    if(!icons.length)continue;
    const seed=explicit.get(r.legacyKey);
    if(icons.length!==1||!seed||seed.name!==r.name||seed.type!==r.type||
      seed.img!=="systems/hk-rpg/"+icons[0].path){
      errors.push({id:r.id,reason:"approved-icon-seed-mismatch"});continue;
    }
    if(targets.has(r.legacyKey)){errors.push({id:r.id,reason:"duplicate-approved-target"});continue;}
    targets.set(r.legacyKey,{id:r.id,name:r.name,type:r.type,img:seed.img,assetId:icons[0].id});
  }
  return {targets,errors};
}

export function planApprovedIconRepair(registry,seeds,world){
  const {targets,errors}=approvedIconTargets(registry,seeds);
  const operations=[],conflicts=[...errors];
  const root=world.items??[],actors=world.actors??[];
  const byKey=new Map(),byId=new Map();
  // World-library duplicates are ambiguous. Embedded inventory duplicates are fine.
  for(const raw of root){
    const flags=raw.flags?.[NS]??{},target=targets.get(flags.sourceKey);
    if(!target)continue;
    byKey.set(flags.sourceKey,(byKey.get(flags.sourceKey)??0)+1);
    byId.set(target.id,(byId.get(target.id)??0)+1);
  }
  const queue=[
    ...root.map(raw=>({raw,parentId:null})),
    ...actors.flatMap(actor=>(actor.items??[]).map(raw=>({raw,parentId:actor._id})))
  ];
  for(const {raw,parentId} of queue){
    const flags=raw.flags?.[NS]??{},target=targets.get(flags.sourceKey);
    if(!target)continue;
    if(!raw._id||raw.type!==target.type||raw.name!==target.name||
       (flags.contentId&&flags.contentId!==target.id)||
       (!flags.importedAt&&!(flags.sourceSynced&&flags.contentId===target.id))){
      conflicts.push({id:target.id,documentId:raw._id,parentId,reason:"unproven-identity"});continue;
    }
    if(parentId===null&&(byKey.get(flags.sourceKey)>1||byId.get(target.id)>1)){
      conflicts.push({id:target.id,documentId:raw._id,reason:"duplicate-identity"});continue;
    }
    if(raw.img===target.img)continue;
    // Explicitly preserve every world-selected image, including an empty field:
    // only the exact Foundry generic bag icon is safe to replace.
    if(raw.img!==LEGACY_ICON){
      conflicts.push({id:target.id,documentId:raw._id,parentId,reason:"custom-art-preserved"});continue;
    }
    let previous;
    try{previous=parseBaseline(flags.syncBaseline);}
    catch(e){conflicts.push({id:target.id,documentId:raw._id,parentId,reason:"invalid-baseline"});continue;}
    // An approved source baseline followed by a generic icon can be an
    // intentional user edit. Do not silently override it.
    if(own(previous,"img")&&previous.img!==LEGACY_ICON){
      conflicts.push({id:target.id,documentId:raw._id,parentId,reason:"image-edited-after-sync"});continue;
    }
    operations.push({
      id:target.id,documentId:raw._id,parentId,img:target.img,
      before:{img:raw.img,syncBaseline:flags.syncBaseline??null,sourceKey:flags.sourceKey,contentId:flags.contentId??null},
      patch:{img:target.img,"flags.hk-rpg.syncBaseline":JSON.stringify({...previous,img:target.img})}
    });
  }
  return {operations,conflicts,approved:targets.size,planned:operations.length};
}
