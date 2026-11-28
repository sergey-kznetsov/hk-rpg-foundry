/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
/* Human-readable rule effects from the same structured fields used by combat. */
import {modifiedArmorStats,modifiedShieldStats} from "../mechanics/equipment-modifications.js";
import {effectiveWeaponStats} from "../mechanics/weapon-modifications.js";
const n=(x)=>Number.isFinite(Number(x))?Number(x):0;
export function itemRuleHighlights(item){
  const s=item?.system??{},type=item?.type;
  const lines=[];
  if(type==="weapon"){
    const a=s.attack??{},f=s.flags??{},effective=effectiveWeaponStats(s);
    lines.push("Базовый урон: "+n(a.damageBase)+
      "; Качество: "+n(s.quality)+
      "; дальность: "+n(a.range)+" клеток"+
      (n(a.rangedRange)>0?" (дальняя атака до "+n(a.rangedRange)+")":"")+".");
    if(effective.modifications.length||effective.upgradeStage){
      lines.push("С учётом модификаций: урон "+effective.damageBase+", Качество "+effective.quality+
        ", вес "+effective.weight+", руки "+effective.hands+", дальность "+effective.range+
        (effective.rangedRange?"/"+effective.rangedRange:"")+".");
      if(effective.damageCapBonus)lines.push("Изящное: предел дополнительного урона +1.");
      if(effective.beastDamageBonus)lines.push("Убийца зверей: +2 к урону Зверям (мастер отмечает цель при атаке).");
      if(effective.cruel)lines.push("Жестокое: +1 урона при вложении Выносливости в парирование, если атака не полностью отражена. При попытке выхода из захвата этим оружием — 2 впитываемого физического урона; мастер применяет его из чата отдельной кнопкой.");
      if(effective.arcane||effective.pipette||effective.dreamforged||effective.trick)
        lines.push("Некоторые ситуативные свойства требуют ручного разрешения мастера; см. модификации.");
    }
    if(a.documentRules===true)lines.push("Используется документный режим атаки; вложенная Выносливость учитывается отдельно.");
    if(n(a.rerolls)>0)lines.push("Перебросы атаки: "+n(a.rerolls)+".");
    if(n(a.initiativeBonus)>0)lines.push("Бонус Инициативы: +"+n(a.initiativeBonus)+" (бонусы оружия не складываются).");
    if(n(a.lowerInitiativeRerolls)>0)lines.push("Против цели с меньшей Инициативой: "+n(a.lowerInitiativeRerolls)+" дополнительный переброс.");
    if(n(a.afterMoveDamageBonus)>0)lines.push("После специального перемещения: +"+n(a.afterMoveDamageBonus)+" к базовому урону.");
    if(n(a.soakPenalty)>0)lines.push("Впитывание цели: −"+n(a.soakPenalty)+" кубика.");
    if(n(f.ignoreDR)>0)lines.push("Игнорирует "+n(f.ignoreDR)+" единицы ПУ.");
    if(f.ignoreArmorAbsorb===true)lines.push("Игнорирует бонусы к Впитыванию от брони.");
    if(n(a.hookShellReduction)>0)lines.push("При попадании за 1 Выносливость: Панцирь цели −"+n(a.hookShellReduction)+" (общий предел 2; разрешение мастера).");
    if(n(a.twoHandDamageBonus)>0)lines.push("Двуручная хватка: урон +"+n(a.twoHandDamageBonus)+".");
    if(a.preparedNoStamina===true)lines.push("Подготовленная атака не тратит Выносливость; Маневренность −"+n(a.preparedManeuverPenalty)+" (контроль мастера).");
    if(a.returnOnGrace===true)lines.push("Бумеранг: бросок d6 на возвращение по значению Грации.");
    if(a.ignoreCoverAndShields===true)lines.push("Метательная атака игнорирует укрытие и щиты.");
    if(n(a.bleedOnDamage)>0)lines.push("После нанесения урона: кровотечение "+n(a.bleedOnDamage)+" за "+n(a.bleedStamCost)+" Выносливости (вручную).");
    if(n(a.nextAttackOrDefensePenalty)>0)lines.push("Следующая атака/защита цели: −"+n(a.nextAttackOrDefensePenalty)+" кубик (вручную).");
    if(n(a.extraSelfImbalance)>0||n(a.targetImbalanceUnlessDodged)>0)
      lines.push("Дополнительный Дисбаланс: атакующему "+n(a.extraSelfImbalance)+", цели "+n(a.targetImbalanceUnlessDodged)+" (вручную).");
    if(n(a.nearbyNextTurnSpeedLoss)>0)lines.push("Скорость цели и соседей в следующем ходу: −"+n(a.nearbyNextTurnSpeedLoss)+" (вручную).");
    if(a.grappleAttack===true)lines.push("Захват: обычный урон не наносится; наложение состояния подтверждает мастер.");
    if(n(a.grappleReachPowPenalty)>0)lines.push("Захват с Досягаемости: Мощь −"+n(a.grappleReachPowPenalty)+".");
    if(a.grappleEscapeUsesQuality===true)lines.push("Для выхода из Сети требуется число успехов, равное её Качеству.");
    if(n(a.verticalJumpBonus)>0)lines.push("Вертикальный Прыжок: +"+n(a.verticalJumpBonus)+" клетки.");
    if(n(a.pogoRangeBonus)>0)lines.push("Удар с отскоком: дальность +"+n(a.pogoRangeBonus)+".");
    if(n(a.imbalanceOncePerTurn)>0)lines.push("Дисбаланс при ударе: "+n(a.imbalanceOncePerTurn)+" один раз за ход (вручную).");
    if(f.scissorHalf===true||f.scissorAssembled===true)lines.push("Сборка/разборка ножниц и свойства половинок разрешаются по описанию.");
    if(f.pairAny===true||f.selfPair===true||f.pairable===true)lines.push("Оружие допускает парное использование с указанными в описании ограничениями.");
    if(f.provokesAdjacent===true)lines.push("Дистанционная атака рядом с противником провоцирует ответную атаку (вручную).");
    if(f.fireFromCover===true)lines.push("Допускается стрельба из укрытия по дуге (по решению мастера).");
  }
  if(type==="armor"){
    const d=s.defense??{},effective=modifiedArmorStats(s);
    lines.push("ПУ: "+effective.dr+
      "; Впитывание: +"+effective.absorbBonus+" кубик(ов)"+
      (effective.absorbRerolls?", +"+effective.absorbRerolls+" переброс(ов)":"")+".");
    lines.push("Максимальная Прочность с модификациями: "+effective.durabilityMax+
      "; текущая Прочность: "+n(d.durability?.value)+".");
    if(n(d.dashJumpPenalty)>0)lines.push("Рывок и Прыжок: −"+n(d.dashJumpPenalty)+" клетки (применяет мастер).");
    if(n(d.reactionStamTax)>0)lines.push("Защитные реакции: +"+n(d.reactionStamTax)+" Выносливости.");
    if(n(d.equipStamCost)>0)lines.push("Надевание и снятие в бою: "+n(d.equipStamCost)+" Выносливости.");
    if(effective.resistantDamageType)lines.push("Устойчивая к "+effective.resistantDamageType+
      ": Прочность теряется от двух шестёрок в атаке.");
    if(effective.shiny)lines.push("Блестящая броня: особое сопротивление магии (разрешает мастер).");
    if(effective.bashTraitQuality!==null)lines.push("Черта Удар: Качество "+effective.bashTraitQuality+" (вручную).");
    if(effective.spikedTraitQuality!==null)lines.push("Черта Шипастый: Качество "+effective.spikedTraitQuality+" (вручную).");
  }
  if(type==="shield"){
    const d=s.defense??{},effective=modifiedShieldStats(s);
    lines.push("Качество парирования с модификациями: "+effective.quality+
      "; расчётный вес: "+effective.weight+".");
    if(n(d.parryGraceAtLeastPowBonus)>0)lines.push("При Грации не ниже Мощи: +"+n(d.parryGraceAtLeastPowBonus)+" кубик(ов) парирования.");
    if(n(d.rangedCoverFraction)>0)lines.push("Укрытие от дальних атак: "+n(d.rangedCoverFraction)+" клетки.");
    if(d.ignoreRangedParryPenalty===true)lines.push("Без штрафа дальнего парирования.");
    if(d.wallMode===true)lines.push("Может служить стеной; действия со стеной подтверждает мастер.");
    if(effective.magicParry)lines.push("Отражающий щит: парирует заклинания, +1 переброс (правило магической защиты требует проверки мастера).");
    if(effective.spikedCounter)lines.push("Шипы: ответная атака после успешного парирования (вручную).");
    if(effective.trickWeapon)lines.push("Обманка: смена формы за "+effective.transformStam+" Выносливость (вручную).");
    if(effective.practicalToolQuality!==null)lines.push("Практичный инструмент: Качество "+effective.practicalToolQuality+".");
    lines.push("Удар щитом: базовый урон "+effective.bashDamage+
      (effective.bashExtraDamageAllowed?", дополнительный урон допускается":", обычный щит не добавляет урон от успехов")+".");
  }
  return lines;
}
