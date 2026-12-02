import {foundryBinding} from "../foundry-compat.js";
/*
 * Copyright © 2026 Sergey Kuznetsov. All rights reserved.
 * Licensed under the repository LICENSE; attribution is required for authorized use.
 * Original source: https://github.com/sergey-kznetsov/hk-rpg-foundry
 */
// module/sheets/item-sheets.js
import {itemRuleHighlights} from "./item-rule-summary.js";
import {modificationOptions,validateEquipmentModifications,equipmentModificationCost,modifiedArmorStats,modifiedShieldStats} from "../mechanics/equipment-modifications.js";
import {WEAPON_MODIFICATIONS,WEAPON_UPGRADES,WEAPON_TYPES,weaponModificationCost,weaponUpgradeCost,validateWeaponModifiers,effectiveWeaponStats} from "../mechanics/weapon-modifications.js";
import {previewOwnedWeaponUpgrade,purchaseWeaponUpgrade} from "../mechanics/weapon-upgrade-purchase.js";
import {focusUpgradeQuote} from "../mechanics/focus-rules.js";
import {isStandaloneTechnique,techniqueKindLabel} from "../mechanics/technique-kind.js";
import {previewArtRequirements} from "../mechanics/art-requirements.js";
import {activateBombardierFall,isBombardierFall} from "../actions/area-action.js";

class HKBaseItemSheet extends (foundryBinding("ItemSheet")) {
  getData(options) {
    const data = super.getData(options);
    data.system = this.item.system;
    data.isPartialContent = this.item.getFlag?.("hk-rpg","contentState")==="PARTIAL";
    data.isActiveGM = game.user?.isGM && (!game.users.activeGM || game.users.activeGM.id === game.user.id);
    data.type = this.item.type;
    data.isCondition = this.item.type === "condition";
    data.isTrait = this.item.type === "trait";
    if(data.isTrait){
      const spec=this.item.system?.traitSpec??{},selection=this.item.system?.traitSelection??{},owner=this.item.actor??this.item.parent;
      data.hasTraitSpec=!!spec.sourceId;
      data.traitUnprinted=spec.costMode==="unprinted";
      data.traitVariant=spec.costMode==="variant";
      const ruleKey=this.item.system?.traitRuleKey;
      data.traitActiveLabel=({"hibernation":"В спячке","hidden-beauty":"Красота раскрыта","hidden-threat":"Угроза раскрыта"})[ruleKey]??"";
      data.traitSocialExchange=ruleKey==="alien-body";
      data.traitChoiceOptions=(spec.choiceOptions??[]).map(value=>({value,selected:value===selection.choice}));
      if(selection.choice&&data.traitChoiceOptions.length&&!data.traitChoiceOptions.some(o=>o.selected))data.traitChoiceOptions.push({value:selection.choice,selected:true});
      data.traitVariantOptions=(spec.variants??[]).map(v=>({value:v.name,label:v.name+(Number.isFinite(v.hunger)?" ("+v.hunger+" Голода)":Number.isFinite(v.additionalHunger)?" (+"+v.additionalHunger+" к базе)":""),selected:v.name===selection.variant}));
      data.traitSocialOptions=[{value:"fright",label:"Жуть +0,5"},{value:"appeal",label:"Привлекательность +0,5"},...(spec.socialChoice==="bothAllowed"?[{value:"both",label:"Оба +0,5"}]:[])].map(v=>({...v,selected:v.value===selection.social}));
      data.traitHasParent=!!(spec.requiresParent||spec.selfSubtrait||spec.optionalParentRule||spec.optionalParentIds?.length);
      data.traitCanConfirmParent=!!(spec.parentRule||spec.optionalParentRule);
      data.traitParentOptions=Array.from(owner?.items??[]).filter(i=>i.type==="trait"&&i.id!==this.item.id).map(i=>({value:i.id,label:i.name+" ["+i.id+"]",selected:i.id===selection.parentId}));
      if(selection.parentId&&!data.traitParentOptions.some(p=>p.value===selection.parentId))data.traitParentOptions.push({value:selection.parentId,label:"Недоступный экземпляр ["+selection.parentId+"]",selected:true});
    }
    data.isPath = this.item.type === "path";
    data.isArt = this.item.type === "art";
    if(data.isArt)data.artPreview=previewArtRequirements(this.item.actor??this.item.parent,this.item);
    data.isSpell = this.item.type === "spell";
    data.isStandaloneTechnique=isStandaloneTechnique(this.item);
    data.techniqueKindLabel=techniqueKindLabel(this.item);
    data.isCharm = this.item.type === "charm";
    data.isConsumable = this.item.type === "consumable";
    data.canResolveBombardierFall=Boolean(game.user?.isGM&&game.users?.activeGM?.id===game.user.id&&isBombardierFall(this.item));
    data.isGear = this.item.type === "gear";
    if(data.isGear){
      const s=this.item.system??{};
      data.gearWeightLabel=s.weightClass==="light"?"Лёгкий":s.weightClass==="unspecified"?"Не указан":s.weight??"Не указан";
      data.gearPriceLabel=s.priceMode==="variable"?"Различная":s.priceMode==="find-only"?"Только найти":s.priceMode==="per-increment"?String(s.price)+" за +1 ячейку":s.price??"Не указана";
    }
    data.isShield = this.item.type === "shield";
    data.isFocus = this.item.type === "focus";
    data.effectsJson = JSON.stringify(this.item.system?.effects ?? [], null, 2);
    data.ruleHighlights = itemRuleHighlights(this.item);
    if(this.item.type==="focus"){
      const quality=Number(this.item.system?.quality);
      const next=focusUpgradeQuote(quality,quality+1);
      data.focusUpgradeQuote=next.ok?next:null;
      const owner=this.item.actor??this.item.parent;
      data.focusKnownTechniques=Array.from(owner?.items??[])
        .filter(isStandaloneTechnique)
        .map(i=>({id:i.id,name:i.name,type:i.type==="spell"?"Тайна":"Искусство"}));
      data.focusCanAttune=data.focusKnownTechniques.some(t=>
        t.name===String(this.item.system?.storedTechnique??"").trim());
    }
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
      const owner=this.item.actor??this.item.parent;
      data.weaponUpgradePending=owner?.getFlag?.("hk-rpg","weaponUpgradePending")??null;
      const next=WEAPON_UPGRADES.find(t=>(t.prerequisite??"")===(sys.upgradeStage??""));
      if(owner?.documentName==="Actor"&&next){
        const preview=previewOwnedWeaponUpgrade(owner,this.item,next.id);
        data.weaponPurchase={
          id:next.id,name:next.name,cost:weaponUpgradeCost(next.id,sys.price),
          balance:owner.system?.currency??null,allowed:preview.ok,
          reason:preview.reason??null
        };
      }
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
    if(this.item.type==="trait"&&Object.hasOwn(formData,"system.hunger")){
      const raw=formData["system.hunger"];
      const value=raw===null||String(raw).trim()===""?null:Number(raw);
      if(value!==null&&!Number.isSafeInteger(value)){ui.notifications.warn("Голод должен быть целым числом или оставаться неопределённым.");return false;}
      formData["system.hunger"]=value;
    }
    if(this.item.type==="trait"&&Object.hasOwn(formData,"system.traitSelection.socialExchange")){
      const raw=formData["system.traitSelection.socialExchange"];
      const value=raw===null||String(raw).trim()===""?null:Number(raw);
      if(value!==null&&(!Number.isFinite(value)||value<0||value>2)){ui.notifications.warn("Обмен Жути и Привлекательности: число от 0 до 2.");return false;}
      formData["system.traitSelection.socialExchange"]=value;
    }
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
      const pending=this.item.actor?.getFlag?.("hk-rpg","weaponUpgradePending")
        ??this.item.parent?.getFlag?.("hk-rpg","weaponUpgradePending");
      if(pending&&candidate.upgradeStage!==(this.item.system?.upgradeStage??"")){
        ui.notifications.error("HKRPG: нельзя вручную менять степень улучшения, пока незавершённое списание не восстановлено.");
        return false;
      }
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
  activateListeners(html) {
    super.activateListeners(html);
    html.find(".hk-buy-weapon-upgrade").on("click", async ev => {
      const actor=this.item.actor??this.item.parent;
      const stage=ev.currentTarget.dataset.stage;
      const next=WEAPON_UPGRADES.find(t=>t.id===stage);
      if(!next)return;
      const initial=previewOwnedWeaponUpgrade(actor,this.item,stage);
      if(!initial.ok){
        ui.notifications.warn("HKRPG: улучшение недоступно ("+initial.reason+").");
        return;
      }
      const accepted=await Dialog.confirm({
        title:"HKRPG: оплата улучшения",
        content:"<p>Применить «"+next.name+"» за "+initial.cost.geo+
          " Гео и "+initial.cost.paleOre+
          " Бледной руды?</p><p>Для улучшения по правилам нужен мастер-оружейник (RUS v1.8, с. 93). Нажимая «Да», мастер подтверждает наличие его услуг. Будут изменены оружие и баланс персонажа; отдельные предметы руды в инвентаре не расходуются автоматически.</p>",
        defaultYes:false
      });
      if(!accepted)return;
      try{
        const result=await purchaseWeaponUpgrade(actor,this.item,stage,{smithConfirmed:true});
        if(result.ok)ui.notifications.info("HKRPG: «"+next.name+"» куплено, ресурсы списаны.");
        else ui.notifications.error("HKRPG: улучшение не завершено ("+result.reason+
          (result.recovery?", восстановление: "+result.recovery:"")+
          "). Если операция незавершена, используйте восстановление в листе персонажа.");
      }catch(err){
        ui.notifications.error("HKRPG: ошибка улучшения; проверьте историю и возможную незавершённую операцию.");
        console.error("HKRPG | weapon upgrade purchase",err);
      }
      this.render(false);
      actor?.sheet?.render(false);
    });
  }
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
  activateListeners(html) {
    super.activateListeners(html);
    html.find(".hk-resolve-bombardier-fall").on("click", async event => {
      event.preventDefault();
      await activateBombardierFall(this.item);
    });
  }

  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["hk", "sheet", "item"],
      template: "systems/hk-rpg/templates/item-generic-sheet.hbs",
      width: 620,
      height: 660
    });
  }
}
