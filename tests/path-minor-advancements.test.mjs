import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {minorAdvancementState,minorAdvancementEffects,minorAdvancementDerivedBonuses,
 previewMinorAdvancement,planMinorAdvancement,describeMinorAward}
 from "../module/mechanics/path-minor-advancements.js";
import {calculateEffectiveSystem} from "../module/mechanics/effects.js";
import {pathPoolContribution,planPathAdvancement} from "../module/mechanics/path-advancement.js";

const raw=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const paths=JSON.parse(raw("data/rules-core.json")).items.path;
const path=(category="martial",rank=2,waived=1,pending=1)=>{
 const seed=paths.find(item=>item.system.category===category);
 return {id:"path-a",name:seed.name,type:"path",
  system:{...structuredClone(seed.system),rank},flags:{"hk-rpg":{
   pathAdvancement:{waivedPoolRanks:waived,pendingMinorAdvancements:pending}
  }}};
};
const actor=(p,{kind="character",speed=5,stat=3,half=0}={})=>{
 const a={items:[p],system:{
  kind,stats:{pow:{value:stat,half},grace:{value:3,half:0},
   shell:{value:3,half:0},insight:{value:3,half:0}},
  pools:{heart:{value:7,max:7},stam:{value:3,max:3},
   soul:{value:3,max:3},satiety:{value:10,max:20}},
  meta:{size:"medium",speed,hunger:4,fright:1,appeal:1,
   marks:{value:3,max:3}},skills:{}
 }};
 a.system.effective=calculateEffectiveSystem(a);
 return a;
};
const grant=(a,p,choice)=>{
 const planned=planMinorAdvancement(a,p,choice);
 assert(planned.allowed,planned.reason??choice);
 p.flags["hk-rpg"].pathAdvancement=planned.update["flags.hk-rpg.pathAdvancement"];
 a.system.effective=calculateEffectiveSystem(a);
 return planned;
};
test("all 15 Paths share the four source-book numerical Minor Advancement choices",()=>{
 assert.equal(paths.length,15);
 for(const seed of paths){
  const p={id:"x",type:"path",name:seed.name,system:{...seed.system,rank:2},
   flags:{"hk-rpg":{pathAdvancement:{waivedPoolRanks:1,pendingMinorAdvancements:1}}}};
  const a=actor(p);
  const preview=previewMinorAdvancement(a,p);
  assert(preview.allowed,seed.name+" "+preview.reason);
  assert.deepEqual(preview.options.map(o=>o.value),
   ["stat:pow","stat:grace","stat:shell","stat:insight","speed","carry","tech"]);
 }
});
test("pending Minor Advancement is not a free effect, and no base Actor write happens",()=>{
 const p=path(),a=actor(p);
 const original=structuredClone(a.system.stats);
 const before=calculateEffectiveSystem(a);
 assert.equal(before.stats.pow.value,3);
 assert.equal(before.meta.speed,5);
 assert.deepEqual(minorAdvancementDerivedBonuses(a),{carry:0,techSlots:0});
 const plan=planMinorAdvancement(a,p,"stat:pow");
 assert.equal(plan.allowed,true);
 assert.equal(plan.update["flags.hk-rpg.pathAdvancement"].pendingMinorAdvancements,0);
 assert.equal(plan.update["flags.hk-rpg.pathAdvancement"].minorAwards[0].kind,"stat");
 assert.equal(plan.update["system.rank"],undefined);
 assert.deepEqual(a.system.stats,original);
 assert.equal(p.flags["hk-rpg"].pathAdvancement.pendingMinorAdvancements,1);
});
test("stat award +0.5 rolls two halves into a whole, never alters the source base stat",()=>{
 const p=path("martial",3,2,2),a=actor(p);
 const stats=structuredClone(a.system.stats);
 grant(a,p,"stat:pow");
 assert.deepEqual(a.system.effective.stats.pow,{value:3,half:1});
 grant(a,p,"stat:pow");
 assert.deepEqual(a.system.effective.stats.pow,{value:4,half:0});
 assert.deepEqual(a.system.stats,stats);
 assert.equal(minorAdvancementState(p).pending,0);
 assert.equal(minorAdvancementState(p).awards.length,2);
 assert.equal(previewMinorAdvancement(a,p).reason,"no-pending-minor-advancement");
 assert.equal(planMinorAdvancement(a,p,"stat:pow").allowed,false);
 assert.match(describeMinorAward({kind:"stat",stat:"pow"}),/Мощь/);
});
test("main characteristic 7 is a cap, allowing 6.5 -> 7 and refusing further awards",()=>{
 const p=path("mystic",3,2,2),a=actor(p,{stat:6,half:1});
 assert(previewMinorAdvancement(a,p).options.some(o=>o.value==="stat:pow"));
 grant(a,p,"stat:pow");
 assert.deepEqual(a.system.effective.stats.pow,{value:7,half:0});
 const plan=planMinorAdvancement(a,p,"stat:pow");
 assert.equal(plan.allowed,false);
 assert.equal(plan.reason,"invalid-minor-choice");
 assert.equal(minorAdvancementState(p).pending,1);
 assert.equal(pathPoolContribution(p),1);
});
test("Speed +1 respects cap 7 and never increases current stamina or soul",()=>{
 const p=path(),a=actor(p,{speed:6});
 const pools=structuredClone(a.system.pools);
 grant(a,p,"speed");
 assert.equal(a.system.effective.meta.speed,7);
 assert.deepEqual(a.system.pools,pools);
 assert(!previewMinorAdvancement(a,p).allowed);
 const p2=path("martial",3,2,2),a2=actor(p2,{speed:6});
 grant(a2,p2,"speed");
 assert(!previewMinorAdvancement(a2,p2).options.some(o=>o.value==="speed"));
});
test("Speed with temporary condition is not granted while a 7-cap could be hidden",()=>{
 const p=path(),a=actor(p,{speed:7});
 a.system.effective.meta.speed=5;
 a.system.effective.effects.push({key:"meta.speed",sourceType:"condition",value:-2});
 assert(!previewMinorAdvancement(a,p).options.some(o=>o.value==="speed"));
 const p2=path(),a2=actor(p2,{speed:5});
 a2.system.effective.effects.push({key:"meta.speed",sourceType:"condition",value:-1});
 assert(!previewMinorAdvancement(a2,p2).options.some(o=>o.value==="speed"));
});
test("Carry and slot awards are separately derived and not consumed twice",()=>{
 const p=path("mystic",3,2,2),a=actor(p);
 grant(a,p,"carry");
 grant(a,p,"tech");
 assert.deepEqual(minorAdvancementDerivedBonuses(a),{carry:1,techSlots:1});
 assert.equal(a.system.effective.meta.speed,5);
 assert.equal(a.system.stats.insight.value,3);
 assert.equal(minorAdvancementEffects(a.system,p).length,0);
 assert.equal(minorAdvancementState(p).pending,0);
 const actorCode=raw("module/documents/actor.js");
 assert(actorCode.includes("Math.floor(rawPow)+s.effective.attributeTraits.carryBonus+minorBonuses.carry"));
 assert(actorCode.includes("Math.floor(insight)+minorBonuses.techSlots"));
});
test("rank-up after the first resolved minor can queue the next, preserving the first",()=>{
 const p=path("martial",2,1,1),a=actor(p);
 grant(a,p,"carry");
 a.system.effective.pools.stam.max=7;
 const rank=planPathAdvancement(a,p,"minor-manual");
 assert.equal(rank.allowed,true);
 const record=rank.update["flags.hk-rpg.pathAdvancement"];
 assert.equal(record.waivedPoolRanks,2);
 assert.equal(record.pendingMinorAdvancements,1);
 assert.deepEqual(record.minorAwards,[{kind:"carry",atRank:2}]);
 p.system.rank=3;p.flags["hk-rpg"].pathAdvancement=record;
 assert.equal(minorAdvancementState(p).valid,true);
 assert.equal(minorAdvancementDerivedBonuses(a).carry,1);
});
test("waiving a rank never increases soul/stamina but preserves +1 mark per Rank",()=>{
 const p=path("mystic",3,2,2),a=actor(p);
 const before=calculateEffectiveSystem(a);
 assert.equal(before.pools.soul.max,4);
 assert.equal(before.meta.marks.max,6);
 grant(a,p,"tech");
 assert.equal(a.system.effective.pools.soul.max,4);
 assert.equal(a.system.effective.meta.marks.max,6);
});
test("malformed progression history or unsupported types fail closed without phantom effects",()=>{
 const p=path(),a=actor(p);
 const before=JSON.stringify(a.system);
 const invalid=[
  {waivedPoolRanks:0,pendingMinorAdvancements:1},
  {waivedPoolRanks:1,pendingMinorAdvancements:2},
  {waivedPoolRanks:1,pendingMinorAdvancements:0,minorAwards:[{kind:"free-soul"}]},
  {waivedPoolRanks:1,pendingMinorAdvancements:0,minorAwards:[{kind:"stat",stat:"luck"}]},
  {waivedPoolRanks:1,pendingMinorAdvancements:0,minorAwards:[{kind:"speed",atRank:9}]},
  {waivedPoolRanks:1,pendingMinorAdvancements:0,minorAwards:[{kind:"tech"},{kind:"carry"}]},
  {waivedPoolRanks:1,pendingMinorAdvancements:"1"},
  {waivedPoolRanks:-1,pendingMinorAdvancements:0}
 ];
 for(const record of invalid){
  p.flags["hk-rpg"].pathAdvancement=record;
  assert.equal(minorAdvancementState(p).valid,false,JSON.stringify(record));
  assert.equal(previewMinorAdvancement(a,p).allowed,false);
  assert.deepEqual(minorAdvancementEffects(a.system,p),[]);
  assert.deepEqual(minorAdvancementDerivedBonuses(a),{carry:0,techSlots:0});
 }
 assert.equal(JSON.stringify(a.system),before);
});
test("pending grants are available only to an embedded, book-backed Path on a character",()=>{
 const p=path(),a=actor(p);
 assert.equal(previewMinorAdvancement({...a,items:[]},p).allowed,false);
 assert.equal(previewMinorAdvancement(actor(p,{kind:"npc"}),p).allowed,false);
 p.type="trait";
 assert.equal(previewMinorAdvancement(a,p).allowed,false);
 p.type="path";p.system.sourceLocator="";
 assert.equal(previewMinorAdvancement(a,p).allowed,false);
 p.system.sourceLocator="The Unofficial Hollow Knight RPG RUS v1.8, с. 29";
 p.system.rank=4;
 assert.equal(previewMinorAdvancement(a,p).allowed,false);
});
test("unsupported or capped choice never spends pending or alters Actor",()=>{
 const p=path(),a=actor(p,{speed:7,stat:7});
 const old=JSON.stringify({p,a});
 for(const choice of ["stat:pow","speed","weapon-quality","stat:luck","",null]){
  const plan=planMinorAdvancement(a,p,choice);
  assert.equal(plan.allowed,false,String(choice));
  assert(!plan.update);
 }
 assert.equal(JSON.stringify({p,a}),old);
});
test("resolved awards are inert on creature/NPC statblocks and do not touch base values",()=>{
 const p=path(),a=actor(p);
 grant(a,p,"stat:pow");
 const npc=actor(p,{kind:"creature"});
 assert.equal(minorAdvancementEffects(npc.system,p).length,0);
 assert.deepEqual(minorAdvancementDerivedBonuses(npc),{carry:0,techSlots:0});
 assert.equal(npc.system.effective.stats.pow.value,3);
});
test("UI is active-GM only, double-confirmed, stale-guarded and only writes one embedded Path",()=>{
 const ui=raw("module/ui/path-minor-advancement-ui.js");
 const sheet=raw("module/sheets/actor-sheet.js");
 const tpl=raw("templates/actor-bug-sheet.hbs");
 const shared=raw("module/ui/milestone-ui.js");
 assert(ui.includes("withProgressionLock(actor,async allowed=>"));
 assert(shared.includes("game.user?.isGM===true")&&shared.includes("game.users?.activeGM?.id===game.user.id")&&shared.includes("busy.has(actor.uuid)"));
 assert(ui.includes("if(!allowed()||!actor.isOwner"));
 assert(ui.includes("Dialog.prompt(")&&ui.includes("Dialog.confirm("));
 assert(ui.includes("defaultYes:false"));
 assert(ui.includes("current.snapshotId!==before.snapshotId"));
 assert(ui.includes("await path.update(structuredClone(current.update))"));
 assert(ui.includes("actor.items.get(path.id)?.flags")&&ui.includes("!==expected"));
 assert(!ui.includes("actor.update("));
 assert(!ui.includes("new Roll("));
 assert(sheet.includes(".hk-resolve-minor-advancement"));
 assert(tpl.includes('class="hk-resolve-minor-advancement"'));
 assert(tpl.includes("Полученные Малые Продвижения"));
 assert(raw("module/mechanics/effects.js").includes("minorAdvancementEffects(actorSystem,item)"));
});
