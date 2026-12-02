/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
import { actionFromMessage, recordActionResolution } from "./action-engine.js";
import { checkRecordedDefense, defenseResponses, reactionAttackFromMessage } from "./defense-action.js";
import { damageAuthority, damageOperationContext, validDamageMessageId } from "../mechanics/damage-transaction.js";
import { confirmGrapple } from "../mechanics/grapple-actions.js";

const pending = new Set();
const escape = value => String(value ?? "").replace(/[&<>"']/g, character => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[character]);

async function chooseGrappleTarget(message, action, attack) {
  if (action.target?.sceneId && canvas?.scene?.id !== action.target.sceneId) {
    ui.notifications.warn("Для выбора цели захвата откройте сцену, на которой сделан бросок.");
    return null;
  }
  const tokens = Array.from(canvas?.tokens?.placeables ?? []).filter(token =>
    token.actor?.uuid && token.actor.uuid !== attack.attackerUuid && !token.actor.system?.combat?.statuses?.grappled
  );
  if (!tokens.length) {
    ui.notifications.warn("На сцене нет доступных целей для захвата.");
    return null;
  }
  const choices = tokens.map((token, index) => {
    const hasReply = defenseResponses(game.messages, message.id, token.actor.uuid).length > 0;
    return `<option value="${index}">${escape(token.name)} (${escape(token.id?.slice(-4))})${hasReply ? " · есть ответ защиты" : ""}</option>`;
  }).join("");
  const range = action.parameters?.range;
  const reachPenalty = action.parameters?.reachPenalty;
  let choice = null;
  await Dialog.prompt({
    title: "Получатель захвата",
    content: '<label>Токен на сцене<select id="hkGrappleTarget">' + choices + '</select></label>' +
      (Number.isFinite(range) ? `<p>Проверьте дальность до цели: ${range} кл.</p>` : "") +
      (attack.hasReachPenalty ? `<p>Учитывайте положение цели. В этом броске штраф Мощи за Досягаемость: ${reachPenalty ?? 0}.</p>` : ""),
    label: "Выбрать цель",
    rejectClose: false,
    callback: html => { choice = tokens[Number(html.find("#hkGrappleTarget").val())]; }
  });
  return Array.from(canvas?.tokens?.placeables ?? []).includes(choice) ? choice.actor : null;
}

export async function resolveGrappleAction(message, { actorFromUuid, acquireResourceWrite, releaseResourceWrite }) {
  const key = message?.id;
  const action = actionFromMessage(message);
  const saved = message?.getFlag?.("hk-rpg", "grappleAttack");
  if (!key || !validDamageMessageId(key) || action?.kind !== "grapple" ||
      action.status !== "awaiting-resolution" || !saved?.attackerUuid ||
      !Number.isSafeInteger(saved.attackSuccesses) || saved.attackSuccesses < 1) return null;
  if (!game.user?.isGM || game.users?.activeGM?.id !== game.user.id) return null;
  if (pending.has(key)) return null;
  pending.add(key);
  let resourceLock = null;
  try {
    const attack = reactionAttackFromMessage(message);
    const snapshot = JSON.stringify(saved);
    if (!attack?.grapple) return null;
    const assigned = attack.restrictedTargetUuid;
    const target = assigned ? await actorFromUuid(assigned) : await chooseGrappleTarget(message, action, attack);
    if (!target || target.uuid === attack.attackerUuid) return null;
    if (target.getFlag("hk-rpg", "appliedGrapples")?.[key] || target.system?.combat?.statuses?.grappled) {
      return ui.notifications.warn("У этой цели уже есть подтверждённый захват.");
    }
    const authority = damageOperationContext(game, target);
    const authorized = () => damageAuthority(game, target, key, authority);
    if (!authorized()) return null;
    const readSource = () => {
      const live = game.messages?.get?.(key);
      const payload = reactionAttackFromMessage(live);
      if (!payload?.grapple || actionFromMessage(live)?.id !== action.id ||
          JSON.stringify(live.getFlag("hk-rpg", "grappleAttack")) !== snapshot ||
          (payload.restrictedTargetUuid && payload.restrictedTargetUuid !== target.uuid)) return null;
      return { live, payload };
    };
    const readDefense = source => checkRecordedDefense({
      actor: target, attackMessage: source.live, attack: source.payload, messages: game.messages, users: game.users
    });
    const source = readSource();
    if (!source) return null;
    const recorded = readDefense(source);
    if (recorded.kind === "invalid") return ui.notifications.warn("Ответ защиты требует проверки Мастера (" + recorded.reason + ").");

    let defenseSuccesses = null;
    const defenseCost = recorded.defenseCost ?? 0;
    const defenseGlory = recorded.defenseGlory ?? 0;
    if (recorded.kind === "resolved") {
      const accepted = await Dialog.confirm({
        title: "Подтвердить захват: " + target.name,
        content: `<p>Успехи захвата: ${attack.successes}. Успехи защиты: ${recorded.successes}. Расход Выносливости: ${defenseCost}${defenseGlory ? " (из них Славы: " + defenseGlory + ")" : ""}.</p>`,
        defaultYes: false
      });
      if (accepted) defenseSuccesses = Math.min(attack.successes, recorded.successes);
    } else {
      await Dialog.prompt({
        title: "Разрешить захват вручную: " + target.name,
        content: `<p>Для цели нет ответа в чате. Укажите успехи согласованной защиты. Расход ручной защиты учтите отдельно.</p>
          <label>Успехи защиты<input id="hkGrappleDefense" type="number" min="0" max="${attack.successes}" value="0"></label>`,
        label: "Подтвердить",
        rejectClose: false,
        callback: html => { defenseSuccesses = Number(html.find("#hkGrappleDefense").val()); }
      });
    }
    if (!Number.isSafeInteger(defenseSuccesses) || defenseSuccesses < 0 || defenseSuccesses > attack.successes) return null;

    resourceLock = acquireResourceWrite(target);
    if (!resourceLock) return ui.notifications.warn("Запасы цели заняты другой операцией.");
    let fresh = readSource();
    if (!fresh || !authorized()) return null;
    if (target.system?.combat?.statuses?.grappled) return ui.notifications.warn("Цель уже схвачена.");
    const sameDefense = current => current.kind === recorded.kind && current.reply?.id === recorded.reply?.id &&
      JSON.stringify(current.response) === JSON.stringify(recorded.response);
    if (!sameDefense(readDefense(fresh))) return ui.notifications.warn("Ответ защиты изменился. Подтвердите результат заново.");
    // Keep a single recipient for this roll, including retries after a partial failure.
    if (!fresh.payload.restrictedTargetUuid) {
      await fresh.live.setFlag("hk-rpg", "grappleTargetUuid", target.uuid);
      fresh = readSource();
      if (fresh?.payload.restrictedTargetUuid !== target.uuid || !authorized())
        return ui.notifications.warn("Назначение цели захвата не подтверждено.");
      if (!sameDefense(readDefense(fresh))) return ui.notifications.warn("Ответ защиты изменился. Подтвердите результат заново.");
    }
    const result = await confirmGrapple({
      target, attackMessageId: key, payload: { ...saved, targetUuid: target.uuid }, defenseSuccesses, defenseCost, defenseGlory
    });
    if (!result.ok) return ui.notifications.warn("Результат захвата не подтверждён (" + result.reason + "). Проверьте состояние цели.");

    const receipt = await recordActionResolution(fresh.live, {
      targetUuid: target.uuid, outcome: "grapple-applied",
      details: { targetName: target.name, remaining: result.remaining, caught: result.caught, defenseCost, defenseGlory }
    });
    const defenseReceipt = recorded.reply ? await recordActionResolution(recorded.reply, {
      targetUuid: target.uuid, outcome: "defense-applied", settleDeferredCost: true,
      details: { attackMessageId: key, staminaSpent: defenseCost, glorySpent: defenseGlory }
    }) : null;
    if (!receipt.ok || defenseReceipt?.ok === false) ui.notifications.warn("Захват учтён. Статус карточек требует проверки.");
    const description = result.caught
      ? `схвачен. Осталось успехов: ${result.remaining}. Штраф −1 к атаке и защите, самостоятельное движение запрещено.`
      : "успешно защитился от захвата.";
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: target }),
      content: `<div class="hk-chat-card"><h3>Результат захвата</h3><p><b>${escape(target.name)}</b> ${description}</p></div>`
    });
    return result;
  } catch (error) {
    console.error("HKRPG | grapple action resolution interrupted", error);
    ui.notifications.warn("Карточка захвата не завершилась. Проверьте отметку цели и её запасы перед повтором.");
    return null;
  } finally {
    if (resourceLock) releaseResourceWrite(resourceLock);
    pending.delete(key);
  }
}
