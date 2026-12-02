/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// MP-03: read-only, source-verified wizard choices; no migration of world Items.
// A legacy world can contain visible but unverified rule cards. Use the actual
// bundled seed as a fallback, never a name-only match or guessed rule.
const kinds=new Set(["trait","path","weapon","focus","armor","shield","charm"]);
const states=new Set(["PARTIAL","DATA_READY","VERIFIED","DONE"]);
const text=value=>typeof value==="string"?value.trim():"";
const entries=value=>value&&typeof value==="object"&&!Array.isArray(value)?Object.entries(value):[];

export function verifiedWizardSourceItems({registry,books,worldItems=[],types=kinds}={}){
 if(!Array.isArray(registry?.records)||!Array.isArray(books)||books.length!==2)
  throw Error("HKRPG wizard: source registry and both seed books required");
 const records=new Map();
 for(const record of registry.records){
  if(!text(record?.legacyKey)||records.has(record.legacyKey))continue;
  records.set(record.legacyKey,record);
 }
 const worlds=new Map();
 for(const item of Array.from(worldItems??[])){
  const flags=item.flags?.["hk-rpg"]??{},key=flags.sourceKey;
  const record=records.get(key);
  if(!record||flags.contentId!==record.id||record.name!==item.name||
    record.type!==item.type||!text(item.system?.description)||
    (!text(flags.importedAt)&&flags.sourceSynced!==true))continue;
  worlds.set(key,[...(worlds.get(key)??[]),item]);
 }
 const result=[],seen=new Set();
 for(const book of books){
  const seed=book?.seed,data=book?.data;
  if(!["items-core","rules-core"].includes(seed)||!data?.items||!text(data.source))
   throw Error("HKRPG wizard: invalid source book");
  for(const [group,list] of entries(data.items)){
   if(!Array.isArray(list))continue;
   for(const entry of list){
    const type=entry?.type??group,name=text(entry?.name);
    if(!types.has(type)||!name||!entry.system||typeof entry.system!=="object"||
       Array.isArray(entry.system)||!text(entry.system.description))continue;
    const source=entry.system.source??entry.source??data.source;
    const key=type+":"+source+":"+name,record=records.get(key);
    if(!record||seen.has(key)||record.seed!==seed||record.type!==type||
       record.name!==name||!states.has(record.state)||!text(record.id))continue;
    seen.add(key);
    const canonical={id:"source-"+record.id,name,type,
      img:text(entry.img),system:{...structuredClone(entry.system),source},
      flags:{"hk-rpg":{sourceKey:key,contentId:record.id,
        contentState:record.state,sourceSynced:true}}};
    // Use a world document only if it has *all* provenance fields and is
    // unique. Otherwise take the immutable canonical seed without updating
    // or adopting the legacy world document.
    result.push(worlds.get(key)?.length===1?worlds.get(key)[0]:canonical);
   }
  }
 }
 return result;
}

export async function loadDocumentedSourceItems({worldItems=[],types}={}){
 const responses=await Promise.all(["content-registry.json","items-core.json","rules-core.json"]
  .map(file=>fetch("systems/hk-rpg/data/"+file,{cache:"no-cache"})));
 if(responses.some(response=>!response.ok))throw Error("HKRPG: source file unavailable");
 const [registry,items,rules]=await Promise.all(responses.map(response=>response.json()));
 return verifiedWizardSourceItems({registry,books:[
  {seed:"items-core",data:items},{seed:"rules-core",data:rules}
 ],worldItems,types});
}
