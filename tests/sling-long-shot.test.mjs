import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {previewSlingLongShot,slingLongShotPath} from "../module/mechanics/sling-long-shot.js";
import {effectiveWeaponStats} from "../module/mechanics/weapon-modifications.js";
import {attackDice} from "../module/mechanics/combat.js";

const raw=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const seed=JSON.parse(raw("data/rules-core.json")).items.path;
const sling=seed.find(x=>x.name==="Праща");
const makePath=(rank=1)=>({type:"path",name:sling.name,id:"sling-p",system:{
 ...structuredClone(sling.system),rank}});
const actor=(rank=1,kind="character")=>({system:{kind},items:[makePath(rank)]});
const shot=(a,baseRange=4,distance=5,kind="ranged")=>
 previewSlingLongShot(a,{kind,baseRange,distance});

test("source Sling Long Shot exists at rank 1 in the printed RUS v1.8 page 35",()=>{
 assert.equal(seed.length,15);
 assert.equal(sling.system.rank,1);
 assert.equal(sling.system.category,"martial");
 assert.match(sling.system.description,/Длинный выстрел/);
 assert.match(sling.system.sourceLocator,/с\. 35, раздел «Пути»/);
 assert.equal(slingLongShotPath(actor()).name,"Праща");
});
test("rank 1 Sling doubles ranged attack distance: 4 -> 8, costs one die per extra cell",()=>{
 const a=actor(1);
 assert.deepEqual(shot(a,4,5),{eligible:true,reason:null,
  originalRange:4,extendedRange:8,penalty:1,extraSquares:1,pathName:"Праща"});
 assert.equal(shot(a,4,6).penalty,2);
 assert.equal(shot(a,4,7).penalty,3);
 assert.equal(shot(a,4,8).penalty,4);
});
test("rank 2 and 3 keep Long Shot from rank 1; not an additional range multiplier",()=>{
 for(const rank of [1,2,3]){
  const preview=shot(actor(rank),3,6);
  assert.equal(preview.eligible,true,String(rank));
  assert.equal(preview.originalRange,3);
  assert.equal(preview.extendedRange,6);
  assert.equal(preview.penalty,3);
 }
});
test("range within the original distance needs no Long Shot and never imposes a penalty",()=>{
 const a=actor();
 for(const distance of [0,1,2,3,4]){
  const p=shot(a,4,distance);
  assert.equal(p.eligible,false,distance);
  assert.equal(p.reason,"inside-original-range");
  assert.equal(p.penalty,0);
 }
});
test("more than double range is blocked; penalty does not create infinite range",()=>{
 for(const dist of [8.01,9,12,100]){
  const p=shot(actor(),4,dist);
  assert.equal(p.eligible,false,String(dist));
  assert.equal(p.reason,"beyond-doubled-range");
  assert.equal(p.extendedRange,8);
 }
});
test("unknown or invalid measured distance never authorizes free extension",()=>{
 const a=actor();
 for(const distance of [null,"5",NaN,Infinity,-Infinity,-1]){
  const p=shot(a,4,distance);
  assert.equal(p.eligible,false,String(distance));
  assert.equal(p.reason,"distance-not-measured");
  assert.equal(p.penalty,null);
 }
 assert.equal(previewSlingLongShot(a,{kind:"ranged",baseRange:4,distance:undefined}).reason,"distance-not-measured");
});
test("positive integer original range is required, never invent a fractional or unlimited range",()=>{
 for(const r of [0,-1,1.5,"3",NaN,Infinity,null]){
  const p=shot(actor(),r,5);
  assert.equal(p.eligible,false,String(r));
  assert.equal(p.reason,"invalid-original-range");
 }
 assert.equal(previewSlingLongShot(actor(),{kind:"ranged",baseRange:undefined,distance:5}).reason,"invalid-original-range");
 assert.equal(shot(actor(),Number.MAX_SAFE_INTEGER,5).reason,"invalid-extended-range");
});
test("partial grid square beyond base range is rounded up conservatively",()=>{
 const a=actor();
 assert.equal(shot(a,4,4.1).penalty,1);
 assert.equal(shot(a,4,4.5).penalty,1);
 assert.equal(shot(a,4,5.2).penalty,2);
 assert.equal(shot(a,4,7.8).penalty,4);
});
test("melee and thrown attack kinds cannot accidentally inherit this ranged-only automation",()=>{
 const a=actor();
 for(const kind of ["melee","thrown","spell","grapple",null,""])
  assert.equal(shot(a,4,5,kind).reason,"ranged-weapon-only");
 assert.equal(shot(a,4,5,"ranged").eligible,true);
});
test("missing Sling Path or another Path never grants Long Shot",()=>{
 const a={items:[],system:{kind:"character"}};
 assert.equal(shot(a).reason,"source-sling-path-required");
 const n=seed.find(x=>x.name==="Игла");
 a.items=[{type:"path",name:"Игла",system:structuredClone(n.system)}];
 assert.equal(shot(a).eligible,false);
});
test("fail closed for wrong page, category, rank, or object type",()=>{
 const a=actor(1),p=a.items[0];
 for(const bad of [0,4,1.5,"1",null,-1]){
  p.system.rank=bad;
  assert.equal(shot(a).eligible,false,String(bad));
 }
 p.system.rank=1;p.system.category="mystic";
 assert.equal(shot(a).eligible,false);
 p.system.category="martial";p.system.sourceLocator="RUS v1.8, с. 35";
 assert.equal(shot(a).eligible,false);
 p.system.sourceLocator="The Unofficial Hollow Knight RPG RUS v1.8, с. 35, раздел «Пути»";
 p.type="trait";assert.equal(shot(a).eligible,false);
});
test("creature/NPC statblocks do not receive player-character Path's Long Shot",()=>{
 for(const kind of ["creature","npc"])
  assert.equal(shot(actor(1,kind)).eligible,false,String(kind));
 assert.equal(shot({...actor(1),system:{kind:undefined}}).eligible,false);
});
test("pure preview neither updates Actor, weapon nor subtracts Stamina",()=>{
 const a=actor(),old=JSON.stringify(a);
 const p=shot(a,5,7);
 assert.equal(p.eligible,true);
 assert.equal(p.penalty,2);
 assert.equal(Object.hasOwn(p,"update"),false);
 assert.equal(JSON.stringify(a),old);
});
test("range and dice count of a modified ranged weapon can be used unmodified",()=>{
 const weapon={weight:1,quality:2,hands:1,attack:{
  kind:"ranged",range:3,rangedRange:0,damageBase:2,
  weaponTypes:["sling"]
 },modifications:["weapon-balanced"]};
 const eff=effectiveWeaponStats(weapon);
 assert.equal(eff.valid,true);
 assert.equal(eff.range,4);
 const a=actor();
 const p=shot(a,eff.range,6);
 assert.equal(p.eligible,true);
 assert.equal(p.extendedRange,8);
 assert.equal(p.penalty,2);
 assert.equal(attackDice({stat:3,quality:eff.quality,invested:1,rangePenalty:p.penalty}),4);
});
test("Sling long shot and Guru's double-six rule are separate and compatible",async()=>{
 const {slingDoubleSixBonus}=await import("../module/mechanics/martial-path-bonuses.js");
 const a=actor(3);
 assert.equal(shot(a,4,8).penalty,4);
 assert.equal(slingDoubleSixBonus(a,[6,6,5]).bonus,2);
 assert.equal(shot(actor(1),4,8).eligible,true);
 assert.equal(slingDoubleSixBonus(actor(1),[6]).bonus,0);
});
test("dialog displays an optional checkbox and revalidates after selecting weapon mode",()=>{
 const hk=raw("module/hk.js");
 assert(hk.includes('import {previewSlingLongShot} from "./mechanics/sling-long-shot.js";'));
 assert(hk.includes('const longShotOption=previewSlingLongShot(actor,{kind:dualMode?"ranged":attackKind,'));
 assert(hk.includes('longShotOption.eligible?'));
 assert(hk.includes('id="hkLongShot"'));
 assert(hk.includes('requestedLongShot=html.find("#hkLongShot").is(":checked");'));
 assert(hk.includes("const longShotCheck=previewSlingLongShot(actor,{kind:attackKind,baseRange:range,distance:distSq});"));
 assert(hk.includes('range=longShotCheck.extendedRange;'));
 assert(hk.includes('rangePenalty=longShotCheck.penalty;'));
 const v=hk.indexOf('if(requestedLongShot){');
 const mode=hk.indexOf('const mode=weaponMode(weaponAttack,html.find("#hkWeaponMode").val());');
 // Validate the requested Sling range before charging the tracked attack cost.
 const spend=hk.indexOf('const spend=discountedAttackSpend(attackStaminaSpend({invested,turnTax:stamTax}),breather);',v);
 const update=hk.indexOf('Object.keys(update).length?updateResourceFields(actor,update):null',spend);
 assert(spend>v);
 assert(update>spend);
 assert(hk.includes('if(documented&&!sameAttackTurnTax(taxPreview,rechecked))'));
 assert(mode<v);
 assert(v<spend);
 assert(hk.includes("Выносливость не потрачена."));
});
test("long shot does not alter original weapon modes, manual range and dice UI",()=>{
 const hk=raw("module/hk.js");
 assert(hk.includes('if(documented&&distSq!=null&&distSq>range)'));
 assert(hk.includes('await HK.rollPool({'));
 assert(hk.includes('const slingBullseye=slingDoubleSixBonus(actor,HK._resultsFromRoll(roll));'));
 assert(hk.includes('usedLongShot?" (Праща: Длинный выстрел, штраф'));
 assert(!raw("module/mechanics/sling-long-shot.js").includes("actor.update("));
 assert(!raw("module/mechanics/sling-long-shot.js").includes("new Roll("));
 assert.equal(JSON.parse(raw("system.json")).id,"hk-rpg");
});
