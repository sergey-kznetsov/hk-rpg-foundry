/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
import { actionMessageFlag, beginAction, configureAction, commitActionCost, publishAction, recordActionResolution, resolveAction } from "./action-engine.js";
import { renderActionChatCard } from "./action-chat-card.js";
import { isActiveGM } from "./mystery-cast.js";
import { criticalDamageState } from "../mechanics/damage-pools.js";
import { sceneTurnForActor } from "../mechanics/scene-turn.js";
import { confirmedAttackDebitWrite, planResourceDebit, resourceWriteConfirmed, updateResourceFields } from "../mechanics/resource-plans.js";
import { readSoulFocus, soulFocusCombat, soulFocusDue, SOUL_FOCUS_PATH } from "../mechanics/soul-focus.js";

const NS = "hk-rpg";
const casting = new Set();
const whole = value => Number.isSafeInteger(value) && value >= 0;

async function settle(actor, focus, locks, { discard = false } = {}) {
  if (!isActiveGM() || !actor.isOwner || !focus) return false;
  const lock = locks.acquireResourceWrite(actor);
  if (!lock) return false;
  let restored = 0;
  let result = "interrupted";
  try {
    const live = readSoulFocus(actor);
    if (JSON.stringify(live) !== JSON.stringify(focus) || (!discard && !soulFocusDue(focus))) return false;
    const updates = { [SOUL_FOCUS_PATH]: null };
    if (!discard && focus.phase === "waiting") {
      const { heart } = actor.system?.pools ?? {};
      const max = actor.system?.effective?.pools?.heart?.max ?? heart?.max;
      const critical = criticalDamageState(actor);
      if (!whole(focus.successes) || !whole(heart?.value) || !whole(max) ||
          heart.value < 1 || critical.active || critical.dead || !critical.allowed) {
        ui.notifications.warn("Фокусировка у жука в критическом состоянии требует ручного решения Мастера.");
        return false;
      }
      restored = Math.max(0, Math.min(max - heart.value, focus.successes));
      if (restored) updates["system.pools.heart.value"] = heart.value + restored;
      result = "healed";
    } else if (!discard && focus.phase !== "interrupted") {
      return false;
    }
    const updated = await updateResourceFields(actor, updates);
    const saved = updated?.uuid === actor.uuid ? updated : actor;
    if (!resourceWriteConfirmed(saved, updates)) {
      ui.notifications.warn("Итог Фокусировки не подтверждён. Сверьте Сердца и состояние.");
      return false;
    }
  } finally {
    locks.releaseResourceWrite(lock);
  }
  const source = focus.messageId ? game.messages?.get?.(focus.messageId) : null;
  if (source) await recordActionResolution(source, {
    targetUuid: actor.uuid, outcome: "soul-focus-applied",
    details: { targetName: actor.name, result, restored }
  });
  if (!source) {
    ui.notifications.info(result === "healed" ? "Фокусировка: восстановлено Сердец " + restored + "." : "Фокусировка завершена без лечения.");
  }
  return true;
}

export async function resolveSoulFocusForTurn(actor, combat, locks) {
  const focus = readSoulFocus(actor);
  if (focus?.kind==="art" || !soulFocusDue(focus, combat)) return false;
  try {
    return await settle(actor, focus, locks);
  } catch (error) {
    console.error("HKRPG | could not settle Soul Focus", error);
    ui.notifications.warn("Сверьте состояние Фокусировки и запас Сердец.");
    return false;
  }
}

function isOriginalTurn(focus, combat) {
  return combat?.started && combat.id === focus.combatId && combat.round === focus.round &&
    combat.combatant?.id === focus.combatantId && combat.combatant?.actor?.uuid === focus.actorUuid;
}

async function advanceFocusTurn(focus) {
  const combat = soulFocusCombat(focus);
  if (isActiveGM() && isOriginalTurn(focus, combat)) {
    await combat.nextTurn();
    if (isOriginalTurn(focus, soulFocusCombat(focus))) ui.notifications.warn("Фокусировка записана. Завершите ход в трекере боя.");
  }
}

async function continueFocus(actor, focus, locks) {
  if (soulFocusDue(focus) && ["waiting", "interrupted"].includes(focus.phase)) return settle(actor, focus, locks);
  const combat = soulFocusCombat(focus);
  if (focus.phase === "waiting" && isOriginalTurn(focus, combat)) {
    await advanceFocusTurn(focus);
    return;
  }
  const accepted = await Dialog.confirm({
    title: "Незавершённая Фокусировка",
    content: "<p>Если требуется ручное решение, закройте Фокусировку без автоматического лечения. Вложенная Душа остаётся потраченной.</p>",
    defaultYes: false
  });
  if (accepted) await settle(actor, focus, locks, { discard: true });
}

// RUS v1.8 p. 121. One success per three invested Soul is guaranteed.
export async function focusSoul(HK, actor, locks) {
  if (!isActiveGM()) return ui.notifications.warn("Фокусировку Души и завершение хода подтверждает активный Мастер.");
  if (!actor?.isOwner || casting.has(actor.uuid)) return;
  casting.add(actor.uuid);
  let lock = null;
  let advance = null;
  let costPaid = false;
  try {
    const previous = readSoulFocus(actor);
    if (previous?.kind==="art") return ui.notifications.warn("Сначала завершите или отмените Фокусировку Искусства.");
    if (previous) return await continueFocus(actor, previous, locks);
    const turn = sceneTurnForActor(actor);
    const soul = actor.system?.pools?.soul?.value;
    const heart = actor.system?.pools?.heart?.value;
    const insight = HK.effectiveStat(actor, "insight");
    const critical = criticalDamageState(actor);
    if (!turn || !whole(soul) || soul < 1 || !(heart > 0) || !whole(insight) || critical.active || critical.dead)
      return ui.notifications.warn("Обычная Фокусировка доступна в свой ход при наличии Души и Сердец.");
    if (Array.from(actor.items ?? []).some(item => item.type === "path" &&
        ["Цветение", "Ракушка"].includes(item.name) && item.system?.rank >= 2))
      return ui.notifications.warn("Этот Путь меняет Фокусировку. Способность разрешает Мастер вручную.");
    let spend = null;
    await Dialog.prompt({
      title: "Фокусировка Души",
      content: `<p>Фокусировка заканчивает ход. Лечение вступит в силу в начале следующего хода жука.</p>
        <p>Если жук потратит Душу или Выносливость раньше, лечение пропадёт.</p>
        <label>Сколько вложить Души <input id="hkFocusSoul" type="number" min="1" max="${soul}" step="1" value="1"></label>`,
      label: "Потратить Душу и завершить ход",
      rejectClose: false,
      callback: html => { spend = Number(html.find("#hkFocusSoul").val()); }
    });
    if (!whole(spend) || spend < 1 || spend > soul || !isActiveGM()) return;
    lock = locks.acquireResourceWrite(actor);
    if (!lock) return ui.notifications.warn("Запасы жука заняты другой операцией.");
    const currentCritical = criticalDamageState(actor);
    if (sceneTurnForActor(actor, turn.token)?.scope !== turn.scope || readSoulFocus(actor) ||
        actor.system?.pools?.soul?.value !== soul || actor.system?.pools?.heart?.value !== heart ||
        HK.effectiveStat(actor, "insight") !== insight || currentCritical.active || currentCritical.dead)
      return ui.notifications.warn("Ход или запасы изменились. Подтвердите Фокусировку заново.");
    const debit = planResourceDebit(actor, { soul: spend });
    const started = beginAction({ kind: "soul-focus", actor, target: { mode: "assigned", selectedUuid: actor.uuid } });
    if (!debit.ok || !started.ok) return;
    const { action } = started;
    const automatic = Math.floor(spend / 3);
    const dice = spend - automatic;
    const rerolls = Math.floor(insight / 2);
    configureAction(action, { costs: { soul: spend }, parameters: { dice, automatic, rerolls } });
    const paid = {
      phase: "preparing", actionId: action.id, actorUuid: actor.uuid, combatId: turn.combat.id,
      combatantId: turn.combat.combatant.id, round: turn.combat.round
    };
    const updates = { ...debit.updates, [SOUL_FOCUS_PATH]: paid };
    const committed = await commitActionCost(action, {
      perform: () => updateResourceFields(actor, updates),
      confirm: returned => confirmedAttackDebitWrite(actor, updates, returned)
    });
    if (!committed.ok) return ui.notifications.warn("Фокусировка не подтверждена. Сверьте Душу перед повтором.");
    costPaid = true;
    const speaker = ChatMessage.getSpeaker({ actor });
    const { roll, succ } = await HK.rollPool({ dice, speaker, flavor: "Фокусировка Души · " + automatic + " гарантированных успехов" });
    const rolled = rerolls ? await HK.rerollFailedDice({ roll, count: rerolls, speaker, label: "Фокусировка" }) : succ;
    const successes = automatic + rolled;
    if (!isActiveGM() || !isOriginalTurn(paid, soulFocusCombat(paid)) ||
        JSON.stringify(readSoulFocus(actor)) !== JSON.stringify(paid)) {
      return ui.notifications.warn("Душа потрачена, но ход или Фокусировка изменились. Сверьте броски с Мастером.");
    }
    const waiting = { ...paid, phase: "waiting", successes };
    const updated = await actor.update({ [SOUL_FOCUS_PATH]: waiting });
    const saved = updated?.uuid === actor.uuid ? updated : actor;
    if (!resourceWriteConfirmed(saved, { [SOUL_FOCUS_PATH]: waiting }))
      return ui.notifications.warn("Душа потрачена. Сохранение Фокусировки нужно сверить.");
    advance = waiting;
    resolveAction(action, { successes });
    publishAction(action, { awaitingResolution: true });
    const message = await ChatMessage.create({
      speaker, flags: { [NS]: { action: actionMessageFlag(action) } },
      content: renderActionChatCard({
        action, title: actor.name + " — Фокусировка Души",
        bodyHtml: `<p>Успехов: ${successes}. Лечение ожидает следующего хода жука.</p>`
      })
    });
    if (message?.id) await actor.update({ [SOUL_FOCUS_PATH]: { ...waiting, messageId: message.id } });
  } catch (error) {
    console.error("HKRPG | Soul Focus needs review", error);
    ui.notifications.warn(costPaid ? "Душа потрачена. Сверьте состояние Фокусировки и чат." : "Фокусировка не подтверждена.");
  } finally {
    if (lock) locks.releaseResourceWrite(lock);
    casting.delete(actor.uuid);
  }
  if (advance) {
    try { await advanceFocusTurn(advance); }
    catch (error) {
      console.error("HKRPG | could not advance after Soul Focus", error);
      ui.notifications.warn("Фокусировка записана. Завершите ход в трекере боя.");
    }
  }
}
