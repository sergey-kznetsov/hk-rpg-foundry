/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
import { loadDocumentedSourceItems } from "../mechanics/character-wizard-source-catalog.js";
import { verifiedWeaponPickerCatalog } from "./source-weapon-picker.js";
import { isActiveGM } from "../actions/mystery-cast.js";

const categories = {
  weapon: "Оружие", shield: "Щиты", armor: "Броня", focus: "Фокусы", gear: "Снаряжение",
  consumable: "Расходники", charm: "Амулеты", trait: "Черты", path: "Пути",
  art: "Искусства", spell: "Тайны и способности", condition: "Состояния"
};
const inventories = new Set(["weapon", "shield", "armor", "focus", "gear", "consumable", "charm"]);
const open = new Set();
const esc = value => String(value ?? "").replace(/[&<>"']/g, character => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[character]);
const normalized = text => String(text ?? "").trim().toLocaleLowerCase("ru-RU").replaceAll("ё", "е");

async function chooseCatalogEntry(items) {
  const grouped = Object.entries(categories).filter(([type]) => items.some(item => item.type === type));
  let chosen = null;
  await Dialog.prompt({
    title: "Книжный каталог",
    content: '<label>Раздел<select id="hkCatalogType"><option value="">Все разделы</option>' +
      grouped.map(([value, name]) => `<option value="${value}">${name}</option>`).join("") + '</select></label>' +
      '<label>Поиск по названию<input id="hkCatalogSearch" type="search"></label>' +
      '<label>Найденные карточки<select id="hkCatalogItem" size="9"></select></label>' +
      '<p id="hkCatalogCount" aria-live="polite"></p>',
    label: "Открыть карточку",
    rejectClose: false,
    render: html => {
      const rows = html.find("#hkCatalogItem");
      const filter = () => {
        const type = html.find("#hkCatalogType").val();
        const query = normalized(html.find("#hkCatalogSearch").val());
        const found = items.flatMap((item, index) => (!type || item.type === type) && normalized(item.name).includes(query)
          ? [`<option value="${index}">${esc(item.name)} · ${categories[item.type]}</option>`] : []);
        rows.html(found.join(""));
        if (found.length) rows.prop("selectedIndex", 0);
        html.find("#hkCatalogCount").text(found.length ? "Найдено карточек: " + found.length : "По этому запросу ничего не найдено.");
      };
      html.find("#hkCatalogType").on("change", filter);
      html.find("#hkCatalogSearch").on("input", filter);
      filter();
    },
    callback: html => {
      const value = html.find("#hkCatalogItem").val();
      if (value !== null && value !== undefined && value !== "") chosen = items[Number(value)] ?? null;
    }
  });
  return chosen;
}

function inventoryData(item) {
  const system = { ...structuredClone(item.system), equipped: false };
  if (item.type === "focus") system.attuned = false;
  if (item.type === "consumable" || item.type === "gear") system.quantity = 1;
  return { name: item.name, type: item.type, ...(item.img ? { img: item.img } : {}), system, flags: item.flags };
}

export async function openSourceCatalog(actor) {
  if (!actor?.uuid || actor.isOwner !== true || open.has(actor.uuid)) return;
  open.add(actor.uuid);
  const userId = game.user.id;
  try {
    const items = await loadDocumentedSourceItems({ types: new Set(Object.keys(categories)) });
    items.sort((a, b) => a.name.localeCompare(b.name, "ru"));
    if (!items.length) return ui.notifications.warn("Подтверждённые карточки каталога недоступны.");
    const item = await chooseCatalogEntry(items);
    if (!item) return;
    const canGrant = isActiveGM() && inventories.has(item.type) &&
      (item.type !== "weapon" || verifiedWeaponPickerCatalog([item]).length > 0);
    const state = item.flags?.["hk-rpg"]?.contentState;
    const content = `<p>${esc(categories[item.type])}${Number.isFinite(item.system.price) ? " · " + item.system.price + " Гео" : ""}</p>
      <p>${esc(item.system.description).replaceAll("\n", "<br>")}</p>
      <p class="hk-muted">${esc(item.system.sourceLocator ?? item.system.source)}.</p>` +
      (state === "PARTIAL" ? "<p>Часть правил этой карточки разрешает Мастер.</p>" : "");
    if (!canGrant) {
      await Dialog.prompt({ title: item.name, content, label: "Закрыть", rejectClose: false, callback: () => null });
      return;
    }
    const confirmed = await Dialog.confirm({
      title: item.name,
      content: content + '<p>Выдать одну единицу жуку <b>' + esc(actor.name) +
        '</b>? Стоимость покупки Мастер учитывает отдельно. Экипировка останется снятой.</p>',
      defaultYes: false
    });
    if (!confirmed || !isActiveGM() || game.user.id !== userId || !actor.isOwner) return;
    const [created] = await actor.createEmbeddedDocuments("Item", [inventoryData(item)]);
    if (created?.parent?.uuid !== actor.uuid ||
        created.getFlag("hk-rpg", "contentId") !== item.flags["hk-rpg"].contentId) {
      return ui.notifications.warn("Выдача не подтверждена. Сверьте инвентарь перед повтором.");
    }
    ui.notifications.info("Добавлено в инвентарь: " + item.name);
    return created;
  } catch (error) {
    console.error("HKRPG | could not open or use the source catalog", error);
    ui.notifications.warn("Каталог или выдача недоступны. Сверьте инвентарь.");
  } finally {
    open.delete(actor.uuid);
  }
}
