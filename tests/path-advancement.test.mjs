import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {pathPoolContribution,pathWaivedPoolRanks,previewPathAdvancement,planPathAdvancement}
 from "../module/mechanics/path-advancement.js";
import {calculateEffectiveSystem} from "../module/mechanics/effects.js";
const raw=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const seeded=JSON.parse(raw("data/rules-core.json")).items.path;
const path=(category="martial",rank=1)=>{
 const book=seeded.find(x=>x.system.category===category);
 return {type:"path",name:book.name,id:"path-"+category,
  system:{...structuredClone(book.system),rank},flags:{"hk-rpg":{}}};
};
const actor=(p,options={})=>{
 const type=p.system.category==="martial"?"stam":"soul";
 return {
  items:[p],system:{
   kind:options.kind??"character",
   effective:{pools:{stam:{max:options.stamMax??4},soul:{max:options.soulMax??4}}},
   pools:{stam:{max:options.baseStam??3,value:3},soul:{max:options.baseSoul??3,value:3}},
   stats:{pow:{value:3,half:0},grace:{value:3,half:0},shell:{value:3,half:0},insight:{value:3,half:0}},
   meta:{size:"medium",speed:6,hunger:4,fright:1,appeal:1,marks:{value:3,max:3}},
   skills:{}
  },type
 };
};
test("all 15 source Paths have valid rank-1 advancement preview, mapped to book pool",()=>{
 assert.equal(seeded.length,15);
 const seen=new Set();
 for(const src of seeded){
  const p={id:"path-1",type:"path",name:src.name,system:structuredClone(src.system),flags:{"hk-rpg":{}}};
  const a=actor(p);
  const preview=previewPathAdvancement(a,p);
  assert.equal(preview.allowed,true,src.name+" "+preview.reason);
  assert.equal(preview.nextRank,2);
  assert.equal(preview.marksBonusNextRank,1);
  assert.equal(preview.pool,p.system.category==="martial"?"stam":"soul");
  seen.add(p.system.category);
 }
 assert.deepEqual([...seen].sort(),["martial","mystic"]);
});
test("martial Rank 1 to 2 adds one Stamina max and one Notch with zero base Actor writes",()=>{
 const p=path(),a=actor(p),before=JSON.stringify({p,a});
 const plan=planPathAdvancement(a,p,"pool");
 assert.equal(plan.allowed,true);
 assert.equal(plan.update["system.rank"],2);
 assert.equal(plan.update["flags.hk-rpg.pathAdvancement"].waivedPoolRanks,0);
 assert.equal(plan.update["flags.hk-rpg.pathAdvancement"].history[0].mode,"pool");
 assert.equal(plan.update["flags.hk-rpg.pathAdvancement"].history[0].toPoolMax,5);
 assert.equal(JSON.stringify({p,a}),before);
 assert.equal(pathPoolContribution(p),1);
});
test("mystic Rank 1 to 2 offers spell reminder and can choose Minor Advancement",()=>{
 const p=path("mystic"),a=actor(p);
 const preview=previewPathAdvancement(a,p);
 assert.match(preview.mysticReminder,/Тайну/);
 const plan=planPathAdvancement(a,p,"minor-manual");
 assert.equal(plan.allowed,true);
 assert.equal(plan.update["system.rank"],2);
 assert.equal(plan.update["flags.hk-rpg.pathAdvancement"].waivedPoolRanks,1);
 assert.equal(plan.update["flags.hk-rpg.pathAdvancement"].pendingMinorAdvancements,1);
 assert.equal(plan.update["flags.hk-rpg.pathAdvancement"].pendingMysticSecrets,1);
 assert.equal(plan.update["flags.hk-rpg.pathAdvancement"].history[0].minorManual,true);
 p.system.rank=2;p.flags["hk-rpg"].pathAdvancement=plan.update["flags.hk-rpg.pathAdvancement"];
 assert.equal(pathPoolContribution(p),1); // Rank 2, 1 waived = +1 Soul
 assert.equal(preview.pool,"soul");
});
test("Soul/Stamina cap 7 forbids pool boost but allows explicit pending Minor Advancement",()=>{
 for(const category of ["martial","mystic"]){
  const p=path(category,2),a=actor(p,{stamMax:7,soulMax:7});
  const preview=previewPathAdvancement(a,p);
  assert.equal(preview.allowed,true);
  assert.equal(preview.options.length,1);
  assert.equal(preview.options[0].value,"minor-manual");
  assert.equal(planPathAdvancement(a,p,"pool").reason,"invalid-advancement-choice");
  const plan=planPathAdvancement(a,p,"minor-manual");
  assert.equal(plan.allowed,true);
  assert.equal(plan.nextRank,3);
  assert.equal(plan.update["flags.hk-rpg.pathAdvancement"].pendingMinorAdvancements,1);
  assert.equal(plan.update["flags.hk-rpg.pathAdvancement"].history[0].toPoolMax,7);
 }
});
test("max Rank 3 is a non-mutating hard stop; no free 4th rank",()=>{
 const p=path("mystic",3),a=actor(p);
 assert.equal(previewPathAdvancement(a,p).reason,"max-rank-3");
 assert.equal(planPathAdvancement(a,p,"pool").allowed,false);
 assert.equal(planPathAdvancement(a,p,"minor-manual").allowed,false);
});
test("invalid ranks, unbound Paths, missing source locator, corrupt history or category fail closed",()=>{
 const p=path(),a=actor(p);
 for(const r of [0,4,1.5,"2",null]){
  p.system.rank=r;
  assert.equal(previewPathAdvancement(a,p).allowed,false,String(r));
 }
 p.system.rank=1;
 p.system.category="unknown";
 assert.equal(previewPathAdvancement(a,p).allowed,false);
 p.system.category="martial";
 p.system.sourceLocator="";
 assert.equal(previewPathAdvancement(a,p).allowed,false);
 p.system.sourceLocator="RUS v1.8, с. 29";
 assert.equal(previewPathAdvancement({...a,items:[]},p).allowed,false);
 p.flags["hk-rpg"].pathAdvancement={history:Array(31).fill({})};
 assert.equal(planPathAdvancement(a,p,"pool").reason,"progression-history-full");
});
test("invalid waivers cannot grant extra pool bonuses or advance",()=>{
 const p=path("martial",2),a=actor(p);
 for(const x of [-1,1.5,"1",3]){
  p.flags["hk-rpg"].pathAdvancement={waivedPoolRanks:x};
  assert.equal(pathWaivedPoolRanks(p),null);
  assert.equal(pathPoolContribution(p),0);
  assert.equal(previewPathAdvancement(a,p).allowed,false);
 }
});
test("recorded Minor Advancement waiver preserves marks but never grants pool again",()=>{
 const p=path("martial",3);
 p.flags["hk-rpg"].pathAdvancement={waivedPoolRanks:2,pendingMinorAdvancements:2};
 assert.equal(pathPoolContribution(p),1);
 const a=actor(p,{stamMax:4});
 assert.equal(planPathAdvancement(a,p,"pool").allowed,false);
});
test("player-character effective pools cannot exceed 7 even if source Items and base exceed it",()=>{
 const p=path("martial",3);
 const a=actor(p,{baseStam:6,baseSoul:9});
 a.system.kind="character";
 const effective=calculateEffectiveSystem(a);
 assert.equal(effective.pools.stam.max,7);
 assert.equal(effective.pools.soul.max,7);
 assert.equal(effective.meta.marks.max,6); // base 3 + Path rank 3
 const b=actor(p,{baseStam:6,baseSoul:9,kind:"creature"});
 const creature=calculateEffectiveSystem(b);
 assert.equal(creature.pools.stam.max,9); // do not clamp monster statblocks
 assert.equal(creature.pools.soul.max,9);
});
test("effective resource bonus differs across a waived second rank without subtracting Notches",()=>{
 const p=path("mystic",2),a=actor(p);
 const before=calculateEffectiveSystem(a);
 assert.equal(before.pools.soul.max,5);
 assert.equal(before.meta.marks.max,5);
 p.flags["hk-rpg"].pathAdvancement={waivedPoolRanks:1,pendingMinorAdvancements:1};
 const after=calculateEffectiveSystem(a);
 assert.equal(after.pools.soul.max,4);
 assert.equal(after.meta.marks.max,5);
});
test("invalid choices do not modify Item or Actor and no manual advancement is hallucinated",()=>{
 const p=path(),a=actor(p);const old=JSON.stringify(a);
 const bad=planPathAdvancement(a,p,"mystery");
 assert.equal(bad.allowed,false);
 assert.equal(bad.reason,"invalid-advancement-choice");
 assert.equal(JSON.stringify(a),old);
});
test("initial Mystic Path wizard records pending first Secret, without inventing it",async()=>{
 const {wizardActorData,starterWizardCatalog}=await import("../module/mechanics/character-wizard-draft.js");
 const {wizardPathSummary}=await import("../module/mechanics/character-wizard-trait-choices.js");
 const data=JSON.parse(raw("data/items-core.json")).items;
 const source=JSON.parse(raw("data/rules-core.json")).items;
 const world=[...Object.entries(data),...Object.entries(source)].flatMap(([type,arr])=>arr.map((x,i)=>({
  id:type+"-"+i,_id:type+"-"+i,name:x.name,type,system:structuredClone(x.system),
  flags:{"hk-rpg":{sourceKey:type+":"+x.name,contentId:type+"-"+i,importedAt:"2026-12-01"}},
  toObject(){return {_id:this._id,name:this.name,type:this.type,system:structuredClone(this.system),
   flags:structuredClone(this.flags)};}
 })));
 const catalog=starterWizardCatalog(world);
 const by=(type,pred)=>catalog.find(i=>i.type===type&&pred(i));
 const mystery=by("path",i=>wizardPathSummary(i)?.pool==="soul");
 const weapon=by("weapon",i=>i.name==="Гвоздь"),armor=by("armor",i=>i.name==="Легкая броня");
 const charm=by("charm",i=>i.system.rarity==="uncommon"&&i.system.marks<=4);
 const templates={medium:{key:"medium",label:"Средний",size:"medium",stats:{pow:3,grace:3,shell:3,insight:3},
  pools:{heart:7,soul:3,stam:3},meta:{hungerStart:4,hungerMax:20,speed:6,fright:1,appeal:1}}};
 const draft={name:"Mystic",size:"medium",traits:[],path:mystery.id,primary:weapon.id,secondary:armor.id,charms:[charm.id]};
 const result=wizardActorData(draft,templates,catalog);
 const pathData=result.items.find(i=>i.type==="path");
 assert.equal(pathData.system.rank,1);
 assert.equal(pathData.flags["hk-rpg"].pathAdvancement.pendingMysticSecrets,1);
 assert.equal(pathData.flags["hk-rpg"].pathAdvancement.waivedPoolRanks,0);
 assert.equal(result.items.filter(i=>i.type==="spell").length,0); // tracked, not fabricated
});
test("GM-only source UI has explicit milestone, double-confirmation, single Path write and no dice changes",()=>{
 const ui=raw("module/ui/path-advancement-ui.js"),sheet=raw("module/sheets/actor-sheet.js");
 const tpl=raw("templates/actor-bug-sheet.hbs"),effects=raw("module/mechanics/effects.js");
 const milestone=raw("module/ui/milestone-ui.js");
 assert(ui.includes("return withProgressionLock(actor,async allowed=>{"));
 assert(milestone.includes('actor?.isOwner===true&&actor.system?.kind==="character"&&game.user?.isGM===true&&game.users?.activeGM?.id===game.user.id'));
 assert(milestone.includes("fn(()=>progressionGM(actor)&&game.user.id===id)"));
 assert(ui.includes("Dialog.prompt("));
 assert(ui.includes("Dialog.confirm("));
 assert(ui.includes("defaultYes:false"));
 assert(ui.includes("if(!ok||!allowed()||!owned(actor,path))return null;"));
 assert(ui.includes("await path.update(structuredClone(live.update));"));
 assert(ui.indexOf("const reserve=planMilestonePathClaim(actor,path,mode);")>=0);
 assert(ui.indexOf("commitProgression(actor,reserve,allowed)")<ui.indexOf("await path.update("));
 assert(ui.includes("const saved=actor.items.get(path.id);"));
 assert(ui.includes("if(ledger.managed&&!await finish(actor,saved,allowed))return null;"));
 assert.equal((ui.match(/await path\.update\(/g)||[]).length,1);
 assert(!ui.includes("actor.update("));
 assert(!ui.includes("new Roll("));
 assert(sheet.includes(".hk-preview-path-rank"));
 assert(tpl.includes('class="hk-preview-path-rank"'));
 assert(effects.includes("pathPoolContribution(item)"));
});
