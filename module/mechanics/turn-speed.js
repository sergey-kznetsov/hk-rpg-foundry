/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 pp. 8, 116–118. Independent of Stamina; only explicit turn-scoped debits.
const whole=v=>Number.isSafeInteger(v)&&v>=0;
export function previewTurnSpeed(actor,scope,maximum){
  if(!actor?.uuid||actor.isOwner!==true||typeof scope!=="string"||!scope||!whole(maximum))
    return {ok:false,reason:"invalid-speed-context"};
  const stored=actor.getFlag?.("hk-rpg","turnSpeed")??actor.flags?.["hk-rpg"]?.turnSpeed;
  const records=stored==null?[]:stored.records;
  if(!Array.isArray(records)||records.some(r=>!r||typeof r.scope!=="string"||!r.scope||!whole(r.spent))||
      new Set(records.map(r=>r.scope)).size!==records.length)
    return {ok:false,reason:"invalid-speed-ledger"};
  const spent=records.find(r=>r.scope===scope)?.spent??0;
  return {ok:true,scope,maximum,spent,remaining:Math.max(0,maximum-spent),records:records.map(r=>({...r}))};
}

export function planTurnSpeedDebit(actor,scope,maximum,cost){
  const before=previewTurnSpeed(actor,scope,maximum);
  if(!before.ok)return before;
  if(!whole(cost)||cost>before.remaining)return {ok:false,reason:"insufficient-or-invalid-speed"};
  const spent=before.spent+cost;
  if(!whole(spent))return {ok:false,reason:"invalid-speed-total"};
  // Keep the entries for all linked combatants in the current combat round.
  const roundScope=scope.slice(0,scope.lastIndexOf(":")+1);
  const records=before.records.filter(r=>r.scope!==scope&&r.scope.startsWith(roundScope));
  records.push({scope,spent});
  return {ok:true,before,cost,spent,remaining:Math.max(0,maximum-spent),
    updates:{"flags.hk-rpg.turnSpeed":{records}}};
}

export function sameTurnSpeedPlan(a,b){
  return Boolean(a?.ok&&b?.ok&&a.cost===b.cost&&a.before.scope===b.before.scope&&
    a.before.maximum===b.before.maximum&&a.before.spent===b.before.spent&&
    JSON.stringify(a.before.records)===JSON.stringify(b.before.records));
}
