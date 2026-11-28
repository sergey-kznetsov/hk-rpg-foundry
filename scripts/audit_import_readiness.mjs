/* MP-03/04: audit what can legitimately become an importable document.
 * Does not invent characteristics or publish source text or art. */
import {readFileSync} from "node:fs";
import {validateRegistry,checkSeedCoverage,summarizeRegistry}
  from "../module/content/registry.js";
const load=name=>JSON.parse(readFileSync(new URL("../data/"+name+".json",import.meta.url),"utf8"));
const names=["items-core","rules-core","actors-npcs","actors-creatures","manual-actors-core"];
const seeds=Object.fromEntries(names.map(name=>[name,load(name)]));
const registry=load("content-registry");
const result=validateRegistry(registry);
const errors=[...result.errors,...checkSeedCoverage(registry,seeds)];
const items=names.slice(0,2).flatMap(name=>Object.values(seeds[name].items??{}).flat());
const structured=e=>Boolean(e&&typeof e==="object"&&!Array.isArray(e)&&
  typeof e.name==="string"&&e.system&&typeof e.system==="object"&&Object.keys(e.system).length);
const npcNames=seeds["actors-npcs"].actors??[];
const creatureNames=seeds["actors-creatures"].actors??[];
const manual=seeds["manual-actors-core"].actors??[];
const countBy=(xs,p)=>xs.filter(p).length;
const byType=Object.fromEntries([...new Set(registry.records.map(r=>r.type))].sort().map(type=>{
  const docs=registry.records.filter(r=>r.type===type);
  return [type,{total:docs.length,ready:docs.filter(r=>r.state==="DATA_READY").length,
    partial:docs.filter(r=>r.state==="PARTIAL").length,
    indexOnly:docs.filter(r=>r.state==="INDEX_ONLY").length}];
}));
const report={
  registry:summarizeRegistry(registry),
  importable:{
    structuredItems:countBy(items,structured),
    nameOnlyItems:countBy(items,x=>!structured(x)),
    documentedNpcSeeds:manual.length,
    nameOnlyNpcIndex:countBy(npcNames,x=>typeof x==="string"),
    npcNamesWithoutDocumentedSeed:npcNames.length-manual.length,
    nameOnlyCreatureIndex:countBy(creatureNames,x=>typeof x==="string"),
    documentedCreatures:countBy(creatureNames,structured)
  },
  worldContent:{
    scenes:registry.records.filter(r=>r.type==="scene").length,
    journals:registry.records.filter(r=>r.type==="journal").length
  },
  blockers:{
    missingSourceLocator:registry.records.filter(r=>!r.locator).length,
    missingApprovedAssetLinks:registry.records.filter(r=>!(r.assets?.length)).length
  },
  byType,errors
};
if(report.importable.npcNamesWithoutDocumentedSeed<0)
  errors.push({code:"NPC_INDEX_MISSING_MANUAL",detail:"More manual NPCs than index records"});
if(manual.some(x=>!npcNames.some(y=>(typeof y==="string"?y:y.name)===x.name)))
  errors.push({code:"MANUAL_NPC_NOT_INDEXED"});
console.log(JSON.stringify(report,null,2));
if(errors.length)process.exitCode=1;
