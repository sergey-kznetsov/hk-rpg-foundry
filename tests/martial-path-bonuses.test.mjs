import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {martialPathSupplies,isReplacedMartialSupplySeed,slingDoubleSixBonus}
 from "../module/mechanics/martial-path-bonuses.js";
import {calculateEffectiveSystem,collectItemEffects} from "../module/mechanics/effects.js";

const raw=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const paths=JSON.parse(raw("data/rules-core.json")).items.path;
const path=(name,rank=1)=>{
 const row=paths.find(p=>p.name===name);
 assert(row,"Missing Path "+name);
 return {id:"path-"+name,name,type:"path",system:{...structuredClone(row.system),rank},
  flags:{"hk-rpg":{}}};
};
const actor=(items,{kind="character",suppliesMax=0,suppliesNow=0}={})=>{
 const a={items,system:{kind,stats:{
  pow:{value:3,half:0},grace:{value:3,half:0},
  shell:{value:3,half:0},insight:{value:3,half:0}
 },skills:{},pools:{
  heart:{value:7,max:7},soul:{value:3,max:3},stam:{value:3,max:3},
  satiety:{value:10,max:20},supplies:{value:suppliesNow,max:suppliesMax},
  essence:{value:0,max:0}
 },meta:{size:"medium",speed:6,hunger:4,fright:1,appeal:1,marks:{value:3,max:3}}}};
 a.system.effective=calculateEffectiveSystem(a);
 return a;
};
const refresh=a=>a.system.effective=calculateEffectiveSystem(a);

test("core source proves Hook, Sling, Flask Paths with specific pages and ranks",()=>{
 assert.equal(paths.length,15);
 for(const [name,page]of [["Крюк",32],["Праща",35],["Склянка",36]]){
  const p=path(name);
  assert(p.system.sourceLocator.includes("с. "+page+", раздел «Пути»"));
  assert.equal(p.system.rank,1);
  assert.equal(p.system.category,"martial");
 }
});
test("Hook supplies +1 on rank 1, +2 on rank 2, +3 on rank 3",()=>{
 const p=path("Крюк"),a=actor([p],{suppliesMax:2,suppliesNow:1});
 for(const rank of [1,2,3]){
  p.system.rank=rank;refresh(a);
  assert.equal(a.system.effective.pools.supplies.max,2+rank);
  assert.equal(a.system.pools.supplies.max,2);
  assert.equal(a.system.pools.supplies.value,1);
  assert.equal(martialPathSupplies(a.system,p)[0].value,rank);
 }
});
test("Flask supplies +1..3 but original seed +1 is not counted twice",()=>{
 const p=path("Склянка"),a=actor([p]);
 assert.equal(p.system.effects.length,1);
 for(const rank of [1,2,3]){
  p.system.rank=rank;refresh(a);
  assert.equal(a.system.effective.pools.supplies.max,rank);
  assert.equal(collectItemEffects(a).filter(e=>e.key==="pools.supplies.max").length,1);
  assert.equal(isReplacedMartialSupplySeed(a.system,p,p.system.effects[0]),true);
 }
});
test("Flask custom user bonuses remain, only exact original field suppressed",()=>{
 const p=path("Склянка",3),a=actor([p],{suppliesMax:1});
 p.system.effects.push({key:"pools.supplies.max",mode:"add",value:5,label:"Настройка Мастера"});
 refresh(a);
 assert.equal(a.system.effective.pools.supplies.max,9);
 assert.equal(collectItemEffects(a).filter(e=>e.key==="pools.supplies.max").length,2);
 assert.equal(isReplacedMartialSupplySeed(a.system,p,p.system.effects[1]),false);
});
test("Hook and Flask each contribute their source rank if character owns both",()=>{
 const p1=path("Крюк",2),p2=path("Склянка",3);
 const a=actor([p1,p2],{suppliesMax:1});
 assert.equal(a.system.effective.pools.supplies.max,6);
});
test("other 13 Paths, including Sling and Thorn, cannot inherit martial bonuses",()=>{
 for(const record of paths.filter(x=>!["Крюк","Склянка"].includes(x.name))){
  const p=path(record.name,3);
  assert.deepEqual(martialPathSupplies({kind:"character"},p),[],p.name);
 }
});
test("martial passive source gates invalid pages, ranks, categories and type",()=>{
 const p=path("Крюк",2);
 for(const rank of [0,4,1.5,"2",-1,null]){
  p.system.rank=rank;
  assert.deepEqual(martialPathSupplies({kind:"character"},p),[],String(rank));
 }
 p.system.rank=2;p.system.category="mystic";
 assert.deepEqual(martialPathSupplies({kind:"character"},p),[]);
 p.system.category="martial";p.system.sourceLocator="RUS v1.8, с. 32";
 assert.deepEqual(martialPathSupplies({kind:"character"},p),[]);
 p.system.sourceLocator="The Unofficial Hollow Knight RPG RUS v1.8, с. 32, раздел «Пути»";
 p.type="spell";
 assert.deepEqual(martialPathSupplies({kind:"character"},p),[]);
});
test("NPC / creature are inert for new passive and do not lose the Flask original seed",()=>{
 const p=path("Склянка",3);
 for(const kind of ["npc","creature"]){
  const a=actor([p],{kind});
  assert.equal(a.system.effective.pools.supplies.max,1);
  assert.deepEqual(martialPathSupplies(a.system,p),[]);
  assert.equal(isReplacedMartialSupplySeed(a.system,p,p.system.effects[0]),false);
 }
});
test("Sling rank 3 treats each attack six as one ADDITIONAL success",()=>{
 const p=path("Праща",3),a=actor([p]);
 assert.deepEqual(slingDoubleSixBonus(a,[1,5,6,6,4]),{active:true,bonus:2,sixes:2});
 assert.deepEqual(slingDoubleSixBonus(a,[6]),{active:true,bonus:1,sixes:1});
 assert.deepEqual(slingDoubleSixBonus(a,[1,2,3,4,5]),{active:true,bonus:0,sixes:0});
 const before=JSON.stringify(a);
 assert.deepEqual(slingDoubleSixBonus(a,[6,6]),{active:true,bonus:2,sixes:2});
 assert.equal(JSON.stringify(a),before);
});
test("Sling rank 1 and 2 never get Guru success multiplier",()=>{
 for(const rank of [1,2]){
  const a=actor([path("Праща",rank)]);
  assert.deepEqual(slingDoubleSixBonus(a,[6,6]),{active:false,bonus:0,sixes:0});
 }
});
test("Sling sixes after rerolls, rather than only initial d6 result, are counted",()=>{
 const p=path("Праща",3),a=actor([p]);
 const beforeReroll=[5,2,6];
 const afterReroll=[5,6,6];
 assert.equal(slingDoubleSixBonus(a,beforeReroll).bonus,1);
 assert.equal(slingDoubleSixBonus(a,afterReroll).bonus,2);
 assert.equal(afterReroll.filter(v=>v>=5).length+slingDoubleSixBonus(a,afterReroll).bonus,5);
});
test("wrong Path, fake source, 4th rank, NPC and non-d6 arrays never grant extra successes",()=>{
 const p=path("Праща",3),a=actor([p]);
 p.system.rank=4;assert.equal(slingDoubleSixBonus(a,[6]).bonus,0);
 p.system.rank=3;p.system.sourceLocator="homebrew";
 assert.equal(slingDoubleSixBonus(a,[6]).bonus,0);
 p.system.sourceLocator="The Unofficial Hollow Knight RPG RUS v1.8, с. 35, раздел «Пути»";
 p.system.category="mystic";assert.equal(slingDoubleSixBonus(a,[6]).bonus,0);
 p.system.category="martial";
 assert.equal(slingDoubleSixBonus(actor([p],{kind:"creature"}),[6]).bonus,0);
 for(const values of [[6,7],[6,0],[6,2.5],[6,"6"],"666",null,[]])
  assert.equal(slingDoubleSixBonus(a,values).bonus,0,String(values));
});
test("Sling is not restricted to ranged weapon mode in source text",()=>{
 const p=path("Праща",3),a=actor([p]);
 // The source says «Если ... совершает атаку», not merely ranged attacks.
 // It is applied to all attacks handled by HK.rollWeaponAttack including grapple.
 assert.equal(slingDoubleSixBonus(a,[6,5]).bonus,1);
});
test("integration: six bonus enters attack successes before damage and target defense",()=>{
 const source=raw("module/hk.js");
 assert(source.includes('import {slingDoubleSixBonus} from "./mechanics/martial-path-bonuses.js";'));
 assert(source.includes('const slingBullseye=slingDoubleSixBonus(actor,HK._resultsFromRoll(roll));'));
 assert(source.includes('const succ=standardSucc+slingBullseye.bonus;'));
 const i=source.indexOf('const succ=standardSucc+slingBullseye.bonus;');
 assert(i>=0);
 assert(i<source.indexOf('if(grappleAttack){',i));
 assert(i<source.indexOf("attackDamage(baseDamage,succ,invested",i));
 assert(source.includes('attackSuccesses:succ'));
 assert(source.includes('successes:succ'));
 assert(!source.includes("rollD20"));
});
test("effective Supplies only, original source seed and artifact manifest unchanged",()=>{
 const p=path("Крюк",3),a=actor([p]);
 const old=JSON.stringify({p,base:a.system.pools});
 const effective=calculateEffectiveSystem(a);
 assert.equal(effective.pools.supplies.max,3);
 assert.equal(JSON.stringify({p,base:a.system.pools}),old);
 const manifest=JSON.parse(raw("system.json"));
 assert.equal(manifest.id,"hk-rpg");
});
