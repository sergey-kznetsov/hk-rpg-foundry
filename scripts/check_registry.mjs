import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {validateRegistry,checkSeedCoverage,summarizeRegistry} from "../module/content/registry.js";
const root=new URL("../",import.meta.url);
const read=async n=>JSON.parse(await readFile(new URL("data/"+n+".json",root),"utf8"));
const names=["items-core","rules-core","actors-npcs","actors-creatures","manual-actors-core"];
const registry=await read("content-registry");
const result=validateRegistry(registry);
if(!result.errors.length)result.errors.push(...checkSeedCoverage(registry,Object.fromEntries(await Promise.all(names.map(async n=>[n,await read(n)])))));
if(!result.errors.length)for(const a of registry.assets){
  try{const hash=createHash("sha256").update(await readFile(new URL(a.path,root))).digest("hex");if(hash!==a.sha256)throw Error("checksum mismatch");}
  catch(e){result.errors.push({code:"ASSET_FILE",id:a.id,detail:String(e)});}
}
console.log(JSON.stringify({...summarizeRegistry(registry),errors:result.errors,pendingIssues:result.pending.length},null,2));
if(result.errors.length)process.exitCode=1;
