/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 pp. 11–18. Source identities and embedded item IDs are distinct.
// Pure preview: warnings never delete, rewrite or disable a character's Items.
import {traitHunger,mechanicalSize} from "./trait-rules.js";
const specOf=i=>i.system?.traitSpec??{};
const selected=i=>i.system?.traitSelection??{};
const number=v=>typeof v==="number"&&Number.isFinite(v);
const text=v=>String(v??"").trim();
const truth=v=>v===true||v==="true"||v===1||v==="1";
const projectile="trait-src-006",spray="trait-src-011",shots=new Set(["trait-src-007","trait-src-010","trait-src-008"]);
const arr=v=>Array.isArray(v)?v:[];
export function inspectTraitSelections(actor={}){
 const system=actor.system??{},fixed=["npc","creature"].includes(system.kind);
 const traits=Array.from(actor.items??[]).filter(i=>i.type==="trait");
 const rows=traits.map((item,index)=>({item,id:String(item.id??item._id??"@"+index),spec:specOf(item),selection:selected(item),parent:null,subtrait:truth(item.system?.isSubtrait),hunger:null,fright:Number(item.system?.fright)||0,appeal:Number(item.system?.appeal)||0}));
 const warnings=[],warn=(r,code,detail)=>warnings.push({itemId:r.id,name:r.item.name,code,detail});
 const byId=new Map(rows.map(r=>[r.id,r]));
 const bySource=new Map();
 for(const r of rows){const key=r.spec.sourceId;if(key)bySource.set(key,[...(bySource.get(key)??[]),r]);}
 if(!fixed){
  for(const r of rows){
   const s=r.spec,q=r.selection;
   if(!s.sourceId)continue;
   const self=!!s.selfSubtrait&&r.subtrait;
   const optional=r.subtrait&&!s.requiresParent&&(arr(s.optionalParentIds).length>0||s.optionalParentRule);
   const needs=s.requiresParent||self||optional;
   if(needs){
    const allowed=new Set(self?[s.sourceId]:[...arr(s.parentIds),...arr(s.optionalParentIds),...arr(s.allowedParentIds)]);
    const predicate=!!(s.parentRule||s.optionalParentRule);
    const matches=c=>c!==r&&(allowed.has(c.spec.sourceId)||(predicate&&q.parentConfirmed===true&&String(q.parentId)===c.id));
    const candidates=rows.filter(matches);
    if(text(q.parentId)){
     const chosen=byId.get(String(q.parentId));
     if(chosen&&matches(chosen))r.parent=chosen;
     else warn(r,"invalid-parent","Выбранный экземпляр родительской черты отсутствует или не подходит.");
    }else if(candidates.length===1){r.parent=candidates[0];}
    else warn(r,candidates.length?"ambiguous-parent":"missing-parent",candidates.length?"Выберите конкретный экземпляр родительской черты.":"Требуется подходящая родительская черта.");
    r.subtrait=Boolean(r.parent);
   }else if(r.subtrait){
    warn(r,"unexpected-subtrait","Источник не указывает эту черту как самостоятельную подчерту; проверьте выбор.");
    r.subtrait=false;
   }
   for(const excluded of arr(s.excludesIds))if((bySource.get(excluded)??[]).length)
    warn(r,"incompatible","Присутствует несовместимая черта: "+bySource.get(excluded)[0].item.name+".");
   if(s.choiceLabel&&!text(q.choice))warn(r,"missing-choice","Укажите выбор: "+s.choiceLabel+".");
   if(number(s.minShell)&&number(system.stats?.shell?.value)&&system.stats.shell.value<s.minShell)warn(r,"minimum-shell","Требуется Панцирь не ниже "+s.minShell+".");
   if(s.requiredSize&&mechanicalSize(system)!==s.requiredSize)
    warn(r,"invalid-size","Для этой черты нужен размер "+(s.requiredSize==="small"?"Маленький":"Большой")+".");
   if(r.item.system?.traitRuleKey==="tiny"){
    const modifiesPow=t=>t!==r.item&&t.type==="trait"&&(
     ["concentrated-power","fine-grace"].includes(t.system?.traitRuleKey)||
     (t.system?.traitRuleKey==="bookworm"&&String(t.system?.traitSelection?.choice??"").trim().toLowerCase()==="мощь")||
     Array.isArray(t.system?.effects)&&t.system.effects.some(e=>String(e?.key??e?.path??"").startsWith("stats.pow.")));
    if(traits.some(modifiesPow))warn(r,"incompatible-power","Кроха несовместим с другими чертами, изменяющими Мощь.");
   }
  }
  for(const r of rows){
   const seen=new Set([r.id]);let p=r.parent,chain=[],invalid=false;
   while(p){if(seen.has(p.id)){invalid=true;break;}seen.add(p.id);chain.push(p.spec.sourceId);if((p.spec.requiresParent||truth(p.item.system?.isSubtrait)&&p.spec.sourceId)&&!p.parent){invalid=true;break;}p=p.parent;}
   if(invalid){warn(r,"invalid-parent-chain","Циклическая или неполная цепочка родительских черт.");r.invalidChain=true;}
   if(arr(r.spec.ancestorIds).some(id=>!chain.includes(id))){warn(r,"missing-ancestor","Не хватает основной черты в цепочке подчерт.");r.invalidChain=true;}
  }
  for(const r of rows)if(r.invalidChain){r.parent=null;r.subtrait=false;}
  for(const list of bySource.values()){
   const s=list[0].spec;
   if(number(s.maxCopies)&&list.length>s.maxCopies)warn(list[0],"repeat-limit","Максимум экземпляров: "+s.maxCopies+".");
   if(s.repeatMode==="distinctChoice"){
    const seen=new Set();for(const r of list){const choice=text(r.selection.choice).toLowerCase();if(choice&&seen.has(choice))warn(r,"duplicate-choice","Одинаковый выбор навыка повторён.");if(choice)seen.add(choice);}
   }else if(list.length>1&&!s.repeatMode&&!s.requiresParent)
    warn(list[0],"repeat-review","Повторный выбор не подтверждён отдельным правилом источника.");
  }
  for(const r of rows)if(r.item.system?.traitRuleKey==="minor-flaw"){
   const children=rows.filter(c=>c.parent===r&&c.spec.sourceId===r.spec.sourceId);
   if(children.length>2)warn(r,"repeat-limit","Не более двух собственных подчерт Мелкого Недостатка.");
  }
  const subtraitPairs=new Set();
  for(const r of rows)if(r.parent&&r.spec.sourceId&&!r.spec.repeatMode){
   const key=r.parent.id+"|"+r.spec.sourceId;
   if(subtraitPairs.has(key))warn(r,"duplicate-subtrait","Повторная одинаковая подчерта на одном родителе требует проверки Мастера.");
   subtraitPairs.add(key);
  }
  const signature=new Map();
  for(const parent of bySource.get(projectile)??[]){
   const children=rows.filter(r=>r.parent===parent),keys=children.map(r=>r.spec.sourceId);
   if(keys.length>1){
    const permitted=keys.length===2&&keys[0]!==keys[1]&&(arr(children[0].spec.compatibleIds).includes(keys[1])||arr(children[1].spec.compatibleIds).includes(keys[0]));
    if(!permitted)warn(parent,"projectile-combination","Сочетание подчерт одного Снаряда не подтверждено источником.");
   }
   const key=keys.slice().sort().join("|");
   if(signature.has(key))warn(parent,"duplicate-projectile","Повторные Снаряды требуют различающихся подчерт.");
   signature.set(key,parent.id);
  }
 }
 for(const r of rows){
  const s=r.spec,q=r.selection,raw=r.item.system?.hunger;
  let hunger=traitHunger(r.item,system);
  if(!fixed&&s.sourceId){
   const variant=arr(s.variants).find(v=>v.name===q.variant);
   if(s.costMode==="variant"){
    hunger=variant&&number(variant.hunger)?variant.hunger:null;
    if(s.hungerAdjustment){
     if(!r.parent)hunger=null;
     else if(hunger!==null&&r.parent.spec.sourceId===s.hungerAdjustment.sourceId)hunger+=s.hungerAdjustment.delta;
    }
   }else if(s.costMode==="unprinted"){
    hunger=q.hungerConfirmed===true&&number(raw)?raw:null;
    if(arr(s.variants).length){
     if(!variant)hunger=null;
     else if(hunger!==null&&number(variant.additionalHunger))hunger+=variant.additionalHunger;
    }
    if(s.sourceId===spray&&hunger!==null){
     if(!r.parent)hunger=null;
     else if(rows.some(c=>c!==r&&c.parent===r.parent&&shots.has(c.spec.sourceId)))hunger+=s.combinationHunger;
    }
   }else if(s.costMode==="fixed"){
    if(!number(raw))hunger=null;
    // Each further hauler costs 2, not an additional 2 on top of the first cost.
    // Manually edited numeric contributions retain their value.
    else if(r.item.system?.traitRuleKey==="hauler"&&raw===1&&number(s.repeatHunger)&&
      (bySource.get(s.sourceId)??[]).indexOf(r)>0)hunger=s.repeatHunger;
   }
   if(hunger===null)warn(r,"unresolved-hunger","Голод не определён: выберите вариант/родителя или подтвердите базовое значение у Мастера.");
   const key=r.item.system?.traitRuleKey;
   if(key==="alien-body"){
    const x=q.socialExchange;
    if(r.fright!==0||r.appeal!==0){if(number(x))warn(r,"manual-social","Ручные социальные поля сохранены; обмен не дублируется.");}
    else if(number(x)&&x>=0&&x<=2){r.fright=x;r.appeal=-x;}
    else warn(r,"missing-social-exchange","Укажите величину обмена Жути и Привлекательности от 0 до 2.");
   }
   if(q.active===true&&(key==="hidden-beauty"||key==="hidden-threat")){
    if(r.fright===0&&r.appeal===0){if(key==="hidden-beauty")r.appeal=1;else r.fright=1;}
    else warn(r,"manual-social","Ручные социальные поля сохранены; бонус раскрытия не дублируется.");
   }
   if(s.socialChoice){
    if(r.fright!==0||r.appeal!==0){
     if(text(q.social))warn(r,"manual-social","Социальные поля уже заполнены вручную; выбранный бонус повторно не прибавлен.");
    }else if(q.social==="fright")r.fright=.5;
    else if(q.social==="appeal")r.appeal=.5;
    else if(q.social==="both"&&s.socialChoice==="bothAllowed"){r.fright=.5;r.appeal=.5;}
    else warn(r,"missing-social","Выберите предусмотренный источником социальный бонус.");
   }
  }
  r.hunger=hunger;
 }
 return {rows:rows.map(r=>({id:r.id,name:r.item.name,sourceId:r.spec.sourceId??"",parentId:r.parent?.id??null,subtrait:r.subtrait,hunger:r.hunger,fright:r.fright,appeal:r.appeal})),warnings,mainCount:rows.filter(r=>!r.subtrait).length,subCount:rows.filter(r=>r.subtrait).length,hungerComplete:rows.every(r=>r.hunger!==null)};
}
export function traitSelectionWarnings(result){
 return result.warnings.map(w=>w.name+": "+w.detail);
}
