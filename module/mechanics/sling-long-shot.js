/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// The Unofficial Hollow Knight RPG RUS v1.8 printed p.35:
// Sling Rank 1 "Длинный выстрел": ranged attack/spell may double range,
// -1 attack die per square beyond ORIGINAL range.
// This is an attack-only preview; spellcasting uses a separate UI.
const BOOK_LOCATOR="The Unofficial Hollow Knight RPG RUS v1.8, с. 35, раздел «Пути»";
export function slingLongShotPath(actor){
 if(actor?.system?.kind!=="character")return null;
 return Array.from(actor?.items??[]).find(item=>
  item?.type==="path"&&item.name==="Праща"&&
  item.system?.category==="martial"&&
  Number.isSafeInteger(item.system.rank)&&item.system.rank>=1&&item.system.rank<=3&&
  String(item.system.sourceLocator??"").includes(BOOK_LOCATOR)
 )??null;
}
// Only measurable (token-to-token) ranged weapon attacks are automated.
// Partial grid squares are conservatively rounded UP when computing a cost;
// no invented range or free attack is awarded when distance is unknown.
export function previewSlingLongShot(actor,{kind,baseRange,distance}={}){
 const result={eligible:false,reason:null,originalRange:null,
  extendedRange:null,penalty:null,extraSquares:null,pathName:null};
 const path=slingLongShotPath(actor);
 if(!path)return {...result,reason:"source-sling-path-required"};
 if(kind!=="ranged")return {...result,reason:"ranged-weapon-only"};
 if(typeof baseRange!=="number"||!Number.isSafeInteger(baseRange)||baseRange<1)
  return {...result,reason:"invalid-original-range"};
 if(typeof distance!=="number"||!Number.isFinite(distance)||distance<0)
  return {...result,reason:"distance-not-measured"};
 const extendedRange=baseRange*2;
 if(!Number.isSafeInteger(extendedRange)||extendedRange>Number.MAX_SAFE_INTEGER)
  return {...result,reason:"invalid-extended-range"};
 const base={...result,originalRange:baseRange,extendedRange,pathName:path.name};
 if(distance<=baseRange)return {...base,reason:"inside-original-range",penalty:0,extraSquares:0};
 if(distance>extendedRange)return {...base,reason:"beyond-doubled-range"};
 const extraSquares=Math.ceil(distance-baseRange);
 return {...base,eligible:true,reason:null,
  penalty:extraSquares,extraSquares};
}
