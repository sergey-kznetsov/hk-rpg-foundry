/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
import { actionMessageFlag, beginAction, commitActionCost, configureAction, publishAction, resolveAction } from "./action-engine.js";
import { chooseGloryStamina } from "../ui/glory-stamina-dialog.js";
import { proficiencySkills } from "../mechanics/proficiencies.js";
import {artWaitingPenalty} from "../mechanics/art-augment-state.js";

const pendingChecks = new Set();

async function chooseCombatSkillMode() {
  let mode = null;
  await Dialog.prompt({
    title: "Проверка навыка в бою",
    content: '<label>Вид проверки<select id="hkCombatSkillMode">' +
      '<option value="active">Действие навыка — 1 Выносливость</option>' +
      '<option value="passive">Пассивная или интуитивная проверка — без расхода</option>' +
      '</select></label><p>Бесплатный вариант выбирайте, если Мастер разрешил такую проверку.</p>',
    label: "Бросить",
    rejectClose: false,
    callback: html => { mode = html.find("#hkCombatSkillMode").val(); }
  });
  return ["active", "passive"].includes(mode) ? mode : null;
}

export async function rollCheckAction(HK, actor, { statKey, skillKey = null, proficiencyKey = null, currentCombat = () => null } = {}) {
  if (!actor?.uuid || actor.isOwner !== true) return ui.notifications.warn("У вас нет права бросать за этого жука.");
  if (!Object.hasOwn(HK.statLabels, statKey) || (skillKey !== null && !Object.hasOwn(HK.skillLabels, skillKey)) ||
      (proficiencyKey !== null && (skillKey !== null || !proficiencySkills(actor).some(skill => skill.key === proficiencyKey)))) {
    return ui.notifications.warn("Выберите характеристику и доступный навык.");
  }
  if (pendingChecks.has(actor.uuid)) return null;
  pendingChecks.add(actor.uuid);
  let costPaid = false;
  try {
    const usesSkill = skillKey !== null || proficiencyKey !== null;
    const combatId = usesSkill ? currentCombat()?.id ?? null : null;
    const mode = combatId ? await chooseCombatSkillMode() : "ordinary";
    if (!mode) return null;
    if (usesSkill && (currentCombat()?.id ?? null) !== combatId) {
      return ui.notifications.warn("Сражение изменилось. Откройте проверку заново.");
    }

    const started = beginAction({ kind: "check", actor, context: { combatId } });
    if (!started.ok) return ui.notifications.warn("Проверка недоступна.");
    const { action } = started;
    const stamina = mode === "active" ? 1 : 0;
    const costs = { stam: stamina };
    const glory = await chooseGloryStamina(actor, stamina);
    if (glory === null || (usesSkill && (currentCombat()?.id ?? null) !== combatId)) return null;
    const statDice = HK.checkStatDice(actor, statKey);
    const proficiency = proficiencyKey === null ? null : proficiencySkills(actor).find(skill => skill.key === proficiencyKey);
    if (proficiencyKey !== null && !proficiency) return ui.notifications.warn("Умение изменилось. Откройте проверку заново.");
    const skillDice = proficiency?.rank ?? (skillKey ? HK.effectiveSkill(actor, skillKey) : 0);
    const modifier = HK.conditionalTraitModifiers(actor).statDice+artWaitingPenalty(actor);
    const dice = Math.max(0, Math.floor(statDice + skillDice + modifier));
    const reroll = Boolean(HK.effectiveStatHalf(actor, statKey));
    const configured = configureAction(action, {
      costs: { stam: stamina - glory, ...(glory ? { gloryStam: glory } : {}) },
      parameters: { statKey, skillKey, ...(proficiency ? { proficiencyKey } : {}), mode, statDice, skillDice, modifier, reroll }
    });
    if (!configured.ok) return ui.notifications.warn("Проверку не удалось подготовить.");
    const committed = await commitActionCost(action, {
      perform: () => stamina > 0 ? HK.spendResources(actor, costs, { gloryStamina: glory }) : true,
      confirm: spent => spent === true
    });
    if (!committed.ok) return ui.notifications.warn("Проверьте запасы жука. Стоимость действия навыка не подтверждена.");
    costPaid = stamina > 0;

    const name = HK.statLabels[statKey];
    const skillName = proficiency?.name ?? (skillKey ? HK.skillLabels[skillKey] : null);
    const label = skillName ? name + " + " + skillName : name;
    const title = mode === "active" ? "Действие навыка · 1 Выносливость" + (glory ? " Славы" : "") :
      mode === "passive" ? "Пассивная проверка навыка" : "Проверка";
    const speaker = ChatMessage.getSpeaker({ actor });
    const { roll, succ, message } = await HK.rollPool({ dice, speaker, flavor: `${title}: ${label} (${dice}d6)` });
    const successes = reroll ? await HK.rerollOneFailureFromHalf({ roll, speaker, label: name }) : succ;
    resolveAction(action, { dice, initialSuccesses: succ, successes });
    publishAction(action, { messageId: message?.id ?? null });
    if (message?.setFlag) {
      try { await message.setFlag("hk-rpg", "action", actionMessageFlag(action)); }
      catch (error) { console.warn("HKRPG | could not attach the resolved check to its roll", error); }
    }
    return { roll, successes, action };
  } catch (error) {
    console.error("HKRPG | could not complete the check", error);
    ui.notifications.warn(costPaid
      ? "Выносливость за действие уже списана. Проверьте результат броска в чате перед повтором."
      : "Проверьте чат. Результат проверки мог не сохраниться.");
    return null;
  } finally {
    pendingChecks.delete(actor.uuid);
  }
}
