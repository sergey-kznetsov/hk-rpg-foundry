/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
import { GLORY_STAMINA_PATH, planGloryStaminaSpend } from "./glory-stamina.js";
import { interruptSoulFocus, SOUL_FOCUS_PATH } from "./soul-focus.js";
/* HKRPG RUS v1.8, printed pp. 9, 119-120.
 * Incoming damage at verified Death's Door or unconsciousness goes to Stamina.
 * The choice to ENTER Death's Door / unconsciousness is GM-controlled.
 * This pure module never updates documents, rolls dice or creates status flags. */
const whole = value => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const blocked = reason => ({allowed:false,reason,updates:null});
const itemContentId = item => item?.flags?.["hk-rpg"]?.contentId ?? null;
export const CRITICAL_STATE_PATH = "flags.hk-rpg.criticalState";

export function deathAtZeroStamina(managed, stamina) {
 return stamina===0&&["death-door","unconscious"].includes(managed);
}

export function criticalDamageState(actor) {
 const managed=actor?.getFlag?.("hk-rpg","criticalState")?.mode;
 const items=Array.from(actor?.items??[]).filter(item=>item?.type==="condition");
 const doors=items.filter(item=>itemContentId(item)==="condition-0010"||item.name==="Врата Смерти");
 if(doors.length>1)return {allowed:false,reason:"duplicate-deaths-door"};
 if(doors.length===1&&itemContentId(doors[0])!=="condition-0010")
  return {allowed:false,reason:"unverified-deaths-door"};
 if(doors.length===1&&(!whole(doors[0].system?.stacks?.value)||doors[0].system.stacks.value>1))
  return {allowed:false,reason:"invalid-deaths-door-stacks"};
 const statuses=actor?.system?.combat?.statuses??{};
 const deathsDoor=managed==="death-door"||statuses.deathsDoor===true||statuses.deathDoor===true||
  (doors.length===1&&doors[0].system.stacks.value===1);
 const unconscious=managed==="unconscious"||statuses.unconscious===true||
  items.some(item=>item.name==="Без сознания"||item.name==="Потеря сознания");
 return {allowed:true,reason:null,deathsDoor,unconscious,active:deathsDoor||unconscious,
  ...(managed?{managed,dead:managed==="dead"||deathAtZeroStamina(managed,actor.system?.pools?.stam?.value)}:{})};
}

export function canActIndependently(actor) {
 const state=criticalDamageState(actor);
 const mode=actor?.getFlag?.("hk-rpg","criticalState")?.mode;
 return mode!=="dead"&&mode!=="unconscious"&&!state.unconscious&&!state.dead;
}

export function criticalStateLabel(actor) {
 const state=criticalDamageState(actor);
 if(state.dead)return "Жук погиб";
 if(state.unconscious)return "Без сознания";
 if(state.deathsDoor)return "У Врат Смерти";
 return actor?.system?.pools?.heart?.value===0?"Сердца на нуле":null;
}

// Called AFTER any parry, dodge, damage reduction, Shell and Absorption.
// Stamina used to defend and Stamina damaged by the hit must be subtracted
// in the SAME Actor.update, instead of overwriting one debit with the other.
export function previewDamagePools(actor,{damage=0,defenseCost=0,defenseGlory=0,requestedPool="heart"}={}){
 if(!actor?.uuid||actor.isOwner===false)return blocked("target-unavailable");
 if(!whole(damage)||!whole(defenseCost)||!whole(defenseGlory)||defenseGlory>defenseCost)
  return blocked("invalid-damage-or-cost");
 if(!["heart","stam","soul"].includes(requestedPool))
  return blocked("unknown-damage-pool");
 const pools=actor.system?.pools??{};
 const heart=pools.heart?.value,stam=pools.stam?.value,soul=pools.soul?.value;
 if(!whole(heart)||!whole(stam)||!whole(soul))return blocked("invalid-pool-state");
 const critical=criticalDamageState(actor);
 if(!critical.allowed)return blocked(critical.reason);
 if(critical.dead)return blocked("target-dead");
 if(critical.active&&heart!==0)return blocked("critical-status-with-hearts");
 if(critical.unconscious&&defenseCost>0)return blocked("unconscious-cannot-defend");
 const paidFromNormal=defenseCost-defenseGlory;
 if(paidFromNormal>stam)return blocked("insufficient-defense-stamina");
 const glory=defenseGlory?planGloryStaminaSpend(actor,defenseGlory):null;
 if(defenseGlory&&!glory)return blocked("insufficient-glory-stamina");
 if(critical.active&&requestedPool==="soul")
  return blocked("critical-soul-damage-needs-gm");
 if(heart===0&&!critical.active&&requestedPool==="heart")
  return blocked("zero-hearts-unresolved");
 const pool=critical.active?"stam":requestedPool;
 if(critical.active&&stam===0&&damage>0)return blocked("already-at-zero-stamina");
 const before={heart,stam,soul};
 const after={heart,stam:stam-paidFromNormal,soul};
 after[pool]=Math.max(0,after[pool]-damage);
 const updates={};
 if(pool==="heart")updates["system.pools.heart.value"]=after.heart;
 if(pool==="stam"||paidFromNormal>0)updates["system.pools.stam.value"]=after.stam;
 if(pool==="soul")updates["system.pools.soul.value"]=after.soul;
 if(glory)updates[GLORY_STAMINA_PATH]=glory.after;
 const interrupted=defenseCost>0?interruptSoulFocus(actor):null;
 if(interrupted)updates[SOUL_FOCUS_PATH]=interrupted;
 if(deathAtZeroStamina(critical.managed,after.stam))updates[CRITICAL_STATE_PATH]={mode:"dead"};
 return {allowed:true,reason:null,pool,damage,defenseCost,
  ...(glory?{defenseGlory,gloryBefore:glory.before}:{}),
  ...(critical.managed?{managedCritical:critical.managed}:{}),
  critical:critical.active,deathsDoor:critical.deathsDoor,unconscious:critical.unconscious,
  previous:before[pool],next:after[pool],before,after,updates};
}
export function sameDamagePoolSnapshot(a,b){
 return Boolean(a?.allowed&&b?.allowed&&a.pool===b.pool&&
  a.critical===b.critical&&a.deathsDoor===b.deathsDoor&&a.unconscious===b.unconscious&&a.managedCritical===b.managedCritical&&
  a.defenseCost===b.defenseCost&&a.defenseGlory===b.defenseGlory&&
  JSON.stringify(a.gloryBefore)===JSON.stringify(b.gloryBefore)&&a.before.heart===b.before.heart&&
  a.before.stam===b.before.stam&&a.before.soul===b.before.soul);
}
