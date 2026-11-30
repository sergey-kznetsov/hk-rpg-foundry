/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
/* RUS v1.8 p.98. Focus mechanics: quality price and conservative attunement.
 * No assumed spell/Art power, item or Geo spending without Foundry confirmation. */
import { isStandaloneTechnique } from "./technique-kind.js";
const qualityOk=q=>Number.isSafeInteger(q)&&q>=1&&q<=3;
export function focusUpgradeQuote(current,next){
  if(!qualityOk(current))return {ok:false,reason:"invalid-focus-quality"};
  if(!qualityOk(next)||next!==current+1)
    return {ok:false,reason:current===3?"max-focus-quality":"sequential-focus-quality-required"};
  return {ok:true,from:current,to:next,geo:150*next};
}
export function previewFocusAttunement(actor,item,{duringRest=false}={}){
  if(item?.type!=="focus"||!actor||item.parent!==actor)
    return {ok:false,reason:"invalid-owned-focus"};
  if(!qualityOk(item.system?.quality))return {ok:false,reason:"invalid-focus-quality"};
  if(item.system.attuned===true)return {ok:true,attune:false};
  if(!duringRest)return {ok:false,reason:"rest-required"};
  const name=String(item.system?.storedTechnique??"").trim();
  if(!name)return {ok:false,reason:"known-technique-required"};
  // RUS v1.8 p.98 requires a technique the bug actually knows.
  // Never rely solely on text entered into the focus sheet. No requirement
  // that the technique is already prepared in regular slots is invented.
  const matches=Array.from(actor.items??[]).filter(i=>
    isStandaloneTechnique(i)&&String(i.name??"").trim()===name);
  if(!matches.length)return {ok:false,reason:"technique-not-known"};
  if(matches.length>1)return {ok:false,reason:"ambiguous-technique-name"};
  if(Array.from(actor.items??[]).some(i=>i.type==="focus"&&i.id!==item.id&&i.system?.attuned))
    return {ok:false,reason:"already-attuned-to-another-focus"};
  return {ok:true,attune:true,technique:name,techniqueId:matches[0].id};
}

/* Hook-level safety for standard Foundry Item.update calls. The client
 * cannot make this a server-side ACL or a cross-document transaction. */
function field(changes,path) {
  if(Object.hasOwn(changes??{},path))return {exists:true,value:changes[path]};
  let x=changes;
  for(const key of path.split(".")){
    if(!x||!Object.hasOwn(x,key))return {exists:false};
    x=x[key];
  }
  return {exists:true,value:x};
}
function activeGM(user){
  const current=globalThis.game?.users?.activeGM;
  return Boolean(user?.isGM&&(!current||current.id===user.id));
}
export function validateFocusDocumentWrite(item,changes,options={},user){
  if(item?.type!=="focus")return {ok:true};
  const q=field(changes,"system.quality"),attuned=field(changes,"system.attuned");
  if(q.exists&&Number(q.value)!==item.system?.quality){
    if(!activeGM(user))return {ok:false,reason:"gm-required-for-focus-quality"};
    if(!qualityOk(Number(q.value)))return {ok:false,reason:"focus-quality-outside-1-to-3"};
  }
  if(attuned.exists&&attuned.value!==item.system?.attuned){
    if(options.hkRpgFocusAttune!==true)return {ok:false,reason:"attune-only-during-rest"};
    if(!item.parent?.isOwner)return {ok:false,reason:"not-owned"};
    if(attuned.value!==false){
      const pre=previewFocusAttunement(item.parent,item,{duringRest:true});
      if(!pre.ok)return pre;
    }
  }
  return {ok:true};
}
