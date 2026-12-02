/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 pp.48,121. A focused Art is not a prepared slot. Reuse the
// existing shared soulFocus flag so a second Focus cannot be started
// concurrently and ordinary Stamina/Soul spending interrupts waiting Focus.
import {isStandaloneTechnique} from "./technique-kind.js";
import {artRequirements} from "./art-requirements.js";
import {readSoulFocus,soulFocusDue,SOUL_FOCUS_PATH} from "./soul-focus.js";
import {attackTurnScope} from "./attack-turn-tax.js";
import {canActIndependently} from "./damage-pools.js";
import {augmentState} from "./art-augment-state.js";
export const ART_TURN_PATH="flags.hk-rpg.artTurn";
export const ART_REACTION_PATH="flags.hk-rpg.artReaction";
const fail=reason=>({ok:false,reason});
const id=i=>i?.id??i?._id;
const own=(a,i)=>a?.isOwner===true&&a.system?.kind==="character"&&i?.type==="art"&&i.parent===a&&i.isOwner!==false&&Array.from(a.items??[]).includes(i)&&isStandaloneTechnique(i)&&typeof id(i)==="string";
const current=(a,c)=>c?.started===true&&typeof c.id==="string"&&Number.isSafeInteger(c.round)&&c.round>=1&&c.combatant?.id&&c.combatant?.actor?.uuid===a.uuid;
const uniqueCombatant=(a,c)=>{const cs=Array.from(c?.combatants??[]).filter(row=>row.actor?.uuid===a?.uuid);return cs.length===1&&cs[0].defeated!==true&&cs[0].isOwner!==false?cs[0]:null;};
const record=a=>a?.getFlag?.("hk-rpg","artTurn")??a?.flags?.["hk-rpg"]?.artTurn;
const artRecord=f=>f?.kind==="art";
function validFocus(f){
 return artRecord(f)&&["waiting","ready","interrupted"].includes(f.phase)&&["actorUuid","combatId","combatantId","itemId","name"].every(k=>typeof f[k]==="string"&&f[k])&&Number.isSafeInteger(f.round)&&f.round>=1;
}
const matches=(f,a,i)=>validFocus(f)&&f.actorUuid===a.uuid&&f.itemId===id(i)&&f.name===i.name;
export function planArtFocus(a,i,c,token=null){
 if(!own(a,i)||i.system?.prepared!==false||i.system?.manualResolution!==true||!artRequirements(i)||!canActIndependently(a))return fail("not-known-unprepared-art");
 if(readSoulFocus(a)!=null)return fail("focus-already-exists");
 if(["waiting","invalid"].includes(augmentState(a,c).status))return fail("augment-already-waiting");
 const turn=attackTurnScope(a,c,token);
 if(!turn.allowed||!current(a,c)||uniqueCombatant(a,c)?.id!==c.combatant.id)return fail("own-unambiguous-turn-required");
 const focus={kind:"art",phase:"waiting",actorUuid:a.uuid,combatId:c.id,combatantId:c.combatant.id,round:c.round,itemId:id(i),name:i.name};
 return {ok:true,focus,updates:{[SOUL_FOCUS_PATH]:focus}};
}
export function planArtFocusTurn(a,c){
 const f=readSoulFocus(a);
 if(!validFocus(f)||!soulFocusDue(f,c)||f.actorUuid!==a?.uuid||a.isOwner!==true)return fail("not-due");
 const i=Array.from(a.items??[]).find(i=>id(i)===f.itemId);
 const ready=f.phase==="waiting"&&own(a,i)&&matches(f,a,i)&&artRequirements(i)&&i.system?.prepared===false&&uniqueCombatant(a,c)?.id===f.combatantId&&canActIndependently(a);
 if(f.phase==="ready")return fail("already-ready");
 return {ok:true,ready,updates:{[SOUL_FOCUS_PATH]:ready?{...f,phase:"ready"}:null}};
}
export function artFocusStatus(a,i,c){
 const f=readSoulFocus(a);
 if(!artRecord(f)||!matches(f,a,i))return null;
 const cs=uniqueCombatant(a,c);
 if(!c?.started||c.id!==f.combatId||cs?.id!==f.combatantId)return "stale";
 if(f.phase==="ready"&&c.round>=f.round+1)return "ready";
 if(f.phase==="waiting"&&c.round>f.round+1)return "stale";
 return f.phase;
}
// Only a GM-confirmed record of a manually resolved Art, not an attack,
// automatic payment, or declaration that the conditions have been verified.
// Reaction exceptions and named/ongoing unique rules remain manual.
export function planManualArtUse(a,i,c,{reaction=false,triggerConfirmed=false,focusSpendConfirmed=false}={}){
 if(!own(a,i)||!canActIndependently(a))return fail("invalid-art");
 const rules=artRequirements(i);
 if(!rules||i.system.manualResolution!==true)return fail("unsupported-art");
 const f=readSoulFocus(a),pending=["preparing","waiting"].includes(f?.phase);
 if(pending&&!reaction)return fail("focus-waiting");
 const cs=uniqueCombatant(a,c);
 if(!c?.started||!cs||typeof c.id!=="string"||!Number.isSafeInteger(c.round)||c.round<1||!c.combatant?.id)return fail("active-combat-required");
 const focused=i.system.prepared!==true&&artFocusStatus(a,i,c)==="ready";
 if(i.system.prepared!==true&&!focused)return fail("art-not-prepared-or-focused");
 const activation=rules.activation;
 if(!reaction&&["waiting","invalid"].includes(augmentState(a,c).status))return fail("augment-occupies-ordinary-art");
 const canReact=["reaction","augmentOrReaction","specialOrReaction"].includes(activation);
 if(reaction?(!canReact||triggerConfirmed!==true):activation==="reaction")return fail("reaction-trigger-required");
 if(!reaction&&(!current(a,c)||c.combatant.id!==cs.id))return fail("own-turn-required");
 if(pending&&reaction&&soulFocusDue(f,c))return fail("resolve-due-focus-first");
 const positiveCost=(i.system?.cost?.stam??0)>0||(i.system?.cost?.soul??0)>0;
 if(pending&&reaction&&positiveCost&&focusSpendConfirmed!==true)return fail("confirm-manual-focus-interruption");
 const scope=c.id+":"+c.round+":"+cs.id;
 const prior=record(a);
 if(prior!=null&&(!prior||typeof prior.scope!=="string"||typeof prior.itemId!=="string"))return fail("invalid-art-turn-ledger");
 if(!reaction&&prior?.scope===scope)return fail("art-already-recorded-this-turn");
 const updates={};
 if(!reaction)updates[ART_TURN_PATH]={scope,itemId:id(i)};
 else{
  const reactionScope=c.id+":"+c.round+":"+c.combatant.id;
  const previous=a.getFlag?.("hk-rpg","artReaction")??a.flags?.["hk-rpg"]?.artReaction;
  if(previous!=null&&(typeof previous.scope!=="string"||!Number.isSafeInteger(previous.count)||previous.count<1))return fail("invalid-art-reaction-ledger");
  const count=previous?.scope===reactionScope?previous.count:0;
  if(!Number.isSafeInteger(count+1))return fail("invalid-reaction-count");
  updates[ART_REACTION_PATH]={scope:reactionScope,count:count+1,itemId:id(i)};
 }
 const interruptsFocus=Boolean(pending&&reaction&&focusSpendConfirmed===true);
 if(interruptsFocus)updates[SOUL_FOCUS_PATH]={...f,phase:"interrupted"};
 else if(focused)updates[SOUL_FOCUS_PATH]=null;
 return {ok:true,scope,focused,reaction,interruptsFocus,updates};
}
export function planDiscardArtFocus(a){
 const f=readSoulFocus(a);
 return a?.isOwner===true&&artRecord(f)?{ok:true,updates:{[SOUL_FOCUS_PATH]:null}}:fail("no-art-focus");
}
