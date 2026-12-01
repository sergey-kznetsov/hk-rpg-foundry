import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {pathAttackStatChoices} from "../module/mechanics/path-attack-stat.js";
import {effectiveWeaponStats} from "../module/mechanics/weapon-modifications.js";

const seeded=JSON.parse(readFileSync(new URL("../data/rules-core.json",import.meta.url),"utf8")).items.path;
const path=name=>{
 const src=seeded.find(p=>p.name===name);
 assert(src,"missing Path "+name);
 return {name:src.name,type:"path",system:structuredClone(src.system)};
};
const actor=(...names)=>({items:names.map(path),system:{kind:"character"}});
const query=(a,kind="melee",weight=1,weaponTypes=[],baseStat=kind==="melee"?"pow":"grace",grapple=false)=>
 pathAttackStatChoices(a,{kind,weight,weaponTypes,baseStat,grapple});

test("source gate: exactly four Rank-1 Paths have verified attack stat alternatives",()=>{
 assert.equal(seeded.length,15);
 for(const [name,page] of [["Игла",30],["Крюк",32],["Праща",35],["Склянка",36]]){
  const src=path(name);
  assert(src.system.sourceLocator.includes("с. "+page));
  const kind=["Игла","Крюк"].includes(name)?"melee":"ranged";
  const opts=query(actor(name),kind);
  assert.equal(opts.length,1);
  assert.equal(opts[0].pathName,name);
  assert.equal(opts[0].page,page);
  assert.equal(opts[0].statKey,kind==="melee"?"grace":"pow");
 }
});
test("Needle: Grace allowed at weight <=2, heavy needle-type bypasses weight restriction",()=>{
 const a=actor("Игла");
 assert.equal(query(a,"melee",2)[0].statKey,"grace");
 assert.equal(query(a,"melee",3).length,0);
 assert.equal(query(a,"melee",4,["needle"]).length,1);
 assert.equal(query(a,"ranged",1).length,0);
});
test("Hook: heavy weapons and ranged attacks do not gain finesse",()=>{
 const a=actor("Крюк");
 assert.equal(query(a,"melee",2).length,1);
 assert.equal(query(a,"melee",3).length,0);
 assert.equal(query(a,"melee",3,["needle"]).length,0);
 assert.equal(query(a,"ranged",1).length,0);
});
test("Sling and Flask: Might alternative is for ranged attacks only",()=>{
 const a=actor("Праща","Склянка");
 const choices=query(a,"ranged",2);
 assert.deepEqual(choices.map(c=>c.pathName),["Праща","Склянка"]);
 assert(choices.every(c=>c.statKey==="pow"));
 assert.equal(query(a,"melee",2).length,0);
 assert.equal(query(a,"ranged",2,[],"pow").length,0);
 assert.equal(query(a,"thrown",2).length,0);
});
test("original attack stat remains default; previews never spend resources",()=>{
 const a=actor("Игла","Крюк"),before=JSON.stringify(a);
 const choices=query(a,"melee",1);
 assert.deepEqual(choices.map(c=>c.pathName),["Игла","Крюк"]);
 assert.equal(JSON.stringify(a),before);
 assert(choices.every(c=>!Object.hasOwn(c,"update")));
});
test("invalid rank/category/source or non-Path card cannot grant martial alternatives",()=>{
 const a=actor("Игла");
 const item=a.items[0];
 for(const bad of [0,4,1.5,"1",-1]){
  item.system.rank=bad;
  assert.deepEqual(query(a),[]);
 }
 item.system.rank=1;
 item.system.category="mystic";
 assert.deepEqual(query(a),[]);
 item.system.category="martial";
 item.system.sourceLocator="";
 assert.deepEqual(query(a),[]);
 item.system.sourceLocator="RUS v1.8, с. 30";
 item.type="trait";
 assert.deepEqual(query(a),[]);
 assert.deepEqual(query({items:[]}),[]);
});
test("missing and invalid weapon weight do not authorize light melee weapons",()=>{
 const a=actor("Игла","Крюк");
 for(const weight of [null,NaN,Infinity,-1,"1",3]){
  assert.equal(query(a,"melee",weight).length,0,String(weight));
 }
 assert.equal(pathAttackStatChoices(a,{kind:"melee",baseStat:"pow",weight:undefined}).length,0);
 assert.deepEqual(query(a,"melee",null,["needle"]).map(c=>c.pathName),["Игла"]);
});
test("grapple and unsupported attack modes never inherit stat alternatives",()=>{
 const a=actor("Игла","Праща");
 assert.deepEqual(query(a,"melee",1,[],"pow",true),[]);
 assert.deepEqual(query(a,"ranged",1,[],"grace",true),[]);
 assert.deepEqual(query(a,"thrown",1),[]);
 assert.deepEqual(query(a,"melee",1,[],"grace"),[]);
});
test("effective modified weapon weight and types are used, not raw source weight",()=>{
 const a=actor("Игла","Крюк");
 const heavy={weight:2,quality:1,hands:1,attack:{kind:"melee",range:1,weaponTypes:["nail"],damageBase:3},modifications:["weapon-heavy"]};
 const stats=effectiveWeaponStats(heavy);
 assert.equal(stats.weight,3);
 assert.equal(query(a,"melee",stats.weight,stats.weaponTypes).length,0);
 const needle={...heavy,attack:{...heavy.attack,weaponTypes:["needle"]}};
 const modified=effectiveWeaponStats(needle);
 assert.deepEqual(query(a,"melee",modified.weight,modified.weaponTypes).map(c=>c.pathName),["Игла"]);
});
test("live attack dialog exposes only a confirmed matching choice, without a free bonus",()=>{
 const live=readFileSync(new URL("../module/hk.js",import.meta.url),"utf8");
 assert(live.includes('pathAttackStatChoices(actor,'));
 assert(live.includes('id="hkPathAttackStat"'));
 assert(live.includes('selectedPathAttackStat'));
 assert(live.includes('if(!chosenPathStat)return ui.notifications.warn'));
 assert(live.includes('statKey=chosenPathStat.statKey'));
 assert(!live.includes('pathAttackStatChoices(actor).pop()'));
});
