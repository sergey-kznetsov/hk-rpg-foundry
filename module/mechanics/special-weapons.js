/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 p.89. Pure rules for special weapon modes.
const nat=v=>Number.isFinite(Number(v))?Math.max(0,Math.floor(Number(v))):0;
export function gripDamageBonus(attack,twoHands){return twoHands===true?nat(attack?.twoHandDamageBonus):0;}
export function shieldIgnored(attack,kind){return attack?.ignoreCoverAndShields===true&&["ranged","thrown"].includes(kind);}
export function boomerangReturns(die,grace){return Number.isInteger(die)&&die>=1&&die<=6&&Number.isFinite(grace)&&die<=grace;}
export function whipParryPenalty(attack,adjacent){return adjacent===false?nat(attack?.nonadjacentParryPenalty):0;}

/** MP-04, RUS v1.8 pp.90-91: pure composite and non-damaging grapple rules. */
export function scissorsChangeCost(previousChanges){return nat(previousChanges)>0?1:0;}
export function assembledScissorsQuality(left,right){
  if(left===null||left===undefined||right===null||right===undefined)return null;
  return nat(left)+nat(right);
}
export function reachGrapplePowPenalty(attack,atReach){return atReach===true?nat(attack?.grappleReachPowPenalty):0;}
export function grappleEscapeSuccesses(attack,quality){return attack?.grappleEscapeUsesQuality===true?nat(quality):null;}
