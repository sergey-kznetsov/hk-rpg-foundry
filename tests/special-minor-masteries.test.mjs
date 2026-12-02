import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {masteryProfiles,masteryBonuses,planMasteryExample} from "../module/mechanics/mastery-rules.js";
import {specialMinorHistory,specialMinorOptions,specialMinorProfiles,validSpecialMinorAward} from "../module/mechanics/special-minor-advancements.js";
import {readMilestone,planMilestone,milestoneBaseline} from "../module/mechanics/milestone-progression.js";
import {minorAdvancementState,previewMinorAdvancement,planMinorAdvancement,describeMinorAward} from "../module/mechanics/path-minor-advancements.js";
const ns="hk-rpg",book=JSON.parse(readFileSync(new URL("../data/rules-core.json",import.meta.url),"utf8"));
const trait=(sourceId,id,selection={})=>{const s=book.items.trait.find(i=>i.system.traitSpec?.sourceId===sourceId);return {...structuredClone(s),id,type:"trait",system:{...structuredClone(s.system),traitSelection:selection}};};
const path=()=>{const p=book.items.path.find(i=>i.name==="Гвоздь");return {...structuredClone(p),id:"path1",type:"path",system:{...structuredClone(p.system),rank:3},flags:{[ns]:{pathAdvancement:{waivedPoolRanks:2,pendingMinorAdvancements:2}}}};};
const proficiency=(name,mastery,rank=3)=>({name,rank,skills:[mastery,"А","Б","В"],...(rank===3?{mastery}:{})});
function actor(items=[],prof=[]){
 return {isOwner:true,items,flags:{[ns]:{proficiencies:prof}},system:{kind:"character",meta:{size:"medium",speed:4},effective:{stats:{pow:{value:3,half:0},shell:{value:3,half:0}},meta:{speed:4},pools:{stam:{max:4}},effects:[]}}};
}
const save=(a,plan)=>{assert(plan.ok,plan.reason);for(const [k,v] of Object.entries(plan.updates))a.flags[ns][k.split(".").at(-1)]=structuredClone(v);return plan;};
const grant=(a,p,k)=>{const plan=planMinorAdvancement(a,p,k);assert(plan.allowed,plan.reason);p.flags[ns].pathAdvancement=structuredClone(plan.update["flags.hk-rpg.pathAdvancement"]);return plan;};
const profile=(a,id)=>specialMinorProfiles(a).find(p=>p.id===id);
const choices=a=>specialMinorOptions(a).map(o=>o.key);
test("rank 1/2 or mere skill rank never grants an example bonus",()=>{
 const a=actor([],[proficiency("Солдат","Атлетика",2)]);assert.deepEqual(masteryBonuses(a),{carry:0,supplies:0,senseRange:0});
 assert.equal(planMasteryExample(a,"Солдат","Атлетика").ok,false);
 a.flags[ns].proficiencies=[proficiency("Солдат","Атлетика")];
 assert.equal(masteryBonuses(a).carry,0);assert.equal(masteryProfiles(a)[0].selected,false);
});
test("confirm book example explicitly; athletics +2 once, no other changes",()=>{
 const a=actor([],[proficiency("Солдат","Атлетика"),proficiency("Другой","Атлетика")]);const old=JSON.stringify(a.system);
 save(a,planMasteryExample(a,"солдат","атлетика"));assert.equal(masteryBonuses(a).carry,2);
 assert.equal(planMasteryExample(a,"Солдат","Атлетика").ok,false);
 assert.equal(planMasteryExample(a,"Другой","Атлетика").ok,false);
 assert.equal(JSON.stringify(a.system),old);
 // Even legacy duplicated active examples never stack.
 a.flags[ns].proficiencies[1].masteryRule="book-example";assert.equal(masteryBonuses(a).carry,2);
});
test("survival, perception and manual mastery examples remain distinct",()=>{
 const a=actor([],[proficiency("Охотник","Выживание"),proficiency("Наблюдатель","Восприятие"),proficiency("Лекарь","Медицина")]);
 for(const p of a.flags[ns].proficiencies)save(a,planMasteryExample(a,p.name,p.mastery));
 assert.deepEqual(masteryBonuses(a),{carry:0,supplies:1,senseRange:2});
 assert.match(masteryProfiles(a).find(p=>p.key==="medicine").example,/последние два раунда/);
});
test("custom skill and malformed mastery require GM, NPC or nonowner cannot activate",()=>{
 const a=actor([],[proficiency("Свое","constructor")]);assert.equal(planMasteryExample(a,"Свое","constructor").ok,false);
 a.flags[ns].proficiencies=[proficiency("Солдат","Атлетика")];a.isOwner=false;assert.equal(planMasteryExample(a,"Солдат","Атлетика").ok,false);
 a.isOwner=true;a.system.kind="npc";assert.deepEqual(masteryBonuses(a),{carry:0,supplies:0,senseRange:0});
 a.system.kind="character";a.flags[ns].proficiencies[0].mastery="Медицина";assert.equal(masteryProfiles(a).length,0);
});
test("one natural-quality award increases all weapons of one source trait and no other trait",()=>{
 const jaw=trait("trait-src-001","jaw"),claw=trait("trait-src-019","claw");
 const a=actor([jaw,claw]);save(a,milestoneBaseline(a,0));const before=JSON.stringify(a.items);
 assert.equal(profile(a,"jaw").qualityMax,1);
 save(a,planMilestone(a,1,{key:"naturalQuality:jaw"}));
 assert.equal(profile(a,"jaw").qualityMax,2);assert.equal(profile(a,"claw").qualityMax,1);
 assert.equal(readMilestone(a).last,1);assert.equal(planMilestone(a,1,{key:"naturalQuality:claw"}).ok,false);
 assert.equal(JSON.stringify(a.items),before);
});
test("Path and milestone consume the same natural quality cap and never overwrite base quality",()=>{
 const jaw=trait("trait-src-001","jaw"),p=path(),a=actor([jaw,p]);save(a,milestoneBaseline(a,0));
 save(a,planMilestone(a,1,{key:"naturalQuality:jaw"}));const q=grant(a,p,"naturalQuality:jaw");
 assert.equal(profile(a,"jaw").qualityMax,3);assert.equal(profile(a,"jaw").qualityBonus,2);
 assert.equal(minorAdvancementState(p).pending,1);assert.match(describeMinorAward(q.award),/Качество/);
 assert.equal(planMinorAdvancement(a,p,"naturalQuality:jaw").allowed,false);
 assert(!choices(a).includes("naturalQuality:jaw"));
});
test("quality target is exact embedded ID; replaced trait never inherits the award",()=>{
 const jaw=trait("trait-src-001","jaw"),a=actor([jaw]);save(a,milestoneBaseline(a,0));save(a,planMilestone(a,1,{key:"naturalQuality:jaw"}));
 a.items=[trait("trait-src-001","replacement")];assert.equal(profile(a,"replacement").qualityMax,1);assert.equal(profile(a,"jaw"),undefined);
 assert.equal(readMilestone(a).last,1);
});
test("blocking arms base is shell half rounded up, temporary damage cannot hide cap",()=>{
 const arms=trait("trait-src-121","arms"),a=actor([arms]);save(a,milestoneBaseline(a,0));
 assert.equal(profile(a,"arms").qualityMax,2);
 a.system.effective.effects=[{key:"stats.shell.value",sourceType:"condition"}];assert(!choices(a).includes("naturalQuality:arms"));
 a.system.effective.effects=[];save(a,planMilestone(a,1,{key:"naturalQuality:arms"}));assert.equal(profile(a,"arms").qualityMax,3);
 a.system.effective.stats.shell={value:7,half:0};assert.equal(profile(a,"arms").qualityMax,4);assert(!choices(a).includes("naturalQuality:arms"));
});
test("natural modifiers reuse known IDs, no Threaded, Balanced only projectile, no free duplicate",()=>{
 const p=path(),jaw=trait("trait-src-001","jaw"),projectile=trait("trait-src-006","shot"),a=actor([p,jaw,projectile]);
 assert(!choices(a).some(k=>k.includes("weapon-threaded")));assert(!choices(a).includes("naturalModification:jaw:weapon-balanced"));
 // Natural Projectile requires a child; make that selection explicit.
 const sub=trait("trait-src-009","heavy-shot",{parentId:"shot"});sub.system.isSubtrait=true;
 a.items.push(sub);
 assert(choices(a).includes("naturalModification:shot:weapon-balanced"));
 const award=grant(a,p,"naturalModification:jaw:weapon-heavy");
 assert.equal(award.award.modification,"weapon-heavy");assert.match(profile(a,"jaw").detail,/не входит в Нагрузку/);
 assert(!choices(a).some(k=>k.startsWith("naturalModification:jaw:")));
 assert.equal(minorAdvancementState(p).pending,1);
});
test("limited-use increase consumes one minor, keyed by source trait or confirmed mastery",()=>{
 const p=path(),pheromone=trait("trait-src-077","pheromone"),a=actor([p,pheromone],[proficiency("Знать","Этичность")]);
 save(a,milestoneBaseline(a,0));assert.equal(profile(a,"pheromone").limit,1);
 assert(!choices(a).includes("limitedUse:mastery-etiquette"));save(a,planMasteryExample(a,"Знать","Этичность"));
 save(a,planMilestone(a,1,{key:"limitedUse:pheromone"}));grant(a,p,"limitedUse:mastery-etiquette");
 assert.equal(profile(a,"pheromone").limit,2);assert.equal(profile(a,"mastery-etiquette").limit,2);
 assert.equal(minorAdvancementState(p).pending,1);
});
test("source-aware validation rejects unsupported modifiers and inconsistent history",()=>{
 const a=actor([trait("trait-src-001","jaw")]);save(a,milestoneBaseline(a,0));
 const fake={kind:"naturalModification",sourceId:"trait-src-001",targetId:"jaw",label:"Челюсти",modification:"weapon-threaded"};
 assert.equal(validSpecialMinorAward(fake),false);assert.equal(validSpecialMinorAward({...fake,modification:"weapon-balanced"}),false);
 a.flags[ns].milestoneProgression={base:0,last:1,awards:[{milestone:1,award:fake}],pathClaims:[]};
 assert.equal(specialMinorHistory(a).ok,false);assert.equal(readMilestone(a).ok,false);assert.deepEqual(specialMinorOptions(a),[]);
});
