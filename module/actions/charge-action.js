/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
import { actionFromMessage, actionMessageFlag, beginAction, configureAction, publishAction, recordActionResolution, resolveAction } from "./action-engine.js";
import { renderActionChatCard } from "./action-chat-card.js";
import { areaTargetMatches, areaTargetsFromMessage } from "./area-action.js";
import { commitMysteryCost, isActiveGM, prepareBloomCast, mysteryCharacteristicPool, rollMysteryCharacteristic } from "./mystery-cast.js";
import { combatWindowIsCurrent, shortCombatWindow } from "../mechanics/combat-expiry.js";
import { validDamageMessageId } from "../mechanics/damage-transaction.js";
import { activeGloryStamina, GLORY_STAMINA_PATH } from "../mechanics/glory-stamina.js";
import { resourceWriteConfirmed, updateResourceFields } from "../mechanics/resource-plans.js";
import { bloomChargeCloseRange, BLOOM_CHARGE_ID, isSourceBloomCharge } from "../mechanics/spell-long-shot.js";
import { squareTokenDistance } from "../mechanics/square-range.js";

const NS = "hk-rpg";
const SOUL = 2;
const SATIETY = 10;
const casting = new Set();
const applying = new Set();
const esc = value => String(value ?? "").replace(/[&<>"']/g, character => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[character]);

// RUS v1.8 pp. 6, 8–9, 57–59, 67, 116. Two effects may share one target.
function prepareCharge(item, actor, HK) {
  const cast = prepareBloomCast(item, actor, {
    contentId: BLOOM_CHARGE_ID, soul: SOUL, requireCombat: true, allowManualResolution: true
  });
  if (cast.reason) return cast;
  const range = bloomChargeCloseRange(actor);
  const window = shortCombatWindow(cast.combat, HK.effectiveStat(actor, "insight"));
  if (!range || !window || HK.effectiveStatHalf(actor, "insight"))
    return { reason: "Для учёта Краткой длительности Заряда нужна целая положительная Проницательность." };
  const selected = Array.from(game.user.targets ?? []);
  if (selected.length < 1 || selected.length > 2)
    return { reason: "Назначьте Target одному или двум жукам в пределах дальности Заряда." };
  const rows = selected.map(token => ({
    tokenUuid: token.document?.uuid, actorUuid: token.actor?.uuid, name: token.name,
    distance: token.document ? squareTokenDistance(cast.caster, token) : null
  })).sort((a, b) => String(a.tokenUuid).localeCompare(String(b.tokenUuid)));
  if (selected.some(token => !cast.tokens.includes(token)) ||
      rows.some(row => !row.tokenUuid || !row.actorUuid || row.distance === null || row.distance > range ||
        cast.tokens.filter(token => token.actor?.uuid === row.actorUuid).length !== 1))
    return { reason: `Проверьте дальность до ${range} клеток, высоту и выбранные токены. Сложные случаи разрешает Мастер.` };
  return { ...cast, range, window, rows };
}

async function chooseChargeRoles(rows, range) {
  const options = other => rows.map((row, i) =>
    `<option value="${i}"${i === other ? " selected" : ""}>${esc(row.name)} (${row.distance} кл.)</option>`).join("");
  let choice = null;
  await Dialog.prompt({
    title: "Сотворить Заряд",
    content: `<p>Расход 2 Души. Дальность Близко · до ${range} кл. Проверьте достижимость целей.</p>
      <label>Тратит 10 Сытости <select id="hkChargeFirst">${options(0)}</select></label>
      <label>Получает 1 Выносливость Славы <select id="hkChargeSecond">${options(rows.length - 1)}</select></label>
      <label><input id="hkChargeResists" type="checkbox" checked> Первая цель сопротивляется</label>`,
    label: "Сотворить",
    rejectClose: false,
    callback: html => {
      choice = {
        first: rows[Number(html.find("#hkChargeFirst").val())],
        second: rows[Number(html.find("#hkChargeSecond").val())],
        resists: html.find("#hkChargeResists").is(":checked")
      };
    }
  });
  return choice;
}

function validSatietyForCharge(actor) {
  const value = actor?.system?.pools?.satiety?.value;
  return Number.isSafeInteger(value) && value >= -100 + SATIETY;
}

export async function castCharge(HK, item, actor, locks) {
  if (!isActiveGM() || !isSourceBloomCharge(actor, item))
    return ui.notifications.warn("Подготовленный книжный Заряд сотворяет активный Мастер.");
  if (casting.has(actor.uuid)) return null;
  const firstView = prepareCharge(item, actor, HK);
  if (firstView.reason) return ui.notifications.warn(firstView.reason);
  const userId = game.user.id;
  casting.add(actor.uuid);
  let lock = null;
  let paid = false;
  try {
    const choice = await chooseChargeRoles(firstView.rows, firstView.range);
    if (!choice?.first || !choice.second || !isActiveGM() || game.user.id !== userId) return null;
    lock = locks.acquireResourceWrite(actor);
    if (!lock) return ui.notifications.warn("Запасы заклинателя заняты другой операцией.");
    const fresh = prepareCharge(item, actor, HK);
    if (fresh.reason || fresh.sceneId !== firstView.sceneId || fresh.caster.document.uuid !== firstView.caster.document.uuid ||
        fresh.turn.scope !== firstView.turn.scope || fresh.range !== firstView.range ||
        fresh.debit.before.soul !== firstView.debit.before.soul ||
        JSON.stringify(fresh.rows) !== JSON.stringify(firstView.rows) ||
        JSON.stringify(fresh.window) !== JSON.stringify(firstView.window))
      return ui.notifications.warn(fresh.reason ?? "Сцена, ход, цели или Душа изменились. Подтвердите сотворение заново.");
    const defender = fresh.tokens.find(token => token.document?.uuid === choice.first.tokenUuid)?.actor;
    if (!validSatietyForCharge(defender))
      return ui.notifications.warn("Сытость первой цели требует ручного решения Мастера. Душа не списана.");
    const recipients = fresh.rows.filter(row =>
      row.tokenUuid === choice.first.tokenUuid || row.tokenUuid === choice.second.tokenUuid)
      .map(({ tokenUuid, actorUuid }) => ({ tokenUuid, actorUuid }));
    const started = beginAction({
      kind: "charge", actor, item, target: { mode: "area", sceneId: fresh.sceneId, recipients },
      context: { contentId: BLOOM_CHARGE_ID, window: fresh.window, first: choice.first.actorUuid, second: choice.second.actorUuid }
    });
    if (!started.ok) return null;
    const { action } = started;
    configureAction(action, { costs: { soul: SOUL } });
    const casterPool = choice.resists ? mysteryCharacteristicPool(HK, actor, "insight") : null;
    const defensePool = choice.resists ? mysteryCharacteristicPool(HK, defender, "shell") : null;
    const committed = await commitMysteryCost(action, actor, fresh);
    if (!committed.ok) return ui.notifications.warn("Списание Души или отметка хода не подтверждены. Проверьте заклинателя.");
    paid = true;
    const castSuccesses = choice.resists ? await rollMysteryCharacteristic(HK, actor, "insight", "Заряд", casterPool) : null;
    const defenseSuccesses = choice.resists ? await rollMysteryCharacteristic(HK, defender, "shell", "Сопротивление Заряду", defensePool) : null;
    const resisted = choice.resists && defenseSuccesses >= castSuccesses;
    resolveAction(action, { resisted, castSuccesses, defenseSuccesses });
    publishAction(action, { awaitingResolution: true });
    return await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      flags: { [NS]: { action: actionMessageFlag(action) } },
      content: renderActionChatCard({
        action, title: item.name,
        bodyHtml: `<p><b>${esc(choice.first.name)}</b> · ${resisted ? "сопротивляется успешно" : "тратит 10 Сытости"}. ${choice.resists ? `Успехи Проницательности и Панциря: ${castSuccesses} и ${defenseSuccesses}.` : "Без сопротивления."}</p>
          <p><b>${esc(choice.second.name)}</b> · получает 1 Выносливость Славы до хода заклинателя в раунде ${fresh.window.expiresRound}.</p>`,
        buttons: [{ action: "charge-apply", label: "Мастер: применить Заряд", visibility: "gm" }]
      })
    });
  } catch (error) {
    console.error("HKRPG | could not cast Charge", error);
    ui.notifications.warn(paid ? "Душа списана. Сверьте броски и карточку в чате." : "Сотворение Заряда не подтверждено.");
    return null;
  } finally {
    if (lock) locks.releaseResourceWrite(lock);
    casting.delete(actor.uuid);
  }
}

async function applyToActor(actor, message, action) {
  const prior = actor.getFlag(NS, "appliedCharge")?.[message.id];
  if (prior?.actionId === action.id) return prior;
  if (prior) return null;
  const first = action.context.first === actor.uuid;
  const grant = action.context.second === actor.uuid;
  const loss = first && !action.result.resisted ? SATIETY : 0;
  if (loss && !validSatietyForCharge(actor)) return null;
  const result = { actionId: action.id, loss, grant, resisted: first && action.result.resisted };
  const update = { ["flags.hk-rpg.appliedCharge." + message.id]: result };
  if (loss) update["system.pools.satiety.value"] = actor.system.pools.satiety.value - loss;
  if (grant) update[GLORY_STAMINA_PATH] = [
    ...activeGloryStamina(actor), { sourceId: action.id, value: 1, window: action.context.window }
  ];
  const returned = await updateResourceFields(actor, update);
  const saved = returned?.uuid === actor.uuid ? returned : actor;
  return resourceWriteConfirmed(saved, update) ? result : null;
}

export async function resolveCharge(message, locks) {
  if (!isActiveGM() || !message?.id || !validDamageMessageId(message.id) || applying.has(message.id)) return;
  const read = () => game.messages?.get?.(message.id);
  const source = read();
  const action = actionFromMessage(source);
  const area = areaTargetsFromMessage(source, "charge");
  const author = source?.author ?? game.users?.get?.(source?.user?.id ?? source?.user);
  if (!author?.isGM || !area || action?.context?.contentId !== BLOOM_CHARGE_ID ||
      action.costs?.committed !== true || typeof action.result?.resisted !== "boolean" ||
      ![action.context.first, action.context.second].every(uuid => area.recipients.some(row => row.actorUuid === uuid))) return;
  const context = JSON.stringify(action.context);
  const targets = JSON.stringify(area);
  const userId = game.user.id;
  applying.add(message.id);
  try {
    for (const recipient of area.recipients) {
      const live = read();
      const current = actionFromMessage(live);
      if (!isActiveGM() || game.user.id !== userId || current?.id !== action.id ||
          current.status !== "awaiting-resolution" || current.result?.resisted !== action.result.resisted ||
          current.costs?.committed !== true || JSON.stringify(current.context) !== context ||
          JSON.stringify(areaTargetsFromMessage(live, "charge")) !== targets || canvas.scene?.id !== area.sceneId ||
          !combatWindowIsCurrent(action.context.window)) {
        return ui.notifications.warn("Вернитесь на исходную сцену и разрешите Заряд до конца его действия.");
      }
      const token = (canvas.tokens?.placeables ?? []).find(candidate =>
        candidate.document?.uuid === recipient.tokenUuid && areaTargetMatches(area, candidate, area.sceneId));
      const actor = token?.actor;
      const lock = actor && locks.acquireResourceWrite(actor);
      if (!lock) {
        ui.notifications.warn("Один из исходных жуков недоступен. Проверьте токен и повторите разрешение.");
        continue;
      }
      try {
        const result = await applyToActor(actor, live, action);
        if (!result) {
          ui.notifications.warn(actor.name + ": проверьте Сытость и запись Заряда перед повтором.");
          continue;
        }
        const receipt = await recordActionResolution(live, {
          targetUuid: actor.uuid, outcome: "charge-applied", details: { ...result, targetName: actor.name }
        });
        if (!receipt.ok) ui.notifications.warn(actor.name + ": исход записан, но карточка требует проверки.");
      } catch (error) {
        console.error("HKRPG | Charge resolution needs review", error);
        ui.notifications.warn(actor.name + ": исход Заряда не подтверждён. Сверьте запасы.");
      } finally {
        locks.releaseResourceWrite(lock);
      }
    }
  } finally {
    applying.delete(message.id);
  }
}
