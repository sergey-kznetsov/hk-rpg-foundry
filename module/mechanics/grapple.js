/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
/* Core RUS v1.8 pp.91,117: Grapple is always Pow, even when the weapon is
 * thrown at range. A target is caught only if at least one attack success
 * remains after the target's defense. Escaping normally is an opposed check;
 * the Net specifically requires successes equal to its Quality. */
const nat=x=>Number.isFinite(Number(x))?Math.max(0,Math.floor(Number(x))):0;
export function grappleAttackStat(attack={}){
  return attack?.grappleAttack===true?"pow":attack?.stat??"pow";
}
export function survivingGrapple({attackSuccesses=0,defenseSuccesses=0}={}){
  const attack=nat(attackSuccesses),defense=nat(defenseSuccesses);
  const remaining=Math.max(0,attack-defense);
  return {attack,defense,remaining,caught:remaining>0};
}
export function grappleEscapeThreshold(attack={},quality=0){
  return attack.grappleAttack===true&&attack.grappleEscapeUsesQuality===true?nat(quality):null;
}
export function grappledPenalty(key,grappled){
  return grappled===true&&["attackDiceDelta","defenseDiceDelta"].includes(key)?-1:0;
}
export function escapeCheck({stat="pow",statDice=0,extraStamina=0,successes=0,required=null}={}){
  if(!["pow","grace"].includes(stat))return {valid:false,reason:"escape-stat-must-be-pow-or-grace"};
  if(required!==null&&(!Number.isInteger(required)||required<0))
    return {valid:false,reason:"escape-threshold-invalid"};
  const dice=nat(statDice)+nat(extraStamina),cost=1+nat(extraStamina);
  const made=nat(successes);
  return {valid:true,stat,dice,cost,successes:made,required,
    escaped:required!==null?made>=required:null,
    opposed:required===null};
}
/* An opposed escape is optional: the holder MAY resist, RUS v1.8 p.117.
 * The general characteristic saving throw rule (p.6) negates an action with
 * equal OR greater defending successes. Without any successes an ordinary
 * escape attempt cannot succeed even if not actively opposed. */
export function opposedEscapeResult({escapeSuccesses=0,resist=false,holderSuccesses=0}={}){
  if(!Number.isInteger(escapeSuccesses)||escapeSuccesses<0||
    (resist&&(!Number.isInteger(holderSuccesses)||holderSuccesses<0)))
    return {valid:false,reason:"invalid-success-count"};
  if(resist!==true)return {valid:true,escaped:escapeSuccesses>0,
    decision:escapeSuccesses>0?"unopposed":"no-successes",tie:false};
  if(escapeSuccesses===holderSuccesses)
    return {valid:true,escaped:false,decision:"held-on-tie",tie:true};
  return {valid:true,escaped:escapeSuccesses>holderSuccesses,
    decision:escapeSuccesses>holderSuccesses?"escaped":"held",tie:false};
}
export function holderResistanceDice({powDice=0,naturalWeaponBonus=0,appendageBonus=0,
  investedStamina=0,availableStamina=0}={}){
  const values=[powDice,naturalWeaponBonus,appendageBonus,investedStamina,availableStamina];
  if(values.some(v=>!Number.isInteger(v)||v<0)||investedStamina>availableStamina)
    return {valid:false,reason:"invalid-resistance-pool"};
  return {valid:true,dice:powDice+naturalWeaponBonus+appendageBonus+investedStamina,
    cost:investedStamina};
}
export function grappleStatus({attackerUuid,targetUuid,weaponUuid,weaponName="",messageId,
  attackSuccesses=0,defenseSuccesses=0,escapeRequired=null,cruelEscape=false}={}){
  const result=survivingGrapple({attackSuccesses,defenseSuccesses});
  if(!result.caught)return null;
  if(!attackerUuid||!targetUuid||!messageId)return null;
  if(escapeRequired!==null&&(!Number.isInteger(escapeRequired)||escapeRequired<0))return null;
  return {attackerUuid,targetUuid,weaponUuid:weaponUuid??"",weaponName:String(weaponName),
    attackMessageId:messageId,remaining:result.remaining,escapeRequired,fixedEscape:escapeRequired!==null,
    cruelEscape:cruelEscape===true};
}
