/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// MP-06 first playable slice: original RUS v1.8 pp. 10–11, 28;
// starting equipment supplement p. 1 (MEDIUM starter).
// Pure, source-only preview. The UI decides when to create an Actor.
import {inspectTraitSelections} from "./trait-selection.js";
import {carriedItemWeight} from "./equipment.js";
import {wizardStartPolicy,allowedStarterItem} from "./wizard-start-policy.js";
import {wizardEligibleTrait,wizardTraitRows,wizardTraitChoiceErrors,wizardPathSummary} from "./character-wizard-trait-choices.js";
import {startingProficiency} from "./proficiencies.js";
import {isStandaloneTechnique} from "./technique-kind.js";
import {calculateEffectiveSystem} from "./effects.js";
import {reviewStarterLoadout} from "./starter-loadout-review.js";

const int=n=>Number.isSafeInteger(n)&&n>=0;
const str=v=>String(v??"").trim();
const permitted=new Set(["trait","path","weapon","focus","armor","shield","charm","art","spell"]);
export function starterTechniqueChoices(items,path){
 return Array.from(items??[]).filter(i=>isStandaloneTechnique(i)&&i.system?.rank===1&&str(i.system?.sourceLocator)&&
  (path?.system?.category==="martial"?i.type==="art":path?.system?.category==="mystic"&&i.type==="spell"&&i.system?.mystery===path.name));
}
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
  return i.type!=="trait"||wizardEligibleTrait(i);
 });
}
export function wizardDraftPreview(draft={},templates={},catalog=[]){
 const errors=[],notes=[],t=templates[draft.size];
 const proficiency=startingProficiency(draft);
 if(proficiency.error)errors.push(proficiency.error);
 const startMode=draft.startMode??"book-medium",policy=wizardStartPolicy(startMode);
 if(!policy)errors.push("Режим стартового комплекта не подтверждён Мастером.");
 const traitLimit=startMode==="campaign"?
  (Number.isSafeInteger(draft.traitLimit)?draft.traitLimit:5):7;
 if(traitLimit<1||traitLimit>7)errors.push("Лимит стартовых черт должен быть от 1 до 7.");
 const all=Array.from(catalog),byId=new Map(all.map(i=>[i.id,i]));
 const traitIds=Array.isArray(draft.traits)?draft.traits:[];
 const charmIds=Array.isArray(draft.charms)?draft.charms:[];
 const keys=[...traitIds,...charmIds,draft.path,draft.primary,draft.secondary,draft.startingTechnique].filter(Boolean);
 if(!unique(keys))errors.push("Одна и та же карточка выбрана несколько раз.");
 for(const id of keys)if(!byId.has(id))errors.push("Один из предметов отсутствует в подтверждённом каталоге.");
 if(!str(draft.name))errors.push("Введите имя жука.");
 if(!t)errors.push("Выберите размер из книги правил.");
 const category=(id,types)=>!id||types.includes(byId.get(id)?.type);
 if(!category(draft.path,["path"]))errors.push("Неверный Путь.");
 if(!category(draft.primary,["weapon","focus"]))errors.push("Первый предмет должен быть оружием или фокусировкой.");
 if(!category(draft.secondary,["armor","shield"]))errors.push("Второй предмет должен быть бронёй или щитом.");
 for(const id of traitIds)if(byId.get(id)?.type!=="trait"||!wizardEligibleTrait(byId.get(id)))errors.push("Черта не может быть выбрана без неподтверждённых сведений источника.");
 errors.push(...wizardTraitChoiceErrors(draft,all));
 for(const id of charmIds)if(byId.get(id)?.type!=="charm")errors.push("Выбран не амулет.");
 const traits=wizardTraitRows(draft,all);
 const actor={system:{kind:"character",stats:t?Object.fromEntries(Object.entries(t.stats).map(([k,v])=>[k,{value:v,half:0}])):{},meta:{size:t?.size??null}},items:traits};
 const selection=inspectTraitSelections(actor);
 const hunger=(t?.meta?.hungerStart??0)+selection.rows.reduce((v,r)=>v+(r.hunger??0),0);
 const maxHunger=t?.meta?.hungerMax??null;
 if(selection.mainCount>traitLimit)errors.push(
   traitLimit===7?"Не более семи основных черт (RUS v1.8, с. 11).":
   "Старт Фарлума: не более "+traitLimit+" основных черт (ограничение кампании; книга допускает до 7).");
 if(!selection.hungerComplete)errors.push("Голод черт не определён по первоисточнику.");
 if(selection.warnings.length)errors.push(...selection.warnings.map(w=>w.name+": "+w.detail));
 if(maxHunger!==null&&hunger>maxHunger)errors.push("Голод превышает предел выбранного размера.");
 if(!draft.path)errors.push("В начале персонаж выбирает один Путь с Рангом 1 (с. 28).");
 if(!draft.primary)errors.push("Выберите оружие или фокусировку из стартового комплекта.");
 if(draft.primary&&policy&&!allowedStarterItem(byId.get(draft.primary),"primary",policy))
  errors.push("Начальное оружие не соответствует выбранному Мастером ограничению цены.");
 if(policy?.secondaryRequired&&!draft.secondary)
  errors.push("Выберите броню или щит из стартового комплекта.");
 if(policy&&!policy.secondaryRequired&&!draft.secondary&&draft.skipSecondary!==true)
  errors.push("Подтвердите старт без брони и щита. Это выбор кампании, а не запрет брони по правилам.");
 if(draft.secondary&&draft.skipSecondary===true)
  errors.push("Нельзя одновременно выбрать защитный предмет и старт без брони/щита.");
 const rarities=charmIds.map(id=>str(byId.get(id)?.system?.rarity).toLowerCase());
 const normal=rarities.filter(x=>["common","обычный"].includes(x)).length;
 const uncommon=rarities.filter(x=>["uncommon","необычный"].includes(x)).length;
 if(policy?.starterCharms==="medium"&&
    !(normal===2&&charmIds.length===2||uncommon===1&&charmIds.length===1))
  errors.push("Средний старт: один Необычный амулет либо два Обычных (дополнение, с. 1).");
 if(policy?.starterCharms==="none"&&charmIds.length)
  errors.push("На простом старте Фарлума амулеты приобретаются в игре (правило кампании).");
 const pathSummary=wizardPathSummary(byId.get(draft.path));
 const technique=draft.startingTechnique?starterTechniqueChoices(all,byId.get(draft.path)).find(i=>i.id===draft.startingTechnique):null;
 if(draft.startingTechnique&&!technique)errors.push("Стартовая техника не соответствует Пути или подтверждённому каталогу.");
 if(draft.path&&!pathSummary)errors.push("Путь не имеет подтверждённой категории (воинский/мистический).");
 const marks=3+(pathSummary?pathSummary.marksIncrease:0);
 const marksUsed=charmIds.reduce((n,id)=>n+(Number(byId.get(id)?.system?.marks)||0),0);
 if(marksUsed>marks)errors.push("Надетые амулеты используют больше доступных Меток.");
 const size=t?.size??"medium";
 const weight=[draft.primary,draft.secondary].filter(Boolean).reduce((sum,id)=>sum+carriedItemWeight(byId.get(id),size),0);
 // Mirror the actor's effective stats at creation, not the unmodified size template.
 const primary=byId.get(draft.primary),secondary=byId.get(draft.secondary),path=byId.get(draft.path);
 const charms=charmIds.map(id=>byId.get(id)).filter(i=>i?.type==="charm");
 const previewItems=[...traits,...[primary,secondary,...charms].filter(i=>i&&["weapon","shield","armor","focus","charm"].includes(i.type)).map(i=>({...i,system:{...i.system,equipped:i.type!=="focus",attuned:false}})),...(path?.type==="path"?[{...path,system:{...path.system,rank:1}}]:[])];
 const effective=t?calculateEffectiveSystem({system:{...actor.system,
  meta:{size:t.size,speed:t.meta.speed,hunger:t.meta.hungerStart,fright:t.meta.fright,appeal:t.meta.appeal,marks:{value:3,max:3}},
  pools:{...Object.fromEntries(Object.entries(t.pools??{}).map(([k,v])=>[k,{value:v,max:v}])),satiety:{value:Math.max(10,hunger),max:Math.max(10,hunger)}}},items:previewItems}):null;
 const carry=effective?Math.max(0,Math.floor(effective.stats.pow.value)+effective.attributeTraits.carryBonus):0;
 const review=reviewStarterLoadout({primary,secondary,path,traits,charms,technique,policy,effective,carry,weight});
 if(weight>carry*2)errors.push("Стартовые предметы превышают удвоенную Нагрузку.");
 if(weight>carry)notes.push("Нагрузка превышена: некоторые действия потребуют больше Выносливости.");
 notes.push("Подчерты с неизвестным Голодом или неявным родителем пока выбираются только с Мастером. Техники и рецепты — следующие этапы.");
 notes.push(startMode==="campaign"
  ?"Простой старт Фарлума — правило кампании: оружие до 100 Гео, без бесплатных амулетов, броня или щит по желанию; 100 Гео. Не путать с комплектацией из дополнения."
  :"Средний стартовый комплект — пример из дополнения: 200 Гео; не обязательный для всех кампаний.");
 return {valid:errors.length===0,errors:[...new Set(errors)],notes,
  name:str(draft.name),size:draft.size??null,traitCount:selection.mainCount,
  traitLimit,subtraitCount:selection.subCount,pathSummary,startingProficiency:proficiency.value,
  hunger,maxHunger,marks,marksUsed,carriedWeight:weight,carry,review,
  startingTechnique:technique?.name??null,
  preparedTechniqueSlots:Math.floor(effective?.stats?.insight?.value??0),
  pathRank:draft.path?1:0,starterGeo:policy?.starterGeo??0,
  startMode,starterLabel:policy?.label??"Неизвестный режим",
  starterWeaponMaxPrice:policy?.weaponPriceMax??null,starterCharms:policy?.starterCharms??null,
  secondaryRequired:policy?.secondaryRequired??true};
}
export function wizardActorData(draft,templates,catalog,{makeId=null}={}){
 const preview=wizardDraftPreview(draft,templates,catalog);
 if(!preview.valid)throw Error("HKRPG wizard: draft is not valid");
 const t=templates[draft.size],byId=new Map(Array.from(catalog).map(i=>[i.id,i]));
 const byWorldTraitId=new Map(wizardTraitRows(draft,catalog).map(row=>[row.id,row]));
 const newIds=new Map();
 for(const worldId of draft.traits??[]){
  if(typeof makeId!=="function")throw Error("HKRPG wizard: embedded ID generator required for trait selection");
  const embeddedId=makeId();
  if(!/^[a-zA-Z0-9]{16}$/.test(embeddedId)||[...newIds.values()].includes(embeddedId))
   throw Error("HKRPG wizard: invalid or duplicate embedded trait ID");
  newIds.set(worldId,embeddedId);
 }
 const selected=[...draft.traits,draft.path,draft.primary,draft.secondary,...draft.charms,draft.startingTechnique].filter(Boolean);
 const items=selected.map(id=>{
  const src=byId.get(id),copy=src.toObject?src.toObject(true):structuredClone(src);
  delete copy._id;delete copy.id;delete copy.folder;delete copy.sort;delete copy.ownership;
  copy.system={...copy.system};
  if(src.type==="trait"){
   const sourceRow=byWorldTraitId.get(id);
   const selected=sourceRow?.system?.traitSelection??{};
   const parentId=selected.parentId;
   copy._id=newIds.get(id);
   copy.system.isSubtrait=sourceRow.system.isSubtrait===true;
   copy.system.traitSelection={...selected,
    ...(parentId?{parentId:newIds.get(parentId)??parentId}:{})};
  }
  if(src.type==="path"){
   copy.system.rank=1;
   // RUS v1.8 p.47: first Mystic rank learns one Secret. The current
   // wizard does not offer it yet, so track the outstanding GM choice.
   if(src.system?.category==="mystic")
    copy.flags={...(copy.flags??{}),"hk-rpg":{
     ...(copy.flags?.["hk-rpg"]??{}),
     pathAdvancement:{...(copy.flags?.["hk-rpg"]?.pathAdvancement??{}),
      pendingMysticSecrets:1,waivedPoolRanks:0}
    }};
  }
  if(["weapon","shield","armor","charm"].includes(src.type))copy.system.equipped=true;
  if(isStandaloneTechnique(src))copy.system.prepared=false;
  if(src.type==="focus")copy.system.attuned=false; // Attunement requires rest and a known technique.
  return copy;
 });
 return {
  name:preview.name,type:"bug",
  flags:{"hk-rpg":{milestoneProgression:{base:0,last:0,awards:[],pathClaims:[]},
   ...(preview.startingProficiency?{proficiencies:[preview.startingProficiency]}:{})}},
  system:{
   kind:"character",
   builder:{sizeTemplate:t.key},
   meta:{size:t.size,speed:t.meta.speed,hunger:t.meta.hungerStart,
    fright:t.meta.fright,appeal:t.meta.appeal,marks:{value:3,max:3}},
   stats:Object.fromEntries(Object.entries(t.stats).map(([k,v])=>[k,{value:v,half:0}])),
   pools:{heart:{value:t.pools.heart,max:t.pools.heart},soul:{value:t.pools.soul,max:t.pools.soul},
    stam:{value:t.pools.stam,max:t.pools.stam},
    satiety:{value:Math.max(10,preview.hunger),max:Math.max(10,preview.hunger)}},
   currency:{geo:preview.starterGeo},
   profile:{appearance:str(draft.appearance),history:str(draft.history)}
  },items
 };
}
