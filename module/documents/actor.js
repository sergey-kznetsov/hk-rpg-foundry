import {foundryBinding} from "../foundry-compat.js";
/*
 * Copyright © 2026 Sergey Kuznetsov. All rights reserved.
 * Licensed under the repository LICENSE; attribution is required for authorized use.
 * Original source: https://github.com/sergey-kznetsov/hk-rpg-foundry
 */
// module/documents/actor.js
import { HK } from "../hk.js";
import { calculateEffectiveSystem, encumbranceFor } from "../mechanics/effects.js";
import { preparedTechniques } from "../mechanics/technique-kind.js";
import { traitSelectionWarnings } from "../mechanics/trait-selection.js";
import { carriedItemWeight } from "../mechanics/equipment.js";
import {validateActorUpgradeWrite} from "../mechanics/weapon-upgrade-purchase.js";
import {minorAdvancementDerivedBonuses} from "../mechanics/path-minor-advancements.js";
import {milestoneDerived} from "../mechanics/milestone-progression.js";

import { hungerState, restFoodMinimum, satietyRules } from "../mechanics/rest.js";

function n(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function sizeKey(system) {
  const raw = String(system?.meta?.size ?? system?.builder?.sizeTemplate ?? "medium").trim().toLowerCase();
  if (["small", "мелкий", "маленький", "s"].includes(raw)) return "small";
  if (["large", "большой", "l"].includes(raw)) return "large";
  return "medium";
}

function buildWarnings({ system, traitCount, hunger, hungerMax, usedMarks, marksMax, usedTechSlots, techSlots, carriedWeight, carry, hardLoad, encumbrance }) {
  const warnings = [];
  if (traitCount > 7) warnings.push(`Черты: ${traitCount}/7. Основных черт больше допустимого лимита.`);
  if (hunger > hungerMax) warnings.push(`Голод: ${hunger}/${hungerMax}. Превышен максимум шаблона размера.`);
  if (usedMarks > marksMax) warnings.push(`Метки: занято ${usedMarks}/${marksMax}. Надето слишком много амулетов.`);
  if (usedTechSlots > techSlots) warnings.push(`Ячейки техник: подготовлено ${usedTechSlots}/${techSlots}. Слишком много Искусств/Тайн.`);
  if (carriedWeight > hardLoad) warnings.push(`Вес: ${carriedWeight}/${hardLoad}. Жук не может нести больше удвоенной Нагрузки.`);
  else if (carriedWeight > carry) warnings.push(`Вес: ${carriedWeight}/${carry}. Перегруз: -1 куб к проверкам Мощи/Грации и +1 Выносливость к действиям.`);
  if (encumbrance === "blocked") warnings.push("Вес выше предельной нагрузки: перед боевым тестом разгрузите персонажа или исправьте снаряжение.");
  const satiety = n(system?.pools?.satiety?.value, 0);
  if (satiety < -100) warnings.push("Сытость ниже -100: жук мёртв от голода и истощения.");
  else if (satiety <= -50) warnings.push("Сытость от -50 до -100: -1 ко всем Главным Характеристикам и ослабленное восстановление.");
  else if (satiety < 0) warnings.push("Сытость ниже 0: во время отдыха восстанавливается только половина Души.");
  return warnings;
}

export class HKActor extends (foundryBinding("Actor")) {
  async _preUpdate(changes,options,user) {
    const verdict=validateActorUpgradeWrite(this,changes,options,user);
    if(!verdict.ok){
      globalThis.ui?.notifications?.warn?.("HKRPG: изменение Гео, руды или журнала покупки отклонено ("+verdict.reason+").");
      return false;
    }
    return super._preUpdate(changes,options,user);
  }


  prepareDerivedData() {
    super.prepareDerivedData();

    const s = this.system ?? {};
    s.effective = calculateEffectiveSystem(this);

    const rawPow = n(s.effective?.stats?.pow?.value ?? s.stats?.pow?.value);
    const rawGrace = n(s.effective?.stats?.grace?.value ?? s.stats?.grace?.value);
    const shell = n(s.effective?.stats?.shell?.value ?? s.stats?.shell?.value);
    const insight = n(s.effective?.stats?.insight?.value ?? s.stats?.insight?.value);

    const minorBonuses=minorAdvancementDerivedBonuses(this);
    const milestoneBonuses=milestoneDerived(this);
    minorBonuses.carry+=milestoneBonuses.carry+(s.effective.mastery?.carry??0);
    minorBonuses.techSlots+=milestoneBonuses.techSlots;
    const carry = Math.floor(rawPow)+s.effective.attributeTraits.carryBonus+minorBonuses.carry;
    const carriedWeight = this.items.reduce((total, item) => total + carriedItemWeight(item,sizeKey(s)), 0);
    const hardLoad = Math.max(0, carry * 2);
    const { state: encumbrance, penalty: encumbrancePenalty, surcharge: staminaSurcharge } = encumbranceFor(carry, carriedWeight);
    // Encumbrance penalizes checks, not the underlying attributes or derived slots.
    const grace = rawGrace + n(s.effective?.stats?.grace?.half) / 2;

    s.derived ??= {};
    s.derived.carry = carry;
    s.derived.maneuver = Math.ceil(grace / 2);
    s.derived.beltSlots = Math.floor(shell);
    s.derived.techSlots = Math.floor(insight)+minorBonuses.techSlots;

    const armor = HK.getEquippedArmor(this);
    const durability = n(armor?.system?.defense?.durability?.value, 0);
    const dr = n(armor?.system?.defense?.dr, 0);
    s.derived.dr = (armor && durability > 0) ? dr : 0;

    const baseSpeed = n(s.effective?.meta?.speed ?? s.meta?.speed);
    // The effects engine already includes condition speedDelta.
    s.derived.speed = Math.max(0, baseSpeed);

    const selection=s.effective.traitSelections;
    const mainCount=selection.mainCount;
    const pathRanks = this.items.filter(i => i.type === "path").reduce((total, path) => total + Math.max(0, n(path.system?.rank, 0)), 0);
    const martialRanks = this.items.filter(i => i.type === "path" && i.system?.category === "martial").reduce((total, path) => total + Math.max(0, n(path.system?.rank, 0)), 0);
    const mysticRanks = this.items.filter(i => i.type === "path" && i.system?.category === "mystic").reduce((total, path) => total + Math.max(0, n(path.system?.rank, 0)), 0);

    const equippedMarks = this.items.filter(i => i.type === "charm" && i.system?.equipped === true).reduce((total, charm) => total + n(charm.system?.marks, 0), 0);
    const marksMax = n(s.effective?.meta?.marks?.max ?? s.meta?.marks?.max, 0);
    s.derived.equippedMarks = equippedMarks;
    s.derived.freeMarks = Math.max(0, marksMax - equippedMarks);
    s.derived.activeEffects = Array.isArray(s.effective?.effects) ? s.effective.effects.length : 0;

    const preparedTech = preparedTechniques(this.items);
    const preparedArts = preparedTech.filter(i => i.type === "art").length;
    const preparedSpells = preparedTech.filter(i => i.type === "spell").length;
    const usedTechSlots = preparedTech.length;

    const key = sizeKey(s);
    const template = HK.sizeTemplates?.[key] ?? HK.sizeTemplates?.medium;
    const hunger = n(s.effective?.meta?.hunger ?? s.meta?.hunger, 0);
    const hungerMax = n(template?.meta?.hungerMax, 20);
    const hungerStart = n(template?.meta?.hungerStart, 4);
    const foodRules=satietyRules(hunger,restFoodMinimum(this.items),s.effective.physiology);
    const satietyMax=selection.hungerComplete?foodRules.max:s.effective.pools.satiety.max;
    const satietyLoss=selection.hungerComplete?foodRules.loss:null;
    s.derived.hungerState=hungerState(s.pools?.satiety?.value);

    s.builder ??= {};
    s.derived.character = {
      sizeKey: key,
      sizeLabel: template?.label ?? "Средний",
      traitCount: mainCount,
      subtraitCount: selection.subCount,
      traitLimit: 7,
      traitSlotsFree: Math.max(0, 7 - mainCount),
      pathRanks,
      martialRanks,
      mysticRanks,
      preparedArts,
      preparedSpells,
      usedTechSlots,
      techSlots: s.derived.techSlots,
      carriedWeight,
      carry,
      carryBonus:s.effective.attributeTraits.carryBonus+minorBonuses.carry,
      bodyWeightBonus:s.effective.attributeTraits.bodyWeightBonus,
      hardLoad,
      encumbrance,
      encumbrancePenalty,
      staminaSurcharge,
      hunger,
      hungerComplete:selection.hungerComplete,
      hungerMax,
      hungerStart,
      satietyMax,
      largeStomach:s.effective.physiology.largeStomach,
      hibernating:s.effective.physiology.hibernating,
      satietyLoss,
      marksUsed: equippedMarks,
      marksMax,
      marksFree: Math.max(0, marksMax - equippedMarks),
      warnings: [...buildWarnings({ system: s, traitCount: mainCount, hunger, hungerMax, usedMarks: equippedMarks, marksMax, usedTechSlots, techSlots: s.derived.techSlots, carriedWeight, carry, hardLoad, encumbrance }),...traitSelectionWarnings(selection),...s.effective.attributeTraits.warnings,...s.effective.effectWarnings]
    };

    s.derived.encumbrancePenalty = encumbrancePenalty;
    s.derived.staminaSurcharge = staminaSurcharge;
  }
}
