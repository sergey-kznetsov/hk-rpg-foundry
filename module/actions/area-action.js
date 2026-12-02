/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
import { actionFromMessage, actionMessageFlag, beginAction, commitActionCost, configureAction, publishAction, resolveAction } from "./action-engine.js";
import { renderActionChatCard } from "./action-chat-card.js";

// RUS v1.8 pp. 109, 116 and 119. Activation, area geometry, cover
// and the rubble are confirmed by the GM at the table.
const TRAP_ID = "consumable-0037";
const TRAP_KEY = "consumable:The Unofficial Hollow Knight RPG RUS v1.8:Падение Бомбардира";
const ATTACK_SUCCESSES = 2;
const FIXED_DAMAGE = 4;
const pending = new Set();
const escape = text => String(text ?? "").replace(/[&<>"']/g, character => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[character]);

export function isBombardierFall(item) {
  const contentId = item?.getFlag?.("hk-rpg", "contentId");
  return item?.type === "consumable" && item.system?.kind === "trap" && (
    contentId === TRAP_ID || (!contentId && item.getFlag?.("hk-rpg", "sourceKey") === TRAP_KEY)
  ) && item.system?.trapRules?.fixedSuccesses === ATTACK_SUCCESSES && item.system.trapRules.damage === FIXED_DAMAGE;
}

function activeGM() {
  return game.user?.isGM === true && game.users?.activeGM?.id === game.user.id ? game.user.id : null;
}

function selectedAreaTargets(scene) {
  const tokens = Array.from(game.user?.targets ?? []);
  const placeables = canvas?.tokens?.placeables ?? [];
  if (!tokens.length || tokens.some(token => !placeables.includes(token) || token.document?.parent?.id !== scene ||
      !token.document.uuid || !token.actor?.uuid)) return null;
  const identities = tokens.map(token => ({
    tokenUuid: token.document.uuid, actorUuid: token.actor.uuid
  })).sort((a, b) => a.tokenUuid.localeCompare(b.tokenUuid));
  if (new Set(identities.map(row => row.actorUuid)).size !== identities.length) return null;
  return { tokens, identities };
}

export function areaTargetsFromMessage(message, kind = "area-attack") {
  const action = actionFromMessage(message);
  const area = action?.target;
  if (action?.kind !== kind || area?.mode !== "area" || !area.sceneId ||
      !Array.isArray(area.recipients) || !area.recipients.length ||
      area.recipients.some(row => typeof row?.tokenUuid !== "string" || typeof row.actorUuid !== "string") ||
      new Set(area.recipients.map(row => row.actorUuid)).size !== area.recipients.length) return null;
  return area;
}

export function areaTargetMatches(area, token, sceneId) {
  return Boolean(area && area.sceneId === sceneId &&
    area.recipients.some(row => row.tokenUuid === token?.document?.uuid && row.actorUuid === token?.actor?.uuid));
}

export async function activateBombardierFall(item) {
  const userId = activeGM();
  if (!userId || !item?.uuid || !isBombardierFall(item) || !item.isOwner) {
    return ui.notifications.warn("Карточку сработавшей ловушки открывает активный Мастер из исходного предмета.");
  }
  const sceneId = canvas?.scene?.id;
  const selected = sceneId ? selectedAreaTargets(sceneId) : null;
  if (!selected) return ui.notifications.warn("Назначьте Target каждому поражённому токену. Для одной записи жука выберите один токен.");
  if (pending.has(item.uuid)) return null;
  pending.add(item.uuid);
  try {
    const accepted = await Dialog.confirm({
      title: "Падение Бомбардира",
      content: '<p>Подтвердите, что ловушка сработала и эти жуки находятся в клетках обрушения.</p><ul>' +
        selected.tokens.map(token => `<li>${escape(token.name)}</li>`).join("") + '</ul>' +
        '<p>Карточка использует 2 успеха и 4 впитываемого урона. Цели, для которых нужно отдельно учесть укрытие, разрешите вручную.</p>' +
        '<p>Установку, расход ловушки, падение и освобождение из-под обломков учитывает Мастер.</p>',
      defaultYes: false
    });
    if (!accepted) return null;
    const fresh = selectedAreaTargets(sceneId);
    if (activeGM() !== userId || canvas?.scene?.id !== sceneId ||
        JSON.stringify(fresh?.identities) !== JSON.stringify(selected.identities) ||
        !item.isOwner || !isBombardierFall(item)) {
      return ui.notifications.warn("Цели, сцена или источник изменились. Откройте карточку заново.");
    }

    const actor = item.actor ?? null;
    const started = beginAction({
      kind: "area-attack",
      actor,
      item,
      target: { mode: "area", sceneId, recipients: selected.identities },
      context: { contentId: TRAP_ID }
    });
    if (!started.ok) return ui.notifications.warn("Обрушение не удалось подготовить.");
    const { action } = started;
    configureAction(action, { parameters: { fixedSuccesses: ATTACK_SUCCESSES, fixedDamage: FIXED_DAMAGE } });
    const committed = await commitActionCost(action, {
      lockKey: "area:" + item.uuid,
      perform: () => true,
      confirm: result => result === true
    });
    if (!committed.ok) return null;
    resolveAction(action, { successes: ATTACK_SUCCESSES, damage: FIXED_DAMAGE });
    publishAction(action, { awaitingResolution: true });

    return await ChatMessage.create({
      speaker: actor ? ChatMessage.getSpeaker({ actor }) : { alias: item.name, scene: sceneId },
      flags: { "hk-rpg": { action: actionMessageFlag(action), attackDamage: {
        area: true, successes: ATTACK_SUCCESSES, amount: FIXED_DAMAGE, fixedDamage: true,
        damageType: "physical", parryable: false, sourceName: item.name
      } } },
      content: renderActionChatCard({
        action, title: item.name,
        bodyHtml: '<p>Обрушение: 2 фиксированных успеха и 4 впитываемого урона при попадании.</p>',
        notes: ["Каждый жук защищается отдельно. При уклонении Мастер подтверждает перемещение и Дисбаланс."],
        buttons: [
          { action: "attack-react", label: "Ответить на обрушение", contextmenu: true },
          { action: "area-apply", label: "Мастер: разрешить оставшиеся цели", visibility: "gm", dataset: { mode: "area" } }
        ]
      })
    });
  } catch (error) {
    console.error("HKRPG | could not post the area attack", error);
    ui.notifications.warn("Проверьте чат. Карточка обрушения могла не сохраниться.");
    return null;
  } finally {
    pending.delete(item.uuid);
  }
}
