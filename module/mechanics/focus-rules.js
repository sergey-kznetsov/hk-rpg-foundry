/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
/* RUS v1.8 p.98. Focus mechanics: quality price and conservative attunement.
 * No assumed spell/Art power, item or Geo spending without Foundry confirmation. */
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
  if(!String(item.system?.storedTechnique??"").trim())
    return {ok:false,reason:"known-technique-required"};
  if(Array.from(actor.items??[]).some(i=>i.type==="focus"&&i.id!==item.id&&i.system?.attuned))
    return {ok:false,reason:"already-attuned-to-another-focus"};
  return {ok:true,attune:true,technique:item.system.storedTechnique.trim()};
}
