/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// MP-04: RUS v1.8 printed pp. 24–25, 27. Pure previews only.
// Scene context, initiative, distance, Stamina, success rolls and state durations
// are GM supplied. Never spend resources, roll dice or update a Foundry document.
import {inspectTraitSelections} from "./trait-selection.js";
import {mechanicalSize} from "./trait-rules.js";
import {calculateEffectiveSystem} from "./effects.js";

const isFixed=a=>["npc","creature"].includes(a?.system?.kind);
const rowsOf=a=>isFixed(a)?[]:inspectTraitSelections(a??{}).rows;
const has=(rows,id)=>rows.some(row=>row.sourceId===id);
const numeric=v=>typeof v==="number"&&Number.isFinite(v);
const whole=v=>Number.isSafeInteger(v)&&v>=0;
// Unknown GM context is distinct from a false rule or a confirmed impossible action.
const tri=(flags)=>{
 if(flags.some(x=>x===false))return false;
 return flags.every(x=>x===true)?true:null;
};

// "Прыгающий": <=10 cells once/round for 3 Stamina (p. 25).
// A jump may replace dodge using Speed instead of Grace. A successful dodge
// avoids attacks of opportunity; a valid "Кроха" also avoids them.
// "Налетчик" may strike in melee on landing *during its own turn*, sharing
// the jump's Stamina; this is not an automatic extra attack roll.
export function jumpActionPreview(actor={},context={}) {
 const rows=rowsOf(actor),jump=has(rows,"trait-src-111");
 const tiny=has(rows,"trait-src-099")&&mechanicalSize(actor?.system)==="small";
 const raider=rows.some(row=>row.sourceId==="trait-src-112"&&
   rows.some(parent=>parent.id===row.parentId&&parent.sourceId==="trait-src-111"));
 const cells=context?.cells;
 const distanceOK=cells===undefined||cells===null?null:
   Number.isSafeInteger(cells)&&cells>=1&&cells<=10;
 const current=actor?.system?.pools?.stam?.value;
 const staminaOK=numeric(current)?current>=3:null;
 const roundOK=context?.usedThisRound===true?false:
   context?.usedThisRound===false?true:null;
 const canAttempt=jump?tri([distanceOK,staminaOK,roundOK]):false;
 const mode=context?.mode==="dodge"?"dodge":context?.mode==="turn"?"turn":null;
 const success=context?.dodgeSuccesses;
 const knownSuccess=whole(success);
 const preventsOpportunity=jump&&tiny?true:
   jump&&mode==="dodge"&&knownSuccess?success>0:null;
 const requestedLanding=context?.landingMelee===true&&mode==="turn";
 const landingMelee=raider&&requestedLanding?canAttempt:false;
 const flyingTarget=jump&&context?.targetFlying===true?canAttempt:false;
 return {
  hasJump:jump,hasRaider:raider,validTiny:tiny,mode,canAttempt,
  maxCells:jump?10:null,staminaCost:jump?3:null,maxPerRound:jump?1:null,
  dodgeUses:jump&&mode==="dodge"?"speed":null,
  sourcePreventsOpportunityAttack:preventsOpportunity,
  flyingTargetAttackAllowed:flyingTarget,
  landingMeleeAllowed:landingMelee,
  landingAttackExtraStamina:landingMelee===true?0:null,
  landingSharesJumpStamina:landingMelee===true,
  rollsPerformed:0,staminaSpent:0,writeOperations:0,
  gmResolvesContext:true
 };
}

// "Защитный Клубок" must be the first action; it ends the turn and grants
// Absorption = Shell until next turn (p. 27), without modifying the actor.
// "Катящийся Рывок" may roll straight 5+Speed before finishing the turn.
// It needs an explicitly valid parent: Defensive Ball OR External Shell via
// Soft Body. External Shell must already have been entered by the GM; its
// durability, damage and own absorption are separate, not reimplemented here.
export function defensiveRollPreview(actor={},context={}) {
 const rows=rowsOf(actor),stance=context?.stance;
 const ball=has(rows,"trait-src-125");
 const shell=rows.some(r=>r.sourceId==="trait-src-105"&&r.parentId!==null);
 const parentSource=stance==="ball"?"trait-src-125":
   stance==="shell"?"trait-src-105":null;
 const ownsStance=stance==="ball"?ball:stance==="shell"?shell:false;
 const activated=stance==="ball"?context?.firstAction===true?true:
   context?.firstAction===false?false:null:
   stance==="shell"?context?.shellEntered===true?true:
   context?.shellEntered===false?false:null:null;
 const canActivate=ownsStance?activated:false;
 const eligibleRoll=parentSource&&rows.some(r=>r.sourceId==="trait-src-126"&&
   rows.some(parent=>parent.id===r.parentId&&parent.sourceId===parentSource));
 const canRoll=eligibleRoll?canActivate:false;
 const natural=has(rows,"trait-src-021")||has(rows,"trait-src-022");
 const effective=canActivate===true?calculateEffectiveSystem(actor):null;
 const shellValue=effective?.stats?.shell?.value;
 const speed=effective?.meta?.speed;
 const absorption=stance==="ball"&&canActivate===true&&numeric(shellValue)?
   shellValue:null;
 const distance=canRoll===true&&numeric(speed)?5+speed:null;
 return {
  stance:parentSource?stance:null,hasDefensiveBall:ball,hasExternalShell:shell,
  hasRollingDash:eligibleRoll===true,
  canActivate,canRoll,
  shellEntryStamina:stance==="shell"&&shell?1:null,
  temporaryAbsorptionEqualsShell:absorption,
  temporaryAbsorptionUntilNextTurn:absorption!==null,
  endsTurn:stance==="ball"&&canActivate===true,
  straightRollMaxCells:distance,
  mayUseOneNaturalAttack:canRoll===true&&natural,
  allowedNaturalAttackCount:canRoll===true&&natural?1:0,
  rollsPerformed:0,staminaSpent:0,writeOperations:0,
  gmResolvesContext:true
 };
}
