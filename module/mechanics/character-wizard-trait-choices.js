/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 pp. 11–28, MP-04/MP-06: source-backed wizard subset.
// Pure, read-only: reject unprinted Hunger and parent requirements that
// cannot be proven from explicit source IDs. Do not infer Item identity by name.
const text=v=>String(v??"").trim();
const finite=v=>typeof v==="number"&&Number.isFinite(v);
const arr=v=>Array.isArray(v)?v:[];
export function wizardEligibleTrait(item){
 if(item?.type!=="trait")return false;
 const s=item.system?.traitSpec??{},cost=s.costMode;
 if(!text(s.sourceId)||!["fixed","size","variant"].includes(cost))return false;
 if(s.parentRule||s.optionalParentRule||arr(s.optionalParentIds).length||s.hungerAdjustment)return false;
 if(s.requiresParent&&!arr(s.parentIds).length)return false;
 if(cost==="variant")return arr(s.variants).length>0&&arr(s.variants).every(v=>text(v.name)&&finite(v.hunger));
 return finite(item.system.hunger);
}
// Explain why a rulebook trait is still unavailable, rather than hiding it
// from a first-time player. This is a description, never a bypass token.
export function wizardBlockedTraitReason(item){
 if(item?.type!=="trait"||wizardEligibleTrait(item))return null;
 const s=item.system?.traitSpec??{},mode=s.costMode;
 if(mode==="unprinted"||!["fixed","size","variant"].includes(mode)||
   mode!=="variant"&&!(typeof item.system?.hunger==="number"&&Number.isFinite(item.system.hunger)))
  return "Точная стоимость Голода не подтверждена первоисточником; нужна проверка Мастера.";
 if(s.parentRule||s.optionalParentRule||arr(s.optionalParentIds).length)
  return "Правило родительской/необязательной подчёрты требует отдельного решения Мастера.";
 if(s.hungerAdjustment)return "Вариант зависит от типа родительской черты и изменяет Голод.";
 if(s.requiresParent&&!arr(s.parentIds).length)return "В книге указан обязательный родитель, но нет однозначного перечня ID.";
 if(mode==="variant"&&!arr(s.variants).every(v=>text(v.name)&&finite(v.hunger)))
  return "Не все варианты имеют подтверждённую стоимость Голода.";
 return "Для безопасного выбора необходима уточняющая проверка источника.";
}
// Preview Item IDs must match the chosen *catalog* IDs so inspectTraitSelections
// can verify parent references. They are replaced by fresh embedded IDs only
// in the final Actor creation plan.
export function wizardTraitRows(draft={},catalog=[]){
 const byId=new Map(Array.from(catalog).map(x=>[x.id,x]));
 const ids=arr(draft.traits),choices=draft.traitSelections??{};
 return ids.filter(id=>byId.get(id)?.type==="trait").map(id=>{
  const src=byId.get(id),spec=src.system?.traitSpec??{};
  const chosen=choices[id]??{};
  const matching=ids.filter(candidate=>{
   const p=byId.get(candidate);
   return candidate!==id&&p?.type==="trait"&&arr(spec.parentIds).includes(p.system?.traitSpec?.sourceId);
  });
  const parent=spec.requiresParent?(text(chosen.parentId)|| (matching.length===1?matching[0]:"")):"";
  return {id,name:src.name,type:"trait",system:{...src.system,
   isSubtrait:spec.requiresParent===true,
   traitSelection:{...chosen,...(parent?{parentId:parent}:{})}
  }};
 });
}
export function wizardTraitChoiceErrors(draft={},catalog=[]){
 const errors=[],byId=new Map(Array.from(catalog).map(x=>[x.id,x])),choices=draft.traitSelections??{};
 for(const id of arr(draft.traits)){
  const item=byId.get(id);if(!item||!wizardEligibleTrait(item))continue;
  const spec=item.system.traitSpec,choice=choices[id]??{};
  if(spec.choiceLabel){
   const value=text(choice.choice);
   if(!value)errors.push(item.name+": выберите «"+spec.choiceLabel+"».");
   else if(value.length>120)errors.push(item.name+": выбор должен содержать не более 120 символов.");
   else if(arr(spec.choiceOptions).length&&!arr(spec.choiceOptions).includes(value))
    errors.push(item.name+": значение не входит в варианты, указанные в книге.");
  }
  if(spec.costMode==="variant"&&!arr(spec.variants).some(v=>v.name===choice.variant))
   errors.push(item.name+": выберите вариант, определяющий Голод.");
  if(spec.socialChoice){
   const allowed=spec.socialChoice==="bothAllowed"?["fright","appeal","both"]:["fright","appeal"];
   if(!allowed.includes(choice.social))errors.push(item.name+": укажите социальный бонус из описания.");
  }
  if(spec.requiresParent){
   const matched=arr(draft.traits).filter(parentId=>{
    const parent=byId.get(parentId);
    return parentId!==id&&arr(spec.parentIds).includes(parent?.system?.traitSpec?.sourceId);
   });
   if(!matched.length)errors.push(item.name+": сначала выберите родительскую черту.");
   else if(choice.parentId&&!matched.includes(choice.parentId))
    errors.push(item.name+": выбранная родительская черта не подходит.");
   else if(matched.length>1&&!choice.parentId)
    errors.push(item.name+": выберите один конкретный экземпляр родительской черты.");
  }
 }
 return errors;
}
export function wizardPathSummary(path){
 if(path?.type!=="path"||!["martial","mystic"].includes(path.system?.category))
  return null;
 const martial=path.system.category==="martial";
 return {name:path.name,category:path.system.category,
  categoryLabel:martial?"Воинский":"Мистический",rank:1,maxRank:3,
  pool:martial?"stam":"soul",poolLabel:martial?"Выносливость":"Душа",
  poolIncrease:1,marksIncrease:1,
  rule:martial?"Ранг 1 увеличивает максимум Выносливости на 1 (не выше 7) и даёт 1 Метку.":
    "Ранг 1 увеличивает максимум Души на 1 (не выше 7) и даёт 1 Метку.",
  description:text(path.system.description)};
}
