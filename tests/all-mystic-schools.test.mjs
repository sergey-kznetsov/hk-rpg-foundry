import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {MYSTIC_PATH_PAGES,MYSTIC_SECRET_SPECS} from "../module/mechanics/mystic-secret-catalog.js";
import {isBookMysticPath,isBookMysticSecret,mysticSecretState,previewMysticSecretAward,
 planMysticSecretAward,buildMysticSpellItem,planMysticSecretCompletion,previewMysticSecretRecovery} from "../module/mechanics/mystic-secret-awards.js";
import {verifiedWizardSourceItems} from "../module/mechanics/character-wizard-source-catalog.js";
import {isStandaloneTechnique} from "../module/mechanics/technique-kind.js";
import {validateRegistry,checkSeedCoverage} from "../module/content/registry.js";
const json=p=>JSON.parse(readFileSync(new URL("../data/"+p+".json",import.meta.url),"utf8"));
const registry=json("content-registry"),rules=json("rules-core");
const seeds=Object.fromEntries(["items-core","rules-core","actors-npcs","actors-creatures","manual-actors-core"].map(p=>[p,json(p)]));
const catalog=verifiedWizardSourceItems({registry,books:[{seed:"items-core",data:seeds["items-core"]},{seed:"rules-core",data:rules}],types:new Set(["spell","art","path"])});
const spells=catalog.filter(i=>i.type==="spell"),arts=catalog.filter(i=>i.type==="art"&&isStandaloneTechnique(i));
const id=i=>i.flags["hk-rpg"].contentId;
const byId=key=>spells.find(i=>id(i)===key);
function fixture(school,rank=1,pending=1,other=[]){
 const p=structuredClone(catalog.find(i=>i.type==="path"&&i.name===school));
 p.id="path-"+school;p.system.rank=rank;p.flags["hk-rpg"].pathAdvancement={pendingMysticSecrets:pending,waivedPoolRanks:0};
 return {p,a:{system:{kind:"character"},items:[p,...other]}};
}
test("seven schools with 54 standalone Secrets; separate Path/NPC abilities",()=>{
 assert.equal(MYSTIC_SECRET_SPECS.length,54);
 assert.deepEqual(Object.fromEntries(Object.keys(MYSTIC_PATH_PAGES).map(s=>[s,MYSTIC_SECRET_SPECS.filter(x=>x.school===s).length])),
  {"Шпиль":9,"Плащ":7,"Грёзы":7,"Кошмары":8,"Цветение":8,"Шип":8,"Пыль":7});
 assert.equal(spells.filter(i=>isBookMysticSecret(i)).length,54);
 assert.equal(spells.filter(i=>!isStandaloneTechnique(i)).length,7);
 assert.equal(arts.length,49);
});
test("all new records have exact seed provenance and approved assets remain unchanged",()=>{
 assert.equal(registry.records.length,755);
 assert.equal(registry.records.filter(r=>r.state==="PARTIAL").length,556);
 assert.equal(registry.assets.filter(a=>a.visualReviewStatus==="APPROVED").length,281);
 assert.deepEqual(validateRegistry(registry).errors,[]);
 assert.deepEqual(checkSeedCoverage(registry,seeds),[]);
 for(const spec of MYSTIC_SECRET_SPECS){
  const item=byId(spec.id),row=registry.records.find(r=>r.id===spec.id);
  assert(item&&row&&isBookMysticSecret(item));
  assert.equal(item.system.cost.soul,spec.complexity);
  assert.equal(item.system.rank,Math.max(1,Math.ceil(spec.complexity/2)));
  assert.equal(row.name,item.name);assert.equal(row.state,"PARTIAL");
  if(Number(spec.id.split("-")[1])>=11){assert.equal(item.system.manualResolution,true);assert.equal(item.system.prepared,false);assert.equal(row.locator,item.system.sourceLocator);assert.deepEqual(row.assets,[]);}
 }
});
test("all schools use canonical seeds without a world import; no foreign spells in awards",()=>{
 for(const school of Object.keys(MYSTIC_PATH_PAGES)){
  const {p,a}=fixture(school),preview=previewMysticSecretAward(a,p,spells);
  assert(isBookMysticPath(p));assert(preview.allowed,preview.reason);
  assert.equal(preview.options.length,MYSTIC_SECRET_SPECS.filter(x=>x.school===school).length);
  assert(preview.options.every(o=>byId(o.value).system.mystery===school));
  const other=MYSTIC_SECRET_SPECS.find(s=>s.school!==school);
  assert.equal(planMysticSecretAward(a,p,spells,other.id).allowed,false);
 }
});
test("rank 1 may know but cannot treat complexity 3 as rank-ready",()=>{
 const {p,a}=fixture("Пыль");
 const preview=previewMysticSecretAward(a,p,spells);
 assert.equal(preview.options.filter(x=>x.complexity===3).length,2);
 assert(preview.options.filter(x=>x.complexity===3).every(x=>!x.castingRankSufficient&&x.minimumRank===2));
 p.system.rank=2;
 assert(previewMysticSecretAward(a,p,spells).options.every(x=>x.castingRankSufficient));
});
test("manual cards never offer falsely automated cost or effects",()=>{
 for(const item of [...arts,...spells.filter(i=>Number(id(i).split("-")[1])>=11)]){
  assert.equal(item.system.manualResolution,true,item.name);
  assert.equal(item.system.prepared??false,false);
  assert.equal(item.system.effects?.length??0,0);
 }
 assert.equal(arts.find(i=>i.name==="Берсерк").system.cost.stam,null);
 assert.equal(arts.find(i=>i.name==="Великий Заряд").system.cost.stam,null);
 assert.equal(arts.find(i=>i.name==="Передышка").system.cost.stam,0);
});
test("one stamped grant and completion; reload and repeat do not issue twice in each school",()=>{
 for(const school of Object.keys(MYSTIC_PATH_PAGES)){
  const {a,p}=fixture(school,2,2);
  const choice=previewMysticSecretAward(a,p,spells).options[0];
  const planned=planMysticSecretAward(a,p,spells,choice.value);
  const before=JSON.stringify(planned.sourceItem),created=buildMysticSpellItem(planned.sourceItem,p);
  assert.equal(JSON.stringify(planned.sourceItem),before);
  assert.equal(created.system.prepared,false);created.id="learned-"+choice.value;a.items.push(created);
  const preview=previewMysticSecretAward(a,p,spells);
  assert.equal(preview.reason,"incomplete-grant-recover-first");
  const restored=structuredClone(a),path=restored.items[0];
  const recovery=previewMysticSecretRecovery(restored,path);
  assert(recovery.allowed,recovery.reason);
  const plan=planMysticSecretCompletion(restored,path,recovery.recoveryItem);
  assert(plan.allowed,plan.reason);
  path.flags["hk-rpg"].pathAdvancement=plan.update["flags.hk-rpg.pathAdvancement"];
  assert.equal(mysticSecretState(path).pending,1);
  assert.equal(planMysticSecretCompletion(restored,path,recovery.recoveryItem).allowed,false);
  restored.items.splice(1,1);
  assert.equal(planMysticSecretAward(restored,path,spells,choice.value).allowed,false);
 }
});
test("spoofed metadata and corrupted stamps/foreign school history fail closed",()=>{
 const {p,a}=fixture("Шпиль");
 const choice=previewMysticSecretAward(a,p,spells).options[0],source=byId(choice.value);
 for(const mutate of [s=>s.system.cost.soul=9,s=>s.system.manualResolution=false,s=>s.system.mystery="Шип",s=>s.system.sourceLocator="с. 1",s=>s.system.techniqueKind="pathAbility",s=>s.flags["hk-rpg"].sourceKey="forged"]){
  const fake=structuredClone(source);mutate(fake);assert.equal(isBookMysticSecret(fake),false);
 }
 const created=buildMysticSpellItem(source,p);created.id="bad";created.flags["hk-rpg"].mysticSecretAward.contentId="spell-0001";a.items.push(created);
 assert.equal(previewMysticSecretAward(a,p,spells).reason,"invalid-stamped-secret");
 a.items.pop();
 const bloom=byId("spell-0001");p.flags["hk-rpg"].pathAdvancement={pendingMysticSecrets:0,secretAwards:[{contentId:id(bloom),name:bloom.name,itemId:"foreign"}]};
 assert.equal(mysticSecretState(p).valid,false);
});
test("known unstamped name and duplicate grant do not become new copies",()=>{
 const {a,p}=fixture("Плащ",2,2);
 const first=previewMysticSecretAward(a,p,spells).options[0];
 a.items.push({id:"old",type:"spell",name:first.name.toLocaleUpperCase("ru-RU"),system:{prepared:false},flags:{}});
 assert(!previewMysticSecretAward(a,p,spells).options.some(x=>x.value===first.value));
 const next=previewMysticSecretAward(a,p,spells).options.slice(0,2);
 for(const [i,opt] of next.entries())a.items.push({...buildMysticSpellItem(byId(opt.value),p),id:"copy-"+i});
 assert.equal(previewMysticSecretAward(a,p,spells).reason,"multiple-incomplete-grants");
 assert.equal(previewMysticSecretRecovery(a,p).allowed,false);
});
test("no pending rank or detached/NPC actor cannot learn",()=>{
 const {a,p}=fixture("Шип",1,0);
 assert.equal(previewMysticSecretAward(a,p,spells).allowed,false);
 p.flags["hk-rpg"].pathAdvancement.pendingMysticSecrets=2;
 assert.equal(previewMysticSecretAward(a,p,spells).allowed,false);
 p.flags["hk-rpg"].pathAdvancement.pendingMysticSecrets=1;
 assert.equal(previewMysticSecretAward({...a,items:[]},p,spells).allowed,false);
 assert.equal(previewMysticSecretAward({...a,system:{kind:"npc"}},p,spells).allowed,false);
});
