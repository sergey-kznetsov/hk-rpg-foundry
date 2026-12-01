/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
/* RUS v1.8 pp. 25, 27, 97, 119-120: damage category and damage
 * variety are different dimensions. Preserve original user labels. */
const aliases=new Map([
 ["physical","physical"],["физический","physical"],["физическое","physical"],
 ["magical","magical"],["magic","magical"],["магический","magical"],["магическое","magical"],
 ["natural","natural"],["природный","natural"],["природное","natural"],
 ["fire","fire"],["огонь","fire"],["огненный","fire"],["огненное","fire"],["огнем","fire"],
 ["slashing","slashing"],["рубящий","slashing"],["рубящее","slashing"],
 ["crushing","crushing"],["дробящий","crushing"],["дробящее","crushing"],
 ["sharp","sharp"],["острый","sharp"],["острое","sharp"],
 ["cold","cold"],["холод","cold"],["холодный","cold"],
 ["poison","poison"],["яд","poison"],["ядовитый","poison"]
]);
const normalize=value=>String(value??"").normalize("NFKC").trim()
 .toLocaleLowerCase("ru-RU").replaceAll("ё","е").replace(/\s+/g," ");
export function canonicalDamageTag(value){
 const normalized=normalize(value);
 return aliases.get(normalized)??normalized;
}
export function normalizeDamageCategory(value){
 const tag=canonicalDamageTag(value);
 return ["physical","magical","natural"].includes(tag)?tag:null;
}
export function describeDamageTags({category="",subtype=""}={}){
 const originalCategory=String(category??"").trim(),originalSubtype=String(subtype??"").trim();
 return {originalCategory,originalSubtype,category:canonicalDamageTag(originalCategory),
  subtype:canonicalDamageTag(originalSubtype),recognizedCategory:normalizeDamageCategory(originalCategory)};
}
export function matchesDamageTag(choice,damage={}){
 const expected=canonicalDamageTag(choice);
 const current=describeDamageTags(damage);
 return Boolean(expected)&&(expected===current.category||expected===current.subtype);
}
