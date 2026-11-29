import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {WEAPON_MODIFICATIONS,WEAPON_UPGRADES,WEAPON_TYPES,
 weaponModificationCost,weaponUpgradeCost,validateWeaponModifiers,effectiveWeaponStats,previewWeaponUpgrade
} from "../module/mechanics/weapon-modifications.js";
import {attackDamage,attackDice,rerollIndices} from "../module/mechanics/combat.js";
import {carriedItemWeight} from "../module/mechanics/equipment.js";
import {validateRegistry,checkSeedCoverage} from "../module/content/registry.js";
const load=path=>JSON.parse(readFileSync(new URL("../"+path,import.meta.url),"utf8"));
const weapon={quality:1,weight:1,hands:1,price:100,attack:{
 kind:"melee",range:1,damageBase:3,soakPenalty:0,weaponTypes:["nail"]}};
const mk=(mods=[],more={})=>({...weapon,...more,modifications:mods});
test("source covers 16 weapon modifications, four exact non-cumulative upgrades",()=>{
 assert.equal(WEAPON_MODIFICATIONS.length,16);
 assert.equal(WEAPON_UPGRADES.length,4);
 assert.equal(new Set(WEAPON_MODIFICATIONS.map(x=>x.id)).size,16);
 assert.deepEqual(WEAPON_UPGRADES.map(t=>t.qualityBonus),[1,2,3,4]);
 assert.deepEqual(WEAPON_UPGRADES.map(t=>t.paleOre),[1,2,3,4]);
});
test("source registry indexes all 20 new entries as PARTIAL without invented images",()=>{
 const registry=load("data/content-registry.json");
 const mods=registry.records.filter(r=>r.id.startsWith("weapon-mod-")||r.id.startsWith("weapon-upgrade-"));
 assert.equal(mods.length,20);
 assert(mods.every(x=>x.state==="PARTIAL"&&x.assets.length===0&&x.locator.includes("с. 9")));
 assert.equal(registry.records.length,550);
 assert.equal(registry.assets.length,45);
 assert.deepEqual(validateRegistry(registry).errors,[]);
 const seeds=Object.fromEntries(["items-core","rules-core","actors-npcs","actors-creatures","manual-actors-core"]
  .map(name=>[name,load("data/"+name+".json")]));
 assert.deepEqual(checkSeedCoverage(registry,seeds),[]);
});
test("one ordinary modifier may combine with threaded; two ordinary cannot",()=>{
 assert.equal(validateWeaponModifiers(mk(["weapon-heavy","weapon-threaded"])).valid,true);
 assert.equal(validateWeaponModifiers(mk(["weapon-worn","weapon-balanced"])).valid,false);
 assert.equal(validateWeaponModifiers(mk(["weapon-threaded","weapon-threaded"])).valid,false);
 assert.equal(validateWeaponModifiers(mk(["weapon-unknown"])).valid,false);
});
test("extended prohibits existing reach and ranged weapons; increases reach, grip and burden",()=>{
 assert.equal(validateWeaponModifiers(mk(["weapon-extended"])).valid,true);
 assert.equal(validateWeaponModifiers(mk(["weapon-extended"],{attack:{...weapon.attack,range:2}})).valid,false);
 assert.equal(validateWeaponModifiers(mk(["weapon-extended"],{attack:{...weapon.attack,kind:"ranged",range:5}})).valid,true);
 const ranged=effectiveWeaponStats(mk(["weapon-extended"],{attack:{...weapon.attack,kind:"ranged",range:5}}));
 assert.equal(ranged.range,5);assert.equal(ranged.reach,true);
 const s=effectiveWeaponStats(mk(["weapon-extended"]));
 assert.equal(s.range,2);assert.equal(s.hands,2);assert.equal(s.weight,2);
});
test("heavy +1 weight +1 base damage -1 attack die, lightweight inverse",()=>{
 const heavy=effectiveWeaponStats(mk(["weapon-heavy"]));
 assert.deepEqual([heavy.weight,heavy.damageBase,heavy.attackDiceModifier],[2,4,-1]);
 assert.equal(attackDice({stat:3,quality:heavy.quality,modifier:heavy.attackDiceModifier}),3);
 const light=effectiveWeaponStats(mk(["weapon-lightweight"]));
 assert.deepEqual([light.weight,light.damageBase,light.attackDiceModifier],[0,2,1]);
 assert.equal(carriedItemWeight({type:"weapon",system:mk(["weapon-lightweight"])}),0);
});
test("worn lowers quality but cannot coexist with an improvement",()=>{
 assert.equal(effectiveWeaponStats(mk(["weapon-worn"])).quality,0);
 assert.equal(validateWeaponModifiers(mk(["weapon-worn"],{upgradeStage:"weapon-sharpened"})).valid,false);
 const invalid=effectiveWeaponStats(mk(["weapon-worn"],{upgradeStage:"weapon-pure"}));
 assert.equal(invalid.valid,false);
 assert.equal(invalid.quality,1,"conflicting upgrade cannot grant +4 quality");
 assert.equal(effectiveWeaponStats(mk([],{upgradeStage:"weapon-pure"})).quality,5);
 assert.equal(effectiveWeaponStats(mk([],{upgradeStage:"weapon-grooved"})).quality,3);
});
test("light initial weapon halves modification cost (except worn); no invented Geo rounding",()=>{
 assert.equal(weaponModificationCost("weapon-heavy",100,1),100);
 assert.equal(weaponModificationCost("weapon-heavy",100,"Легкое"),50);
 assert.equal(weaponModificationCost("weapon-threaded",100,"Л"),12.5);
 assert.equal(weaponModificationCost("weapon-worn",100,"Л"),50);
 assert.equal(weaponModificationCost("weapon-trick",50,1,140),120);
 assert.equal(weaponModificationCost("weapon-unknown",100,1),null);
});
test("quality upgrades have four source costs, prerequisites and Pale Ore requirements",()=>{
 assert.deepEqual(weaponUpgradeCost("weapon-sharpened",100),{geo:200,paleOre:1,requires:null});
 assert.deepEqual(weaponUpgradeCost("weapon-grooved",100),{geo:300,paleOre:2,requires:"weapon-sharpened"});
 assert.deepEqual(weaponUpgradeCost("weapon-coiled",100),{geo:500,paleOre:3,requires:"weapon-grooved"});
 assert.deepEqual(weaponUpgradeCost("weapon-pure",100),{geo:900,paleOre:4,requires:"weapon-coiled"});
 assert.equal(weaponUpgradeCost("bogus",100),null);
});
test("blade adds a real soak penalty; butcher target receives 4+ absorption threshold",()=>{
 assert.equal(effectiveWeaponStats(mk(["weapon-blade"])).soakPenalty,1);
 const butcher=effectiveWeaponStats(mk(["weapon-butcher"]));
 assert.equal(butcher.damageBase,4);assert.equal(butcher.absorbThreshold,4);
 assert.equal(effectiveWeaponStats(mk([])).absorbThreshold,5);
 assert.deepEqual(rerollIndices([2,4,5,6],2,4),[0]);
 assert.deepEqual(rerollIndices([2,4,5,6],2),[0,1]);
});
test("elegant increases damage cap by one, without affecting baseline attacks",()=>{
 const mod=effectiveWeaponStats(mk(["weapon-elegant"]));
 assert.equal(mod.damageCapBonus,1);
 assert.equal(attackDamage(3,8,2).amount,6);
 assert.equal(attackDamage(3,8,2,mod.damageCapBonus).amount,7);
});
test("balanced extends only ranges >=3 and contributes Sling type",()=>{
 const ranged=mk(["weapon-balanced"],{attack:{...weapon.attack,kind:"melee",range:1,rangedRange:4}});
 const mod=effectiveWeaponStats(ranged);
 assert.equal(mod.range,1);assert.equal(mod.rangedRange,5);
 assert(mod.weaponTypes.includes("sling"));
 assert.equal(effectiveWeaponStats(mk(["weapon-balanced"])).range,1);
});
test("universal takes one additional permitted non-natural, nonduplicate weapon type",()=>{
 assert.deepEqual(WEAPON_TYPES,["nail","needle","hook","fang","sling"]);
 assert.equal(validateWeaponModifiers(mk(["weapon-trick"],{modificationParameters:{trickWeaponName:"Вилка"}})).valid,false);
 assert.equal(validateWeaponModifiers(mk(["weapon-trick"],{modificationParameters:{trickWeaponName:"Вилка",trickWeaponPrice:150}})).valid,true);
 assert.equal(validateWeaponModifiers(mk(["weapon-universal"])).valid,false);
 assert.equal(validateWeaponModifiers(mk(["weapon-universal"],{modificationParameters:{universalType:"natural"}})).valid,false);
 assert.equal(validateWeaponModifiers(mk(["weapon-universal"],{modificationParameters:{universalType:"nail"}})).valid,false);
 const universal=mk(["weapon-universal"],{modificationParameters:{universalType:"sling"}});
 assert.equal(validateWeaponModifiers(universal).valid,true);
 assert(effectiveWeaponStats(universal).weaponTypes.includes("sling"));
});
test("beastslayer bonus and burden are source-backed, not applied to every target",()=>{
 const s=effectiveWeaponStats(mk(["weapon-beastslayer"]));
 assert.equal(s.beastDamageBonus,2);assert.equal(s.weight,2);
 assert.equal(s.damageBase,3);
});
test("unsupported combinations grant no bonuses; scissor assembled variant remains protected",()=>{
 const invalid=effectiveWeaponStats(mk(["weapon-heavy","weapon-lightweight"]));
 assert.equal(invalid.valid,false);assert.equal(invalid.damageBase,3);assert.equal(invalid.attackDiceModifier,0);
 assert.equal(validateWeaponModifiers(mk(["weapon-heavy"],{flags:{scissorDirectModificationForbidden:true}})).valid,false);
});
test("weapon sheet exposes selectable modifiers, upgrade costs and active summary",()=>{
 const hbs=readFileSync(new URL("../templates/item-weapon-sheet.hbs",import.meta.url),"utf8");
 const code=readFileSync(new URL("../module/hk.js",import.meta.url),"utf8");
 assert.match(hbs,/hkmod-\{\{id\}\}/);assert.match(hbs,/system\.upgradeStage/);
 assert.match(code,/effectiveWeaponStats/);
 assert.match(code,/absorbThreshold/);
 assert.match(code,/damageCapBonus/);
 assert.match(code,/cruel:effective\.cruel/);
 assert.match(code,/defenderExtraStamina:p\.investment/);
});

test("paid upgrade preview requires sequential stages and both resources without mutating input",()=>{
 const initial=mk(), resources={geo:400,paleOre:3};
 const before=JSON.stringify([initial,resources]);
 assert.deepEqual(previewWeaponUpgrade(initial,"weapon-sharpened",resources),{
  ok:true,cost:{geo:200,paleOre:1,requires:null},nextStage:"weapon-sharpened",
  remaining:{geo:200,paleOre:2}});
 assert.equal(JSON.stringify([initial,resources]),before);
 assert.equal(previewWeaponUpgrade(initial,"weapon-pure",{geo:1000,paleOre:4}).reason,"wrong-prerequisite");
 assert.equal(previewWeaponUpgrade(initial,"weapon-sharpened",{geo:199,paleOre:1}).reason,"insufficient-resources");
 assert.equal(previewWeaponUpgrade(initial,"weapon-sharpened",{geo:200,paleOre:0}).reason,"insufficient-resources");
 assert.equal(previewWeaponUpgrade(mk(["weapon-worn"]),"weapon-sharpened",resources).reason,"worn-weapon");
 assert.equal(previewWeaponUpgrade(mk([],{upgradeStage:"weapon-sharpened"}),"weapon-grooved",resources).remaining.geo,100);
 assert.equal(previewWeaponUpgrade(initial,"weapon-sharpened",{geo:"200",paleOre:1}).reason,"invalid-resources");
 assert.equal(previewWeaponUpgrade(initial,"weapon-sharpened",{geo:200,paleOre:1.5}).reason,"invalid-resources");
 assert.equal(previewWeaponUpgrade(initial,"unknown",resources).reason,"unknown-stage");
});
