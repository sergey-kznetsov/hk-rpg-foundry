import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {canonicalDamageTag,normalizeDamageCategory,describeDamageTags,matchesDamageTag}
 from "../module/mechanics/damage-tags.js";
import {previewDamageResistances,damageAfterVulnerability}
 from "../module/mechanics/damage-resistances.js";
import {defenseProfile,resolveDamage} from "../module/mechanics/combat.js";
import {modifiedArmorWear} from "../module/mechanics/equipment-modifications.js";
const trait=(sourceId,choice)=>({id:sourceId,type:"trait",system:{
 traitSpec:{sourceId},traitSelection:{choice}}});
const actor=(items=[],kind="character")=>({items,system:{kind}});
const armor=(type="огонь",equipped=true,durability=5)=>({
 equipped,modifications:["armor-resistant"],
 modificationParameters:{resistantDamageType:type},
 defense:{durability:{value:durability,max:7},dr:1,absorbBonus:1,absorbRerolls:0}
});
test("preserves original labels while normalizing only source-backed synonyms",()=>{
 const t=describeDamageTags({category:"Природный",subtype:"ОГОНЬ"});
 assert.equal(t.originalCategory,"Природный");
 assert.equal(t.originalSubtype,"ОГОНЬ");
 assert.equal(t.category,"natural");assert.equal(t.subtype,"fire");
 assert.equal(canonicalDamageTag("рубящий"),"slashing");
 assert.equal(canonicalDamageTag("SLaShInG"),"slashing");
 assert.equal(canonicalDamageTag("усики"),"усики");
 assert.equal(normalizeDamageCategory("magic"),"magical");
 assert.equal(normalizeDamageCategory("огонь"),null);
});
test("matching compares category and subtype independently, never assumes natural weapon means natural damage",()=>{
 assert.equal(matchesDamageTag("fire",{category:"natural",subtype:"огонь"}),true);
 assert.equal(matchesDamageTag("природный",{category:"natural",subtype:"огонь"}),true);
 assert.equal(matchesDamageTag("огонь",{category:"physical",subtype:"рубящий"}),false);
 assert.equal(matchesDamageTag("природный",{category:"physical",subtype:""}),false);
 assert.equal(matchesDamageTag("",{category:"physical",subtype:"fire"}),false);
});
test("source Resilient gives four dice for matching recorded damage subtype",()=>{
 const a=actor([trait("trait-src-131","Огонь")]);
 const p=previewDamageResistances(a,{category:"natural",subtype:"fire"});
 assert.equal(p.resistanceDice,4);assert.equal(p.matchedResilient,true);
 assert.equal(p.vulnerabilityExtra,0);
 assert.equal(p.rolledDice,0);assert.equal(p.writeOperations,0);
 assert.equal(previewDamageResistances(a,{category:"natural",subtype:"cold"}).resistanceDice,0);
});
test("resilience to physical is not inferred as resilience to all subtypes",()=>{
 const a=actor([trait("trait-src-131","рубящий")]);
 assert.equal(previewDamageResistances(a,{category:"physical",subtype:"crushing"}).resistanceDice,0);
 assert.equal(previewDamageResistances(a,{category:"physical",subtype:"slashing"}).resistanceDice,4);
});
test("same source trait with no selected resistance never grants dice",()=>{
 const a=actor([trait("trait-src-131","")]);
 assert.equal(previewDamageResistances(a,{category:"magical",subtype:"fire"}).resistanceDice,0);
});
test("Resistant equipped intact armor supplies matching four dice even for magic",()=>{
 const p=previewDamageResistances(actor(),{category:"magical",subtype:"огонь",armor:armor("fire")});
 assert.equal(p.resistanceDice,4);assert.equal(p.matchedResistantArmor,true);
 assert.equal(p.armorResistantType,"fire");
 const d=defenseProfile({damageType:"magical",resistanceDice:p.resistanceDice,
   armor:armor("fire"),shell:3,shellHalf:1});
 assert.equal(d.dr,0);assert.equal(d.dice,4);assert.equal(d.rerolls,0);
});
test("Resistant armor has no effect when unequipped, broken, mismatched or invalid",()=>{
 for(const a of [armor("fire",false,5),armor("fire",true,0),armor("ice",true,5),
    {...armor("fire"),modifications:["armor-resistant","armor-weighted","armor-padded"]}]){
  assert.equal(previewDamageResistances(actor(),{category:"natural",subtype:"fire",armor:a}).resistanceDice,0);
 }
 const invalid={...armor("fire"),modificationParameters:{resistantDamageType:""}};
 assert.equal(previewDamageResistances(actor(),{category:"natural",subtype:"fire",armor:invalid}).resistanceDice,0);
});
test("a Resilient trait and resistant armor for same type do not duplicate identical 4d6",()=>{
 const a=actor([trait("trait-src-131","fire")]);
 const p=previewDamageResistances(a,{category:"natural",subtype:"огонь",armor:armor("fire")});
 assert.equal(p.resistanceDice,4);
 assert.equal(p.duplicateResistanceSuppressed,true);
});
test("physical resistance adds four dice to normal Shell but does not confer magic Shell",()=>{
 const p=previewDamageResistances(actor([trait("trait-src-131","рубящий")]),
   {category:"physical",subtype:"slashing"});
 const d=defenseProfile({damageType:"physical",resistanceDice:p.resistanceDice,shell:3,shellHalf:1});
 assert.equal(d.dice,7);assert.equal(d.rerolls,1);
 const magical=defenseProfile({damageType:"magic",resistanceDice:4,shell:3,shellHalf:1});
 assert.equal(magical.dice,4);assert.equal(magical.rerolls,0);
});
test("source Vulnerability adds exactly one post-soak unsoakable point",()=>{
 const a=actor([trait("trait-src-109","Дробящий")]);
 const p=previewDamageResistances(a,{category:"physical",subtype:"crushing"});
 assert.equal(p.vulnerabilityExtra,1);
 const d=resolveDamage({amount:4,dr:2,successes:1,absorption:0});
 assert.equal(d.finalDamage,1);
 assert.equal(damageAfterVulnerability(d.finalDamage,p),2);
 assert.equal(damageAfterVulnerability(0,p),0);
});
test("unknown vulnerability choice or different subtype never adds bonus",()=>{
 const a=actor([trait("trait-src-109","огонь")]);
 assert.equal(previewDamageResistances(a,{category:"natural",subtype:"cold"}).vulnerabilityExtra,0);
 assert.equal(previewDamageResistances(actor([trait("trait-src-109","")]),
   {category:"natural",subtype:"fire"}).vulnerabilityExtra,0);
});
test("multiple matching vulnerability trait copies cannot invent multiple bonuses",()=>{
 const a=actor([trait("trait-src-109","fire"),trait("trait-src-109","огонь")]);
 assert.equal(previewDamageResistances(a,{category:"natural",subtype:"fire"}).vulnerabilityExtra,1);
});
test("source trait preview is reserved for PC; monster adaptations remain GM-managed",()=>{
 const a=actor([trait("trait-src-131","fire"),trait("trait-src-109","fire")],"npc");
 const p=previewDamageResistances(a,{category:"natural",subtype:"fire"});
 assert.equal(p.resistanceDice,0);assert.equal(p.vulnerabilityExtra,0);
});
test("armor resistant fire needs two actual sixes for natural fire, not one",()=>{
 const a=armor("огонь");
 assert.deepEqual(modifiedArmorWear({armor:a,damageType:"natural",damageSubtype:"fire",attackSixes:1}),
  {required:2,sixes:1,wear:false});
 assert.equal(modifiedArmorWear({armor:a,damageType:"natural",damageSubtype:"fire",attackSixes:2}).wear,true);
 assert.equal(modifiedArmorWear({armor:a,damageType:"physical",damageSubtype:"slashing",attackSixes:1}).wear,true);
});
test("armor chosen category can match without subtype and never works on a mismatched hit",()=>{
 const a=armor("magical");
 assert.equal(modifiedArmorWear({armor:a,damageType:"магический",attackSixes:1}).required,2);
 assert.equal(modifiedArmorWear({armor:a,damageType:"natural",attackSixes:1}).required,1);
});
test("old single-parameter armor wear remains compatible",()=>{
 const a=armor("fire");
 assert.equal(modifiedArmorWear({armor:a,damageType:"fire",attackSixes:1}).required,2);
 assert.equal(modifiedArmorWear({armor:a,damageType:"crushing",attackSixes:1}).required,1);
});
test("explicit magic DR exceptions work for either Russian or English category",()=>{
 const a=armor("fire");
 a.defense.drTypes=["магический"];
 assert.equal(defenseProfile({armor:a,damageType:"magic",shell:3}).dr,1);
 assert.equal(defenseProfile({armor:a,damageType:"natural",shell:3}).dr,0);
});
test("pure preview and canonical matcher do not rewrite custom labels or items",()=>{
 const a=actor([trait("trait-src-109","огонь"),trait("trait-src-131","огонь")]);
 const x=armor("fire");const before=JSON.stringify({a,x});
 assert.deepEqual(previewDamageResistances(a,{category:"natural",subtype:"fire",armor:x}),
   previewDamageResistances(a,{category:"natural",subtype:"fire",armor:x}));
 assert.equal(JSON.stringify({a,x}),before);
});
test("invalid final damage cannot receive vulnerability adjustment",()=>{
 const p=previewDamageResistances(actor([trait("trait-src-109","fire")]),
   {category:"natural",subtype:"fire"});
 for(const n of [-1,0.5,"2",NaN,Infinity])
  assert.equal(damageAfterVulnerability(n,p),null);
});
test("Foundry attack card preserves explicit subtype and resolution uses it",()=>{
 const hk=readFileSync(new URL("../module/hk.js",import.meta.url),"utf8");
 const t=readFileSync(new URL("../template.json",import.meta.url),"utf8");
 const sheet=readFileSync(new URL("../templates/item-weapon-sheet.hbs",import.meta.url),"utf8");
 assert.match(hk,/const damageSubtype=String\(w\.damageSubtype\?\?""\)/);
 assert.match(hk,/damageType,damageSubtype,ignoreDR/);
 assert.match(hk,/previewDamageResistances\(targetActor/);
 const consequences=readFileSync(new URL("../module/actions/damage-action.js",import.meta.url),"utf8");
 assert.match(consequences,/damageAfterVulnerability\(reduced\.finalDamage, resistance\)/);
 assert.match(hk,/modifiedArmorWear\(\{armor:armor\.system,damageType,damageSubtype,attackSixes\}\)/);
 assert.match(sheet,/name="system\.attack\.damageSubtype"/);
 assert.equal(JSON.parse(t).Item.weapon.attack.damageSubtype,"");
});
