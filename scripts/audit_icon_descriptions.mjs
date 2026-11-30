#!/usr/bin/env node
/* MP-04/09: static source completeness for every visually approved Item icon.
 * Does not claim Foundry 13 runtime verification or rewrite world documents. */
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {resolve,dirname} from "node:path";
const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const read=p=>readFileSync(resolve(ROOT,p),"utf8");
const json=p=>JSON.parse(read(p));
const registry=json("data/content-registry.json");
const seedFiles=["data/items-core.json","data/rules-core.json"];
const records=new Map(registry.records.map(r=>[r.id,r]));
const seeds=new Map();
for(const path of seedFiles){
 const data=json(path);
 for(const [type,entries] of Object.entries(data.items??{})){
  for(const entry of entries){
   if(!entry||typeof entry!=="object"||!entry.name)continue;
   const key=`${entry.type??type}:${entry.source??data.source}:${entry.name}`;
   if(seeds.has(key))throw Error("Duplicate seed "+key);
   seeds.set(key,{...entry,type:entry.type??type});
  }
 }
}
const paths=new Set(),problems=[];
let total=0;
for(const asset of registry.assets??[]){
 if(asset.kind!=="icon"||asset.visualReviewStatus!=="APPROVED")continue;
 ++total;
 const record=records.get(asset.contentId);
 const label=asset.contentId??asset.id;
 if(!record){problems.push(label+": no content record");continue;}
 const seed=seeds.get(record.legacyKey);
 if(!seed){problems.push(label+": no exact source-backed seed");continue;}
 if(seed.name!==record.name||seed.type!==record.type)
  problems.push(label+": seed name/type mismatch");
 if(typeof seed.system?.description!=="string"||!seed.system.description.trim())
  problems.push(label+": missing Russian system.description");
 if(!String(seed.system?.sourceLocator??record.locator??"").trim())
  problems.push(label+": missing source locator");
 if(seed.img!=="systems/hk-rpg/"+asset.path)
  problems.push(label+": Item.img does not match approved asset");
 if(!existsSync(resolve(ROOT,asset.path)))
  problems.push(label+": binary asset is not present");
 const normalized=asset.path.toLowerCase();
 if(paths.has(normalized))problems.push(label+": duplicate case-insensitive asset path");
 paths.add(normalized);
 if(record.type==="charm"){
  if(typeof seed.system?.charmRules?.effect!=="string"||!seed.system.charmRules.effect.trim())
   problems.push(label+": missing charmRules.effect");
  if(!Number.isInteger(seed.system.marks)||seed.system.marks<0)
   problems.push(label+": invalid charm marks");
  const system=seed.system;
  const isDeathExample=record.source==="core-rus" &&
   system?.charmRules?.category==="death" && system.charmRules.example===true &&
   system.sourceLocator==="RUS v1.8, с. 74, Амулеты Смерти (примеры)";
  if(isDeathExample){
   if(system.rarity!==null||system.price!==null||system.priceMode!=="unspecified"||system.manualResolution!==true)
    problems.push(label+": preserve unspecified rarity and price and manual adjudication for book death example");
  }else if(!String(system?.rarity??"").trim()){
   problems.push(label+": missing rarity");
  }
 }
}
for(const name of ["templates/item-generic-sheet.hbs","templates/item-weapon-sheet.hbs","templates/item-armor-sheet.hbs"]){
 if(!/name="system\.description"/.test(read(name)))
  problems.push(name+": missing editable system.description field");
}
if(problems.length){
 console.error("Approved icon description audit FAILED ("+problems.length+" issues):");
 for(const issue of problems)console.error(" - "+issue);
 process.exitCode=1;
}else{
 assert(total>0,"No approved assets to check");
 console.log("Approved icon descriptions: "+total+"/"+total+" source-backed Item seeds have description, locator, img and required type fields.");
 console.log("This is STATIC coverage only. Imported Foundry world descriptions and live E2E require separate checks.");
}
