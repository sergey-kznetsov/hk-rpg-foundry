import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {planLibrary,planEmbeddedLibrary} from "../module/content/library-sync.js";
import {validateRegistry,checkSeedCoverage} from "../module/content/registry.js";
import {defenseProfile} from "../module/mechanics/combat.js";
const load=n=>JSON.parse(readFileSync(new URL("../data/"+n+".json",import.meta.url),"utf8"));
const names=["items-core","rules-core","actors-npcs","actors-creatures","manual-actors-core"];
const seeds=Object.fromEntries(names.map(n=>[n,load(n)])),registry=load("content-registry"),baseline=load("legacy-item-baseline-0.4.12");
const records=registry.records.filter(r=>r.type==="armor");
const armor=seeds["items-core"].items.armor;
test("all three document armor profiles match page 96",()=>{
 assert.deepEqual(armor.map(x=>[x.system.defense.durability.max,x.system.defense.dr,x.system.weight,x.system.price,x.system.defense.absorbBonus,x.system.defense.absorbRerolls,x.system.defense.dashJumpPenalty,x.system.defense.reactionStamTax,x.system.defense.equipStamCost]),[[5,0,1,100,1,1,0,0,1],[7,1,2,200,1,0,1,0,2],[9,2,3,400,1,0,1,1,3]]);
 assert.equal(records.every(r=>r.state==="DATA_READY"&&r.assets.length===1),true);
});
test("registry and seed links are valid",()=>{assert.equal(validateRegistry(registry).errors.length,0);assert.equal(checkSeedCoverage(registry,seeds).length,0)});
const doc=(r)=>({documentName:"Item",raw:{_id:r.id,type:"armor",name:r.name,flags:{"hk-rpg":{sourceKey:r.legacyKey,importedAt:"old"}},system:{source:seeds["items-core"].source,kind:"light",weight:1,price:0,description:"",equipped:false,defense:{dr:0,durability:{value:2,max:5},absorbBonus:1,absorbRerolls:0,dashJumpPenalty:0,reactionStamTax:0,equipStamCost:0,drTypes:[]}}}});
test("legacy armor sync updates verified values and preserves wear/equip",()=>{
 const p=planLibrary(registry,seeds,baseline,records.map(doc));
 const medium=p.operations.find(x=>x.id==="armor-0002").patch,heavy=p.operations.find(x=>x.id==="armor-0003").patch;
 assert.equal(medium["system.defense.durability.max"],7);assert.equal(heavy["system.defense.durability.max"],9);
 assert.equal(heavy["system.defense.durability.value"],undefined);assert.equal(heavy["system.equipped"],undefined);
 assert.equal(heavy["system.defense.reactionStamTax"],1);assert.equal(heavy["system.price"],400);assert.equal(p.conflicts.length,0);
});
test("legacy documents without new schema fields can get them",()=>{
 const d=doc(records[2]);delete d.raw.system.defense.dashJumpPenalty;delete d.raw.system.defense.equipStamCost;
 const p=planLibrary(registry,seeds,baseline,[d]);assert.equal(p.operations[0].patch["system.defense.dashJumpPenalty"],1);assert.equal(p.operations[0].patch["system.defense.equipStamCost"],3);
});
test("custom armor stats are retained",()=>{const d=doc(records[2]);d.raw.system.defense.dr=4;const p=planLibrary(registry,seeds,baseline,[d]);assert.equal(p.operations[0].patch["system.defense.dr"],undefined);assert.equal(p.conflicts.some(x=>x.path==="system.defense.dr"),true)});
test("document profiles drive physical and magical defense",()=>{
 assert.deepEqual(armor.map(x=>defenseProfile({armor:{...x.system,equipped:true},shell:3})),[{dr:0,dice:4,rerolls:1,armorDice:1,armorRerolls:1},{dr:1,dice:4,rerolls:0,armorDice:1,armorRerolls:0},{dr:2,dice:4,rerolls:0,armorDice:1,armorRerolls:0}]);
 assert.equal(defenseProfile({armor:{...armor[2].system,equipped:true},damageType:"magic",shell:3}).dr,0);
});
test("embedded armor keeps current wear and applies verified max",()=>{const d=doc(records[2]);const p=planEmbeddedLibrary(registry,seeds,baseline,[{_id:"a",items:[d.raw]}]);assert.equal(p.operations[0].patch["system.defense.durability.max"],9);assert.equal(p.operations[0].patch["system.defense.durability.value"],undefined)});
