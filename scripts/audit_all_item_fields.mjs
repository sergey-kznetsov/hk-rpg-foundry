#!/usr/bin/env node
/* MP-04/09: mandatory source/field audit for every documented Item.
 * Tracks incompleteness honestly; no inferred mechanics, auto-priced items,
 * synthetic source pages, or false Foundry-runtime verification.
 */
import {readFileSync,existsSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {dirname,resolve} from "node:path";
const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const read=p=>readFileSync(resolve(root,p),"utf8");
const json=p=>JSON.parse(read(p));
const registry=json("data/content-registry.json");
const seedFiles=["data/items-core.json","data/rules-core.json"];
const schema=json("template.json").Item;
const required={
 weapon:["description","quality","weight","hands","price","attack.stat","attack.range","attack.damageBase","attack.damageType","attack.kind"],
 shield:["description","quality","weight","hands","price","defense","shieldBash.quality","shieldBash.damageBase"],
 armor:["description","kind","weight","price","defense.dr","defense.durability.max"],
 focus:["description","quality","focusType","hands","weight","price","magicFocus"],
 consumable:["description","kind","quantity","weight","price","manualResolution"],
 gear:["description","kind","quantity","quality","weight","price","gearRules"],
 charm:["description","rarity","marks","price","priceMode","manualResolution","charmRules.category","charmRules.effect"],
 path:["description","category","rank"],
 condition:["description","stackable","stacks"],
 trait:["description","hunger"],
 art:["description","path","rank"],
 spell:["description","mystery","rank","cost.soul"]
};
const source=new Map(),errors=[],warnings=[],byType={};
const get=(o,p)=>p.split(".").reduce((v,k)=>
 v!==null&&v!==undefined&&Object.prototype.hasOwnProperty.call(v,k)?v[k]:undefined,o);
for(const filename of seedFiles){
 const raw=json(filename);
 for(const [type,entries] of Object.entries(raw.items??{})){
  for(const entry of entries){
   if(!entry||typeof entry!=="object"||!entry.name)continue;
   const actualType=entry.type??type,src=entry.source??raw.source;
   const key=[actualType,src,entry.name].join(":");
   if(source.has(key))errors.push(key+": duplicate seed");
   source.set(key,{...entry,type:actualType});
  }
 }
}
const assets=new Map((registry.assets??[]).filter(a=>a.kind==="icon"&&a.visualReviewStatus==="APPROVED")
 .map(a=>[a.contentId,a]));
let explicitCount=0,illustrated=0,ready=0,partial=0,unlocated=0,unfinished=0;
for(const record of registry.records??[]){
 if(!Object.prototype.hasOwnProperty.call(required,record.type))continue;
 ++explicitCount;
 byType[record.type]=(byType[record.type]??0)+1;
 const item=source.get(record.legacyKey),id=record.id;
 if(!item){errors.push(id+": missing exact seed");continue;}
 if(item.name!==record.name||item.type!==record.type)
  errors.push(id+": name/type differs from registry");
 if(!schema[record.type])errors.push(id+": no Foundry template for "+record.type);
 if(!item.system||typeof item.system!=="object"){
  errors.push(id+": no system fields");continue;
 }
 for(const field of required[record.type]){
  const value=get(item.system,field);
  if(value===undefined)
   errors.push(id+": required field not sourced: system."+field);
  if(field==="description"&&(!String(value??"").trim()||/^(?:TBD|TODO|заглушка)$/i.test(String(value).trim())))
   errors.push(id+": empty or placeholder description");
 }
 if(record.state==="DATA_READY"||record.state==="VERIFIED"||record.state==="DONE")ready++;
 else if(record.state==="PARTIAL")partial++;
 const ref=item.system.sourceLocator||record.locator||
  (/источник\s*:/i.test(item.system.description??"")?"Источник указан в описании":"");
 if(!ref){unlocated++;warnings.push(id+": page/source locator requires checking");}
 const image=assets.get(id);
 if(image){
  illustrated++;
  if(item.img!=="systems/hk-rpg/"+image.path)
   errors.push(id+": Item.img differs from approved source asset");
  if(!existsSync(resolve(root,image.path)))
   errors.push(id+": approved WebP is missing");
 }
 const sys=item.system;
 if(record.type==="trait"&&sys.traitSpec?.costMode==="unprinted")
  warnings.push(id+": separate base Hunger is not printed; master confirmation required");
 if(record.type==="charm"){
  if(sys.rarity===null&&sys.priceMode==="unspecified"&&record.state==="PARTIAL")
   warnings.push(id+": rarity not specified in source; keep PARTIAL (do not guess)");
  else if(!["common","uncommon","rare","unique","legendary"].includes(sys.rarity))
   errors.push(id+": invalid charm rarity");
  if(!Number.isInteger(sys.marks)||sys.marks<0)
   errors.push(id+": invalid charm mark count");
  if(!Number.isFinite(sys.price)&&sys.price!==null)
   errors.push(id+": invalid documented price");
 }
 if(record.type==="consumable"||record.type==="gear"){
  if(!Number.isInteger(sys.quantity)||sys.quantity<0)
   errors.push(id+": invalid starting quantity");
 }
 const desc=String(sys.description??"");
 if(/точный эффект требует сверки|числовой эффект требует сверки|для последующей автоматизации/i.test(desc)){
  unfinished++;warnings.push(id+": description is provisional, verify actual book rules");
 }
 if(sys.effects!==undefined&&!Array.isArray(sys.effects))
  errors.push(id+": effects must be array (empty [] is valid for no numeric effect)");
}
if(illustrated!==assets.size)errors.push("illustrated count differs from published assets");
const stats={explicitCount,illustrated,ready,partial,unlocated,unfinished,byType,
  errors:errors.length,warnings:warnings.length};
console.log("HKRPG source Item fields audit:",JSON.stringify(stats));
if(warnings.length){
 console.log("Review queue ("+warnings.length+" nonfatal items):");
 for(const note of warnings)console.log(" - "+note);
}
if(errors.length){
 console.error("Item field audit FAILED ("+errors.length+"):");
 for(const issue of errors)console.error(" - "+issue);
 process.exitCode=1;
}else{
 console.log("All documented fields structurally present where required. Book-level fact checking and Foundry 13 remain separate tasks.");
}
