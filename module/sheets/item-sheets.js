/*
 * Copyright © 2026 Sergey Kuznetsov. All rights reserved.
 * Licensed under the repository LICENSE; attribution is required for authorized use.
 * Original source: https://github.com/sergey-kznetsov/hk-rpg-foundry
 */
// module/sheets/item-sheets.js
import {itemRuleHighlights} from "./item-rule-summary.js";
import {modificationOptions,validateEquipmentModifications,equipmentModificationCost,modifiedArmorStats,modifiedShieldStats} from "../mechanics/equipment-modifications.js";
import {WEAPON_MODIFICATIONS,WEAPON_UPGRADES,WEAPON_TYPES,weaponModificationCost,weaponUpgradeCost,validateWeaponModifiers,effectiveWeaponStats} from "../mechanics/weapon-modifications.js";

class HKBaseItemSheet extends ItemSheet {
  getData(options) {
    const data = super.getData(options);
    data.system = this.item.system;
    data.type = this.item.type;
    data.isCondition = this.item.type === "condition";
    data.isTrait = this.item.type === "trait";
    data.isPath = this.item.type === "path";
    data.isArt = this.item.type === "art";
    data.isSpell = this.item.type === "spell";
    data.isCharm = this.item.type === "charm";
    data.isConsumable = this.item.type === "consumable";
    data.isGear = this.item.type === "gear";
    data.isShield = this.item.type === "shield";
    data.isFocus = this.item.type === "focus";
    data.effectsJson = JSON.stringify(this.item.system?.effects ?? [], null, 2);
    data.ruleHighlights = itemRuleHighlights(this.item);
    if(this.item.type==="weapon"){
      const sys=this.item.system??{},selected=new Set(sys.modifications??[]);
      data.weaponModOptions=WEAPON_MODIFICATIONS.map(mod=>({
        ...mod,selected:selected.has(mod.id),
        cost:mod.id==="weapon-trick"&&!String(sys.modificationParameters?.trickWeaponPrice??"").trim()
          ?"нужна цена второй формы":weaponModificationCost(mod.id,sys.price,sys.weight,sys.modificationParameters?.trickWeaponPrice)
      }));
      data.weaponUpgradeOptions=[{id:"",name:"Без улучшения",selected:!sys.upgradeStage},
        ...WEAPON_UPGRADES.map(tier=>({
          ...tier,selected:sys.upgradeStage===tier.id,
          cost:weaponUpgradeCost(tier.id,sys.price)
        }))];
      data.weaponUniversalTypes=[{id:"",name:"Выберите тип",selected:!sys.modificationParameters?.universalType},
        ...WEAPON_TYPES.map(id=>({id,name:id,selected:sys.modificationParameters?.universalType===id}))];
      data.weaponTrickForm=sys.modificationParameters?.trickWeaponName??"";
      data.weaponTrickPrice=sys.modificationParameters?.trickWeaponPrice??"";
      const effect=effectiveWeaponStats(sys);
      data.weaponModPreview="Расчётное: урон "+effect.damageBase+", Качество "+effect.quality+
        ", вес "+effect.weight+", хватка "+effect.hands+", дальность "+effect.range+
        (effect.rangedRange?"/"+effect.rangedRange:"")+
        ", кости атаки "+(effect.attackDiceModifier>=0?"+":"")+effect.attackDiceModifier;
      data.weaponModErrors=effect.errors;
    }
    if(["armor","shield"].includes(this.item.type)){
      const selected=new Set(this.item.system?.modifications??[]);
      data.equipmentModOptions=modificationOptions(this.item.type).map(mod=>({
        ...mod,selected:selected.has(mod.id),
        cost:equipmentModificationCost(this.item.type,mod.id,this.item.system?.price)
      }));
      data.modificationResistanceType=this.item.system?.modificationParameters?.resistantDamageType??"";
      const s=this.item.type==="armor"?modifiedArmorStats(this.item.system):modifiedShieldStats(this.item.system);
      data.equipmentPreview=this.item.type==="armor"
        ? "Расчётное: вес "+s.weight+", макс. Прочность "+s.durabilityMax+", Впитывание +"+s.absorbBonus+
          (s.resistantDamageType?", защита от "+s.resistantDamageType:"")
        : "Расчётное: вес "+s.weight+", Качество "+s.quality+", удар щитом "+s.bashDamage+
          (s.magicParry?", парирует заклинания":"");
      data.equipmentModErrors=validateEquipmentModifications(this.item.type,this.item.system?.modifications??[],this.item.system?.modificationParameters??{}).errors;
    }
    return data;
  }

  async _updateObject(event, formData) {
    const effectsJson = formData["system.effectsJson"];
    if (effectsJson !== undefined) {
      delete formData["system.effectsJson"];
      try {
        formData["system.effects"] = effectsJson?.trim() ? JSON.parse(effectsJson) : [];
      } catch (err) {
        ui.notifications.error("JSON эффектов предмета не распознан. Изменения эффектов не сохранены.");
        console.error("HKRPG | item effects parse error", err);
      }
    }
    if(this.item.type==="weapon"){
      const selected=WEAPON_MODIFICATIONS.filter(mod=>{
        const key="hkmod-"+mod.id,value=formData[key];
        delete formData[key];
        return value===true||value===1||value==="1"||value==="true"||value==="on";
      }).map(mod=>mod.id);
      const candidate={...this.item.system,modifications:selected,
        upgradeStage:String(formData["system.upgradeStage"]??this.item.system?.upgradeStage??""),
        modificationParameters:{
          universalType:String(formData["system.modificationParameters.universalType"]??
            this.item.system?.modificationParameters?.universalType??"").trim(),
          trickWeaponName:String(formData["system.modificationParameters.trickWeaponName"]??
            this.item.system?.modificationParameters?.trickWeaponName??"").trim(),
          trickWeaponPrice:String(formData["system.modificationParameters.trickWeaponPrice"]??
            this.item.system?.modificationParameters?.trickWeaponPrice??"").trim()
        }};
      const check=validateWeaponModifiers(candidate);
      if(!check.valid){
        ui.notifications.error("HKRPG: "+check.errors.join(" "));
        return false;
      }
      if(JSON.stringify(selected)!==JSON.stringify(this.item.system?.modifications??[]))
        formData["system.modifications"]=selected;
    }
    if(["armor","shield"].includes(this.item.type)){
      const choices=modificationOptions(this.item.type);
      const selected=choices.filter(mod=>{
        const key="hkmod-"+mod.id,value=formData[key];
        delete formData[key];
        return value===true||value===1||value==="1"||value==="true"||value==="on";
      }).map(mod=>mod.id);
      const resistance=String(formData["system.modificationParameters.resistantDamageType"]
        ??this.item.system?.modificationParameters?.resistantDamageType??"").trim();
      const check=validateEquipmentModifications(this.item.type,selected,{resistantDamageType:resistance});
      if(!check.valid){
        ui.notifications.error("HKRPG: "+check.errors.join(" "));
        return false;
      }
      if(JSON.stringify(selected)!==JSON.stringify(this.item.system?.modifications??[]))
        formData["system.modifications"]=selected;
      if(this.item.type==="armor")
        formData["system.modificationParameters.resistantDamageType"]=resistance;
    }
    return super._updateObject(event, formData);
  }
}

export class HKWeaponSheet extends HKBaseItemSheet {
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["hk", "sheet", "item"],
      template: "systems/hk-rpg/templates/item-weapon-sheet.hbs",
      width: 540,
      height: 680
    });
  }
}

export class HKArmorSheet extends HKBaseItemSheet {
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["hk", "sheet", "item"],
      template: "systems/hk-rpg/templates/item-armor-sheet.hbs",
      width: 500,
      height: 560
    });
  }
}

export class HKGenericItemSheet extends HKBaseItemSheet {
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["hk", "sheet", "item"],
      template: "systems/hk-rpg/templates/item-generic-sheet.hbs",
      width: 620,
      height: 660
    });
  }
}
