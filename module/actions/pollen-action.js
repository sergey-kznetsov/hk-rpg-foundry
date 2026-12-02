/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
import { actionFromMessage, actionMessageFlag, beginAction, configureAction, publishAction, recordActionResolution, resolveAction } from "./action-engine.js";
import { renderActionChatCard } from "./action-chat-card.js";
import { areaTargetMatches, areaTargetsFromMessage } from "./area-action.js";
import { commitMysteryCost, isActiveGM, prepareBloomCast } from "./mystery-cast.js";
import { criticalDamageState } from "../mechanics/damage-pools.js";
import { effectivePoolMax } from "../mechanics/effects.js";
import { resourceWriteConfirmed } from "../mechanics/resource-plans.js";
import { validDamageMessageId } from "../mechanics/damage-transaction.js";

// RUS v1.8 pp. 57–58, 67, 116. Prepared, unmodified Healing Pollen.
const NS = "hk-rpg";
export const POLLEN_ID = "spell-0001";
const SOUL = 2;
const HEART = 1;
const pendingCasts = new Set();
const pendingHealing = new Set();
const escape = text => String(text ?? "").replace(/[&<>"']/g, character => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[character]);

function cellBounds(token, grid) {
  const { x, y, width, height } = token.bounds ?? {};
  if (![x, y, width, height].every(Number.isFinite) || width < 1 || height < 1) return null;
  const first = grid.getOffset({ x: x + 0.001, y: y + 0.001 });
  const last = grid.getOffset({ x: x + width - 0.001, y: y + height - 0.001 });
  if (![first?.i, first?.j, last?.i, last?.j].every(Number.isSafeInteger)) return null;
  return { top: first.i, bottom: last.i, left: first.j, right: last.j };
}

function neighborsOf(caster, tokens, grid) {
  const origin = cellBounds(caster, grid);
  if (!origin) return null;
  const targets = [];
  for (const token of tokens) {
    if (!token.actor?.uuid || !token.document?.uuid) continue;
    const cells = cellBounds(token, grid);
    if (!cells) return null;
    const gap = Math.max(cells.top - origin.bottom, origin.top - cells.bottom,
      cells.left - origin.right, origin.left - cells.right, 0);
    if (gap > 1) continue;
    // Mixed elevations in reach and duplicate linked Actors need adjudication.
    if (token.document.elevation !== caster.document.elevation) return null;
    targets.push({ tokenUuid: token.document.uuid, actorUuid: token.actor.uuid, name: token.name });
  }
  if (new Set(targets.map(row => row.actorUuid)).size !== targets.length) return null;
  return targets.sort((a, b) => a.tokenUuid.localeCompare(b.tokenUuid));
}

function preparePollen(item, actor) {
  const preflight = prepareBloomCast(item, actor, { contentId: POLLEN_ID, soul: SOUL });
  if (preflight.reason) return preflight;
  const { sceneId, grid, tokens, caster, turn, debit } = preflight;
  const targets = neighborsOf(caster, tokens, grid);
  if (!targets?.length) return { reason: "Мастер разрешает область вручную, если жетоны на разной высоте или несколько жетонов используют одного жука." };
  return { sceneId, targets, turn, debit, casterUuid: caster.document.uuid };
}

export async function castHealingPollen(item, actor, locks) {
  if (!isActiveGM()) return ui.notifications.warn("Целебную Пыльцу разрешает активный Мастер через лист заклинателя.");
  if (!actor?.uuid || pendingCasts.has(actor.uuid)) return null;
  const userId = game.user.id;
  const initial = preparePollen(item, actor);
  if (initial.reason) return ui.notifications.warn(initial.reason);
  pendingCasts.add(actor.uuid);
  let resourceLock = null;
  let paid = false;
  try {
    const accepted = await Dialog.confirm({
      title: item.name,
      content: "<p>Потратить 2 Души и восстановить по 1 Сердцу этим жукам, включая противников?</p><ul>" +
        initial.targets.map(row => "<li>" + escape(row.name) + "</li>").join("") + "</ul>" +
        "<p>Подтвердите базовое сотворение и состав области. Растения и особые случаи лечения разрешаются отдельно.</p>",
      defaultYes: false
    });
    if (!accepted || !isActiveGM() || game.user.id !== userId) return null;
    resourceLock = locks.acquireResourceWrite(actor);
    if (!resourceLock) return ui.notifications.warn("Запасы заклинателя заняты другой операцией.");
    const latest = preparePollen(item, actor);
    if (latest.reason) return ui.notifications.warn(latest.reason);
    if (JSON.stringify(latest) !== JSON.stringify(initial)) return ui.notifications.warn("Область, ход или Душа изменились. Подтвердите сотворение заново.");

    const started = beginAction({
      kind: "heal", actor, item,
      target: { mode: "area", sceneId: latest.sceneId, recipients: latest.targets.map(({ tokenUuid, actorUuid }) => ({ tokenUuid, actorUuid })) },
      context: { contentId: POLLEN_ID, turnScope: latest.turn.scope }
    });
    if (!started.ok) return ui.notifications.warn("Тайна недоступна.");
    const { action } = started;
    configureAction(action, { costs: { soul: SOUL } });
    const committed = await commitMysteryCost(action, actor, latest);
    if (!committed.ok) return ui.notifications.warn("Душа или отметка хода не подтверждены. Проверьте заклинателя перед повтором.");
    paid = true;
    resolveAction(action, { heart: HEART });
    publishAction(action, { awaitingResolution: true });
    return await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      flags: { [NS]: { action: actionMessageFlag(action) } },
      content: renderActionChatCard({
        action, title: item.name,
        bodyHtml: "<p>Заклинатель и соседние жуки восстанавливают по 1 Сердцу в пределах запаса.</p>",
        notes: ["Особые состояния и восстановление растений разрешает Мастер."],
        buttons: [{ action: "healing-apply", label: "Мастер: применить лечение", visibility: "gm" }]
      })
    });
  } catch (error) {
    console.error("HKRPG | could not complete Healing Pollen", error);
    ui.notifications.warn(paid ? "Душа списана. Проверьте карточку сотворения в чате перед повтором." : "Сотворение не подтверждено.");
    return null;
  } finally {
    if (resourceLock) locks.releaseResourceWrite(resourceLock);
    pendingCasts.delete(actor.uuid);
  }
}

export async function applyHealingPollen(message, locks) {
  if (!isActiveGM() || !message?.id || !validDamageMessageId(message.id) || pendingHealing.has(message.id)) return null;
  const userId = game.user.id;
  const action = actionFromMessage(message);
  const area = areaTargetsFromMessage(message, "heal");
  const author = message.author ?? game.users?.get?.(message.user?.id ?? message.user);
  if (!author?.isGM || action?.context?.contentId !== POLLEN_ID || action.result?.heart !== HEART ||
      action.costs?.committed !== true || action.costs.values?.soul !== SOUL || !area ||
      action.status !== "awaiting-resolution" || canvas?.scene?.id !== area.sceneId) {
    return ui.notifications.warn("Откройте неподтверждённую карточку Целебной Пыльцы на исходной сцене.");
  }
  pendingHealing.add(message.id);
  try {
    for (const row of area.recipients) {
      if (!isActiveGM() || game.user.id !== userId || canvas?.scene?.id !== area.sceneId) break;
      const live = game.messages?.get?.(message.id);
      if (actionFromMessage(live)?.id !== action.id ||
          JSON.stringify(areaTargetsFromMessage(live, "heal")) !== JSON.stringify(area)) break;
      const token = (canvas.tokens?.placeables ?? []).find(candidate =>
        candidate.document?.uuid === row.tokenUuid && areaTargetMatches(area, candidate, canvas.scene.id));
      const target = token?.actor;
      if (!target) {
        ui.notifications.warn("Один из исходных токенов Пыльцы недоступен. Разрешите его лечение вручную.");
        continue;
      }
      if (target.getFlag(NS, "appliedHealing")?.[message.id]) continue;
      const lock = locks.acquireResourceWrite(target);
      if (!lock) continue;
      try {
        const current = target.system?.pools?.heart?.value;
        const max = effectivePoolMax(target, "heart");
        const critical = criticalDamageState(target);
        if (!Number.isSafeInteger(current) || !Number.isSafeInteger(max) ||
            current < 1 || max < 1 || !critical.allowed || critical.active || critical.dead) {
          ui.notifications.warn(target.name + ": Мастер разрешает лечение в этом состоянии вручную.");
          continue;
        }
        const restored = current < max ? HEART : 0;
        const update = { ["flags.hk-rpg.appliedHealing." + message.id]: true };
        if (restored) update["system.pools.heart.value"] = current + restored;
        const returned = await target.update(update);
        const saved = returned?.uuid === target.uuid ? returned : target;
        if (!saved.getFlag(NS, "appliedHealing")?.[message.id] ||
            (restored && !resourceWriteConfirmed(saved, { "system.pools.heart.value": current + restored }))) {
          ui.notifications.warn(target.name + ": лечение не подтверждено. Проверьте текущий запас.");
          continue;
        }
        const receipt = await recordActionResolution(live, {
          targetUuid: target.uuid, outcome: "healing-applied", details: { targetName: target.name, restored }
        });
        if (!receipt.ok) ui.notifications.warn(target.name + ": лечение учтено, статус карточки требует проверки.");
      } catch (error) {
        console.error("HKRPG | healing update needs review", error);
        ui.notifications.warn(target.name + ": проверьте Сердца и отметку о лечении перед повтором.");
      } finally {
        locks.releaseResourceWrite(lock);
      }
    }
  } finally {
    pendingHealing.delete(message.id);
  }
}
