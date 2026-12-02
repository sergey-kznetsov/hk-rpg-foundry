/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
import { isActiveGM } from "./mystery-cast.js";
import { criticalDamageState } from "../mechanics/damage-pools.js";
import { effectivePoolMax } from "../mechanics/effects.js";
import { resourceWriteConfirmed, updateResourceFields } from "../mechanics/resource-plans.js";

const NS = "hk-rpg";
const pending = new Set();
const LABELS = { "death-door": "Врата Смерти", unconscious: "Потеря сознания", awake: "Вернуть сознание" };

function choicesFor(actor) {
  const { heart, stam } = actor.system?.pools ?? {};
  const state = criticalDamageState(actor);
  if (!state.allowed || state.dead) return [];
  if (heart?.value > 0) return state.managed ? ["awake"] : [];
  if (heart?.value !== 0 || !Number.isSafeInteger(stam?.value) || stam.value < 0) return [];
  if (!state.active) return ["death-door", "unconscious"];
  if (state.managed === "death-door" && stam.value > 0) {
    const ongoing = Array.from(game.combats ?? []).some(combat => combat.started &&
      Array.from(combat.combatants ?? []).some(row => row.actor?.uuid === actor.uuid));
    if (!ongoing) return ["unconscious"];
  }
  return [];
}

export const canChooseCriticalState = actor => choicesFor(actor).length > 0;

// RUS v1.8 p. 120. The GM confirms entry. Damage after entry uses the ordinary Stamina pool.
export async function chooseCriticalState(actor, locks) {
  if (!isActiveGM() || !actor?.isOwner || pending.has(actor.uuid)) return;
  const choices = choicesFor(actor);
  if (!choices.length) return ui.notifications.warn("Проверьте Сердца и уже действующее состояние жука.");
  const userId = game.user.id;
  pending.add(actor.uuid);
  let lock = null;
  try {
    let mode = null;
    await Dialog.prompt({
      title: "Состояние жука",
      content: '<label>Подтвердите исход<select id="hkCriticalMode">' +
        choices.map(value => '<option value="' + value + '">' + LABELS[value] + '</option>').join("") +
        '</select></label><p>У Врат Смерти Выносливость восстанавливается лишь при первом входе после Отдыха. При потере сознания она восстанавливается полностью.</p>',
      label: "Подтвердить состояние",
      rejectClose: false,
      callback: html => { mode = html.find("#hkCriticalMode").val(); }
    });
    if (!mode || !isActiveGM() || game.user.id !== userId) return;
    lock = locks.acquireResourceWrite(actor);
    if (!lock) return ui.notifications.warn("Запасы жука заняты другой операцией.");
    if (!choicesFor(actor).includes(mode)) return ui.notifications.warn("Запасы или состояние уже изменились.");
    const updates = { "flags.hk-rpg.criticalState": mode === "awake" ? null : { mode } };
    const firstDoor = mode === "death-door" && !actor.getFlag(NS, "deathDoorSinceRest");
    const maximum = effectivePoolMax(actor, "stam");
    if (mode === "unconscious" || firstDoor) {
      if (!Number.isSafeInteger(maximum) || maximum < 1)
        return ui.notifications.warn("Некорректный максимум Выносливости. Разрешите состояние вручную.");
      updates["system.pools.stam.value"] = maximum;
    } else if (mode === "death-door" && actor.system.pools.stam.value === 0) {
      updates["flags.hk-rpg.criticalState"] = { mode: "dead" };
    }
    if (firstDoor) updates["flags.hk-rpg.deathDoorSinceRest"] = true;
    const updated = await updateResourceFields(actor, updates);
    const saved = updated?.uuid === actor.uuid ? updated : actor;
    if (!resourceWriteConfirmed(saved, updates))
      return ui.notifications.warn("Состояние не подтверждено. Сверьте лист жука перед повтором.");
    ui.notifications.info(criticalDamageState(saved).dead ? "Жук погиб." : "Подтверждено: " + LABELS[mode] + ".");
    return saved;
  } catch (error) {
    console.error("HKRPG | could not write critical state", error);
    ui.notifications.warn("Сверьте состояние и запас Выносливости перед повтором.");
  } finally {
    if (lock) locks.releaseResourceWrite(lock);
    pending.delete(actor.uuid);
  }
}
