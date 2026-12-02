/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 pp.48–56. Read-only weapon compatibility, not authorization
// to resolve a hit, reaction, or spend a resource. ADAPT brj496's separate
// art class / activation metadata, KEEP HK's existing attack.weaponTypes.
import {isStandaloneTechnique} from "./technique-kind.js";
import {shieldUsable} from "./equipment.js";
export const ART_WEAPON_LABELS=Object.freeze({nail:"Гвоздь",needle:"Игла",fang:"Клык",hook:"Крюк",sling:"Праща",natural:"Природное",unarmed:"Безоружное",net:"Сеть",bugcatcher:"Жуколовка",shield:"Щит",reach:"Ближнее с досягаемостью",melee:"Ближнее",heavy:"Тяжёлое",paired:"Парное"});
const knownTags=Object.keys(ART_WEAPON_LABELS);
const groupKinds=["normal","special","augment","unique","reaction","augmentOrReaction","specialOrReaction"];
const id=i=>i?.id??i?._id??null;
const specific=(weapon,key)=>weapon.flags?.["hk-rpg"]?.contentId===key;
const matches=(item,tag)=>{
 const s=item?.system??{},a=s.attack??{};
 if(tag==="shield")return item.type==="shield"&&shieldUsable(s);
 if(item.type!=="weapon"||s.equipped!==true)return false;
 if(tag==="melee")return a.kind==="melee";
 if(tag==="reach")return a.kind==="melee"&&typeof a.range==="number"&&a.range>1;
 if(tag==="net")return specific(item,"weapon-0034")&&item.name==="Сеть";
 if(tag==="bugcatcher")return specific(item,"weapon-0033")&&item.name==="Жуколовка";
 return ["nail","needle","fang","hook","sling","natural"].includes(tag)&&Array.isArray(a.weaponTypes)&&a.weaponTypes.includes(tag);
};
export function artRequirements(item){
 if(item?.type!=="art"||!isStandaloneTechnique(item))return null;
 const r=item.system?.artRules;
 if(!r||!groupKinds.includes(r.activation)||typeof r.activationLabel!=="string"||!["fixed","variable","concentration"].includes(r.costMode)||!Array.isArray(r.weaponAlternatives)||r.weaponAlternatives.some(t=>!knownTags.includes(t))||new Set(r.weaponAlternatives).size!==r.weaponAlternatives.length)return null;
 return r;
}
export function previewArtRequirements(actor,item){
 const r=artRequirements(item);
 if(!r)return {documented:false,summary:"Требования уточняет Мастер",matching:[],contextual:[],status:"manual"};
 const tags=r.weaponAlternatives,matching=Array.from(actor?.items??[]).filter(i=>tags.some(t=>matches(i,t))).map(i=>({id:id(i),name:i.name}));
 const contextual=tags.filter(t=>["unarmed","natural","heavy","paired","net","bugcatcher","reach"].includes(t));
 const status=!tags.length?"no-class-restriction":matching.length?"matched":contextual.length?"contextual":"no-equipped-match";
 return {documented:true,activation:r.activationLabel,requirements:tags.length?tags.map(t=>ART_WEAPON_LABELS[t]).join(" / "):"Без отдельного ограничения класса",matching,contextual,status,costMode:r.costMode,
  extraCost:[r.statCost?.shell===1?"1 Панцирь (урон характеристики)":"",r.itemCost?.kind==="trap"&&r.itemCost.quantity===1?"1 ловушка":"",r.conditionalCost??""].filter(Boolean).join("; "),summary:!tags.length?"Класс оружия не ограничен":matching.length?"Экипировано: "+matching.map(i=>i.name).join(", "):contextual.length?"Контекст оружия/атаки проверяет Мастер":"Подходящий класс не найден среди экипированного оружия"};
}
