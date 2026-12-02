/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
import { isActiveGM } from "../actions/mystery-cast.js";
import { sourceKey } from "../content/sync-plan.js";

const NS = "hk-rpg";
const rootPath = "systems/hk-rpg/data/";
const stats = { pow: "Мощь", grace: "Грация", shell: "Панцирь", insight: "Проницательность" };
const whole = value => Number.isSafeInteger(value) && value >= 0;
const finitePositive = value => typeof value === "number" && Number.isFinite(value) && value > 0;
const esc = value => String(value ?? "").replace(/[&<>"']/g, character => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[character]);
let open = false;

async function documentedActors() {
  const responses = await Promise.all(["manual-actors-core.json", "content-registry.json"]
    .map(file => fetch(rootPath + file, { cache: "no-cache" })));
  if (responses.some(response => !response.ok)) throw Error("HKRPG: source file unavailable");
  const [book, registry] = await Promise.all(responses.map(response => response.json()));
  return (book.actors ?? []).flatMap(seed => {
    const system = seed.system;
    const key = sourceKey(seed);
    const matched = (registry.records ?? []).filter(record =>
      record.legacyKey === key && record.name === seed.name && record.type === system?.kind &&
      ["PARTIAL", "DATA_READY", "VERIFIED", "DONE"].includes(record.state));
    if (matched.length !== 1 || !["npc", "creature"].includes(system.kind) ||
        typeof system.source !== "string" || !system.source.trim() ||
        !Object.keys(stats).every(stat => whole(system.stats?.[stat]?.value) && [0, 1].includes(system.stats[stat].half)) ||
        !["heart", "stam", "soul"].every(pool => whole(system.pools?.[pool]?.value) && whole(system.pools[pool].max)) ||
        !finitePositive(system.token?.width) || !finitePositive(system.token?.height) ||
        !Array.isArray(seed.items) || seed.items.some(item => !item.name || !item.type || !item.system))
      return [];
    return [{ seed, key, contentId: matched[0].id }];
  }).sort((a, b) => a.seed.name.localeCompare(b.seed.name, "ru"));
}

function freeName(base) {
  const fallback = base + " (встреча)";
  const taken = name => Array.from(game.actors ?? []).some(actor => actor.name === name);
  let name = fallback;
  for (let i = 2; taken(name); i++) name = fallback + " " + i;
  return name;
}

export async function openBookNpc() {
  if (!isActiveGM() || open) return;
  const userId = game.user.id;
  open = true;
  try {
    const candidates = await documentedActors();
    if (!candidates.length) return ui.notifications.warn("Готовые документные статблоки недоступны.");
    let selected = null;
    await Dialog.prompt({
      title: "Книжные НИПы",
      content: '<label>Готовый статблок<select id="hkBookNpc">' +
        candidates.map(({ seed }, i) => `<option value="${i}">${esc(seed.name)} · ${esc(seed.system.source)}</option>`).join("") +
        '</select></label>',
      label: "Открыть статблок",
      rejectClose: false,
      callback: html => { selected = candidates[Number(html.find("#hkBookNpc").val())]; }
    });
    if (!selected || !isActiveGM() || game.user.id !== userId) return;
    const { seed, key, contentId } = selected;
    const { system } = seed;
    const summary = Object.entries(stats).map(([field, label]) => {
      const { value, half } = system.stats[field];
      return label + " " + (value + half / 2);
    }).join(" · ");
    const { heart, stam, soul } = system.pools;
    let name = null;
    await Dialog.prompt({
      title: seed.name,
      content: `<p>${esc(summary)}</p>
        <p>Сердца ${heart.value} · Выносливость ${stam.value} · Душа ${soul.value}</p>
        <p>${esc(seed.items.map(item => item.name).join(" · "))}</p>
        <label>Имя для встречи<input type="text" id="hkBookNpcName" value="${esc(freeName(seed.name))}"></label>
        <p>Появится новый НИП в списке персонажей. Перетащите его на сцену, чтобы использовать в бою.</p>`,
      label: "Создать НИПа",
      rejectClose: false,
      callback: html => { name = String(html.find("#hkBookNpcName").val() ?? "").trim(); }
    });
    if (!name || !isActiveGM() || game.user.id !== userId) return;
    if (Array.from(game.actors ?? []).some(actor => actor.name === name))
      return ui.notifications.warn("Такое имя уже есть. Повторите создание с другим именем.");
    const created = await Actor.create({
      name, type: "bug", ...(seed.img ? { img: seed.img } : {}), system: structuredClone(system),
      items: seed.items.map(({ name, type, img, system }) => ({
        name, type, ...(img ? { img } : {}), system: structuredClone(system)
      })),
      prototypeToken: { name, width: system.token.width, height: system.token.height, actorLink: false },
      ownership: { default: 0 },
      flags: { [NS]: { encounterSource: { key, contentId } } }
    }, { renderSheet: false });
    if (!created || created.getFlag(NS, "encounterSource")?.key !== key || created.items.size !== seed.items.length)
      return ui.notifications.warn("Создание НИПа не подтверждено. Сверьте список персонажей.");
    created.sheet?.render(true);
    return created;
  } catch (error) {
    console.error("HKRPG | could not add a documented NPC", error);
    ui.notifications.warn("Не удалось открыть статблок или подтвердить создание НИПа. Сверьте список персонажей.");
  } finally {
    open = false;
  }
}

Hooks.on("renderActorDirectory", (app, html) => {
  if (!isActiveGM()) return;
  const root = html?.find ? html : $(html);
  const header = root.find(".directory-header").first();
  if (!header.length || header.find(".hk-open-book-npc").length) return;
  header.append('<button type="button" class="hk-open-book-npc">Книжные НИПы</button>');
  header.find(".hk-open-book-npc").on("click", openBookNpc);
});
