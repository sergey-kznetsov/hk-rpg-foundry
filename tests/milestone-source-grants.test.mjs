import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {verifiedWizardSourceItems} from "../module/mechanics/character-wizard-source-catalog.js";
import {readMilestone,milestoneBaseline,planMilestone,milestonePathCredit,planMilestonePathClaim,planMilestonePathCompletion} from "../module/mechanics/milestone-progression.js";
import {previewMilestoneTechniques,planTechniqueReservation,planTechniqueRecovery,previewNewPaths,planNewPathReservation,planNewPathRecovery} from "../module/mechanics/milestone-source-grants.js";
import {pathPoolContribution} from "../module/mechanics/path-advancement.js";
import {previewMysticSecretAward} from "../module/mechanics/mystic-secret-awards.js";
import {previewMinorAdvancement} from "../module/mechanics/path-minor-advancements.js";
const json=p=>JSON.parse(readFileSync(new URL("../data/"+p+".json",import.meta.url),"utf8"));
const catalog=verifiedWizardSourceItems({registry:json("content-registry"),books:[{seed:"items-core",data:json("items-core")},{seed:"rules-core",data:json("rules-core")}],types:new Set(["art","spell","path"])});
const ns="hk-rpg",id="A123456789012345",id2="B123456789012345",id3="C123456789012345";
const source=(type,name)=>catalog.find(i=>i.type===type&&i.name===name);
const cid=i=>i.flags[ns].contentId;
function fixture(base=1){
 const path={...structuredClone(source("path","Гвоздь")),id:"starting-path"};
 const a={isOwner:true,system:{kind:"character",meta:{speed:4},effective:{pools:{stam:{max:4},soul:{max:3}},stats:{pow:{value:3,half:0}},meta:{speed:4},effects:[]}},items:[path],flags:{[ns]:{proficiencies:[{name:"Солдат",rank:1,skills:["Тактика","Медицина","Атлетика","Обман"]}]}}};
 const save=p=>{assert.equal(p.ok,true,p.reason);for(const [k,v] of Object.entries(p.updates))a.flags[ns][k.split(".").at(-1)]=structuredClone(v);return p;};
 const embed=copy=>{const i={...structuredClone(copy),id:copy._id};a.items.push(i);return i;};
 save(milestoneBaseline(a,base));
 return {a,save,embed,path};
}
const art=()=>source("art","Передышка"),choice=()=>({proficiency:"Солдат",contentId:cid(art())});
const newPath=()=>source("path","Цветение");
function awardRank(f,n=2){f.save(planMilestone(f.a,n,{kind:"rank",name:"Солдат"}));}
test("even milestone alternative is available only in place of rank 2, not a free grant",()=>{
 const f=fixture(0);assert.equal(previewMilestoneTechniques(f.a,catalog).ok,false);
 f.save(planMilestone(f.a,1,{key:"carry"}));
 const p=previewMilestoneTechniques(f.a,catalog);assert(p.ok);assert(p.options.some(o=>o.contentId===cid(art())));
 assert(p.options.every(o=>o.type==="art"));assert.equal(planTechniqueReservation(f.a,3,choice(),catalog,id).ok,false);
 f.a.flags[ns].proficiencies[0].rank=2;assert.equal(previewMilestoneTechniques(f.a,catalog).ok,false);
});
test("reserve only; no proficiency bonus, no next milestone or path credit before completion",()=>{
 const f=fixture(),prior=JSON.stringify(f.a.flags[ns].proficiencies);
 const p=f.save(planTechniqueReservation(f.a,2,choice(),catalog,id));
 assert.equal(readMilestone(f.a).last,1);assert.equal(milestonePathCredit(f.a).credit,null);assert.equal(f.a.items.length,1);
 assert.equal(JSON.stringify(f.a.flags[ns].proficiencies),prior);
 assert.equal(planMilestone(f.a,2,{kind:"rank",name:"Солдат"}).ok,false);
 assert.equal(planTechniqueReservation(f.a,2,choice(),catalog,id2).ok,false);
 assert.equal(p.award.itemId,id);
});
test("retry same embedded ID; complete once without changing skill rank or adding slot",()=>{
 const f=fixture();f.save(planTechniqueReservation(f.a,2,choice(),catalog,id));
 const p=planTechniqueRecovery(f.a,catalog);assert.equal(p.stage,"create");assert.equal(p.copy._id,id);assert.equal(p.copy.system.prepared,false);
 assert.deepEqual(planTechniqueRecovery(f.a,catalog).copy,p.copy);
 const i=f.embed(p.copy);
 const recovered=planTechniqueRecovery(f.a,[]);assert.equal(recovered.stage,"complete");assert.equal(recovered.item.id,id);
 f.save(recovered);assert.equal(readMilestone(f.a).last,2);assert.equal(f.a.flags[ns].proficiencies[0].rank,1);assert.equal(milestonePathCredit(f.a).credit,2);
 assert.equal(planTechniqueRecovery(f.a,catalog).ok,false);
 assert.equal(planTechniqueReservation(f.a,2,choice(),catalog,id2).ok,false);assert.equal(f.a.items.length,2);
});
test("history blocks reacquisition after deletion at a later milestone",()=>{
 const f=fixture(5);f.save(planTechniqueReservation(f.a,6,choice(),catalog,id));f.embed(planTechniqueRecovery(f.a,catalog).copy);f.save(planTechniqueRecovery(f.a,[]));
 f.a.items.pop();f.save(planMilestone(f.a,7,{key:"carry"}));
 assert.equal(planTechniqueReservation(f.a,8,choice(),catalog,id2).ok,false);
});
test("known names, abilities, foreign school and mutable world Item cannot be granted",()=>{
 const f=fixture();const p=previewMilestoneTechniques(f.a,catalog);
 const ability=source("art","Пробитие защиты"),spell=source("spell","Ракета");
 assert.equal(planTechniqueReservation(f.a,2,{...choice(),contentId:cid(ability)},catalog,id).ok,false);
 assert.equal(planTechniqueReservation(f.a,2,{...choice(),contentId:cid(spell)},catalog,id).ok,false);
 const fake={...structuredClone(art()),id:"world-item"};assert.equal(planTechniqueReservation(f.a,2,choice(),[fake],id).ok,false);
 f.a.items.push({id:"known",name:art().name.toLocaleUpperCase("ru-RU"),type:"art",system:{}});
 assert(!previewMilestoneTechniques(f.a,catalog).options.some(o=>o.contentId===cid(art())));
});
test("mystic can learn own-school Secret with rank requirement kept distinct",()=>{
 const f=fixture();f.a.items.push({...structuredClone(source("path","Пыль")),id:"dust"});
 const p=previewMilestoneTechniques(f.a,catalog),secret=source("spell","Стирание памяти");
 assert(p.options.some(o=>o.contentId===cid(secret)&&o.minimumRank===2));
 assert(!p.options.some(o=>o.contentId===cid(source("spell","Ракета"))));
});
test("conflicting reserved IDs, changed proficiency and changed stamp block recovery",()=>{
 const f=fixture();f.save(planTechniqueReservation(f.a,2,choice(),catalog,id));const copy=planTechniqueRecovery(f.a,catalog).copy;
 f.a.items.push({id,name:"wrong",type:"gear"});assert.equal(planTechniqueRecovery(f.a,catalog).ok,false);f.a.items.pop();
 f.a.flags[ns].proficiencies[0].rank=2;assert.equal(planTechniqueRecovery(f.a,catalog).ok,false);f.a.flags[ns].proficiencies[0].rank=1;
 const i=f.embed(copy);i.flags[ns].milestoneTechniqueAward.contentId="art-9999";assert.equal(planTechniqueRecovery(f.a,catalog).ok,false);
});
test("new Path needs the same finite credit as ranking an existing Path",()=>{
 const f=fixture();assert.equal(previewNewPaths(f.a,catalog).ok,false);awardRank(f);
 const p=previewNewPaths(f.a,catalog);assert(p.ok);assert.equal(p.options.length,14);
 assert(!p.options.some(o=>o.name==="Гвоздь"));
 const reserve=f.save(planNewPathReservation(f.a,cid(newPath()),"pool",catalog,id2));
 assert.equal(reserve.claim.milestone,2);assert.equal(planMilestonePathClaim(f.a,f.path,"pool").ok,false);
 assert.equal(planNewPathReservation(f.a,cid(source("path","Пыль")),"pool",catalog,id3).ok,false);
 assert.equal(planMilestone(f.a,3,{key:"tech"}).ok,false);
});
test("new mystic Path rank 1, one notch via existing path count, one pool bonus and one pending Secret",()=>{
 const f=fixture();awardRank(f);f.save(planNewPathReservation(f.a,cid(newPath()),"pool",catalog,id2));
 const plan=planNewPathRecovery(f.a,catalog);assert.equal(plan.stage,"create");assert.equal(plan.copy._id,id2);
 assert.equal(plan.copy.system.rank,1);assert.equal(plan.copy.flags[ns].pathAdvancement.pendingMysticSecrets,1);
 const item=f.embed(plan.copy);assert.equal(pathPoolContribution(item),1);
 assert.equal(previewMysticSecretAward(f.a,item,catalog).reason,"finish-new-path-first");
 const recovery=planNewPathRecovery(f.a,[]);assert.equal(recovery.stage,"complete");f.save(recovery);
 assert.equal(milestonePathCredit(f.a).credit,null);assert.equal(planNewPathRecovery(f.a,catalog).ok,false);
 assert.equal(previewMysticSecretAward(f.a,item,catalog).allowed,true);
});
test("at pool cap new Path must waive bonus and award one Minor Advancement",()=>{
 const f=fixture();awardRank(f);f.a.system.effective.pools.soul.max=7;
 assert.equal(planNewPathReservation(f.a,cid(newPath()),"pool",catalog,id2).ok,false);
 f.save(planNewPathReservation(f.a,cid(newPath()),"minor-manual",catalog,id2));
 const plan=planNewPathRecovery(f.a,catalog);assert.equal(plan.copy.flags[ns].pathAdvancement.pendingMinorAdvancements,1);
 const item=f.embed(plan.copy);assert.equal(pathPoolContribution(item),0);
 assert.equal(previewMinorAdvancement(f.a,item).reason,"finish-new-path-first");
 f.save(planNewPathRecovery(f.a,[]));
 assert.equal(previewMinorAdvancement(f.a,item).allowed,true);
 assert.equal(milestonePathCredit(f.a).credit,null);
});
test("new Path recovery rejects modified grant; cannot reselect after deletion",()=>{
 const f=fixture();awardRank(f);f.save(planNewPathReservation(f.a,cid(newPath()),"pool",catalog,id2));
 const plan=planNewPathRecovery(f.a,catalog);const i=f.embed(plan.copy);i.flags[ns].pathAdvancement.waivedPoolRanks=1;
 assert.equal(planNewPathRecovery(f.a,[]).ok,false);i.flags[ns].pathAdvancement.waivedPoolRanks=0;f.save(planNewPathRecovery(f.a,[]));
 f.a.items.pop();f.save(planMilestone(f.a,3,{key:"carry"}));f.save(planMilestone(f.a,4,{kind:"new",name:"Охотник",skills:["А","Б","В","Г"]}));
 assert(!previewNewPaths(f.a,catalog).options.some(o=>o.sourceId===cid(newPath())));
});
test("pending new Path cannot silently switch mode if pool changes",()=>{
 const f=fixture();awardRank(f);f.save(planNewPathReservation(f.a,cid(newPath()),"pool",catalog,id2));
 f.a.system.effective.pools.soul.max=7;assert.equal(planNewPathRecovery(f.a,catalog).ok,false);
});
test("old journal remains valid, corrupt pending and NPC/non-owner fail closed",()=>{
 const f=fixture();assert(readMilestone(f.a).ok);f.a.isOwner=false;assert.equal(previewMilestoneTechniques(f.a,catalog).ok,false);
 f.a.isOwner=true;f.a.system.kind="npc";assert.equal(previewMilestoneTechniques(f.a,catalog).ok,false);
 f.a.system.kind="character";f.a.flags[ns].milestoneProgression.pendingTechnique={milestone:5,award:{}};
 assert.equal(readMilestone(f.a).ok,false);
});
