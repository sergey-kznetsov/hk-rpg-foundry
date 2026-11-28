/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
import {validateRegistry,checkSeedCoverage,summarizeRegistry} from "./registry.js";
const names=["items-core","rules-core","actors-npcs","actors-creatures","manual-actors-core"];
async function read(name){
  const response=await fetch("systems/hk-rpg/data/"+name+".json",{cache:"no-cache"});
  if(!response.ok)throw new Error("HKRPG: "+name+" "+response.status);
  return response.json();
}
export async function auditContent(){
  if(!game.user.isGM)return ui.notifications.warn("Аудит контента доступен только Мастеру.");
  const [registry,...data]=await Promise.all(["content-registry",...names].map(read));
  const result=validateRegistry(registry);
  if(!result.errors.length)result.errors.push(...checkSeedCoverage(registry,Object.fromEntries(names.map((name,i)=>[name,data[i]]))));
  const report={...summarizeRegistry(registry),...result};
  console.log("HKRPG | content audit",report);
  ui.notifications.info("HKRPG: реестр "+report.total+", готово "+report.done+", ошибок "+report.errors.length+". Подробности в консоли.");
  return report;
}
Hooks.once("ready",()=>{game.hk=game.hk??{};game.hk.auditContent=auditContent;});
