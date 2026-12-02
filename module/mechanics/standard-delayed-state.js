/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 pp. 106–107, 120. Ordinary fire/poison only; special effects are GM-managed.
export const STANDARD_OD_PATH = "flags.hk-rpg.standardDelayedDamage";
export const OD_TYPES = Object.freeze({fire:"Огонь",poison:"Яд"});
const whole = v => Number.isSafeInteger(v) && v >= 0;
const key = v => typeof v === "string" && v.length > 0;
const fail = reason => ({ok:false,reason});
const empty = () => ({value:0,combatId:null,round:0});
export function readStandardOD(actor) {
  const stored = actor?.getFlag?.("hk-rpg","standardDelayedDamage");
  if(stored == null) return {fire:empty(),poison:empty()};
  if(typeof stored !== "object" || Array.isArray(stored) || Object.keys(stored).length !== 2) return null;
  const state = {};
  for(const type of Object.keys(OD_TYPES)) {
    const row = stored[type];
    if(!row || !whole(row.value) || !whole(row.round) ||
       !(row.combatId === null && row.round === 0 || key(row.combatId) && row.round > 0)) return null;
    state[type] = {value:row.value,combatId:row.combatId,round:row.round};
  }
  return state;
}
export function standardODTurn(actor,combat) {
  if(!actor?.uuid || actor.isOwner !== true || !combat?.started || !key(combat.id) ||
     !whole(combat.round) || combat.round < 1 || !whole(combat.turn) ||
     !key(combat.combatant?.id) || combat.combatant.actor?.uuid !== actor.uuid ||
     combat.combatant.defeated === true || combat.combatant.isOwner === false) return null;
  if(Array.from(combat.combatants ?? []).filter(c=>c.actor?.uuid===actor.uuid).length!==1) return null;
  return {combatId:combat.id,round:combat.round};
}
const processed = (row,turn) => row.combatId === turn.combatId && row.round >= turn.round;
// The existing preview functions are supplied by the action adapter, keeping their formulas canonical.
export function planStandardOD(actor,combat,{type,operation,amount=0,available=0,confirmed=false}={},rules={}) {
  if(!actor?.uuid || actor.isOwner !== true || confirmed !== true || !Object.hasOwn(OD_TYPES,type)) return fail("unconfirmed-context");
  const before = readStandardOD(actor);
  if(!before) return fail("invalid-ledger");
  const row = before[type], turn = standardODTurn(actor,combat);
  const after = {...before,[type]:{...row}};
  const next = after[type];
  if(operation === "merge") {
    const plan = rules.merge?.(row.value,amount,{standardSameType:true});
    if(!plan?.allowed || !whole(amount) || amount === 0) return fail("invalid-incoming");
    next.value = plan.after;
    // A fresh effect applied during its recipient's turn starts ticking next turn.
    if(turn && row.value === 0 && !processed(row,turn)) Object.assign(next,turn);
  } else if(operation === "clear") {
    next.value = 0;
  } else if(operation === "tick") {
    if(!turn || processed(row,turn)) return fail("not-own-turn-or-processed");
    const turnKey = JSON.stringify([turn.combatId,turn.round,actor.uuid,type]);
    const plan = rules.tick?.({stacks:row.value,turnKey,standardConfirmed:true});
    if(!plan?.allowed) return fail(plan?.reason ?? "invalid-tick");
    next.value = plan.after;
    Object.assign(next,turn);
  } else if(operation === "burn") {
    if(!turn || !processed(row,turn)) return fail("start-of-turn-not-resolved");
    const plan = rules.burn?.(row.value,amount,available,{ownTurn:true,standardConfirmed:true});
    if(!plan?.allowed) return fail(plan?.reason ?? "invalid-burn");
    next.value = plan.after;
  } else return fail("invalid-operation");
  if(!whole(next.value)) return fail("invalid-result");
  return {ok:true,type,operation,before,after,turn,rawDamage:operation==="tick"?row.value:0,
    changed:JSON.stringify(before)!==JSON.stringify(after),updates:{[STANDARD_OD_PATH]:after}};
}
export function sameStandardODPlan(a,b) {
  return Boolean(a?.ok && b?.ok && a.type===b.type && a.operation===b.operation &&
    JSON.stringify([a.before,a.after,a.turn])===JSON.stringify([b.before,b.after,b.turn]));
}
