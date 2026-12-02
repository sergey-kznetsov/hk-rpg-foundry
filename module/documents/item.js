import {foundryBinding} from "../foundry-compat.js";
/*
 * Copyright © 2026 Sergey Kuznetsov. All rights reserved.
 * Licensed under the repository LICENSE; attribution is required for authorized use.
 * Original source: https://github.com/sergey-kznetsov/hk-rpg-foundry
 */
// module/documents/item.js
import { shieldDurabilityMax } from "../mechanics/equipment.js";
import {validateWeaponUpgradeWrite} from "../mechanics/weapon-upgrade-purchase.js";
import {validateFocusDocumentWrite} from "../mechanics/focus-rules.js";
import {isStandaloneTechnique,planTechniquePreparation} from "../mechanics/technique-kind.js";
export class HKItem extends (foundryBinding("Item")) {
  async _preUpdate(changes,options,user) {
    const verdict=validateWeaponUpgradeWrite(this,changes,options,user);
    if(!verdict.ok){
      globalThis.ui?.notifications?.warn?.("HKRPG: изменение степени улучшения отклонено ("+verdict.reason+").");
      return false;
    }
    const focusCheck=validateFocusDocumentWrite(this,changes,options,user);
    if(!focusCheck.ok){
      globalThis.ui?.notifications?.warn?.("HKRPG: изменение фокусировки отклонено ("+focusCheck.reason+").");
      return false;
    }
    const actor=this.parent;
    if(actor?.system?.kind==="character"&&isStandaloneTechnique(this)){
      const hasFlat=Object.hasOwn(changes,"system.prepared"),hasNested=Object.hasOwn(changes.system??{},"prepared");
      const prepared=hasFlat?changes["system.prepared"]:changes.system?.prepared;
      if((hasFlat||hasNested)&&prepared!==this.system?.prepared){
        const game=globalThis.game;
        const combatants=[...Array.from(game?.combats??[]),game?.combat,game?.combats?.viewed];
        const inCombat=combatants.some(c=>c?.started&&Array.from(c.combatants??[]).some(row=>row.actor?.uuid===actor.uuid));
        const gm=game?.user?.isGM===true&&game.users?.activeGM?.id===game.user.id;
        const plan=planTechniquePreparation(actor,this,{duringCombat:inCombat,gmConfirmed:gm});
        if(!plan.ok||prepared!==plan.after){
          globalThis.ui?.notifications?.warn?.("HKRPG: подготовка техники отклонена ("+(plan.reason??"invalid-prepared-value")+").");
          return false;
        }
      }
    }
    return super._preUpdate(changes,options,user);
  }


  prepareDerivedData() {
    super.prepareDerivedData();
    if(this.type==="shield"&&Number(this.system?.defense?.durabilityBase)>0){
      this.system.defense.durability.max=shieldDurabilityMax(this.system);
    }
  }
}
