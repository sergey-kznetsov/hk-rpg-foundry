import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {ARMOR_MODIFICATIONS,SHIELD_MODIFICATIONS,modificationOptions,validateEquipmentModifications,equipmentModificationCost,
  modifiedArmorStats,modifiedShieldStats,modifiedArmorWear,carriedCreatureWeight} from "../module/mechanics/equipment-modifications.js";
import {carriedItemWeight,shieldParryProfile,shieldDurabilityMax} from "../module/mechanics/equipment.js";
import {defenseProfile} from "../module/mechanics/combat.js";
const load=name=>JSON.parse(readFileSync(new URL("../"+name,import.meta.url),"utf8"));
const system=load("template.json").Item;
const armor={equipped:true,kind:"medium",weight:2,price:200,defense:{dr:1,durability:{value:5,max:7},absorbBonus:1,absorbRerolls:0}};
const shield={equipped:true,weight:1,quality:3,price:100,defense:{durability:{value:2,max:4}}};
const a=(ids,...other)=>({...armor,modifications:ids,modificationParameters:other[0]??{}});
const s=(ids)=>({...shield,modifications:ids});
test("source catalogue contains all 8 shield and 8 armor modifications with stable IDs",()=>{
  assert.equal(ARMOR_MODIFICATIONS.length,8);assert.equal(SHIELD_MODIFICATIONS.length,8);
  assert.equal(new Set([...ARMOR_MODIFICATIONS,...SHIELD_MODIFICATIONS].map(x=>x.id)).size,16);
  assert.deepEqual(modificationOptions("shield"),SHIELD_MODIFICATIONS);
});
test("shields allow one modifier only, reject duplicate and unknown ID",()=>{
  assert.equal(validateEquipmentModifications("shield",["shield-balanced"]).valid,true);
  assert.equal(validateEquipmentModifications("shield",["shield-worn","shield-spiked"]).valid,false);
  assert.equal(validateEquipmentModifications("shield",["shield-worn","shield-worn"]).valid,false);
  assert.equal(validateEquipmentModifications("shield",["shield-unknown"]).valid,false);
});
test("armor allows multiple different modifiers, except padded/weighted/spiked pairwise",()=>{
  assert.equal(validateEquipmentModifications("armor",["armor-broken","armor-reliable","armor-saddled"]).valid,true);
  for(const [x,y] of [["armor-padded","armor-weighted"],["armor-padded","armor-spiked"],["armor-weighted","armor-spiked"]]){
    assert.equal(validateEquipmentModifications("armor",[x,y]).valid,false);
  }
  assert.equal(validateEquipmentModifications("armor",["armor-resistant"]).valid,false);
  assert.equal(validateEquipmentModifications("armor",["armor-resistant"],{resistantDamageType:"fire"}).valid,true);
});
test("prices use documented base costs without changing item price",()=>{
  assert.equal(equipmentModificationCost("shield","shield-worn",100),50);
  assert.equal(equipmentModificationCost("shield","shield-lightweight",100),150);
  assert.equal(equipmentModificationCost("shield","shield-trick",100),150);
  assert.equal(equipmentModificationCost("shield","shield-reflective",100),150);
  assert.equal(equipmentModificationCost("armor","armor-broken",200),-50);
  assert.equal(equipmentModificationCost("armor","armor-resistant",200),300);
  assert.equal(equipmentModificationCost("armor","armor-shiny",200),500);
  assert.equal(equipmentModificationCost("armor","invalid",200),null);
});
test("base unmodified armor and shield remain exact; template persists choices separately",()=>{
  assert.deepEqual(system.armor.modifications,[]);assert.deepEqual(system.shield.modifications,[]);
  assert.equal(modifiedArmorStats(armor).durabilityMax,7);
  assert.equal(modifiedArmorStats(armor).absorbBonus,1);
  assert.equal(modifiedShieldStats(shield).quality,3);
  assert.equal(carriedItemWeight({type:"shield",system:shield}),1);
});
test("broken and reliable armor recompute maximum without repairing current wear",()=>{
  const mod=a(["armor-broken","armor-reliable"]);
  assert.equal(modifiedArmorStats(mod).weight,2);
  assert.equal(modifiedArmorStats(mod).durabilityMax,7);
  assert.equal(mod.defense.durability.value,5);
  assert.equal(mod.defense.durability.max,7);
  assert.equal(modifiedArmorStats(a(["armor-broken"])).durabilityMax,5);
  assert.equal(carriedItemWeight({type:"armor",system:a(["armor-reliable"])}),3);
});
test("padded armor gives one actual soak die; unequipped and punctured armor give none",()=>{
  const padded=a(["armor-padded"]);
  assert.equal(defenseProfile({armor:padded,shell:3}).dice,5);
  assert.equal(defenseProfile({armor:padded,shell:3}).dr,1);
  assert.equal(defenseProfile({armor:{...padded,equipped:false},shell:3}).dice,3);
  assert.equal(defenseProfile({armor:{...padded,defense:{...padded.defense,durability:{value:0,max:7}}},shell:3}).dice,3);
});
test("saddled armor reduces carried bug weight only, clamped to zero",()=>{
  assert.equal(carriedCreatureWeight(4,a(["armor-saddled"])),2);
  assert.equal(carriedCreatureWeight(1,a(["armor-saddled"])),0);
  assert.equal(carriedCreatureWeight(4,a([])),4);
});
test("weighted or spiked armor reports equipment traits, with quality 0 when broken",()=>{
  assert.equal(modifiedArmorStats(a(["armor-weighted"])).bashTraitQuality,1);
  assert.equal(modifiedArmorStats(a(["armor-spiked"])).spikedTraitQuality,1);
  assert.equal(modifiedArmorStats(a(["armor-broken","armor-weighted"])).bashTraitQuality,0);
  assert.equal(modifiedArmorStats(a(["armor-broken","armor-spiked"])).spikedTraitQuality,0);
});
test("resistant armor requires two attack sixes for its recorded damage type",()=>{
  const mod=a(["armor-resistant"],{resistantDamageType:"fire"});
  assert.deepEqual(modifiedArmorWear({armor:mod,damageType:"fire",attackSixes:1}),{required:2,sixes:1,wear:false});
  assert.equal(modifiedArmorWear({armor:mod,damageType:"fire",attackSixes:2}).wear,true);
  assert.equal(modifiedArmorWear({armor:mod,damageType:"slashing",attackSixes:1}).wear,true);
  assert.equal(modifiedArmorWear({armor:a([]),damageType:"fire",attackSixes:1}).wear,true);
  const punctured={...mod,defense:{...mod.defense,durability:{value:0,max:7}}};
  assert.equal(modifiedArmorWear({armor:punctured,damageType:"fire",attackSixes:2}).wear,false);
});
test("shield lightweight and reinforced change actual carried weight and parry dice",()=>{
  const light=s(["shield-lightweight"]),heavy=s(["shield-reinforced"]);
  assert.equal(modifiedShieldStats(light).quality,4);
  assert.equal(carriedItemWeight({type:"shield",system:light}),0);
  assert.equal(modifiedShieldStats(heavy).quality,4);
  assert.equal(carriedItemWeight({type:"shield",system:heavy}),2);
  assert.equal(shieldParryProfile({shield:light,pow:3,grace:0}).dice,7);
  assert.equal(shieldParryProfile({shield:s(["shield-worn"]),pow:3,grace:0}).dice,5);
});
test("shield balanced bash scales damage from effective weight, not raw quality",()=>{
  const heavy=s(["shield-balanced"]);
  assert.equal(modifiedShieldStats(heavy).bashDamage,3);
  assert.equal(modifiedShieldStats({...heavy,weight:2}).bashDamage,4);
  assert.equal(modifiedShieldStats({...heavy,weight:"Л"}).bashDamage,2);
  assert.equal(modifiedShieldStats(heavy).bashQuality,1);
  assert.equal(modifiedShieldStats(s([])).bashExtraDamageAllowed,false);
});
test("reflective modifier enables spell parry with one additional reroll",()=>{
  assert.equal(shieldParryProfile({shield:s([]),spell:true}).allowed,false);
  const p=shieldParryProfile({shield:s(["shield-reflective"]),pow:3,powHalf:1,spell:true});
  assert.equal(p.allowed,true);assert.equal(p.rerolls,2);
  assert.equal(shieldParryProfile({shield:s(["shield-reflective"]),pow:3,powHalf:1}).rerolls,1);
});
test("special shield values and large carapace keep documented weight adjustment",()=>{
  const reflect=s(["shield-reflective"]);
  assert.equal(modifiedShieldStats(reflect).magicParry,true);
  assert.equal(modifiedShieldStats(s(["shield-trick"])).transformStam,1);
  assert.equal(modifiedShieldStats(s(["shield-practical"])).practicalToolQuality,3);
  const shell={...shield,weight:2,quality:0,defense:{wallMode:true,largeWeight:3,durabilityBase:4,durability:{value:2,max:4}}};
  assert.equal(shieldDurabilityMax(shell),4);
  assert.equal(shieldDurabilityMax({...shell,modifications:["shield-reinforced"]}),5);
  assert.equal(carriedItemWeight({type:"shield",system:{...shell,modifications:["shield-reinforced"]}},"large"),4);
});
test("invalid externally provided combinations never grant bonuses",()=>{
  const invalid=a(["armor-padded","armor-spiked"]);
  assert.equal(modifiedArmorStats(invalid).absorbBonus,1);
  assert.equal(modifiedArmorStats(invalid).spikedTraitQuality,null);
});
test("Foundry sheets expose selectable documented modifications",()=>{
  const armorSheet=readFileSync(new URL("../templates/item-armor-sheet.hbs",import.meta.url),"utf8");
  const shieldSheet=readFileSync(new URL("../templates/item-generic-sheet.hbs",import.meta.url),"utf8");
  for(const hbs of [armorSheet,shieldSheet])assert.match(hbs,/hkmod-\{\{id\}\}/);
  assert.match(armorSheet,/modificationResistanceType/);
});

test("all sixteen source modifications have stable registry coverage without unapproved images",()=>{
  const reg=load("data/content-registry.json");
  const mods=reg.records.filter(r=>r.type==="equipment-modification"&&
    /^(shield-mod-|armor-mod-)/.test(r.id));
  assert.equal(mods.length,16);
  assert.equal(new Set(mods.map(r=>r.id)).size,16);
  assert.equal(mods.filter(r=>r.name.startsWith("Щит:")).length,8);
  assert.equal(mods.filter(r=>r.name.startsWith("Броня:")).length,8);
  assert(mods.every(r=>r.state==="PARTIAL"&&r.assets.length===0&&r.locator.includes("с. ")));
});
