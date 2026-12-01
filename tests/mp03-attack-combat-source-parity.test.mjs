import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {combatForAttacker,requiresOrdinaryAttackRules}
 from "../module/mechanics/attack-combat-context.js";
const text=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const actor={uuid:"Scene.scene1.Token.t1.Actor.a"};
const token={id:"t1",actor,document:{id:"t1"}};
const c={id:"Combat.1",scene:null,started:true,combatants:[
 {id:"c1",actor,tokenId:"t1",initiative:12},
 {id:"c2",actor:{uuid:"other"},tokenId:"t2",initiative:6}
]};
test("source weapon and blank handmade weapon have identical normal-turn tax in a viewed encounter",()=>{
 const regular={type:"weapon",system:{attack:{documentRules:true}}},
       custom={type:"weapon",system:{attack:{damageBase:2}}};
 assert.equal(requiresOrdinaryAttackRules(regular,c),true);
 assert.equal(requiresOrdinaryAttackRules(custom,c),true);
 assert.equal(requiresOrdinaryAttackRules(custom,null),false); // 0-cost test gear outside combat
});
test("viewed global combat selected only for exact attacker token and Actor UUID",()=>{
 assert.equal(combatForAttacker({actor,token,sceneId:"scene1",viewed:c}),c);
 assert.equal(combatForAttacker({actor:{uuid:"wrong"},token,sceneId:"scene1",viewed:c}),null);
 assert.equal(combatForAttacker({actor,token:{id:"different"},sceneId:"scene1",viewed:c}),null);
 assert.equal(combatForAttacker({actor,token,sceneId:"scene1",viewed:{...c,scene:{id:"scene2"}}}),null);
 assert.equal(combatForAttacker({actor,token,sceneId:"scene1",viewed:{...c,scene:{id:"scene1"}}}).id,c.id);
});
test("battle resolution keeps the original actor and token through confirmation and doesn't bypass turn tax",()=>{
 const hk=text("module/hk.js");
 assert.match(hk,/const documented=requiresOrdinaryAttackRules\(weapon,combatContext\)/);
 assert.match(hk,/const taxPreview=documented\?previewAttackTurnTax\(actor,combatContext,attackerToken\)/);
 assert.match(hk,/const rechecked=documented\?previewAttackTurnTax\(actor,battle\(\),attackerToken\)/);
 assert.match(hk,/const attackCombat=combatContext\?\.id\?\?null/);
});

test("combat equipment uses viewed encounter to enforce manual Speed action",()=>{
 const hk=text("module/hk.js");
 assert.match(hk,/const equipmentCombat=\(\)=>globalThis\.canvas\?\.scene\?\.id/);
 assert.match(hk,/\?combatForAttacker\(\{actor,/);
 assert.match(hk,/const plan=planEquipmentToggle\(item,actor,\{combat:equipmentCombat\(\)\}\)/);
 assert.match(hk,/const again=planEquipmentToggle\(item,actor,\{combat:equipmentCombat\(\)\}\)/);
});
