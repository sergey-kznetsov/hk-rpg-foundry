import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {jumpActionPreview,defensiveRollPreview} from "../module/mechanics/contextual-actions.js";
import {calculateEffectiveSystem} from "../module/mechanics/effects.js";
import {inspectTraitSelections} from "../module/mechanics/trait-selection.js";

const json=p=>JSON.parse(readFileSync(new URL("../"+p,import.meta.url),"utf8"));
const seeds=json("data/rules-core.json").items.trait;
const trait=(name,id,selection={})=>{
 const found=seeds.find(t=>t.name===name);
 assert(found,"missing source trait: "+name);
 return {id,name,type:"trait",system:{...structuredClone(found.system),traitSelection:selection}};
};
const actor=(items=[],options={})=>({
 items,system:{
  kind:options.kind??"bug",
  stats:{pow:{value:3,half:0},grace:{value:3,half:0},shell:{value:4,half:0},insight:{value:3,half:0}},
  meta:{size:options.size??"medium",speed:6,hunger:2,fright:0,appeal:0},
  pools:{heart:{value:5,max:8},soul:{value:2,max:4},
   stam:options.stam===undefined?{value:8,max:8}:options.stam,
   satiety:{value:12,max:20}}
 }
});
const context={mode:"turn",cells:6,usedThisRound:false};
test("jump, raider, ball and rolling rules are source-backed on printed pp. 25/27",()=>{
 for(const [name,id,page]of [
  ["Прыгающий","trait-src-111",25],["Налетчик","trait-src-112",25],
  ["Защитный Клубок","trait-src-125",27],["Катящийся Рывок","trait-src-126",27]
 ]){
  const seed=seeds.find(t=>t.name===name);
  assert.equal(seed.system.traitSpec.sourceId,id);
  assert(seed.system.sourceLocator.includes("с. "+page));
 }
 const jumping=seeds.find(x=>x.name==="Прыгающий").system.movementRules;
 assert.equal(jumping.maxCells,10);assert.equal(jumping.staminaCost,3);assert.equal(jumping.maxPerRound,1);
 assert.equal(jumping.speedInsteadOfGrace,true);
 const raider=seeds.find(x=>x.name==="Налетчик").system.movementRules;
 assert.equal(raider.extraAttackStamina,0);assert.equal(raider.shareJumpStamina,true);
 const ball=seeds.find(x=>x.name==="Защитный Клубок").system.defenseRules;
 assert.equal(ball.firstActionEndsTurn,true);assert.equal(ball.temporaryAbsorptionEqualsShell,true);
 const rolling=seeds.find(x=>x.name==="Катящийся Рывок").system.defenseRules;
 assert.equal(rolling.straightMoveBonusCells,5);assert.equal(rolling.movePlusSpeed,true);
});
test("jump requires explicit usage, known distance and sufficient Stamina; no deductions",()=>{
 const a=actor([trait("Прыгающий","jump")]);
 const before=JSON.stringify(a);
 const none=jumpActionPreview(a);
 assert.equal(none.hasJump,true);
 assert.equal(none.maxCells,10);
 assert.equal(none.staminaCost,3);
 assert.equal(none.maxPerRound,1);
 assert.equal(none.canAttempt,null,"unknown GM round/distance must not imply readiness");
 const p=jumpActionPreview(a,context);
 assert.equal(p.canAttempt,true);
 assert.equal(p.staminaSpent,0);
 assert.equal(p.rollsPerformed,0);
 assert.equal(p.writeOperations,0);
 assert.equal(JSON.stringify(a),before);
});
test("jump rejects overlong/invalid distances, repeated use and insufficient Stamina",()=>{
 const a=actor([trait("Прыгающий","jump")]);
 for(const cells of [-1,0,11,1.2,"4",Infinity,NaN])
  assert.equal(jumpActionPreview(a,{...context,cells}).canAttempt,false);
 assert.equal(jumpActionPreview(a,{...context,cells:10}).canAttempt,true);
 assert.equal(jumpActionPreview(a,{...context,usedThisRound:true}).canAttempt,false);
 a.system.pools.stam.value=2;
 assert.equal(jumpActionPreview(a,context).canAttempt,false);
 a.system.pools.stam.value=3;
 assert.equal(jumpActionPreview(a,context).canAttempt,true);
 a.system.pools.stam={value:null};
 assert.equal(jumpActionPreview(a,context).canAttempt,null);
});
test("dodge uses Speed rather than Grace; positive successes grant source protection",()=>{
 const a=actor([trait("Прыгающий","jump")]);
 const base={...context,mode:"dodge"};
 const unknown=jumpActionPreview(a,base);
 assert.equal(unknown.dodgeUses,"speed");
 assert.equal(unknown.sourcePreventsOpportunityAttack,null);
 assert.equal(jumpActionPreview(a,{...base,dodgeSuccesses:0}).sourcePreventsOpportunityAttack,false);
 assert.equal(jumpActionPreview(a,{...base,dodgeSuccesses:1}).sourcePreventsOpportunityAttack,true);
 assert.equal(jumpActionPreview(a,{...base,dodgeSuccesses:2}).sourcePreventsOpportunityAttack,true);
 assert.equal(jumpActionPreview(a,{...context,dodgeSuccesses:2}).sourcePreventsOpportunityAttack,null);
});
test("Tiny protection requires real Tiny trait AND confirmed Small size",()=>{
 const a=actor([trait("Прыгающий","jump"),trait("Кроха","tiny")],{size:"small"});
 const p=jumpActionPreview(a,context);
 assert.equal(p.validTiny,true);
 assert.equal(p.sourcePreventsOpportunityAttack,true);
 a.system.meta.size="medium";
 assert.equal(jumpActionPreview(a,context).validTiny,false);
 assert.equal(jumpActionPreview(a,context).sourcePreventsOpportunityAttack,null);
 a.items=a.items.filter(t=>t.id!=="tiny");
 a.system.meta.size="small";
 assert.equal(jumpActionPreview(a,context).sourcePreventsOpportunityAttack,null);
});
test("Raider with real Jump parent adds one free landing melee attack only on own turn",()=>{
 const a=actor([trait("Прыгающий","parent"),trait("Налетчик","raider",{parentId:"parent"})]);
 assert(!inspectTraitSelections(a).warnings.some(w=>w.code==="missing-parent"));
 const ready=jumpActionPreview(a,{...context,landingMelee:true});
 assert.equal(ready.hasRaider,true);
 assert.equal(ready.landingMeleeAllowed,true);
 assert.equal(ready.landingAttackExtraStamina,0);
 assert.equal(ready.landingSharesJumpStamina,true);
 assert.equal(ready.staminaCost,3,"original jump resource is not consumed twice");
 const reaction=jumpActionPreview(a,{...context,mode:"dodge",landingMelee:true});
 assert.equal(reaction.landingMeleeAllowed,false);
 const notRequested=jumpActionPreview(a,context);
 assert.equal(notRequested.landingMeleeAllowed,false);
 a.system.pools.stam.value=0;
 assert.equal(jumpActionPreview(a,{...context,landingMelee:true}).landingMeleeAllowed,false);
});
test("Raider without a valid Jump parent cannot grant free landing attack",()=>{
 const a=actor([trait("Налетчик","orphan")]);
 assert(inspectTraitSelections(a).warnings.some(w=>w.code==="missing-parent"));
 assert.equal(jumpActionPreview(a,{...context,landingMelee:true}).hasRaider,false);
 a.items.push(trait("Прыгающий","parent"));
 assert.equal(jumpActionPreview(a,{...context,landingMelee:true}).hasRaider,true);
 a.items[0].system.traitSelection.parentId="nonexistent";
 assert.equal(jumpActionPreview(a,{...context,landingMelee:true}).hasRaider,false);
});
test("Flying target is attackable during a possible Jump but its attack is not granted for free",()=>{
 const a=actor([trait("Прыгающий","jump")]);
 assert.equal(jumpActionPreview(a,{...context,targetFlying:true}).flyingTargetAttackAllowed,true);
 assert.equal(jumpActionPreview(a,{...context,targetFlying:true}).landingAttackExtraStamina,null);
 assert.equal(jumpActionPreview(a,{...context,usedThisRound:true,targetFlying:true}).flyingTargetAttackAllowed,false);
});
test("Defensive Ball requires first action; absorption equals effective Shell only as preview",()=>{
 const a=actor([trait("Защитный Клубок","ball")]);
 const before=JSON.stringify(a);
 assert.equal(defensiveRollPreview(a,{stance:"ball"}).canActivate,null);
 assert.equal(defensiveRollPreview(a,{stance:"ball",firstAction:false}).canActivate,false);
 const r=defensiveRollPreview(a,{stance:"ball",firstAction:true});
 assert.equal(r.canActivate,true);
 assert.equal(r.endsTurn,true);
 assert.equal(r.temporaryAbsorptionEqualsShell,4);
 assert.equal(r.temporaryAbsorptionUntilNextTurn,true);
 assert.equal(r.canRoll,false);
 assert.equal(r.staminaSpent,0);
 assert.equal(r.writeOperations,0);
 assert.equal(JSON.stringify(a),before);
});
test("Rolling Dash with actual Ball parent reports 5+effective Speed, one optional natural attack",()=>{
 const a=actor([trait("Защитный Клубок","ball"),trait("Катящийся Рывок","roll",{parentId:"ball"}),trait("Безногий","legless"),trait("Шипастый","spiny")]);
 const before=JSON.stringify(a);
 const effective=calculateEffectiveSystem(a);
 assert.equal(effective.meta.speed,5);
 const p=defensiveRollPreview(a,{stance:"ball",firstAction:true});
 assert.equal(p.hasRollingDash,true);
 assert.equal(p.canRoll,true);
 assert.equal(p.straightRollMaxCells,10);
 assert.equal(p.mayUseOneNaturalAttack,true);
 assert.equal(p.allowedNaturalAttackCount,1);
 assert.equal(JSON.stringify(a),before);
 const blocked=defensiveRollPreview(a,{stance:"ball",firstAction:false});
 assert.equal(blocked.canRoll,false);
 assert.equal(blocked.straightRollMaxCells,null);
});
test("Rolling Dash with External Shell needs valid Soft Body chain and explicit shell entry",()=>{
 const a=actor([trait("Мягкое Тело","soft"),
  trait("Внешний Панцирь","shell",{parentId:"soft"}),
  trait("Катящийся Рывок","roll",{parentId:"shell"}),
  trait("Удар","slam")]);
 const before=JSON.stringify(a);
 const p=defensiveRollPreview(a,{stance:"shell",shellEntered:true});
 assert.equal(p.hasExternalShell,true);
 assert.equal(p.hasRollingDash,true);
 assert.equal(p.canRoll,true);
 assert.equal(p.shellEntryStamina,1);
 assert.equal(p.straightRollMaxCells,11);
 assert.equal(p.temporaryAbsorptionEqualsShell,null,"shell durability is managed independently");
 assert.equal(p.mayUseOneNaturalAttack,true);
 assert.equal(p.staminaSpent,0);
 const missing=defensiveRollPreview(a,{stance:"shell"});
 assert.equal(missing.canRoll,null);
 assert.equal(missing.straightRollMaxCells,null);
 a.items=a.items.filter(t=>t.id!=="soft");
 const invalid=defensiveRollPreview(a,{stance:"shell",shellEntered:true});
 assert.equal(invalid.hasExternalShell,false);
 assert.equal(invalid.canRoll,false);
});
test("Rolling parent cannot be silently borrowed from another stance",()=>{
 const a=actor([trait("Защитный Клубок","ball"),
  trait("Мягкое Тело","soft"),
  trait("Внешний Панцирь","shell",{parentId:"soft"}),
  trait("Катящийся Рывок","roll",{parentId:"ball"})]);
 assert.equal(defensiveRollPreview(a,{stance:"ball",firstAction:true}).canRoll,true);
 assert.equal(defensiveRollPreview(a,{stance:"shell",shellEntered:true}).canRoll,false);
});
test("unrelated Actors, fixed NPCs and unknown contexts never modify a world",()=>{
 const a=actor([trait("Прыгающий","jump"),trait("Защитный Клубок","ball")]);
 const before=JSON.stringify(a);
 const noJump=jumpActionPreview(actor([]),context);
 assert.equal(noJump.hasJump,false);assert.equal(noJump.canAttempt,false);
 const unknown=defensiveRollPreview(a,{stance:"mist"});
 assert.equal(unknown.canActivate,false);
 assert.equal(unknown.temporaryAbsorptionEqualsShell,null);
 for(const kind of ["npc","creature"]){
  a.system.kind=kind;
  assert.equal(jumpActionPreview(a,context).hasJump,false);
  assert.equal(defensiveRollPreview(a,{stance:"ball",firstAction:true}).canActivate,false);
 }
 a.system.kind="bug";
 assert.equal(JSON.stringify(a),before);
 const hk=readFileSync(new URL("../module/hk.js",import.meta.url),"utf8");
 assert(hk.includes("previewJumpAction: (actor, context={}) => jumpActionPreview(actor, context)"));
 assert(hk.includes("previewDefensiveRoll: (actor, context={}) => defensiveRollPreview(actor, context)"));
});
