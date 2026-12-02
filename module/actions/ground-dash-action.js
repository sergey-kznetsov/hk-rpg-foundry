/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
import { actionMessageFlag, beginAction, configureAction, commitActionCost, publishAction, resolveAction } from "./action-engine.js";
import { renderActionChatCard } from "./action-chat-card.js";
import { isActiveGM } from "./mystery-cast.js";
import { criticalDamageState } from "../mechanics/damage-pools.js";
import { selectEquippedArmor } from "../mechanics/effects.js";
import { activeEntanglement } from "../mechanics/entanglement.js";
import { sceneTurnForActor } from "../mechanics/scene-turn.js";
import { confirmedAttackDebitWrite, planResourceDebit, updateResourceFields } from "../mechanics/resource-plans.js";
import { chooseGloryStamina } from "../ui/glory-stamina-dialog.js";

const NS = "hk-rpg";
const FLAG = "pendingGroundDash";
const PATH = "flags.hk-rpg." + FLAG;
const pending = new Set();
export const directions = [
  ["Вверх", 0, -1], ["Вверх вправо", 1, -1], ["Вправо", 1, 0], ["Вниз вправо", 1, 1],
  ["Вниз", 0, 1], ["Вниз влево", -1, 1], ["Влево", -1, 0], ["Вверх влево", -1, -1]
];
export function position(document) {
  const { x, y, elevation } = document.toObject();
  return { x, y, elevation };
}
export const samePosition = (a, b) => a && b && a.x === b.x && a.y === b.y && a.elevation === b.elevation;
const room = (id, actor) => (canvas.tokens?.placeables ?? []).find(row =>
  row.document?.uuid === id && row.actor?.uuid === actor.uuid);

function dashRules(actor, token) {
  const statuses = actor.system?.combat?.statuses ?? {};
  const critical = criticalDamageState(actor);
  if (!critical.allowed || critical.active || statuses.grappled || statuses.immobilized ||
      activeEntanglement(actor, token.document.uuid) || !(actor.system?.pools?.heart?.value > 0) ||
      actor.system?.derived?.character?.encumbrance === "blocked") return null;
  const items = Array.from(actor.items ?? []);
  if (items.some(item => item.type === "path" &&
      ((item.name === "Плащ" && item.system?.rank >= 1) || (item.name === "Игла" && item.system?.rank >= 2)))) return null;
  const armor = selectEquippedArmor(items);
  if (armor && !["light", "medium", "heavy"].includes(armor.system?.kind)) return null;
  const surcharge = actor.system?.derived?.staminaSurcharge ?? 0;
  if (!Number.isSafeInteger(surcharge) || surcharge < 0) return null;
  return { cells: armor && armor.system.kind !== "light" ? 1 : 2, cost: 1 + surcharge };
}

export function openRoute(token, origin, { dx, dy, cells }) {
  const grid = canvas.grid;
  const sceneRect = canvas.dimensions?.sceneRect;
  const { document } = token;
  if (!grid?.isSquare || !(grid.size > 0) || !sceneRect ||
      !Number.isFinite(origin.elevation) || !samePosition(origin, document.getSnappedPosition?.(origin)) ||
      typeof token.checkCollision !== "function" || typeof document.move !== "function") return null;
  const size = document.getSize();
  const occupied = new Set();
  for (const other of canvas.tokens?.placeables ?? []) {
    if (other === token || !other.document) continue;
    const spot = position(other.document);
    if (spot.elevation !== origin.elevation) continue;
    for (const { i, j } of other.document.getOccupiedGridSpaceOffsets(spot)) occupied.add(i + ":" + j);
  }
  const path = [];
  let previousCenter = document.getCenterPoint(origin);
  for (let distance = 1; distance <= cells; distance++) {
    const next = { x: origin.x + dx * grid.size * distance, y: origin.y + dy * grid.size * distance, elevation: origin.elevation };
    if (next.x < sceneRect.x || next.y < sceneRect.y ||
        next.x + size.width > sceneRect.right || next.y + size.height > sceneRect.bottom ||
        !samePosition(next, document.getSnappedPosition(next))) return null;
    const footprint = document.getOccupiedGridSpaceOffsets(next);
    if (!footprint.length || footprint.some(({ i, j }) => occupied.has(i + ":" + j))) return null;
    const center = document.getCenterPoint(next);
    if (token.checkCollision(center, { origin: previousCenter, mode: "any", type: "move" }) !== false) return null;
    previousCenter = center;
    path.push(next);
  }
  return path;
}

function readPaid(actor) {
  return actor.getFlag(NS, FLAG);
}

async function clearPaid(actor, paid) {
  if (readPaid(actor)?.action?.id !== paid.action.id || !isActiveGM()) return false;
  const updated = await actor.update({ [PATH]: null });
  return !readPaid(updated?.uuid === actor.uuid ? updated : actor);
}

async function completeGroundDash(actor, paid, action) {
  if (!isActiveGM() || readPaid(actor)?.action?.id !== action.id || canvas.scene?.id !== paid.sceneId) return false;
  const token = room(paid.tokenUuid, actor);
  if (!token) return false;
  const current = position(token.document);
  if (!samePosition(current, paid.destination)) {
    const liveTurn = sceneTurnForActor(actor, token);
    const liveRules = dashRules(actor, token);
    if (!samePosition(current, paid.origin) || liveTurn?.scope !== paid.scope ||
        liveRules?.cells !== paid.cells || liveRules.cost !== paid.cost) return false;
    const path = openRoute(token, paid.origin, paid);
    if (!path || !samePosition(path.at(-1), paid.destination)) return false;
    await token.document.move(path);
    const freshToken = room(paid.tokenUuid, actor);
    if (!freshToken || !samePosition(position(freshToken.document), paid.destination)) return false;
  }
  if (!await clearPaid(actor, paid)) return false;
  resolveAction(action, { cells: paid.cells, destination: paid.destination });
  publishAction(action);
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor, token: token.document }),
    flags: { [NS]: { action: actionMessageFlag(action) } },
    content: renderActionChatCard({
      action, title: actor.name + " — Рывок",
      bodyHtml: `<p>Перемещение на ${paid.cells} кл. · ${paid.direction}.</p>`,
      notes: ["Мастер учитывает провоцированные атаки и эффекты местности."]
    })
  });
  return true;
}

async function recoverGroundDash(actor, paid, locks) {
  const action = paid.action;
  if (action?.kind !== "ground-dash" || action.actorUuid !== actor.uuid) return;
  let mode = null;
  await Dialog.prompt({
    title: "Незавершённый Рывок",
    content: '<p>Расход уже записан. Можно завершить прежнее перемещение или закрыть его после ручного решения.</p>' +
      '<label>Действие<select id="hkResumeDash"><option value="resume">Завершить Рывок</option>' +
      '<option value="close">Закрыть без изменения запасов</option></select></label>',
    label: "Подтвердить",
    rejectClose: false,
    callback: html => { mode = html.find("#hkResumeDash").val(); }
  });
  if (!mode || !isActiveGM() || readPaid(actor)?.action?.id !== action.id) return;
  const lock = locks.acquireResourceWrite(actor);
  if (!lock) return ui.notifications.warn("Запасы жука заняты другой операцией.");
  try {
    if (mode === "close") {
      if (!await clearPaid(actor, paid)) ui.notifications.warn("Закрытие не подтверждено. Сверьте запись.");
      return;
    }
    const recovered = await commitActionCost(action, {
      perform: () => readPaid(actor),
      confirm: current => current?.action?.id === action.id
    });
    if (!recovered.ok || !await completeGroundDash(actor, paid, action))
      ui.notifications.warn("Рывок уже оплачен. На исходной сцене проверьте маршрут и положение токена, затем завершите его или закройте вручную.");
  } finally {
    locks.releaseResourceWrite(lock);
  }
}

// RUS v1.8 pp. 116–117, 96. This route handles a straight ground dash.
export async function useGroundDash(actor, selectedToken, locks) {
  if (!isActiveGM() || !actor?.isOwner || !actor.uuid || pending.has(actor.uuid)) return;
  pending.add(actor.uuid);
  let lock = null;
  try {
    const previous = readPaid(actor);
    if (previous) return await recoverGroundDash(actor, foundry.utils.deepClone(previous), locks);
    if(actor.getFlag(NS,"pendingSpeedAction"))return ui.notifications.warn("Сначала завершите предыдущий расход Скорости.");
    const turn = sceneTurnForActor(actor, selectedToken);
    if (!turn || !canvas.grid?.isSquare) return ui.notifications.warn("Выберите токен жука на квадратной сетке в его ход.");
    const rules = dashRules(actor, turn.token);
    if (!rules) return ui.notifications.warn("Состояние, броня или особый Путь требуют ручного решения Мастера.");
    const origin = position(turn.token.document);
    const choices = directions.map(([direction, dx, dy]) => ({ direction, dx, dy, cells: rules.cells }))
      .filter(option => openRoute(turn.token, origin, option));
    if (!choices.length) return ui.notifications.warn("Нет свободного прямого маршрута на нужное число клеток.");
    let choice = null;
    await Dialog.prompt({
      title: "Рывок по земле",
      content: `<p>Перемещение на ${rules.cells} кл. за ${rules.cost} Выносливости.
        Подтвердите наземный маршрут. Провоцированные атаки и местность учитывает Мастер.</p>
        <label>Направление<select id="hkDashDirection">${choices.map((row, i) => `<option value="${i}">${row.direction}</option>`).join("")}</select></label>`,
      label: "Подтвердить Рывок",
      rejectClose: false,
      callback: html => { choice = choices[Number(html.find("#hkDashDirection").val())]; }
    });
    if (!choice) return null;
    const glory = await chooseGloryStamina(actor, rules.cost);
    if (glory === null || !isActiveGM()) return null;
    lock = locks.acquireResourceWrite(actor);
    if (!lock) return ui.notifications.warn("Запасы жука заняты другой операцией.");
    const currentRules = dashRules(actor, turn.token);
    if (readPaid(actor) || sceneTurnForActor(actor, turn.token)?.scope !== turn.scope ||
        !samePosition(position(turn.token.document), origin) || currentRules?.cells !== rules.cells ||
        currentRules.cost !== rules.cost) return ui.notifications.warn("Положение, ход или стоимость изменились. Подтвердите Рывок заново.");
    const path = openRoute(turn.token, origin, choice);
    const debit = planResourceDebit(actor, { stam: rules.cost }, { gloryStamina: glory });
    if (!path || !debit.ok) return ui.notifications.warn("Проверьте маршрут и запасы жука перед Рывком.");
    const started = beginAction({ kind: "ground-dash", actor, context: { scope: turn.scope } });
    if (!started.ok) return null;
    const { action } = started;
    configureAction(action, { costs: { stam: rules.cost - glory, ...(glory ? { gloryStam: glory } : {}) } });
    const paid = {
      ...choice, cost: rules.cost, sceneId: turn.sceneId, tokenUuid: turn.token.document.uuid,
      scope: turn.scope, action: actionMessageFlag(action), origin, destination: path.at(-1)
    };
    const updates = { ...debit.updates, [PATH]: paid };
    const committed = await commitActionCost(action, {
      perform: () => updateResourceFields(actor, updates),
      confirm: returned => confirmedAttackDebitWrite(actor, updates, returned)
    });
    if (!committed.ok) return ui.notifications.warn("Списание Рывка не подтверждено. Сверьте запасы и незавершённую операцию.");
    if (!await completeGroundDash(actor, paid, action))
      ui.notifications.warn("Рывок оплачен. Повторно откройте его кнопку, чтобы завершить без нового расхода.");
    return action;
  } catch (error) {
    console.error("HKRPG | ground dash needs review", error);
    ui.notifications.warn("Сверьте положение токена и запасы жука перед повтором.");
    return null;
  } finally {
    if (lock) locks.releaseResourceWrite(lock);
    pending.delete(actor.uuid);
  }
}
