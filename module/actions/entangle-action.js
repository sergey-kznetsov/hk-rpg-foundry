/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
import { actionFromMessage, actionMessageFlag, beginAction, configureAction, publishAction, recordActionResolution, resolveAction } from "./action-engine.js";
import { renderActionChatCard } from "./action-chat-card.js";
import { areaTargetMatches, areaTargetsFromMessage } from "./area-action.js";
import { commitMysteryCost, isActiveGM, prepareBloomCast } from "./mystery-cast.js";
import { activeEntanglement, entanglementIsCurrent } from "../mechanics/entanglement.js";
import { validDamageMessageId } from "../mechanics/damage-transaction.js";

// RUS v1.8 pp. 6, 57–59, 67, 116. The initial opposed roll is a specific
// characteristic check. Costs for traversing vines and exceptional forms
// of casting or escaping are adjudicated by the GM.
const NS = "hk-rpg";
export const ENTANGLE_ID = "spell-0002";
const BASE_SOUL = 2;
const pendingCasts = new Set();
const pendingResolutions = new Set();
const pendingEscapes = new Set();
const escape = text => String(text ?? "").replace(/[&<>"']/g, character => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[character]);

const offsets = token => (token.document?.getOccupiedGridSpaceOffsets?.() ?? [])
  .filter(cell => Number.isSafeInteger(cell?.i) && Number.isSafeInteger(cell?.j));
const near = (a, b) => Math.abs(a.i - b.i) <= 1 && Math.abs(a.j - b.j) <= 1;
const sameCell = (a, b) => a.i === b.i && a.j === b.j;
const cellName = cell => `ряд ${cell.i + 1}, столбец ${cell.j + 1}`;
function centersInReach(caster, grid) {
  const centers = new Map();
  for (const cell of offsets(caster)) {
    for (let i = cell.i - 1; i <= cell.i + 1; i++) {
      for (let j = cell.j - 1; j <= cell.j + 1; j++) {
        const point = grid.getCenterPoint({ i, j });
        if (canvas.dimensions?.sceneRect?.contains?.(point.x, point.y) !== false)
          centers.set(`${i}:${j}`, { i, j });
      }
    }
  }
  return [...centers.values()].sort((a, b) => a.i - b.i || a.j - b.j);
}

function occupants(caster, tokens, center) {
  const affected = [];
  for (const token of tokens) {
    if (!token.actor?.uuid || !token.document?.uuid) continue;
    const cells = offsets(token);
    if (!cells.length) return null;
    if (!cells.some(cell => near(cell, center))) continue;
    if (token.document.elevation !== caster.document.elevation) return null;
    affected.push({ tokenUuid: token.document.uuid, actorUuid: token.actor.uuid, name: token.name });
  }
  if (affected.some(row => tokens.filter(token => token.actor?.uuid === row.actorUuid).length !== 1)) return null;
  return affected.sort((a, b) => a.tokenUuid.localeCompare(b.tokenUuid));
}

async function chooseStat(title, hint, stats) {
  let stat = null;
  await Dialog.prompt({
    title,
    content: '<p>' + escape(hint) + '</p><label>Характеристика<select id="hkEntangleStat">' +
      stats.map(([key, label]) => `<option value="${key}">${label}</option>`).join("") + '</select></label>',
    label: "Бросить",
    rejectClose: false,
    callback: html => { stat = html.find("#hkEntangleStat").val(); }
  });
  return stats.some(([key]) => key === stat) ? stat : null;
}

function poolFor(HK, actor, stat) {
  return {
    dice: Math.max(0, Math.floor(HK.checkStatDice(actor, stat) + HK.conditionalTraitModifiers(actor).statDice)),
    reroll: Boolean(HK.effectiveStatHalf(actor, stat))
  };
}

async function rollCharacteristic(HK, actor, stat, label, pool) {
  const speaker = ChatMessage.getSpeaker({ actor });
  const name = HK.statLabels[stat];
  const { roll, succ } = await HK.rollPool({ dice: pool.dice, speaker, flavor: `${label}: ${name} (${pool.dice}d6)` });
  return pool.reroll ? HK.rerollOneFailureFromHalf({ roll, speaker, label: name }) : succ;
}

export async function castEntangle(HK, item, actor, locks) {
  if (!isActiveGM()) return ui.notifications.warn("Запутывание разрешает активный Мастер через лист заклинателя.");
  if (!actor?.uuid || pendingCasts.has(actor.uuid)) return null;
  const userId = game.user.id;
  const preflight = soul => prepareBloomCast(item, actor, { contentId: ENTANGLE_ID, soul, requireCombat: true });
  const initial = preflight(BASE_SOUL);
  if (initial.reason) return ui.notifications.warn(initial.reason);
  const centers = centersInReach(initial.caster, initial.grid);
  if (!centers.length) return ui.notifications.warn("Не удалось определить доступные клетки Касания.");
  const preferred = Array.from(game.user.targets ?? [])[0];
  const preferredCenter = preferred ? offsets(preferred)[0] : offsets(initial.caster)[0];
  const duration = HK.effectiveStat(actor, "insight");
  if (!Number.isSafeInteger(duration) || duration < 1 || HK.effectiveStatHalf(actor, "insight"))
    return ui.notifications.warn("Для автоматической длительности нужна целая положительная Проницательность.");

  pendingCasts.add(actor.uuid);
  let lock = null;
  let paid = false;
  try {
    const canEnhance = initial.debit.before.soul > BASE_SOUL;
    let choice = null;
    await Dialog.prompt({
      title: item.name,
      content: '<p>Выберите центр области 3×3 в пределах Касания. Клетка выбранного Target предлагается как центр, если она в пределах Касания. Базовая стоимость — 2 Души.</p>' +
        '<label>Центральная клетка<select id="hkEntangleCenter">' +
        centers.map((cell, index) => `<option value="${index}"${preferredCenter && sameCell(preferredCenter, cell) ? " selected" : ""}>${cellName(cell)}</option>`).join("") +
        '</select></label><label>Проверка заклинателя<select id="hkEntangleCastStat">' +
        '<option value="insight">Проницательность</option><option value="pow">Мощь</option></select></label>' +
        `<label><input type="checkbox" id="hkEntangleExtra"${canEnhance ? "" : " disabled"}> Потратить ещё 1 Душу, чтобы для освобождения требовалось 3 успеха</label>`,
      label: "Посмотреть область",
      rejectClose: false,
      callback: html => {
        choice = {
          center: centers[Number(html.find("#hkEntangleCenter").val())],
          stat: html.find("#hkEntangleCastStat").val(),
          enhanced: html.find("#hkEntangleExtra").is(":checked")
        };
      }
    });
    if (!choice?.center || !["pow", "insight"].includes(choice.stat) || (choice.enhanced && !canEnhance)) return null;
    const cost = BASE_SOUL + Number(choice.enhanced);
    const plan = preflight(cost);
    const targetsFor = current => current.reason || current.sceneId !== initial.sceneId ||
      current.caster.document.uuid !== initial.caster.document.uuid || current.turn.scope !== initial.turn.scope ||
      !centersInReach(current.caster, current.grid).some(cell => sameCell(cell, choice.center))
      ? null : occupants(current.caster, current.tokens, choice.center);
    const targets = targetsFor(plan);
    if (!targets) return ui.notifications.warn(plan.reason ?? "Область изменилась или требует ручного решения Мастера.");
    const accepted = await Dialog.confirm({
      title: "Сотворить Запутывание",
      content: `<p>Центр: ${cellName(choice.center)}. Расход: ${cost} Души. Длительность: ${duration} раунд(ов).</p>` +
        (targets.length ? "<p>В области:</p><ul>" + targets.map(row => `<li>${escape(row.name)}</li>`).join("") + "</ul>" :
          "<p>В области сейчас нет жуков.</p>") +
        "<p>Подтвердите Касание и состав области. Укрытие, препятствия и плату за проход через лозы разрешает Мастер.</p>",
      defaultYes: false
    });
    if (!accepted || !isActiveGM() || game.user.id !== userId) return null;
    lock = locks.acquireResourceWrite(actor);
    if (!lock) return ui.notifications.warn("Запасы заклинателя заняты другой операцией.");
    const fresh = preflight(cost);
    if (JSON.stringify(targetsFor(fresh)) !== JSON.stringify(targets) ||
        JSON.stringify(fresh.debit?.before) !== JSON.stringify(plan.debit.before) ||
        HK.effectiveStat(actor, "insight") !== duration || HK.effectiveStatHalf(actor, "insight")) {
      return ui.notifications.warn(fresh.reason ?? "Область, ход или запасы изменились. Подтвердите сотворение заново.");
    }
    const window = {
      combatId: fresh.combat.id, casterCombatantId: fresh.combat.combatant.id,
      expiresRound: fresh.combat.round + duration
    };
    const started = beginAction({
      kind: "entangle", actor, item,
      target: { mode: "area", sceneId: fresh.sceneId, recipients: targets.map(({ actorUuid, tokenUuid }) => ({ actorUuid, tokenUuid })) },
      context: { contentId: ENTANGLE_ID, window, center: choice.center }
    });
    if (!started.ok) return null;
    const { action } = started;
    const escapeSuccesses = choice.enhanced ? 3 : 2;
    const pool = poolFor(HK, actor, choice.stat);
    configureAction(action, { costs: { soul: cost }, parameters: { stat: choice.stat, duration, escapeSuccesses } });
    if (!(await commitMysteryCost(action, actor, fresh)).ok)
      return ui.notifications.warn("Списание Души или запись сотворения не подтверждены. Проверьте запасы.");
    paid = true;
    const successes = targets.length ? await rollCharacteristic(HK, actor, choice.stat, item.name, pool) : 0;
    resolveAction(action, { successes });
    publishAction(action, { awaitingResolution: targets.length > 0 });
    return await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      flags: { [NS]: { action: actionMessageFlag(action) } },
      content: renderActionChatCard({
        action, title: item.name,
        bodyHtml: `<p>Область 3×3, центр: ${cellName(choice.center)}. Успехи сотворения: ${successes}. Порог освобождения: ${escapeSuccesses}.</p>
        <p>Лозы действуют до хода заклинателя в раунде ${window.expiresRound}. Сопротивление — Мощь или Грация.</p>`,
        notes: ["Союзники заклинателя проходят через лозы свободно. Остальные тратят 1 Выносливость за клетку по учёту Мастера."],
        buttons: targets.length ? [{ action: "entangle-apply", label: "Мастер: разрешить сопротивление", visibility: "gm" }] : []
      })
    });
  } catch (error) {
    console.error("HKRPG | could not complete Entangle", error);
    ui.notifications.warn(paid ? "Душа списана. Проверьте чат перед повтором." : "Сотворение Запутывания не подтверждено.");
    return null;
  } finally {
    if (lock) locks.releaseResourceWrite(lock);
    pendingCasts.delete(actor.uuid);
  }
}

function liveEntangle(messageId, source, sourceArea) {
  const live = game.messages?.get?.(messageId);
  const action = actionFromMessage(live);
  if (action?.id !== source.id || action.status !== "awaiting-resolution" ||
      action.result?.successes !== source.result.successes ||
      action.parameters?.escapeSuccesses !== source.parameters.escapeSuccesses ||
      JSON.stringify(action.context?.window) !== JSON.stringify(source.context.window) ||
      JSON.stringify(areaTargetsFromMessage(live, "entangle")) !== JSON.stringify(sourceArea) ||
      !entanglementIsCurrent(action.context?.window) || canvas?.scene?.id !== sourceArea.sceneId) return null;
  return live;
}

function stillMatches(area, token) {
  return canvas.tokens?.placeables?.includes(token) && areaTargetMatches(area, token, canvas.scene?.id);
}

async function saveResistance(HK, target, token, message, action, locks, userId, sourceArea) {
  const readLive = () => isActiveGM() && game.user.id === userId && liveEntangle(message.id, action, sourceArea);
  const key = "entangleResistance." + token.id;
  const existing = message.getFlag(NS, key);
  if (existing?.actionId === action.id && existing.targetUuid === target.uuid && Number.isSafeInteger(existing.successes)) return existing;
  if (existing) return null;
  const stat = await chooseStat("Сопротивление: " + target.name,
    "Укажите характеристику, которую выбрал защищающийся жук.", [["pow", "Мощь"], ["grace", "Грация"]]);
  if (!stat || !readLive() || !stillMatches(sourceArea, token)) return null;
  const lock = locks.acquireResourceWrite(target);
  if (!lock) return null;
  try {
    const pool = poolFor(HK, target, stat);
    const successes = await rollCharacteristic(HK, target, stat, "Сопротивление Запутыванию", pool);
    const live = readLive();
    if (!live || !Number.isSafeInteger(successes) || successes < 0 || !stillMatches(sourceArea, token)) return null;
    await live.setFlag(NS, key, { actionId: action.id, targetUuid: target.uuid, stat, successes });
    const saved = live.getFlag(NS, key);
    if (saved?.actionId !== action.id || saved.targetUuid !== target.uuid || saved.successes !== successes) {
      ui.notifications.warn(target.name + ": итог сопротивления в карточке не подтверждён. Сверьте броски в чате.");
      return null;
    }
    return saved;
  } finally {
    locks.releaseResourceWrite(lock);
  }
}

export async function resolveEntangle(HK, message, locks) {
  if (!isActiveGM() || !message?.id || !validDamageMessageId(message.id) || pendingResolutions.has(message.id)) return;
  const action = actionFromMessage(message);
  const area = areaTargetsFromMessage(message, "entangle");
  const author = message.author ?? game.users?.get?.(message.user?.id ?? message.user);
  if (!author?.isGM || !area || action?.context?.contentId !== ENTANGLE_ID || action.costs?.committed !== true ||
      !Number.isSafeInteger(action.result?.successes) || action.result.successes < 0 ||
      ![2, 3].includes(action.parameters?.escapeSuccesses) ||
      !liveEntangle(message.id, action, area)) {
    return ui.notifications.warn("Откройте активную карточку Запутывания на исходной сцене до конца действия лоз.");
  }
  const userId = game.user.id;
  pendingResolutions.add(message.id);
  try {
    for (const recipient of area.recipients) {
      let live = liveEntangle(message.id, action, area);
      if (!live || !isActiveGM() || game.user.id !== userId) break;
      const token = (canvas.tokens?.placeables ?? []).find(candidate =>
        candidate.document?.uuid === recipient.tokenUuid && areaTargetMatches(area, candidate, canvas.scene.id));
      const actor = token?.actor;
      if (!actor || !token?.id || !validDamageMessageId(token.id)) {
        ui.notifications.warn("Один из исходных токенов Запутывания недоступен.");
        continue;
      }
      try {
        const stamp = actor.getFlag(NS, "appliedEntangle")?.[message.id];
        if (stamp?.actionId === action.id) {
          await showEntangleReceipt(live, actor, stamp);
          continue;
        }
        const resistance = await saveResistance(HK, actor, token, live, action, locks, userId, area);
        if (!resistance) continue;
        live = liveEntangle(message.id, action, area);
        if (!live || !isActiveGM() || game.user.id !== userId) break;
        if (!stillMatches(area, token)) continue;
        const caught = resistance.successes < action.result.successes;
        const lock = locks.acquireResourceWrite(actor);
        if (!lock) continue;
        try {
          if (actor.getFlag(NS, "appliedEntangle")?.[message.id]) continue;
          if (caught && activeEntanglement(actor)) {
            ui.notifications.warn(actor.name + ": наложение нескольких эффектов лоз разрешает Мастер.");
            continue;
          }
          const result = { actionId: action.id, caught, successes: resistance.successes };
          const update = { ["flags.hk-rpg.appliedEntangle." + message.id]: result };
          if (caught) {
            update["flags.hk-rpg.entangledByBloom"] = {
              ...action.context.window, targetUuid: actor.uuid, tokenUuid: token.document.uuid,
              messageId: message.id, escapeSuccesses: action.parameters.escapeSuccesses
            };
          }
          const returned = await actor.update(update);
          const saved = returned?.uuid === actor.uuid ? returned : actor;
          const confirmed = saved.getFlag(NS, "appliedEntangle")?.[message.id];
          if (confirmed?.actionId !== action.id || confirmed.caught !== caught ||
              (caught && saved.getFlag(NS, "entangledByBloom")?.messageId !== message.id)) {
            ui.notifications.warn(actor.name + ": отметка Запутывания не подтверждена. Проверьте состояние жука.");
            continue;
          }
          await showEntangleReceipt(live, actor, result);
        } finally {
          locks.releaseResourceWrite(lock);
        }
      } catch (error) {
        console.error("HKRPG | target Entangle resolution needs review", error);
        ui.notifications.warn(actor.name + ": проверьте бросок и состояние перед повтором.");
      }
    }
  } finally {
    pendingResolutions.delete(message.id);
  }
}

async function showEntangleReceipt(message, actor, result) {
  const receipt = await recordActionResolution(message, {
    targetUuid: actor.uuid, outcome: "entangle-applied",
    details: { targetName: actor.name, successes: result.successes, caught: result.caught }
  });
  if (!receipt.ok) ui.notifications.warn(actor.name + ": исход записан, но карточка требует проверки.");
}

export async function escapeEntangle(HK, actor, locks) {
  const effect = activeEntanglement(actor);
  if (!isActiveGM() || !effect || pendingEscapes.has(actor.uuid)) return;
  const userId = game.user.id;
  const snapshot = JSON.stringify(effect);
  const sourceIsCurrent = () => isActiveGM() && game.user.id === userId &&
    JSON.stringify(activeEntanglement(actor)) === snapshot;
  pendingEscapes.add(actor.uuid);
  let lock = null;
  try {
    const stat = await chooseStat("Освобождение из лоз: " + actor.name,
      `Требуются ${effect.escapeSuccesses} успех(ов). Выберите характеристику для этого способа освобождения.`,
      Object.entries(HK.statLabels));
    if (!stat || !sourceIsCurrent()) return;
    lock = locks.acquireResourceWrite(actor);
    if (!lock) return ui.notifications.warn("Состояние жука занято другой операцией.");
    const successes = await rollCharacteristic(HK, actor, stat, "Освобождение из лоз", poolFor(HK, actor, stat));
    if (!sourceIsCurrent() || !Number.isSafeInteger(successes) || successes < 0) return;
    if (successes < effect.escapeSuccesses) return ui.notifications.info("Жук остаётся запутанным в лозах.");
    const returned = await actor.update({ "flags.hk-rpg.entangledByBloom": null });
    const saved = returned?.uuid === actor.uuid ? returned : actor;
    if (saved.getFlag(NS, "entangledByBloom")) return ui.notifications.warn("Освобождение не подтверждено. Проверьте состояние жука.");
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: `<p><b>${escape(actor.name)}</b> освобождается из лоз. Успехов: ${successes}.</p>`
    });
  } catch (error) {
    console.error("HKRPG | Entangle escape needs review", error);
    ui.notifications.warn("Проверьте состояние жука и запись броска в чате.");
  } finally {
    if (lock) locks.releaseResourceWrite(lock);
    pendingEscapes.delete(actor.uuid);
  }
}
