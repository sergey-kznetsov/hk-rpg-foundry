/*
 * Copyright © 2026 Sergey Kuznetsov. All rights reserved.
 * Licensed under the repository LICENSE; attribution is required for authorized use.
 * Original source: https://github.com/sergey-kznetsov/hk-rpg-foundry
 */
// module/documents/item.js
import { shieldDurabilityMax } from "../mechanics/equipment.js";
export class HKItem extends Item {
  prepareDerivedData() {
    super.prepareDerivedData();
    if(this.type==="shield"&&Number(this.system?.defense?.durabilityBase)>0){
      this.system.defense.durability.max=shieldDurabilityMax(this.system);
    }
  }
}
