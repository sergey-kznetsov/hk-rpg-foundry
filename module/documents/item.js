/*
 * Copyright © 2026 Sergey Kuznetsov. All rights reserved.
 * Licensed under the repository LICENSE; attribution is required for authorized use.
 * Original source: https://github.com/sergey-kznetsov/hk-rpg-foundry
 */
// module/documents/item.js
import { shieldDurabilityMax } from "../mechanics/equipment.js";
import {validateWeaponUpgradeWrite} from "../mechanics/weapon-upgrade-purchase.js";
import {validateFocusDocumentWrite} from "../mechanics/focus-rules.js";
export class HKItem extends Item {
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
    return super._preUpdate(changes,options,user);
  }


  prepareDerivedData() {
    super.prepareDerivedData();
    if(this.type==="shield"&&Number(this.system?.defense?.durabilityBase)>0){
      this.system.defense.durability.max=shieldDurabilityMax(this.system);
    }
  }
}
