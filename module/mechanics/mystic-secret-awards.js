/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 pp. 47, 57–58, 61–70. One Secret learned for each Mystic Path rank.
// KEEP the original stamped Item + Path completion contract; all seven schools.
// Learning a high-complexity Secret is not permission to cast it.
import {isStandaloneTechnique,campTechniqueClaimed} from "./technique-kind.js";
import {isUnconfirmedNewPath} from "./milestone-progression.js";
import {MYSTIC_PATH_PAGES,MYSTIC_SECRET_SPECS} from "./mystic-secret-catalog.js";
const nat=v=>Number.isSafeInteger(v)&&v>=0?v:null;
const trimmed=v=>String(v??"").trim();
const nameNorm=v=>trimmed(v).toLocaleLowerCase("ru-RU").replaceAll("ё","е");
const bookById=id=>MYSTIC_SECRET_SPECS.find(x=>x.id===id)||null;
const nameKey=name=>"spell:The Unofficial Hollow Knight RPG RUS v1.8 — core rules seed:"+name;
const embedded=(actor,item)=>Array.from(actor?.items??[]).some(i=>i===item);
const recordOf=path=>path?.flags?.["hk-rpg"]?.pathAdvancement??{};
const contentId=item=>item?.flags?.["hk-rpg"]?.contentId;
const markOf=item=>item?.flags?.["hk-rpg"]?.mysticSecretAward;
const oldIds=new Set(["spell-0001","spell-0002","spell-0003"]);

export function isBookMysticPath(path){
 const page=Object.hasOwn(MYSTIC_PATH_PAGES,path?.name)?MYSTIC_PATH_PAGES[path.name]:null;
 return Boolean(page&&path?.type==="path"&&path.system?.category==="mystic"&&
  Number.isSafeInteger(path.system.rank)&&path.system.rank>=1&&path.system.rank<=3&&
  trimmed(path.system.sourceLocator).includes("The Unofficial Hollow Knight RPG RUS v1.8, с. "+page+","));
}
export function isBookMysticSecret(item,school=null){
 const spec=bookById(contentId(item)),sys=item?.system??{},flags=item?.flags?.["hk-rpg"]??{};
 if(!spec||school!==null&&school!==spec.school||item.type!=="spell"||item.name!==spec.name||
  sys.mystery!==spec.school||sys.rank!==spec.rank||sys.cost?.soul!==spec.complexity||sys.range!==spec.range||
  !isStandaloneTechnique(item)||!trimmed(sys.description)||flags.sourceKey!==nameKey(spec.name)||
  !trimmed(flags.importedAt)&&flags.sourceSynced!==true)return false;
 const locator=trimmed(sys.sourceLocator);
 // Preserve the published Bloom source keys and the extra Skald locator on Charge.
 return oldIds.has(spec.id)?locator.startsWith(spec.locator):
  locator===spec.locator&&sys.manualResolution===true&&sys.techniqueKind==="technique";
}
export function mysticSecretState(path){
 const record=recordOf(path),rank=path?.system?.rank,pending=nat(record.pendingMysticSecrets??0),grants=record.secretAwards??[];
 const valid=isBookMysticPath(path)&&pending!==null&&pending<=rank&&
  Array.isArray(grants)&&grants.length<=rank&&grants.length+pending<=rank&&
  grants.every(x=>x&&typeof x==="object"&&bookById(x.contentId)?.name===x.name&&
   bookById(x.contentId)?.school===path.name&&trimmed(x.itemId)&&
   Object.keys(x).every(k=>["contentId","name","itemId"].includes(k)))&&
  new Set(grants.map(x=>x.contentId)).size===grants.length&&new Set(grants.map(x=>x.itemId)).size===grants.length;
 return {valid:Boolean(valid),rank:rank??null,pending:valid?pending:0,grants:valid?grants:[],
  reason:valid?null:"invalid-mystic-secret-record"};
}
const stampedFor=(actor,path)=>Array.from(actor?.items??[]).filter(i=>markOf(i)?.pathId===path?.id);
const ownedStamp=(item,path)=>markOf(item)?.pathId===path?.id&&markOf(item)?.contentId===contentId(item)&&isBookMysticSecret(item,path?.name);
const invalidStamps=(actor,path)=>stampedFor(actor,path).some(i=>!ownedStamp(i,path));
function orphanedGrants(actor,path,grants){
 return stampedFor(actor,path).filter(i=>ownedStamp(i,path)&&!grants.some(a=>a.itemId===i.id))
  .map(item=>({itemId:item.id,contentId:contentId(item),name:item.name}));
}
export function previewMysticSecretAward(actor,path,sourceItems=[]){
 const base={allowed:false,reason:null,pathId:path?.id??null,pending:0,options:[],recoverable:[],snapshotId:null};
 if(actor?.system?.kind!=="character"||!embedded(actor,path))return {...base,reason:"not-an-embedded-character-path"};
 if(isUnconfirmedNewPath(actor,path))return {...base,reason:"finish-new-path-first"};
 const state=mysticSecretState(path);
 if(!state.valid)return {...base,reason:state.reason};
 if(!state.pending)return {...base,reason:"no-pending-secret"};
 if(invalidStamps(actor,path))return {...base,pending:state.pending,reason:"invalid-stamped-secret"};
 const orphans=orphanedGrants(actor,path,state.grants);
 if(orphans.length)return {...base,reason:orphans.length===1?"incomplete-grant-recover-first":"multiple-incomplete-grants",pending:state.pending,recoverable:orphans};
 const known=Array.from(actor.items).filter(i=>i.type==="spell"&&isStandaloneTechnique(i));
 const knownIds=new Set([...state.grants.map(x=>x.contentId),...known.map(contentId)]);
 const knownNames=new Set([...state.grants.map(x=>nameNorm(x.name)),...known.map(i=>nameNorm(i.name))]);
 const options=Array.from(sourceItems??[]).filter(i=>isBookMysticSecret(i,path.name))
  .filter(i=>!knownIds.has(contentId(i))&&!knownNames.has(nameNorm(i.name))&&!campTechniqueClaimed(actor,i))
  .map(i=>{const s=bookById(contentId(i));return {value:s.id,name:s.name,sourceItemId:i.id??null,complexity:s.complexity,minimumRank:s.rank,castingRankSufficient:state.rank>=s.rank};})
  .filter((x,i,arr)=>arr.findIndex(y=>y.value===x.value)===i);
 if(!options.length)return {...base,reason:"no-eligible-source-mystic-secrets",pending:state.pending};
 const snapshot={rank:state.rank,school:path.name,pending:state.pending,grants:state.grants,
  items:Array.from(actor.items).map(i=>({id:i.id,type:i.type,name:i.name,contentId:contentId(i),award:markOf(i)})),options};
 return {...base,allowed:true,pending:state.pending,options,snapshotId:JSON.stringify(snapshot)};
}
export function planMysticSecretAward(actor,path,sourceItems,choiceId){
 const preview=previewMysticSecretAward(actor,path,sourceItems);
 if(!preview.allowed)return {...preview,choice:choiceId};
 const choice=preview.options.find(x=>x.value===choiceId);
 if(!choice)return {...preview,allowed:false,reason:"not-a-listed-mystic-secret",choice:choiceId};
 const sourceItem=Array.from(sourceItems).find(i=>isBookMysticSecret(i,path.name)&&contentId(i)===choiceId);
 if(!sourceItem)return {...preview,allowed:false,reason:"source-secret-not-found"};
 return {...preview,choice,sourceItem};
}
export function buildMysticSpellItem(sourceItem,path){
 if(!isBookMysticPath(path)||!isBookMysticSecret(sourceItem,path.name))return null;
 const obj=sourceItem.toObject?sourceItem.toObject(true):structuredClone(sourceItem);
 delete obj._id;delete obj.id;delete obj.folder;delete obj.sort;delete obj.ownership;delete obj._stats;
 obj.system={...obj.system,prepared:false};
 obj.flags={...obj.flags,"hk-rpg":{...(obj.flags?.["hk-rpg"]??{}),
  mysticSecretAward:{pathId:path.id,contentId:contentId(sourceItem)}}};
 return obj;
}
export function planMysticSecretCompletion(actor,path,item){
 const base={allowed:false,reason:null,update:null};
 if(actor?.system?.kind!=="character"||!embedded(actor,path)||!embedded(actor,item))return {...base,reason:"item-not-embedded-in-actor"};
 if(isUnconfirmedNewPath(actor,path))return {...base,reason:"finish-new-path-first"};
 const state=mysticSecretState(path);
 if(!state.valid)return {...base,reason:state.reason};
 if(state.pending<1)return {...base,reason:"no-pending-secret"};
 if(campTechniqueClaimed(actor,item))return {...base,reason:"camp-technique-already-claimed"};
 if(!ownedStamp(item,path)||invalidStamps(actor,path))return {...base,reason:"invalid-stamped-secret"};
 if(state.grants.some(a=>a.itemId===item.id||a.contentId===contentId(item)))return {...base,reason:"secret-already-recorded"};
 const pending=orphanedGrants(actor,path,state.grants);
 if(pending.length!==1||pending[0].itemId!==item.id||!trimmed(item.id))return {...base,reason:"incomplete-grants-not-unique"};
 const grant={contentId:contentId(item),name:item.name,itemId:item.id};
 return {allowed:true,reason:null,grant,pending:state.pending,update:{"flags.hk-rpg.pathAdvancement":{
  ...recordOf(path),pendingMysticSecrets:state.pending-1,secretAwards:[...state.grants,grant]}}};
}
export function previewMysticSecretRecovery(actor,path){
 const p=previewMysticSecretAward(actor,path,[]);
 if(p.reason!=="incomplete-grant-recover-first"||p.recoverable.length!==1)return {...p,allowed:false};
 const item=Array.from(actor.items??[]).find(i=>i.id===p.recoverable[0].itemId);
 const recoveryPlan=planMysticSecretCompletion(actor,path,item);
 return {...p,allowed:recoveryPlan.allowed,recoveryItem:item??null,recoveryPlan,reason:recoveryPlan.reason};
}
// Compatibility for published callers. They remain Bloom-scoped but use the
// complete school, including the five newly documented Secrets.
export const isBookBloomPath=path=>path?.name==="Цветение"&&isBookMysticPath(path);
export const isBookBloomSecret=item=>isBookMysticSecret(item,"Цветение");
export const bloomSecretState=path=>isBookBloomPath(path)?mysticSecretState(path):{valid:false,rank:path?.system?.rank??null,pending:0,grants:[],reason:"invalid-bloom-secret-record"};
const bloomOnly=(path,call)=>isBookBloomPath(path)?call():{allowed:false,reason:"invalid-bloom-secret-record",options:[],recoverable:[]};
export function previewBloomSecretAward(actor,path,sources=[]){
 const p=bloomOnly(path,()=>previewMysticSecretAward(actor,path,sources));
 return p.reason==="no-eligible-source-mystic-secrets"?{...p,reason:"no-eligible-source-bloom-secrets"}:p;
}
export const planBloomSecretAward=(actor,path,sources,id)=>bloomOnly(path,()=>planMysticSecretAward(actor,path,sources,id));
export const buildBloomSpellItem=(source,path)=>isBookBloomPath(path)?buildMysticSpellItem(source,path):null;
export const planBloomSecretCompletion=(actor,path,item)=>bloomOnly(path,()=>planMysticSecretCompletion(actor,path,item));
export const previewBloomSecretRecovery=(actor,path)=>bloomOnly(path,()=>previewMysticSecretRecovery(actor,path));
