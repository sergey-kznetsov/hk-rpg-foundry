/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// MP-06 first playable slice: original RUS v1.8 pp. 10–11, 28;
// starting equipment supplement p. 1 (MEDIUM starter).
// Pure, source-only preview. The UI decides when to create an Actor.
import {inspectTraitSelections} from "./trait-selection.js";
import {carriedItemWeight} from "./equipment.js";

const int=n=>Number.isSafeInteger(n)&&n>=0;
const str=v=>String(v??"").trim();
const permitted=new Set(["trait","path","weapon","focus","armor","shield","charm"]);
const unique=a=>new Set(a).size===a.length;
export function isWizardSimpleTrait(item){
 if(item?.type!=="trait"||!item.system?.traitSpec?.sourceId)return false;
 const s=item.system.traitSpec;
 return !s.requiresParent&&!s.selfSubtrait&&!s.optionalParentRule&&
  !(s.optionalParentIds?.length)&&!s.choiceLabel&&!s.socialChoice&&
  !(s.variants?.length)&&s.costMode==="fixed"&&
  typeof item.system.hunger==="number"&&Number.isFinite(item.system.hunger)&&
  !item.system.isSubtrait&&!(s.parentRule)&&!s.repeatMode;
}
export function starterWizardCatalog(items=[]){
 return Array.from(items).filter(i=>{
  const f=i.flags?.["hk-rpg"]??{};
  if(!permitted.has(i.type)||!str(i.name)||!str(i.system?.description))return false;
  if(!str(f.sourceKey)||!str(f.contentId)||!f.importedAt&&!f.sourceSynced)return false;
  return i.type!=="trait"||isWizardSimpleTrait(i);
 });
}
export function wizardDraftPreview(draft={},templates={},catalog=[]){
 const errors=[],notes=[],t=templates[draft.size];
 const all=Array.from(catalog),byId=new Map(all.map(i=>[i.id,i]));
 const traitIds=Array.isArray(draft.traits)?draft.traits:[];
 const charmIds=Array.isArray(draft.charms)?draft.charms:[];
 const keys=[...traitIds,...charmIds,draft.path,draft.primary,draft.secondary].filter(Boolean);
 if(!unique(keys))errors.push("Одна и та же карточка выбрана несколько раз.");
 for(const id of keys)if(!byId.has(id))errors.push("Один из предметов отсутствует в подтверждённом каталоге.");
 if(!str(draft.name))errors.push("Введите имя жука.");
 if(!t)errors.push("Выберите размер из книги правил.");
 const category=(id,types)=>!id||types.includes(byId.get(id)?.type);
 if(!category(draft.path,["path"]))errors.push("Неверный Путь.");
 if(!category(draft.primary,["weapon","focus"]))errors.push("Первый предмет должен быть оружием или фокусировкой.");
 if(!category(draft.secondary,["armor","shield"]))errors.push("Второй предмет должен быть бронёй или щитом.");
 for(const id of traitIds)if(byId.get(id)?.type!=="trait"||!isWizardSimpleTrait(byId.get(id)))errors.push("Черта требует расширенных выборов Мастера.");
 for(const id of charmIds)if(byId.get(id)?.type!=="charm")errors.push("Выбран не амулет.");
 const traits=traitIds.map(id=>byId.get(id)).filter(Boolean);
 const actor={system:{kind:"character",stats:t?Object.fromEntries(Object.entries(t.stats).map(([k,v])=>[k,{value:v,half:0}])):{},meta:{size:t?.size??null}},items:traits};
 const selection=inspectTraitSelections(actor);
 const hunger=(t?.meta?.hungerStart??0)+selection.rows.reduce((v,r)=>v+(r.hunger??0),0);
 const maxHunger=t?.meta?.hungerMax??null;
 if(traits.length>7)errors.push("Не более семи основных черт (RUS v1.8, с. 11).");
 if(!selection.hungerComplete)errors.push("Голод черт не определён по первоисточнику.");
 if(selection.warnings.length)errors.push(...selection.warnings.map(w=>w.name+": "+w.detail));
 if(maxHunger!==null&&hunger>maxHunger)errors.push("Голод превышает предел выбранного размера.");
 if(!draft.path)errors.push("В начале персонаж выбирает один Путь с Рангом 1 (с. 28).");
 if(!draft.primary)errors.push("Выберите оружие или фокусировку из стартового комплекта.");
 if(!draft.secondary)errors.push("Выберите броню или щит из стартового комплекта.");
 const rarities=charmIds.map(id=>str(byId.get(id)?.system?.rarity).toLowerCase());
 const normal=rarities.filter(x=>["common","обычный"].includes(x)).length;
 const uncommon=rarities.filter(x=>["uncommon","необычный"].includes(x)).length;
 if(!(normal===2&&charmIds.length===2||uncommon===1&&charmIds.length===1))
  errors.push("Средний старт: один Необычный амулет либо два Обычных (дополнение, с. 1).");
 const marks=3+(draft.path?1:0);
 const marksUsed=charmIds.reduce((n,id)=>n+(Number(byId.get(id)?.system?.marks)||0),0);
 if(marksUsed>marks)errors.push("Надетые амулеты используют больше доступных Меток.");
 const size=t?.size??"medium";
 const weight=[draft.primary,draft.secondary].filter(Boolean).reduce((sum,id)=>sum+carriedItemWeight(byId.get(id),size),0);
 const carry=Math.floor(t?.stats?.pow??0);
 if(weight>carry*2)errors.push("Стартовые предметы превышают удвоенную Нагрузку.");
 if(weight>carry)notes.push("Нагрузка превышена: некоторые действия потребуют больше Выносливости.");
 notes.push("Черты с обязательным выбором, подчёрты и техники пока оформляются Мастером после создания.");
 notes.push("Средний стартовый комплект — пример из дополнения: 200 Гео; не обязательный для всех кампаний.");
 return {valid:errors.length===0,errors:[...new Set(errors)],notes,
  name:str(draft.name),size:draft.size??null,traitCount:selection.mainCount,
  hunger,maxHunger,marks,marksUsed,carriedWeight:weight,carry,
  preparedTechniqueSlots:Math.floor(t?.stats?.insight??0),
  pathRank:draft.path?1:0,starterGeo:200};
}
export function wizardActorData(draft,templates,catalog){
 const preview=wizardDraftPreview(draft,templates,catalog);
 if(!preview.valid)throw Error("HKRPG wizard: draft is not valid");
 const t=templates[draft.size],byId=new Map(Array.from(catalog).map(i=>[i.id,i]));
 const selected=[...draft.traits,draft.path,draft.primary,draft.secondary,...draft.charms];
 const items=selected.map(id=>{
  const src=byId.get(id),copy=src.toObject?src.toObject(true):structuredClone(src);
  delete copy._id;delete copy.id;delete copy.folder;delete copy.sort;delete copy.ownership;
  copy.system={...copy.system};
  if(src.type==="path")copy.system.rank=1;
  if(["weapon","shield","armor","charm"].includes(src.type))copy.system.equipped=true;
  if(src.type==="focus")copy.system.attuned=false; // Attunement requires rest and a known technique.
  return copy;
 });
 return {
  name:preview.name,type:"bug",
  system:{
   kind:"character",
   builder:{sizeTemplate:t.key},
   meta:{size:t.size,speed:t.meta.speed,hunger:t.meta.hungerStart,
    fright:t.meta.fright,appeal:t.meta.appeal,marks:{value:3,max:3}},
   stats:Object.fromEntries(Object.entries(t.stats).map(([k,v])=>[k,{value:v,half:0}])),
   pools:{heart:{value:t.pools.heart,max:t.pools.heart},soul:{value:t.pools.soul,max:t.pools.soul},
    stam:{value:t.pools.stam,max:t.pools.stam},
    satiety:{value:Math.max(10,t.meta.hungerStart),max:Math.max(10,t.meta.hungerStart)}},
   currency:{geo:200},
   profile:{appearance:str(draft.appearance),history:str(draft.history)}
  },items
 };
}
