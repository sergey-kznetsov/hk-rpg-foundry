/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// MP-03: explicitly separate source MEDIUM recommendation from the owner's
// conservative campaign preference. No hidden source-rule override.
// The campaign's 100-Geo weapon ceiling is a HOME RULE, not the book's limit.
export const WIZARD_START_MODES=Object.freeze({
 campaign:Object.freeze({key:"campaign",label:"Фарлум: простой старт (правило кампании)",
   weaponPriceMax:100,starterGeo:100,secondaryRequired:false,starterCharms:"none"}),
 "book-medium":Object.freeze({key:"book-medium",label:"Дополнение: средний старт (с. 1)",
   weaponPriceMax:null,starterGeo:200,secondaryRequired:true,starterCharms:"medium"})
});
export function wizardStartPolicy(mode="book-medium"){
 return WIZARD_START_MODES[mode]??null;
}
export function allowedStarterItem(item,group,policy){
 if(!item||!policy)return false;
 if(group!=="primary")return true;
 if(item.type==="focus")return true;
 if(item.type!=="weapon")return false;
 if(policy.weaponPriceMax===null)return true;
 return typeof item.system?.price==="number"&&Number.isFinite(item.system.price)&&
  item.system.price>=0&&item.system.price<=policy.weaponPriceMax;
}
