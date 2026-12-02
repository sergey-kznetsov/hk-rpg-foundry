/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
import { commitActionCost } from "./action-engine.js";
import { attackTurnScope } from "../mechanics/attack-turn-tax.js";
import {artWaitingPenalty} from "../mechanics/art-augment-state.js";
import { combatForAttacker } from "../mechanics/attack-combat-context.js";
import { isBookBloomPath, isBookBloomSecret } from "../mechanics/mystic-secret-awards.js";
import { confirmedAttackDebitWrite, planResourceDebit, updateResourceFields } from "../mechanics/resource-plans.js";

export const isActiveGM = () => game.user?.isGM === true && game.users?.activeGM?.id === game.user.id;

export function prepareBloomCast(item, actor, { contentId, soul, requireCombat = false, allowManualResolution = false }) {
  if (!item || item.parent !== actor || actor?.items?.get?.(item.id) !== item || actor.isOwner !== true ||
      item.getFlag("hk-rpg", "contentId") !== contentId || !isBookBloomSecret(item) ||
      (!allowManualResolution && item.system.manualResolution === true) || item.system.prepared !== true ||
      !Array.from(actor.items).some(isBookBloomPath)) {
    return { reason: "Нужна изученная и подготовленная Тайна жука с Путём Цветения." };
  }
  const { usedTechSlots, techSlots } = actor.system?.derived?.character ?? {};
  if (!Number.isSafeInteger(usedTechSlots) || !Number.isSafeInteger(techSlots) || usedTechSlots > techSlots)
    return { reason: "Проверьте доступные Ячейки Техник и подготовленные заклинания." };
  const sceneId = canvas?.scene?.id;
  const grid = canvas?.grid;
  const tokens = canvas?.tokens?.placeables ?? [];
  const candidates = tokens.filter(token => token.actor?.uuid === actor.uuid);
  const selected = candidates.filter(token => token.controlled);
  const caster = selected.length === 1 ? selected[0] : candidates.length === 1 ? candidates[0] : null;
  if (!sceneId || grid?.isSquare !== true || !caster)
    return { reason: "Выберите токен заклинателя на сцене с квадратной сеткой." };
  const encounter = combatForAttacker({ actor, token: caster, sceneId, viewed: game.combats?.viewed, active: game.combat });
  const combat = encounter?.started ? encounter : null;
  if (requireCombat && !combat) return { reason: "Для учёта Краткой длительности нужен начатый бой с заклинателем." };
  const turn = attackTurnScope(actor, combat, caster);
  if (!turn.allowed) return { reason: "Обычное сотворение в бою доступно в ход заклинателя." };
  if (turn.scope && actor.getFlag("hk-rpg", "turnMysteryCast")?.scope === turn.scope)
    return { reason: "В этом ходу заклинание уже сотворено." };
  const debit = planResourceDebit(actor, { soul });
  if (!debit.ok) return { reason: `Для сотворения нужно ${soul} Души.` };
  return { sceneId, grid, tokens, caster, combat, turn, debit };
}

export function mysteryCharacteristicPool(HK, actor, stat) {
  return {
    dice: Math.max(0, Math.floor(HK.checkStatDice(actor, stat) + HK.conditionalTraitModifiers(actor).statDice+artWaitingPenalty(actor))),
    reroll: Boolean(HK.effectiveStatHalf(actor, stat))
  };
}

export async function rollMysteryCharacteristic(HK, actor, stat, label, pool = mysteryCharacteristicPool(HK, actor, stat)) {
  const speaker = ChatMessage.getSpeaker({ actor });
  const name = HK.statLabels[stat];
  const { roll, succ } = await HK.rollPool({ dice: pool.dice, speaker, flavor: `${label}: ${name} (${pool.dice}d6)` });
  return pool.reroll ? HK.rerollOneFailureFromHalf({ roll, speaker, label: name }) : succ;
}

export function commitMysteryCost(action, actor, { debit, turn }) {
  const update = { ...debit.updates };
  if (turn.scope) update["flags.hk-rpg.turnMysteryCast"] = { scope: turn.scope, actionId: action.id };
  return commitActionCost(action, {
    perform: () => updateResourceFields(actor, update),
    confirm: returned => confirmedAttackDebitWrite(actor, update, returned)
  });
}
