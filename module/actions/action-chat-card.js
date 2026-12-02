/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
import { actionFromMessage, areaOutcomeForAction } from "./action-engine.js";

const bound = new WeakSet();
const esc = value => String(value ?? "").replace(/[&<>"']/g, character => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[character]);

const statusLabels = {
  "prepared": "подготовка",
  "configured": "настроено",
  "cost-committed": "стоимость подтверждена",
  "resolved": "бросок разрешён",
  "awaiting-resolution": "ожидает реакции и последствий",
  "completed": "завершено",
  "applied": "последствие применено",
  "failed": "остановлено без подтверждения"
};
const poolLabels = { speed: "Скорость", stam: "Выносливость", gloryStam: "Выносливость Славы", soul: "Душа", heart: "Сердца", satiety: "Сытость" };

function statusLabel(action) {
  const outcome = areaOutcomeForAction(action?.kind);
  if (outcome && action.target?.mode === "area") {
    const count = action.resolutions?.filter(row => row?.outcome === outcome).length ?? 0;
    return `разрешено целей: ${count} из ${action.target?.recipients?.length ?? 0}`;
  }
  if (action?.kind === "defense" && action.status === "awaiting-resolution") return "ожидает решения Мастера";
  if (action?.kind === "defense" && action.status === "applied") return "защита учтена";
  if (action?.kind === "grapple" && action.status === "applied") return "захват разрешён";
  return statusLabels[action?.status] ?? action?.status;
}

function costLabel(action) {
  return action?.costs?.deferred ? (action.costs.committed ? "Подтверждённая стоимость" : "Стоимость при подтверждении") : "Стоимость";
}

function dataset(attributes = {}) {
  return Object.entries(attributes).map(([key, value]) => ` data-${esc(key)}="${esc(value)}"`).join("");
}

function renderButton(action, button) {
  return `<button type="button" class="hk-action-button${button.className ? " "+esc(button.className) : ""}"`+
    ` data-hk-action="${esc(button.action)}" data-hk-action-id="${esc(action.id)}"`+
    ` data-hk-visibility="${esc(button.visibility ?? "all")}"`+
    (button.contextmenu ? " data-hk-contextmenu=\"true\"" : "")+
    dataset(button.dataset)+`>${esc(button.label)}</button>`;
}

export function renderActionChatCard({ action, title, bodyHtml = "", notes = [], buttons = [] } = {}) {
  const costs = Object.entries(action?.costs?.values ?? {}).filter(([, amount]) => amount > 0)
    .map(([pool, amount]) => `${poolLabels[pool] ?? pool}: ${amount}`);
  const target = action?.target?.mode === "post-roll"
    ? "объявляется после броска"
    : action?.target?.mode === "area" ? "жуки в подтверждённой области"
      : action?.target?.selectedUuid ? "назначена" : "не требуется";
  return `<div class="hk-chat-card hk-action-card" data-hk-action-kind="${esc(action?.kind)}" data-hk-action-id="${esc(action?.id)}">
    <header class="hk-action-card__header">
      <h3>${esc(title)}</h3>
      <span class="hk-action-card__status">${esc(statusLabel(action))}</span>
    </header>
    <div class="hk-action-card__meta">
      <span><b class="hk-action-card__cost-label">${esc(costLabel(action))}:</b> ${esc(costs.join(", ") || "без расхода")}</span>
      ${action?.kind === "defense" ? "" : `<span><b>Цель:</b> ${esc(target)}</span>`}
    </div>
    <div class="hk-action-card__body">${bodyHtml}</div>
    ${action?.kind==="attack"&&action.parameters?.artDiscount===1?'<p class="hk-muted">Передышка: −1 к цене атаки, вложение в бросок сохранено.</p>':""}
    ${action?.parameters?.augment?`<p class="hk-muted">Усиление: ${esc(action.parameters.augment.name)}. Базовая цена оплачена при подготовке. ${esc(action.parameters.augment.note??"")}</p>`:""}
    ${notes.map(note => `<p class="hk-muted">${esc(note)}</p>`).join("")}
    ${buttons.length ? `<div class="hk-chat-actions">${buttons.map(button => renderButton(action, button)).join("")}</div>` : ""}
  </div>`;
}

function showConsequenceReceipts(root, action) {
  const card = Array.from(root.querySelectorAll(".hk-action-card")).find(el => el.dataset.hkActionId === action.id);
  if (!card || !Array.isArray(action.resolutions)) return;
  const receipts = action.resolutions.filter(row =>
    ["damage-applied", "grapple-applied", "escape-applied", "healing-applied", "entangle-applied", "charge-applied",
      "soul-focus-applied"].includes(row?.outcome));
  card.querySelector(".hk-action-card__receipts")?.remove();
  if (!receipts.length) return;
  const doc = card.ownerDocument;
  const list = doc.createElement("ul");
  list.className = "hk-action-card__receipts";
  for (const { outcome, details } of receipts) {
    if (!details) continue;
    const name = details.targetName || "Цель";
    let text;
    if (outcome === "grapple-applied" && typeof details.caught === "boolean") {
      text = [`${name}: ${details.caught ? "цель схвачена" : "цель защитилась"}`];
    } else if (outcome === "escape-applied" && typeof details.escaped === "boolean") {
      text = [`${name}: ${details.escaped ? "захват снят" : "захват сохраняется"}`];
    } else if (outcome === "entangle-applied" && typeof details.caught === "boolean") {
      text = [`${name}: ${details.caught ? "запутан в лозах" : "сопротивление успешно"}, успехов: ${details.successes}`];
    } else if (outcome === "charge-applied") {
      text = [name];
      if (details.resisted) text.push("сопротивление успешно");
      if (details.loss > 0) text.push("−" + details.loss + " Сытости");
      if (details.grant) text.push("+1 Выносливость Славы");
    } else if (outcome === "damage-applied" && Number.isSafeInteger(details.damage) && details.damage >= 0) {
      text = [`${name}: ${details.damage} урона`];
    } else if (outcome === "healing-applied" && Number.isSafeInteger(details.restored) && details.restored >= 0) {
      text = [details.restored > 0 ? `${name}: Сердца +${details.restored}` : `${name}: Сердца полны`];
    } else if (outcome === "soul-focus-applied") {
      text = [details.result === "healed" ? `${name}: восстановлено Сердец ${details.restored}` : `${name}: Фокусировка прервана`];
    } else {
      continue;
    }
    if (details.defenseCost > 0) {
      const glory = details.defenseGlory || 0;
      if (details.defenseCost > glory) text.push(`защита −${details.defenseCost - glory} обычной Выносливости`);
      if (glory) text.push(`защита −${glory} Выносливости Славы`);
    }
    if (details.armorWear === "applied") text.push("броня −1 Прочность");
    if (details.armorWear === "manual") text.push("Прочность проверить вручную");
    const row = doc.createElement("li");
    row.textContent = text.join(", ");
    list.append(row);
  }
  if (list.childElementCount) card.append(list);
}

/** Bind data-driven controls on new action cards. Legacy cards remain handled by hk.js. */
export function bindActionChatCard(message, html, handlers = {}) {
  const root = html?.querySelectorAll ? html : html?.[0];
  const action = actionFromMessage(message);
  if (!root || !action) return;
  for (const label of root.querySelectorAll(".hk-action-card__status")) {
    label.textContent = statusLabel(action);
  }
  for (const label of root.querySelectorAll(".hk-action-card__cost-label")) {
    label.textContent = costLabel(action) + ":";
  }
  showConsequenceReceipts(root, action);
  for (const control of root.querySelectorAll("[data-hk-action]")) {
    if (control.dataset.hkVisibility === "gm" && !globalThis.game?.user?.isGM) {
      control.hidden = true;
      continue;
    }
    if (action.status === "applied" && (areaOutcomeForAction(action.kind) || action.kind === "grapple" ||
        control.dataset.hkAction === "escape-resolve")) {
      control.hidden = true;
      continue;
    }
    if (bound.has(control)) continue;
    const name = control.dataset.hkAction;
    const handler = handlers[name];
    if (typeof handler !== "function" || control.dataset.hkActionId !== action.id) {
      control.disabled = true;
      continue;
    }
    bound.add(control);
    const invoke = async event => {
      event.preventDefault();
      event.stopPropagation();
      if (control.disabled) return;
      control.disabled = true;
      try {
        await handler({ event, control, message, action });
      } finally {
        control.disabled = false;
      }
    };
    control.addEventListener("click", invoke);
    if (control.dataset.hkContextmenu === "true") control.addEventListener("contextmenu", invoke);
  }
}

