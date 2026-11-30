import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { traitHunger,traitCombatModifiers } from "../module/mechanics/trait-rules.js";
import { calculateEffectiveSystem,conditionalTraitModifiers } from "../module/mechanics/effects.js";
import { isStandaloneTechnique,preparedTechniques } from "../module/mechanics/technique-kind.js";
import { previewFocusAttunement } from "../module/mechanics/focus-rules.js";
const rules=JSON.parse(readFileSync(new URL("../data/rules-core.json",import.meta.url),"utf8")).items;
const row=(type,name)=>({type,...structuredClone(rules[type].find(x=>x.name===name))});
const actor=(size,heart=7,items=[])=>({system:{meta:{size,speed:6,hunger:4,absorption:3},pools:{heart:{value:heart,max:7},satiety:{value:0,max:10}},stats:{pow:{value:3,half:0}}},items});
test("Удар: source Hunger by mechanical size, without mutating seed or token",()=>{
 const slam=row("trait","Удар");
 for(const [size,hunger] of [["small",1],["medium",2],["large",3],["Маленький",1]]){
  const a=actor(size,7,[slam]);a.system.token={width:4,height:4};
  assert.equal(traitHunger(slam,a.system),hunger);
  assert.equal(calculateEffectiveSystem(a).meta.hunger,4+hunger);
 }
 assert.equal(slam.system.hunger,2);
 assert.equal(traitHunger(slam,{meta:{size:"small"},kind:"npc"}),2);
 assert.equal(traitHunger(slam,{meta:{size:"giant"}}),2);
 assert.equal(traitHunger({type:"trait",name:"Удар",system:{hunger:2}},{meta:{size:"large"}}),2);
 slam.system.hunger=5;assert.equal(traitHunger(slam,{meta:{size:"small"}}),5);
});
test("conditional traits affect rolls and speed only, exactly at the source thresholds",()=>{
 const traits=[row("trait","Цивилизованный"),row("trait","Подлый")];
 const a=actor("medium",7,traits);
 assert.deepEqual(conditionalTraitModifiers(a),{attackDice:0,statDice:0,soakDice:0,speed:0});
 for(const hp of [2,1,0,7]){
  a.system.pools.heart.value=hp;
  const before=JSON.stringify(a);
  const c=conditionalTraitModifiers(a),e=calculateEffectiveSystem(a);
  assert.equal(c.statDice,hp<7?-1:0);assert.equal(c.attackDice,hp<7?-1:0);
  assert.equal(c.soakDice,hp<=1?2:0);assert.equal(e.meta.speed,hp<=1?8:6);
  assert.equal(e.meta.absorption,3);assert.equal(e.stats.pow.value,3);
  assert.equal(JSON.stringify(a),before);
 }
 assert.equal(traitCombatModifiers([{type:"trait",name:"Подлый",system:{}}],{heart:1,heartMax:7}).speed,0);
 assert.equal(traitCombatModifiers(traits,{heart:0,heartMax:0}).speed,0);
 a.items.push(row("trait","Сердечный"));a.system.pools.heart.value=7;
 assert.equal(conditionalTraitModifiers(a).attackDice,-1);
 assert.equal(calculateEffectiveSystem(a).pools.heart.max,8);
});
test("path and NPC reference cards do not consume preparation slots; unknown/custom types unchanged",()=>{
 const all=["art","spell"].flatMap(type=>rules[type].map(r=>({type,...structuredClone(r),system:{...r.system,prepared:true}})));
 assert.equal(all.filter(i=>i.system.techniqueKind==="pathAbility").length,14);
 assert.equal(all.filter(i=>i.system.techniqueKind==="npcAbility").length,2);
 assert.equal(preparedTechniques(all).length,5);
 assert.equal(isStandaloneTechnique(row("spell","Заряд")),true);
 assert.equal(isStandaloneTechnique({type:"art",system:{}}),true);
 assert.equal(isStandaloneTechnique({type:"path",system:{}}),false);
 assert.ok(all.every(i=>i.system.prepared===true));
});
test("focus cannot attune to a path reference or NPC-only ability",()=>{
 const a={items:[row("art","Боевая стойка"),row("spell","Направленный удар"),row("spell","Целебная Пыльца")]};
 const focus={type:"focus",parent:a,id:"f",system:{quality:1,storedTechnique:"Боевая стойка"}};
 assert.equal(previewFocusAttunement(a,focus,{duringRest:true}).reason,"technique-not-known");
 focus.system.storedTechnique="Направленный удар";
 assert.equal(previewFocusAttunement(a,focus,{duringRest:true}).reason,"technique-not-known");
 focus.system.storedTechnique="Целебная Пыльца";
 assert.equal(previewFocusAttunement(a,focus,{duringRest:true}).ok,true);
});
test("integration uses explicit contexts and preserves the manual guard",()=>{
 const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 const hk=read("module/hk.js"),sheet=read("module/sheets/actor-sheet.js");
 assert.match(hk,/conditionalTraitModifiers\(targetActor\)\.soakDice/);
 assert.match(hk,/conditionalTraitModifiers\(actor\)\.attackDice/);
 assert.match(hk,/conditionalTraitModifiers\(actor\)\.statDice/);
 assert.match(hk,/conditionalTraitModifiers\(holder\)\.statDice/);
 assert.match(sheet,/conditionalTraitModifiers\(this\.actor\)\.statDice/);
 assert.match(read("module/documents/actor.js"),/preparedTechniques\(this\.items\)/);
 assert.match(read("module/ui/token-panel.js"),/preparedTechniques\(actor\.items\)/);
 assert.match(read("templates/actor-bug-sheet.hbs"),/Способности Путей и НИПов/);
 const init=hk.slice(hk.indexOf("async rollInitiative("),hk.indexOf("async rollWeaponAttack("));
 assert.doesNotMatch(init,/conditionalTraitModifiers/);
 const parry=hk.slice(hk.indexOf("async resolveShieldParry("),hk.indexOf("async handleChatDamageButton("));
 assert.doesNotMatch(parry,/conditionalTraitModifiers/);
});
