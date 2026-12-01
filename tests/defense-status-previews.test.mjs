import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {
 outerLayerDefensePreview,resilientStatusPreview,poisonDefensePreview
} from "../module/mechanics/defense-status-previews.js";
import {resilientSoakPreview} from "../module/mechanics/movement-defense-traits.js";
import {inspectTraitSelections} from "../module/mechanics/trait-selection.js";

const json=p=>JSON.parse(readFileSync(new URL("../"+p,import.meta.url),"utf8"));
const seeds=json("data/rules-core.json").items.trait;
const trait=(name,id,selection={})=>{
 const raw=seeds.find(x=>x.name===name);
 assert(raw,"missing source Item "+name);
 return {id,name,type:"trait",system:{...structuredClone(raw.system),traitSelection:selection}};
};
const actor=(items=[],kind="bug")=>({items,system:{kind,
 stats:{pow:{value:3,half:0},grace:{value:3,half:0},shell:{value:4,half:0},insight:{value:3,half:0}},
 meta:{size:"medium",speed:5,hunger:3,fright:0,appeal:0},
 pools:{heart:{value:5,max:8},soul:{value:2,max:3},stam:{value:5,max:8},satiety:{value:12,max:20}}
}});
test("source page 27 defines exactly four separate traits and manual interpretation boundaries",()=>{
 for(const [name,id] of [
  ["Внешний Слой","trait-src-127"],
  ["Ядовитый","trait-src-129"],
  ["Токсичная Кровь","trait-src-130"],
  ["Устойчивый","trait-src-131"]
 ]){
  const x=seeds.find(s=>s.name===name);
  assert.equal(x.system.traitSpec.sourceId,id);
  assert.match(x.system.sourceLocator,/RUS v1\.8, с\. 27/);
  assert.equal(x.system.defenseRules.manualResolution,true);
 }
 const outer=seeds.find(s=>s.name==="Внешний Слой").system.defenseRules;
 assert.equal(outer.environmentSoakAllowed,true);
 assert.equal(outer.magicSoakDice,1);
 const poison=seeds.find(s=>s.name==="Ядовитый").system.defenseRules;
 assert.equal(poison.biteRetaliationPerTurn,1);
 assert.equal(poison.biteStatusStacksEqualReceivedDamage,true);
 assert.equal(poison.meatDamagePerTenSatiety,1);
 const blood=seeds.find(s=>s.name==="Токсичная Кровь").system.defenseRules;
 assert.equal(blood.adjacentClosestToAttacker,true);
 assert.equal(blood.perTurnEnvironmentalDamage,1);
 assert.equal(blood.stacksEqualReceivedDamage,true);
 const resilient=seeds.find(s=>s.name==="Устойчивый").system.defenseRules;
 assert.equal(resilient.chosenDamageSoakDice,4);
 assert.equal(resilient.associatedStatusResistDice,4);
});
test("Outer Layer grants one die against magic, but no invented environment dice",()=>{
 const a=actor([trait("Внешний Слой","layer")]),before=JSON.stringify(a);
 const magic=outerLayerDefensePreview(a,{damageKind:"magic"});
 assert.equal(magic.canAttemptSoak,true);
 assert.equal(magic.magicSoakDice,1);
 assert.equal(magic.environmentalSoakPermitted,false);
 assert.equal(magic.environmentalSoakDice,null);
 const environment=outerLayerDefensePreview(a,{damageKind:"environment"});
 assert.equal(environment.canAttemptSoak,true);
 assert.equal(environment.magicSoakDice,0);
 assert.equal(environment.environmentalSoakPermitted,true);
 assert.equal(environment.environmentalSoakDice,null);
 assert.equal(JSON.stringify(a),before);
});
test("Outer Layer only responds to explicit source identity and permitted damage kind",()=>{
 const a=actor([trait("Внешний Слой","layer")]);
 for(const kind of ["fire","natural","poison","",null,undefined]){
  const p=outerLayerDefensePreview(a,{damageKind:kind});
  assert.equal(p.canAttemptSoak,false);
  assert.equal(p.magicSoakDice,0);
 }
 const none=outerLayerDefensePreview(actor([]),{damageKind:"magic"});
 assert.equal(none.hasOuterLayer,false);
 assert.equal(none.canAttemptSoak,false);
 const unrelated={id:"homebrew",type:"trait",name:"Внешний Слой",system:{}};
 assert.equal(outerLayerDefensePreview(actor([unrelated]),{damageKind:"magic"}).magicSoakDice,0);
});
test("Resilient linked negative status uses 4 dice and manual successes to reduce duration",()=>{
 const a=actor([trait("Устойчивый","resist",{choice:"Огонь"})]),before=JSON.stringify(a);
 const p=resilientStatusPreview(a,{damageType:"огонь",statusLinked:true,successes:2,
  quantity:5,quantityKind:"duration"});
 assert.equal(p.hasResilience,true);
 assert.equal(p.eligible,true);
 assert.equal(p.damageSoakDice,4);
 assert.equal(p.statusResistanceDice,4);
 assert.equal(p.statusQuantityKind,"duration");
 assert.equal(p.confirmedSuccesses,2);
 assert.equal(p.suggestedReduction,2);
 assert.equal(p.suggestedQuantityAfter,3);
 assert.equal(resilientSoakPreview(a,"огонь"),4);
 assert.equal(p.rollsPerformed,0);
 assert.equal(p.writeOperations,0);
 assert.equal(JSON.stringify(a),before);
});
test("Resilient can reduce chosen status reserve without going negative",()=>{
 const a=actor([trait("Устойчивый","resist",{choice:"кислота"})]);
 const p=resilientStatusPreview(a,{damageType:"Кислота",statusLinked:true,successes:6,
  quantity:2,quantityKind:"reserve"});
 assert.equal(p.eligible,true);
 assert.equal(p.suggestedReduction,2);
 assert.equal(p.suggestedQuantityAfter,0);
 assert.equal(p.statusQuantityKind,"reserve");
});
test("Resilient does not infer a linked status, choice or missing GM dice roll",()=>{
 const a=actor([trait("Устойчивый","resist",{choice:"Огонь"})]);
 const unknown=resilientStatusPreview(a,{damageType:"огонь",quantity:5,quantityKind:"duration"});
 assert.equal(unknown.eligible,null);
 assert.equal(unknown.statusResistanceDice,0);
 assert.equal(unknown.suggestedQuantityAfter,null);
 const forbidden=resilientStatusPreview(a,{damageType:"огонь",statusLinked:false,quantity:5,
  successes:2,quantityKind:"duration"});
 assert.equal(forbidden.eligible,false);
 assert.equal(forbidden.suggestedQuantityAfter,null);
 const noRoll=resilientStatusPreview(a,{damageType:"огонь",statusLinked:true,quantity:5,
  quantityKind:"duration"});
 assert.equal(noRoll.statusResistanceDice,4);
 assert.equal(noRoll.suggestedQuantityAfter,null);
 const mismatch=resilientStatusPreview(a,{damageType:"яд",statusLinked:true,successes:2,
  quantity:5,quantityKind:"duration"});
 assert.equal(mismatch.eligible,false);
 assert.equal(mismatch.damageSoakDice,0);
 const unchosen=resilientStatusPreview(actor([trait("Устойчивый","r")]),{damageType:"огонь",
  statusLinked:true,successes:1,quantity:4,quantityKind:"duration"});
 assert.equal(unchosen.eligible,false);
});
test("Resilient rejects unsafe or invented status quantities and dice success values",()=>{
 const a=actor([trait("Устойчивый","r",{choice:"огонь"})]);
 const base={damageType:"огонь",statusLinked:true,quantityKind:"duration"};
 for(const value of [-1,1.5,"3",NaN,Infinity,null,undefined]){
  const p=resilientStatusPreview(a,{...base,quantity:value,successes:1});
  assert.equal(p.suggestedQuantityAfter,null);
 }
 for(const value of [-1,2.2,"2",NaN,Infinity,null,undefined]){
  const p=resilientStatusPreview(a,{...base,quantity:5,successes:value});
  assert.equal(p.suggestedQuantityAfter,null);
 }
 const wrongKind=resilientStatusPreview(a,{...base,quantityKind:"stacks",quantity:5,successes:1});
 assert.equal(wrongKind.suggestedQuantityAfter,null);
 const zero=resilientStatusPreview(a,{...base,quantity:5,successes:0});
 assert.equal(zero.suggestedQuantityAfter,5);
});
test("Poisonous trait: damaging bite proposes stacks equal damage received; no status writes",()=>{
 const a=actor([trait("Ядовитый","poison")]);
 const before=JSON.stringify(a);
 const p=poisonDefensePreview(a,{damageTaken:3,biteDamageConfirmed:true});
 assert.equal(p.hasPoisonous,true);
 assert.equal(p.biteRetaliationTriggered,true);
 assert.equal(p.bitingBugStatusStacks,3);
 assert.equal(p.bitingBugEnvironmentalDamagePerTurn,1);
 assert.equal(p.toxicSprayTriggered,false);
 assert.equal(p.poisonedMeatDamagePerTenSatiety,1);
 assert.equal(p.statusesApplied,0);
 assert.equal(p.targetsChanged,0);
 assert.equal(p.writeOperations,0);
 assert.equal(JSON.stringify(a),before);
});
test("Poisonous does not trigger without explicit bite and positive integral received damage",()=>{
 const a=actor([trait("Ядовитый","poison")]);
 for(const damage of [null,undefined,0,-1,1.5,"3",NaN]){
  const p=poisonDefensePreview(a,{damageTaken:damage,biteDamageConfirmed:true});
  assert.equal(p.biteRetaliationTriggered,false);
  assert.equal(p.bitingBugStatusStacks,null);
 }
 assert.equal(poisonDefensePreview(a,{damageTaken:4}).biteRetaliationTriggered,false);
 assert.equal(poisonDefensePreview(a,{damageTaken:4,attackDamageConfirmed:true}).biteRetaliationTriggered,false);
});
test("Toxic Blood without valid Poisonous parent never produces a spray",()=>{
 const orphan=actor([trait("Токсичная Кровь","blood")]);
 assert(inspectTraitSelections(orphan).warnings.some(x=>x.code==="missing-parent"));
 assert.equal(poisonDefensePreview(orphan,{damageTaken:4,attackDamageConfirmed:true}).hasValidToxicBlood,false);
 orphan.items.push(trait("Ядовитый","parent"));
 assert.equal(poisonDefensePreview(orphan,{damageTaken:4,attackDamageConfirmed:true}).hasValidToxicBlood,true);
 orphan.items[0].system.traitSelection.parentId="not-a-real-parent";
 assert.equal(poisonDefensePreview(orphan,{damageTaken:4,attackDamageConfirmed:true}).hasValidToxicBlood,false);
});
test("Toxic Blood splashes on a confirmed attack but GM must choose adjacent square and victim",()=>{
 const a=actor([trait("Ядовитый","parent"),
  trait("Токсичная Кровь","blood",{parentId:"parent"})]);
 const before=JSON.stringify(a);
 const preview=poisonDefensePreview(a,{damageTaken:6,attackDamageConfirmed:true});
 assert.equal(preview.toxicSprayTriggered,true);
 assert.equal(preview.closestAdjacentSquareMustBeSelectedByGM,true);
 assert.equal(preview.toxicSprayPotentialStacks,6);
 assert.equal(preview.splashedBugStatusStacks,null);
 const chosen=poisonDefensePreview(a,{damageTaken:6,attackDamageConfirmed:true,
  splashedBugConfirmed:true});
 assert.equal(chosen.splashedBugStatusStacks,6);
 assert.equal(chosen.splashedBugEnvironmentalDamagePerTurn,1);
 assert.equal(chosen.statusesApplied,0);
 assert.equal(JSON.stringify(a),before);
});
test("Bite can trigger both independent source rules only when both causes are confirmed",()=>{
 const a=actor([trait("Ядовитый","parent"),
  trait("Токсичная Кровь","blood",{parentId:"parent"})]);
 const biteOnly=poisonDefensePreview(a,{damageTaken:2,biteDamageConfirmed:true});
 assert.equal(biteOnly.bitingBugStatusStacks,2);
 assert.equal(biteOnly.toxicSprayTriggered,false);
 const both=poisonDefensePreview(a,{damageTaken:2,biteDamageConfirmed:true,
  attackDamageConfirmed:true,splashedBugConfirmed:true});
 assert.equal(both.bitingBugStatusStacks,2);
 assert.equal(both.splashedBugStatusStacks,2);
 assert.equal(both.statusesApplied,0);
});
test("duplicate toxin or resilient traits never multiply preview status stacks or dice",()=>{
 const a=actor([
  trait("Ядовитый","p"),trait("Токсичная Кровь","b1",{parentId:"p"}),
  trait("Токсичная Кровь","b2",{parentId:"p"}),
  trait("Устойчивый","r1",{choice:"яд"}),trait("Устойчивый","r2",{choice:"яд"})
 ]);
 const p=poisonDefensePreview(a,{damageTaken:5,attackDamageConfirmed:true,splashedBugConfirmed:true});
 assert.equal(p.splashedBugStatusStacks,5);
 assert.equal(p.splashedBugEnvironmentalDamagePerTurn,1);
 const r=resilientStatusPreview(a,{damageType:"яд",statusLinked:true,quantity:5,
  successes:2,quantityKind:"reserve"});
 assert.equal(r.statusResistanceDice,4);
 assert.equal(r.suggestedReduction,2);
});
test("NPC/creature fixed statblocks and unrelated Items never gain player trait previews",()=>{
 for(const kind of ["npc","creature"]){
  const a=actor([
   trait("Внешний Слой","outer"),
   trait("Устойчивый","r",{choice:"огонь"}),
   trait("Ядовитый","p"),
   trait("Токсичная Кровь","t",{parentId:"p"})
  ],kind);
  assert.equal(outerLayerDefensePreview(a,{damageKind:"magic"}).magicSoakDice,0);
  assert.equal(resilientStatusPreview(a,{damageType:"огонь",statusLinked:true,
   quantity:5,successes:2,quantityKind:"duration"}).eligible,false);
  const poison=poisonDefensePreview(a,{damageTaken:4,biteDamageConfirmed:true,
   attackDamageConfirmed:true,splashedBugConfirmed:true});
  assert.equal(poison.bitingBugStatusStacks,null);
  assert.equal(poison.splashedBugStatusStacks,null);
 }
 const fake=actor([{id:"custom",name:"Ядовитый",type:"trait",system:{}}]);
 assert.equal(poisonDefensePreview(fake,{damageTaken:2,biteDamageConfirmed:true}).hasPoisonous,false);
});
test("all status APIs are explicitly exposed, never invoked automatically",()=>{
 const hk=readFileSync(new URL("../module/hk.js",import.meta.url),"utf8");
 for(const part of ["previewOuterLayerDefense","previewResilientStatus","previewPoisonDefense"])
  assert(hk.includes(part+": (actor, context={}) => "));
 const source=readFileSync(new URL("../module/mechanics/defense-status-previews.js",import.meta.url),"utf8");
 assert(!/\b(?:doc|actor)\.update\(/.test(source));
 assert(!source.includes("game.settings.set("));
 assert(!source.includes("createEmbeddedDocuments("));
});
