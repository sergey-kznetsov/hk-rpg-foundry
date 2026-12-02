/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
import { staminaAvailability } from "../mechanics/glory-stamina.js";

export async function chooseGloryStamina(actor, cost) {
  if (cost === 0) return 0;
  const { normal, glory, total } = staminaAvailability(actor);
  if (!Number.isSafeInteger(cost) || cost < 0 || total === null || cost > total) {
    ui.notifications.warn("Недостаточно Выносливости для этого действия.");
    return null;
  }
  if (!glory) return 0;
  const minimum = Math.max(0, cost - normal);
  const maximum = Math.min(glory, cost);
  let spent = null;
  await Dialog.prompt({
    title: "Расход Выносливости",
    content: `<p>Стоимость действия: ${cost}. Обычная Выносливость: ${normal}. Выносливость Славы: ${glory}.</p>
      <label>Сколько взять из Выносливости Славы
        <input id="hkGlorySpend" type="number" min="${minimum}" max="${maximum}" step="1" value="${minimum}">
      </label><p>Остаток стоимости будет взят из обычной Выносливости.</p>`,
    label: "Подтвердить расход",
    rejectClose: false,
    callback: html => {
      const entered = html.find("#hkGlorySpend").val();
      const value = Number(entered);
      if (entered !== "" && Number.isSafeInteger(value) && value >= minimum && value <= maximum) spent = value;
      else ui.notifications.warn("Укажите допустимое количество Выносливости Славы.");
    }
  });
  return spent;
}
