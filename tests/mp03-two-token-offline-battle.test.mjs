/* MP-03: deterministic two-token OFFLINE contract smoke, NOT Foundry VTT 13 E2E.
 * All game data and dice are synthetic; run live Foundry acceptance separately.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {planGroupInitiative} from "../module/mechanics/group-initiative.js";
import {initiativeTotal,weaponInitiativeBonus} from "../module/mechanics/initiative.js";
import {previewAttackTurnTax,attackStaminaSpend} from "../module/mechanics/attack-turn-tax.js";
import {planAttackDebitWrite,resourceWriteConfirmed} from "../module/mechanics/resource-plans.js";
import {attackDice,resolvedParryDamage,defenseProfile,resolveDamage} from "../module/mechanics/combat.js";
import {defenseReactionPreview,verifyDefenseRolls} from "../module/mechanics/defense-reactions.js";
import {previewDamagePools,sameDamagePoolSnapshot} from "../module/mechanics/damage-pools.js";
import {validateDamageInput,damageAuthority,damageOperationContext,
 damageAlreadyApplied,confirmedDamageWrite} from "../module/mechanics/damage-transaction.js";
const roll=values=>({terms:[{results:values.map(result=>({result}))}]});
const actor=(id,name,{weapon=false,armor=false}={})=>{
 const w={id:"weapon",name:"Тестовый гвоздь",type:"weapon",system:{equipped:true,attack:{initiativeBonus:1}}};
 const a={id:"armor",name:"Проверочная броня",type:"armor",system:{
  equipped:true,defense:{dr:1,durability:{value:3,max:3},absorbBonus:0,absorbRerolls:0}
 }};
 return {
  uuid:"Actor."+id,name,isOwner:true,
  items:[...(weapon?[w]:[]),...(armor?[a]:[])],
  flags:{"hk-rpg":{appliedDamage:{}}},
  system:{kind:"character",stats:{
   pow:{value:3,half:0},grace:{value:3,half:0},
   shell:{value:3,half:0},insight:{value:2,half:0}},
   pools:{heart:{value:7,max:7},stam:{value:4,max:4},soul:{value:3,max:3}},
   combat:{statuses:{}},derived:{encumbrancePenalty:0,staminaSurcharge:0}},
  writeCount:0,
  getFlag(namespace,key){return this.flags?.[namespace]?.[key];},
  async update(patch){
   this.writeCount++;
   for(const [path,value]of Object.entries(patch)){
    const parts=path.split("."),leaf=parts.pop();
    let node=this;
    for(const k of parts)node=node[k]??=({});
    node[leaf]=structuredClone(value);
   }
   return this;
  }
 };
};
const fight=()=>{
 const attacking=actor("attacker","MP03-Тестовый Жук",{weapon:true});
 const defending=actor("defender","MP03-Цель",{armor:true});
 const tokens=[
  {id:"tok-a",actor:attacking,document:{id:"tok-a"}},
  {id:"tok-b",actor:defending,document:{id:"tok-b"}}
 ];
 const combatants=tokens.map((t,i)=>({
  id:"combatant-"+i,tokenId:t.id,actor:t.actor,isOwner:true,initiative:null
 }));
 const combat={id:"mp03-round",round:1,turn:0,
  combatant:combatants[0],combatants};
 const game={world:{id:"mp03-sandbox"},user:{id:"GM",isGM:true},users:{activeGM:{id:"GM"}}};
 return {attacking,defending,tokens,combatants,combat,game};
};
test("MP03 OFFLINE two tokens: turn, initiative, equipped attack, dodge, soak and one stamped damage write",async()=>{
 const {attacking,defending,tokens,combatants,combat,game}=fight();
 const prepared=planGroupInitiative(tokens,combatants);
 assert.equal(prepared.eligible.length,2);
 combatants[0].initiative=initiativeTotal([4,3,2],weaponInitiativeBonus(attacking.items));
 combatants[1].initiative=initiativeTotal([2,4],weaponInitiativeBonus(defending.items));
 assert.equal(combatants[0].initiative,10);
 assert.equal(combatants[1].initiative,6);
 assert.equal(planGroupInitiative(tokens,combatants).eligible.length,0);
 assert.equal(planGroupInitiative(tokens,combatants).skipped.length,2);
 const turn=previewAttackTurnTax(attacking,combat,tokens[0]);
 assert.equal(turn.allowed,true);assert.equal(turn.tax,0);
 const spend=attackStaminaSpend({invested:1,turnTax:turn.tax});
 assert.equal(spend,1);
 const debit=planAttackDebitWrite(attacking.system.pools.stam.value,spend,{turnRecord:turn.record});
 assert.deepEqual(debit,{"system.pools.stam.value":3,
  "flags.hk-rpg.turnAttackTax":{scope:"mp03-round:1:combatant-0",count:1}});
 await attacking.update(debit);
 assert(resourceWriteConfirmed(attacking,debit));
 assert.equal(attacking.system.pools.stam.value,3);
 assert.equal(previewAttackTurnTax(attacking,combat,tokens[0]).tax,1);
 // Deterministic recorded dice. This does not claim an actual Foundry Roll.
 assert.equal(attackDice({stat:3,quality:1,invested:1}),5);
 const attackRoll=roll([5,6,5,1,2]),attackSuccesses=
  attackRoll.terms[0].results.filter(r=>r.result>=5).length;
 assert.equal(attackSuccesses,3);
 const attack={successes:attackSuccesses,baseDamage:3,invested:1,amount:5,
  parryable:true,attackWeaponWeight:1,ranged:false,damageType:"physical"};
 const reaction=defenseReactionPreview(defending,attack,{method:"dodge",invested:0});
 assert.equal(reaction.allowed,true);
 assert.equal(reaction.cost,1);assert.equal(reaction.dice,3);
 const dodgeRoll=roll([5,2,4]),dodgeSuccesses=verifyDefenseRolls(
  [dodgeRoll],{rerollIndices:[]},reaction.rerolls);
 assert.equal(dodgeSuccesses,1);
 const remaining=resolvedParryDamage({baseDamage:3,attackSuccesses,
  parrySuccesses:dodgeSuccesses,attackerInvestment:1});
 assert.equal(remaining.remaining,2);assert.equal(remaining.amount,4);
 const armor=defending.items.find(item=>item.type==="armor").system;
 const profile=defenseProfile({damageType:"physical",armor,shell:3,shellHalf:0});
 assert.equal(profile.dr,1);
 assert.equal(profile.dice,3);
 const soakRoll=roll([5,2,1]);
 assert.equal(soakRoll.terms[0].results.filter(r=>r.result>=5).length,1);
 const damage=resolveDamage({amount:remaining.amount,dr:profile.dr,successes:1,absorption:0});
 assert.equal(damage.finalDamage,2);
 const first=previewDamagePools(defending,{damage:0,defenseCost:reaction.cost});
 assert.equal(first.allowed,true);
 const plan=previewDamagePools(defending,{damage:damage.finalDamage,defenseCost:reaction.cost});
 assert.equal(sameDamagePoolSnapshot(first,plan),true);
 assert.equal(plan.after.heart,5);assert.equal(plan.after.stam,3);
 const messageId="MP03_TEST_ROUND1_MESSAGE1";
 assert(validateDamageInput({messageId,amount:damage.finalDamage,defenseCost:reaction.cost}));
 const context=damageOperationContext(game,defending);
 assert(damageAuthority(game,defending,messageId,context));
 assert.equal(damageAlreadyApplied(defending,messageId),false);
 const patch={...plan.updates,["flags.hk-rpg.appliedDamage."+messageId]:true};
 await defending.update(patch);
 assert(confirmedDamageWrite(defending,patch,messageId));
 assert.equal(damageAlreadyApplied(defending,messageId),true);
 // The second chat click is rejected before planning or updating damage.
 const writeCount=defending.writeCount;
 if(!damageAlreadyApplied(defending,messageId))await defending.update(patch);
 assert.equal(defending.writeCount,writeCount);
 assert.equal(defending.system.pools.heart.value,5);
 assert.equal(defending.system.pools.stam.value,3);
 assert.equal(attacking.writeCount,1);
 assert.equal(defending.writeCount,1);
});
test("MP03 OFFLINE combat: canceled actions, changed resources and GM switch cannot create damage",async()=>{
 const {attacking,defending,tokens,combat,game}=fight();
 // A canceled attack performs no debit before explicit confirmation.
 const before=JSON.stringify({a:attacking.system.pools,d:defending.system.pools});
 assert.equal(attackStaminaSpend({invested:1,turnTax:0}),1);
 assert.equal(JSON.stringify({a:attacking.system.pools,d:defending.system.pools}),before);
 assert.equal(attacking.writeCount,0);
 const pre=previewDamagePools(defending,{damage:0,defenseCost:1});
 defending.system.pools.stam.value=3; // concurrent change during a roll
 const now=previewDamagePools(defending,{damage:2,defenseCost:1});
 assert.equal(sameDamagePoolSnapshot(pre,now),false);
 assert.equal(defending.writeCount,0);
 const id="MP03_TEST_ROUND1_MESSAGE1",ctx=damageOperationContext(game,defending);
 assert.equal(damageAuthority(game,defending,id,ctx),true);
 game.users.activeGM.id="ANOTHER_GM";
 assert.equal(damageAuthority(game,defending,id,ctx),false);
 assert.equal(defending.writeCount,0);
 const oldCombat=previewAttackTurnTax(attacking,combat,tokens[0]);
 assert.equal(oldCombat.allowed,true);
 combat.turn=1;combat.combatant=combat.combatants[1];
 assert.equal(previewAttackTurnTax(attacking,combat,tokens[0]).reason,"not-own-turn");
 assert.equal(attacking.writeCount,0);
});
test("MP03 OFFLINE: verified zero-cost equipment attack has no update or turn stamp outside combat",async()=>{
 const a=actor("custom","Пользовательское оружие",{weapon:true});
 const t=previewAttackTurnTax(a,null,null);
 assert.equal(t.allowed,true);assert.equal(t.writeCounter,false);
 const patch=planAttackDebitWrite(a.system.pools.stam.value,0);
 assert.deepEqual(patch,{});
 if(Object.keys(patch).length)await a.update(patch);
 assert.equal(a.writeCount,0);
 assert.equal(a.system.pools.stam.value,4);
});
