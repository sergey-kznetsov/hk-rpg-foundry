/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 pp. 47, 57-58, 67: one Mystic Secret is learned per Path rank.
// This tranche supports only three actually seeded standalone Bloom Secrets.
// Two-step Foundry writes are recoverable: a stamped embedded Spell is NEVER
// created twice when a later Path record update is interrupted.
import {isStandaloneTechnique} from "./technique-kind.js";

const BOOK=Object.freeze([
 {id:"spell-0001",name:"Целебная Пыльца",range:"self"},
 {id:"spell-0002",name:"Запутывание",range:"touch"},
 {id:"spell-0003",name:"Заряд",range:"close"}
]);
const nat=v=>Number.isSafeInteger(v)&&v>=0?v:null;
const trimmed=v=>String(v??"").trim();
const bookById=id=>BOOK.find(x=>x.id===id)||null;
const nameKey=name=>"spell:The Unofficial Hollow Knight RPG RUS v1.8 — core rules seed:"+name;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const embedded= (actor,item)=>Array.from(actor?.items??[]).some(i=>i===item);

export function isBookBloomPath(path){
 return path?.type==="path"&&path.name==="Цветение"&&
  path.system?.category==="mystic"&&Number.isSafeInteger(path.system.rank)&&
  path.system.rank>=1&&path.system.rank<=3&&
  trimmed(path.system.sourceLocator).includes("The Unofficial Hollow Knight RPG RUS v1.8, с. 41,");
}
export function isBookBloomSecret(item){
 const spec=bookById(item?.flags?.["hk-rpg"]?.contentId);
 const sys=item?.system??{},flags=item?.flags?.["hk-rpg"]??{};
 if(!spec||item.type!=="spell"||item.name!==spec.name||
  sys.mystery!=="Цветение"||sys.rank!==1||
  sys.cost?.soul!==2||sys.range!==spec.range||
  !isStandaloneTechnique(item)||
  !trimmed(sys.description)||!trimmed(sys.sourceLocator).startsWith("RUS v1.8, с. 57–58, 67, Тайна Цветения")||
  flags.sourceKey!==nameKey(spec.name)||
  !flags.importedAt&&!flags.sourceSynced)return false;
 return true;
}
export function bloomSecretState(path){
 const record=path?.flags?.["hk-rpg"]?.pathAdvancement??{};
 const rank=path?.system?.rank;
 const pending=nat(record.pendingMysticSecrets??0);
 const grants=record.secretAwards??[];
 const valid=isBookBloomPath(path)&&pending!==null&&pending<=rank&&
  Array.isArray(grants)&&grants.length<=rank&&grants.length+pending<=rank&&
  grants.every(x=>x&&typeof x==="object"&&bookById(x.contentId)?.name===x.name&&
   trimmed(x.itemId)&&Object.keys(x).every(k=>["contentId","name","itemId"].includes(k)))&&
  new Set(grants.map(x=>x.contentId)).size===grants.length&&
  new Set(grants.map(x=>x.itemId)).size===grants.length;
 return {valid:!!valid,rank:rank??null,pending:valid?pending:0,
  grants:valid?grants:[],reason:valid?null:"invalid-bloom-secret-record"};
}
const ownedStamp=(item,path)=>{
 const mark=item?.flags?.["hk-rpg"]?.mysticSecretAward;
 return mark?.pathId===path?.id&&bookById(mark?.contentId)?.name===item?.name&&
  isBookBloomSecret(item);
};
function orphanedGrants(actor,path,grants){
 return Array.from(actor?.items??[]).filter(item=>ownedStamp(item,path)&&
   !grants.some(a=>a.itemId===item.id)).map(item=>({
    itemId:item.id,contentId:item.flags["hk-rpg"].mysticSecretAward.contentId,
    name:item.name
   }));
}
export function previewBloomSecretAward(actor,path,sourceItems=[]){
 const base={allowed:false,reason:null,pathId:path?.id??null,pending:0,
  options:[],recoverable:[],snapshotId:null};
 if(actor?.system?.kind!=="character"||!embedded(actor,path))
  return {...base,reason:"not-an-embedded-character-path"};
 const state=bloomSecretState(path);
 if(!state.valid)return {...base,reason:state.reason};
 if(!state.pending)return {...base,reason:"no-pending-secret"};
 const orphans=orphanedGrants(actor,path,state.grants);
 if(orphans.length){
  // A prior createEmbeddedDocuments succeeded but path.update failed.
  // Never create another Spell until the old one is finalized.
  return {...base,reason:orphans.length===1?"incomplete-grant-recover-first":"multiple-incomplete-grants",
   pending:state.pending,recoverable:orphans};
 }
 const knownNames=new Set(Array.from(actor.items).filter(i=>i.type==="spell"&&isStandaloneTechnique(i)).map(i=>i.name));
 const known=new Set([...state.grants.map(x=>x.contentId),...Array.from(actor.items)
  .filter(i=>i.type==="spell"&&isStandaloneTechnique(i))
  .map(i=>i.flags?.["hk-rpg"]?.contentId)]);
 const options=Array.from(sourceItems??[]).filter(isBookBloomSecret)
  .filter(i=>!known.has(i.flags["hk-rpg"].contentId)&&!knownNames.has(i.name))
  .map(i=>({value:i.flags["hk-rpg"].contentId,name:i.name,sourceItemId:i.id??null}))
  .filter((x,i,arr)=>arr.findIndex(y=>y.value===x.value)===i);
 if(!options.length)return {...base,reason:"no-eligible-source-bloom-secrets",pending:state.pending};
 const snapshot={rank:state.rank,pending:state.pending,grants:state.grants,
  items:Array.from(actor.items).map(i=>({
   id:i.id,type:i.type,name:i.name,contentId:i.flags?.["hk-rpg"]?.contentId,
   award:i.flags?.["hk-rpg"]?.mysticSecretAward
  })),options};
 return {...base,allowed:true,reason:null,pending:state.pending,options,
  snapshotId:JSON.stringify(snapshot)};
}
export function planBloomSecretAward(actor,path,sourceItems,contentId){
 const preview=previewBloomSecretAward(actor,path,sourceItems);
 if(!preview.allowed)return {...preview,allowed:false,choice:contentId};
 const choice=preview.options.find(x=>x.value===contentId);
 if(!choice)return {...preview,allowed:false,reason:"not-a-listed-bloom-secret",choice:contentId};
 const item=Array.from(sourceItems).find(i=>isBookBloomSecret(i)&&
  i.flags["hk-rpg"].contentId===contentId);
 if(!item)return {...preview,allowed:false,reason:"source-secret-not-found"};
 // Return only a plan; no cloned world item is mutated.
 return {...preview,allowed:true,choice,sourceItem:item};
}
export function buildBloomSpellItem(sourceItem,path){
 if(!isBookBloomPath(path)||!isBookBloomSecret(sourceItem))return null;
 const obj=sourceItem.toObject?sourceItem.toObject(true):structuredClone(sourceItem);
 delete obj._id;delete obj.id;delete obj.folder;delete obj.sort;
 delete obj.ownership;delete obj._stats;
 obj.system={...obj.system,prepared:false};
 obj.flags={...obj.flags,"hk-rpg":{...(obj.flags?.["hk-rpg"]??{}),
  mysticSecretAward:{pathId:path.id,contentId:sourceItem.flags["hk-rpg"].contentId}}};
 return obj;
}
export function planBloomSecretCompletion(actor,path,item){
 const base={allowed:false,reason:null,update:null};
 if(actor?.system?.kind!=="character"||!embedded(actor,path)||!embedded(actor,item))
  return {...base,reason:"item-not-embedded-in-actor"};
 const state=bloomSecretState(path);
 if(!state.valid)return {...base,reason:state.reason};
 if(state.pending<1)return {...base,reason:"no-pending-secret"};
 if(!ownedStamp(item,path))return {...base,reason:"not-stamped-for-this-path"};
 if(state.grants.some(a=>a.itemId===item.id||a.contentId===item.flags["hk-rpg"].contentId))
  return {...base,reason:"secret-already-recorded"};
 const pending=orphanedGrants(actor,path,state.grants);
 if(pending.length!==1||pending[0].itemId!==item.id)
  return {...base,reason:"incomplete-grants-not-unique"};
 const grant={contentId:item.flags["hk-rpg"].mysticSecretAward.contentId,
  name:item.name,itemId:item.id};
 const old=path.flags?.["hk-rpg"]?.pathAdvancement??{};
 return {allowed:true,reason:null,grant,pending:state.pending,
  update:{"flags.hk-rpg.pathAdvancement":{...old,
   pendingMysticSecrets:state.pending-1,secretAwards:[...state.grants,grant]}}};
}
export function previewBloomSecretRecovery(actor,path){
 const p=previewBloomSecretAward(actor,path,[]);
 if(p.reason!=="incomplete-grant-recover-first"||p.recoverable.length!==1)return {...p,allowed:false};
 const item=Array.from(actor.items??[]).find(i=>i.id===p.recoverable[0].itemId);
 const plan=planBloomSecretCompletion(actor,path,item);
 return {...p,allowed:plan.allowed,recoveryItem:item??null,
  recoveryPlan:plan,reason:plan.reason};
}
