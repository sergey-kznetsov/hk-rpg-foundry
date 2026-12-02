import {foundryBinding} from "../foundry-compat.js";
/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// Foundry VTT 13 exposes both Combat.rollInitiative and
// Combatant.rollInitiative. Route the per-row tracker button through HKCombat
// so it never falls back to the core system's unapproved dice formula.
export class HKCombatant extends (foundryBinding("Combatant")) {
 async rollInitiative(formula){
  const combat=this.combat??this.parent;
  if(!combat||!this.id||!this.isOwner||!this.actor?.isOwner){
   ui.notifications.warn("Фарлум: нет прав или доступного боя для инициативы.");
   return this;
  }
  await combat.rollInitiative(this.id);
  return this;
 }
}
