/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
import { actionMessageFlag, beginAction, configureAction, commitActionCost, publishAction, resolveAction } from "./action-engine.js";
import { renderActionChatCard } from "./action-chat-card.js";
import { isActiveGM } from "./mystery-cast.js";
import { loadDocumentedSourceItems } from "../mechanics/character-wizard-source-catalog.js";
import { sceneTurnForActor } from "../mechanics/scene-turn.js";
import { confirmedAttackDebitWrite, planResourceDebit, updateResourceFields } from "../mechanics/resource-plans.js";
import { imbalanceState } from "../mechanics/turn-stamina.js";
import { chooseGloryStamina } from "../ui/glory-stamina-dialog.js";

const pending = new Set();
const NS = "hk-rpg";
const FLAG = "paidImbalanceRemoval";
const PATH = "flags.hk-rpg." + FLAG;
const conditionId = "condition-0001";
const stackPath = "system.stacks.value";
const blocked = actor => Boolean(actor.getFlag(NS, "turnStaminaImbalance"));

async function chooseNumber(title, label, values) {
  let number = null;
  await Dialog.prompt({
    title,
    content: '<label>' + label + '<select id="hkImbalanceAmount">' +
      values.map(value => '<option value="' + value + '">' + value + '</option>').join("") + '</select></label>',
    label: "Подтвердить",
    rejectClose: false,
    callback: html => { number = Number(html.find("#hkImbalanceAmount").val()); }
  });
  return values.includes(number) ? number : null;
}

export async function setImbalance(actor, locks) {
  if (!isActiveGM() || !actor?.isOwner || pending.has(actor.uuid)) return;
  const first = imbalanceState(actor);
  if (!first.known || blocked(actor) || actor.getFlag(NS, FLAG))
    return ui.notifications.warn("Сначала сверяйте текущий Дисбаланс или завершите уже записанную операцию.");
  pending.add(actor.uuid);
  const userId = game.user.id;
  let lock = null;
  try {
    const value = await chooseNumber("Учёт Дисбаланса", "Итоговый Дисбаланс жука", [first.value, ...[0, 1, 2, 3].filter(n => n !== first.value)]);
    if (value === null || value === first.value || game.user.id !== userId || !isActiveGM()) return;
    const sources = first.condition ? [] : await loadDocumentedSourceItems({ types: new Set(["condition"]) });
    const source = sources.find(item => item.flags?.[NS]?.contentId === conditionId);
    if (!isActiveGM() || game.user.id !== userId) return;
    lock = locks.acquireResourceWrite(actor);
    if (!lock) return ui.notifications.warn("Состояние жука занято другой операцией.");
    const live = imbalanceState(actor);
    if (!live.known || live.value !== first.value || live.condition?.id !== first.condition?.id ||
        blocked(actor) || actor.getFlag(NS, FLAG)) return ui.notifications.warn("Состояние изменилось. Откройте учёт заново.");
    if (live.condition) {
      await live.condition.update({ [stackPath]: value });
    } else {
      if (!source) return ui.notifications.warn("Исходная карточка Дисбаланса недоступна.");
      const system = { ...source.system, stacks: { value, max: 3 } };
      await actor.createEmbeddedDocuments("Item", [{
        name: source.name, type: source.type, ...(source.img ? { img: source.img } : {}), system, flags: source.flags
      }]);
    }
    if (imbalanceState(actor).value !== value) return ui.notifications.warn("Сохранение не подтверждено. Сверьте состояние жука.");
    ui.notifications.info("Дисбаланс " + actor.name + ": " + first.value + " → " + value + ".");
  } catch (error) {
    console.error("HKRPG | could not set imbalance", error);
    ui.notifications.warn("Сверьте состояние жука перед повтором.");
  } finally {
    if (lock) locks.releaseResourceWrite(lock);
    pending.delete(actor.uuid);
  }
}

async function finishRemoval(actor, operation, action) {
  const read = () => actor.getFlag(NS, FLAG);
  if (read()?.action?.id !== action.id || blocked(actor)) return false;
  const live = imbalanceState(actor);
  if (!live.known || live.condition?.id !== operation.itemId ||
      (live.value !== operation.before && live.value !== operation.after)) return false;
  if (live.value === operation.before) await live.condition.update({ [stackPath]: operation.after });
  if (imbalanceState(actor).value !== operation.after || read()?.action?.id !== action.id) return false;
  await actor.update({ [PATH]: null });
  if (read()) return false;
  resolveAction(action, { before: operation.before, after: operation.after });
  publishAction(action);
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    flags: { [NS]: { action: actionMessageFlag(action) } },
    content: renderActionChatCard({
      action, title: actor.name + " — снятие Дисбаланса", bodyHtml: `<p>Дисбаланс ${operation.before} → ${operation.after}.</p>`
    })
  });
  return true;
}

// RUS v1.8 pp. 119–120. Buy off one stack per Stamina on the bug's own turn.
export async function removeImbalance(actor, locks) {
  if (!actor?.isOwner || pending.has(actor.uuid)) return;
  pending.add(actor.uuid);
  let lock = null;
  try {
    const paid = actor.getFlag(NS, FLAG);
    if (paid) {
      const operation = foundry.utils.deepClone(paid);
      lock = locks.acquireResourceWrite(actor);
      if (!lock) return ui.notifications.warn("Запасы жука заняты другой операцией.");
      const { action } = operation;
      if (action?.kind !== "imbalance-removal" || action.actorUuid !== actor.uuid) return;
      const recovered = await commitActionCost(action, {
        perform: () => actor.getFlag(NS, FLAG),
        confirm: saved => saved?.action?.id === action.id
      });
      if (!recovered.ok || !await finishRemoval(actor, operation, action))
        ui.notifications.warn("Снятие уже оплачено. Мастер сверяет состояние перед завершением.");
      return;
    }
    const turn = sceneTurnForActor(actor);
    const state = imbalanceState(actor);
    if (!turn || !state.known || !state.value || blocked(actor))
      return ui.notifications.warn("Снятие Дисбаланса доступно в ход жука после завершения восстановления Выносливости.");
    const amount = await chooseNumber("Снять Дисбаланс", "Сколько единиц снять за столько же Выносливости",
      Array.from({ length: state.value }, (_, i) => i + 1));
    if (amount === null) return;
    const glory = await chooseGloryStamina(actor, amount);
    if (glory === null) return;
    lock = locks.acquireResourceWrite(actor);
    if (!lock) return ui.notifications.warn("Запасы жука заняты другой операцией.");
    const current = imbalanceState(actor);
    if (sceneTurnForActor(actor, turn.token)?.scope !== turn.scope || blocked(actor) ||
        actor.getFlag(NS, FLAG) || current.condition?.id !== state.condition?.id || current.value !== state.value)
      return ui.notifications.warn("Ход или Дисбаланс изменился. Откройте действие заново.");
    const debit = planResourceDebit(actor, { stam: amount }, { gloryStamina: glory });
    if (!debit.ok) return ui.notifications.warn("Не хватает выбранной Выносливости для снятия Дисбаланса.");
    const started = beginAction({ kind: "imbalance-removal", actor, context: { scope: turn.scope } });
    if (!started.ok) return;
    const { action } = started;
    configureAction(action, { costs: { stam: amount - glory, ...(glory ? { gloryStam: glory } : {}) } });
    const operation = {
      itemId: current.condition.id, before: current.value, after: current.value - amount, action: actionMessageFlag(action)
    };
    const updates = { ...debit.updates, [PATH]: operation };
    const committed = await commitActionCost(action, {
      perform: () => updateResourceFields(actor, updates),
      confirm: returned => confirmedAttackDebitWrite(actor, updates, returned)
    });
    if (!committed.ok) return ui.notifications.warn("Расход не подтверждён. Сверьте запасы и незавершённое снятие.");
    if (!await finishRemoval(actor, operation, action))
      ui.notifications.warn("Снятие оплачено. Повторно откройте кнопку, чтобы завершить без нового расхода.");
  } catch (error) {
    console.error("HKRPG | could not remove imbalance", error);
    ui.notifications.warn("Сверьте запасы и состояние жука перед повтором.");
  } finally {
    if (lock) locks.releaseResourceWrite(lock);
    pending.delete(actor.uuid);
  }
}
