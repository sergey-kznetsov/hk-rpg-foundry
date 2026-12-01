import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {isSourceMysticPath,mysticPathPassiveEffects,isReplacedMysticSeedEffect,
 nightmareFlameState,planNightmareFlameToggle}
 from "../module/mechanics/mystic-path-passives.js";
import {calculateEffectiveSystem,collectItemEffects} from "../module/mechanics/effects.js";
import {planMinorAdvancement} from "../module/mechanics/path-minor-advancements.js";

const raw=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const seeds=JSON.parse(raw("data/rules-core.json")).items.path;
const path=(name,rank=1)=>{
 const src=seeds.find(i=>i.name===name);
 assert(src,"Missing canonical Path "+name);
 return {id:"path-1",type:"path",name,system:{...structuredClone(src.system),rank},
  flags:{"hk-rpg":{}}
 };
};
const actor=(items,{kind="character",essence=0,suppliesMax=0}={})=>{
 const a={items,system:{kind,stats:{
  pow:{value:3,half:0},grace:{value:3,half:0},shell:{value:3,half:0},insight:{value:3,half:0}
 },skills:{},pools:{
  heart:{value:7,max:7},soul:{value:3,max:3},stam:{value:3,max:3},
  satiety:{value:10,max:20},supplies:{value:0,max:suppliesMax},
  essence:{value:essence,max:0}
 },meta:{speed:6,hunger:4,fright:1,appeal:1,marks:{value:3,max:3}}}};
 a.system.effective=calculateEffectiveSystem(a);
 return a;
};
const refresh=a=>a.system.effective=calculateEffectiveSystem(a);
test("canonical Mystic Path source pages and category are strict across all 15 Paths",()=>{
 assert.equal(seeds.length,15);
 for(const name of ["Грёзы","Кошмары","Цветение","Шип"]){
  const p=path(name);
  assert.equal(isSourceMysticPath(p,name),true,name);
  for(const rank of [1,2,3]){
   p.system.rank=rank;
   assert.equal(isSourceMysticPath(p,name),true,name+rank);
  }
  for(const rank of [0,4,1.5,"2",null]){
   p.system.rank=rank;
   assert.equal(isSourceMysticPath(p,name),false,name+String(rank));
  }
 }
 for(const x of seeds.filter(item=>!["Грёзы","Кошмары","Цветение","Шип"].includes(item.name))){
  const p=path(x.name);
  assert.deepEqual(mysticPathPassiveEffects({kind:"character"},p),[]);
 }
});
test("fake Path, missing book locator and wrong book page do not receive extra passives",()=>{
 const p=path("Кошмары");
 p.system.sourceLocator="A custom adventure, p.40";
 assert.equal(isSourceMysticPath(p,"Кошмары"),false);
 assert.deepEqual(mysticPathPassiveEffects({kind:"character"},p),[]);
 p.system.sourceLocator="The Unofficial Hollow Knight RPG RUS v1.8, с. 41, раздел «Пути»";
 assert.deepEqual(mysticPathPassiveEffects({kind:"character"},p),[]);
 p.system.sourceLocator="The Unofficial Hollow Knight RPG RUS v1.8, с. 40, раздел «Пути»";
 p.system.category="martial";
 assert.deepEqual(mysticPathPassiveEffects({kind:"character"},p),[]);
 p.system.category="mystic";p.type="trait";
 assert.deepEqual(mysticPathPassiveEffects({kind:"character"},p),[]);
});
test("Dreams source seed Essence 5 stays exactly five and seed effect is counted once",()=>{
 const p=path("Грёзы"),a=actor([p],{essence:4});
 assert.equal(a.system.effective.pools.essence.max,5);
 assert.equal(a.system.effective.pools.essence.value,4);
 const effects=collectItemEffects(a).filter(e=>e.key==="pools.essence.max");
 assert.equal(effects.length,1);
 assert.equal(effects[0].mode,"max");
 assert.equal(effects[0].value,5);
 assert.equal(isReplacedMysticSeedEffect(a.system,p,p.system.effects[0]),true);
});
test("Nightmares adds the previously missing 5 maximum Essence, never fills it for free",()=>{
 const p=path("Кошмары"),a=actor([p],{essence:0});
 assert.equal(a.system.effective.pools.essence.max,5);
 assert.equal(a.system.effective.pools.essence.value,0);
 assert.equal(a.system.pools.essence.max,0);
 assert.equal(a.system.pools.essence.value,0);
 assert.equal(a.system.effective.meta.fright,1);
 assert.equal(collectItemEffects(a).filter(e=>e.key==="pools.essence.max").length,1);
});
test("Bloom provides one +0.5 Appeal at ranks 1-3, never duplicates on recompute",()=>{
 const p=path("Цветение"),a=actor([p]);
 for(const rank of [1,2,3]){
  p.system.rank=rank;refresh(a);refresh(a);
  assert.equal(a.system.effective.meta.appeal,1.5);
  assert.equal(a.system.meta.appeal,1);
  assert.equal(collectItemEffects(a).filter(e=>e.key==="meta.appeal").length,1);
 }
});
test("Thorn provides +1 Supply max for each rank, replacing only original Rank-1 seed",()=>{
 const p=path("Шип"),a=actor([p]);
 for(const rank of [1,2,3]){
  p.system.rank=rank;refresh(a);
  assert.equal(a.system.effective.pools.supplies.max,rank);
  assert.equal(a.system.pools.supplies.max,0);
  assert.equal(collectItemEffects(a).filter(e=>e.key==="pools.supplies.max").length,1);
 }
 assert.equal(isReplacedMysticSeedEffect(a.system,p,p.system.effects[0]),true);
});
test("custom higher supply bonus is preserved rather than silently discarded",()=>{
 const p=path("Шип",3),a=actor([p],{suppliesMax:2});
 p.system.effects.push({key:"pools.supplies.max",mode:"add",value:4,label:"Домашнее правило"});
 refresh(a);
 assert.equal(a.system.effective.pools.supplies.max,2+3+4);
 assert.equal(collectItemEffects(a).filter(e=>e.key==="pools.supplies.max").length,2);
 assert.equal(isReplacedMysticSeedEffect(a.system,p,p.system.effects[1]),false);
});
test("Nightmare flame hidden by default; no Essence blocks activation",()=>{
 const p=path("Кошмары"),a=actor([p],{essence:0});
 const state=nightmareFlameState(a,p);
 assert.equal(state.available,true);
 assert.equal(state.visible,false);
 assert.equal(state.requested,false);
 assert.equal(state.canShow,false);
 assert.equal(planNightmareFlameToggle(a,p).reason,"no-essence");
 assert.equal(a.system.effective.meta.fright,1);
});
test("Nightmare flame activation consumes nothing and adds exactly half Fright per rank",()=>{
 for(const rank of [1,2,3]){
  const p=path("Кошмары",rank),a=actor([p],{essence:3});
  const before=JSON.stringify({p,a});
  const plan=planNightmareFlameToggle(a,p);
  assert.equal(plan.allowed,true);
  assert.equal(plan.nextRequested,true);
  assert.deepEqual(plan.update,{"flags.hk-rpg.nightmareFlameVisible":true});
  assert.equal(JSON.stringify({p,a}),before);
  p.flags["hk-rpg"].nightmareFlameVisible=true;refresh(a);
  assert.equal(a.system.effective.meta.fright,1+rank*0.5);
  assert.equal(nightmareFlameState(a,p).frightBonus,rank*0.5);
  assert.equal(a.system.pools.essence.value,3);
 }
});
test("hiding Nightmare flame deactivates bonus; does not change Essence or Rank",()=>{
 const p=path("Кошмары",2),a=actor([p],{essence:2});
 p.flags["hk-rpg"].nightmareFlameVisible=true;refresh(a);
 assert.equal(a.system.effective.meta.fright,2);
 const plan=planNightmareFlameToggle(a,p);
 assert.equal(plan.allowed,true);assert.equal(plan.nextRequested,false);
 p.flags["hk-rpg"].nightmareFlameVisible=false;refresh(a);
 assert.equal(a.system.effective.meta.fright,1);
 assert.equal(a.system.pools.essence.value,2);
 assert.equal(p.system.rank,2);
});
test("Nightmare flame automatically grants no Fright when Essence drops to zero",()=>{
 const p=path("Кошмары",3),a=actor([p],{essence:2});
 p.flags["hk-rpg"].nightmareFlameVisible=true;refresh(a);
 assert.equal(a.system.effective.meta.fright,2.5);
 a.system.pools.essence.value=0;refresh(a);
 assert.equal(a.system.effective.meta.fright,1);
 assert.equal(nightmareFlameState(a,p).visible,false);
 assert.equal(planNightmareFlameToggle(a,p).allowed,true); // hide is allowed without Essence
 a.system.pools.essence.value=2;refresh(a);
 assert.equal(a.system.effective.meta.fright,2.5); // requested state remains explicit
});
test("Nightmare flame fails closed for unrelated or nonembedded Paths and creatures",()=>{
 const p=path("Кошмары"),a=actor([p],{essence:2});
 assert.equal(nightmareFlameState({...a,items:[]},p).available,false);
 assert.equal(planNightmareFlameToggle({...a,items:[]},p).allowed,false);
 assert.equal(nightmareFlameState(actor([p],{kind:"creature",essence:2}),p).available,false);
 assert.equal(mysticPathPassiveEffects({kind:"creature",pools:{essence:{value:2}}},p).length,0);
 const p2=path("Грёзы");
 assert.equal(nightmareFlameState(actor([p2],{essence:2}),p2).available,false);
});
test("old Thorn/Dream seed effects still work on NPC and custom source items",()=>{
 for(const name of ["Грёзы","Шип"]){
  const p=path(name),a=actor([p],{kind:"creature"});
  const effect=collectItemEffects(a).filter(e=>e.key===
   (name==="Грёзы"?"pools.essence.max":"pools.supplies.max"));
  assert.equal(effect.length,1);
  assert.equal(mysticPathPassiveEffects(a.system,p).length,0);
 }
});
test("four Paths are compatible with a previously recorded Minor Advancement",()=>{
 const p=path("Шип",2),a=actor([p]);
 p.flags["hk-rpg"].pathAdvancement={waivedPoolRanks:1,pendingMinorAdvancements:1};
 refresh(a);
 const plan=planMinorAdvancement(a,p,"carry");
 assert.equal(plan.allowed,true);
 p.flags["hk-rpg"].pathAdvancement=plan.update["flags.hk-rpg.pathAdvancement"];
 refresh(a);
 assert.equal(a.system.effective.pools.supplies.max,2);
 assert.equal(a.system.effective.pools.soul.max,4);
});
test("character-sheet toggle is owner-only; no Actor/roll resource writes or generated art",()=>{
 const ui=raw("module/ui/nightmare-flame-ui.js");
 const sheet=raw("module/sheets/actor-sheet.js");
 const tpl=raw("templates/actor-bug-sheet.hbs");
 assert(ui.includes("actor?.isOwner"));
 assert(ui.includes("path.parent?.uuid!==actor.uuid"));
 assert(ui.includes("await path.update(current.update)"));
 assert(!ui.includes("actor.update("));
 assert(!ui.includes("new Roll("));
 assert(sheet.includes(".hk-toggle-nightmare-flame"));
 assert(sheet.includes("nightmareFlameState(this.actor,i)"));
 assert(tpl.includes('class="hk-toggle-nightmare-flame"'));
 assert(tpl.includes("Показать пламя"));
 assert(tpl.includes("Скрыть пламя"));
 assert(!ui.includes("img:"));
});
