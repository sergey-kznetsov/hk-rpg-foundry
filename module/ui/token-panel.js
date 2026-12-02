/*
 * Copyright © 2026 Sergey Kuznetsov. All rights reserved.
 * Licensed under the repository LICENSE; attribution is required for authorized use.
 * Original source: https://github.com/sergey-kznetsov/hk-rpg-foundry
 */
// module/ui/token-panel.js
import { HK } from "../hk.js";
import { preparedTechniques } from "../mechanics/technique-kind.js";
import {actorPlayStatuses} from "../mechanics/equipment-play-status.js";
import {staminaAvailability} from "../mechanics/glory-stamina.js";
import {isSourceBloomCharge} from "../mechanics/spell-long-shot.js";
import {speedDisplay} from "../actions/speed-action.js";

function n(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function ownedControlledActor() {
  const tokens = canvas?.tokens?.controlled ?? [];
  const token = tokens.find(t => t.actor?.isOwner) ?? null;
  return token?.actor ? { token, actor: token.actor } : null;
}

function escapeHtml(value){
  return String(value??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
}

function button(label, cls, item = null, title = "") {
  const itemAttr = item ? ` data-item-id="${escapeHtml(item.id)}"` : "";
  return `<button type="button" class="${escapeHtml(cls)}"${itemAttr} title="${escapeHtml(title || label)}">${escapeHtml(label)}</button>`;
}

function groupButtons(count){
 return '<section class="hk-panel-group-callout">'+
  '<h4>Инициатива группы · '+count+' токена</h4>'+
  '<div class="hk-panel-actions">'+
  button("Бросить инициативу группы","hk-panel-group-initiative",null,
    "Все выделенные участники без инициативы; изменение только после подтверждения Мастера")+
  button("Переброс группы","hk-panel-group-init-overwrite",null,
    "Подтверждённая замена инициативы только выделенных участников")+
  '</div></section>';
}
function bindGroupButtons(html){
 html.find(".hk-panel-group-initiative").on("click",async()=>HK.rollSelectedInitiatives({overwrite:false}));
 html.find(".hk-panel-group-init-overwrite").on("click",async()=>HK.rollSelectedInitiatives({overwrite:true}));
}
function renderPanel() {
  $("#hk-token-panel").remove();
  const controlled=Array.from(canvas?.tokens?.controlled??[]);
  const groupInitiativeVisible=game.user?.isGM===true&&controlled.length>=2;
  const selected = ownedControlledActor();
  // A GM can group-roll even when no selected token is individually
  // owned (e.g. scene's linked NPC ownership is not assigned).
  if(!selected){
   if(!groupInitiativeVisible)return;
   const html=$('<aside id="hk-token-panel" class="hk-token-panel">'+
    '<header><b>Групповые действия</b></header>'+
    groupButtons(controlled.length)+'</aside>');
   bindGroupButtons(html);
   $(document.body).append(html);
   return;
  }

  const { actor } = selected;
  const weapons = actor.items.filter(i => i.type === "weapon" && i.system?.equipped === true);
  const prepared=preparedTechniques(actor.items);
  const arts=prepared.filter(i=>i.type==="art"&&i.system?.manualResolution!==true);
  const spells=prepared.filter(i=>i.type==="spell"&&(i.system?.manualResolution!==true||
    (game.user?.isGM && game.users?.activeGM?.id===game.user.id && isSourceBloomCharge(actor,i))));
  const consumables = actor.items.filter(i => i.type === "consumable" && n(i.system?.quantity, 1) > 0);
  const equipped = actorPlayStatuses(actor).filter(p=>["armor","shield","focus","charm","gear"].includes(p.type)&&p.equipped||p.type==="focus"&&p.usable);

  const heart = actor.system?.pools?.heart ?? {};
  const soul = actor.system?.pools?.soul ?? {};
  const stam = actor.system?.pools?.stam ?? {};
  const glory = staminaAvailability(actor).glory;
  const speed = speedDisplay(actor,selected.token);

  const html = $(`
    <aside id="hk-token-panel" class="hk-token-panel" data-glory-stamina="${glory}">
      <header>
        <img src="${escapeHtml(actor.img)}"/>
        <div>
          <b>${escapeHtml(actor.name)}</b>
          <div class="hk-muted">Сердца ${heart.value}/${HK.effectivePoolMax(actor,"heart")} · Душа ${soul.value}/${HK.effectivePoolMax(actor,"soul")} · Вын. ${stam.value}/${HK.effectivePoolMax(actor,"stam")}</div>
          ${glory ? `<div class="hk-muted">Выносливость Славы · ${glory}</div>` : ""}
          ${speed.available ? `<div class="hk-muted">Скорость ${speed.remaining}/${speed.maximum}</div>` : ""}
        </div>
      </header>
      ${groupInitiativeVisible?groupButtons(controlled.length):""}
      <section>
        <h4>Оружие</h4>
        <div class="hk-panel-actions">${weapons.map(w => button(w.name, "hk-panel-attack", w, "Атака оружием")).join("") || `<span class="hk-muted">Нет оружия</span>`}</div>
      </section>
      <section>
        <h4>Искусства и Тайны</h4>
        <div class="hk-panel-actions">${[...arts, ...spells].map(t => button(t.name, "hk-panel-use-tech", t, "Использовать подготовленную технику")).join("") || `<span class="hk-muted">Нет подготовленных техник</span>`}</div>
      </section>
      <section>
        <h4>Расходники</h4>
        <div class="hk-panel-actions">${consumables.map(c => button(`${c.name} ×${n(c.system?.quantity, 1)}`, "hk-panel-use-consumable", c, "Использовать расходник")).join("") || `<span class="hk-muted">Нет расходников</span>`}</div>
      </section>
      <section>
        <h4>Снаряжение</h4>
        <div class="hk-panel-tags">${equipped.map(i => `<span title="${escapeHtml(i.detail)}">${escapeHtml(i.name)} · ${escapeHtml(i.label)}</span>`).join("") || `<span class="hk-muted">Ничего не надето</span>`}</div>
      </section>
      <footer>
        ${speed.pending?button("Завершить расход Скорости","hk-panel-speed-move"):speed.available?button("Движение","hk-panel-speed-move")+button("Малое действие","hk-panel-speed-minor"):""}
        ${game.user?.isGM&&game.users?.activeGM?.id===game.user.id?button(actor.getFlag("hk-rpg","pendingGroundDash")?"Завершить Рывок":"Рывок", "hk-panel-dash", null, "Рывок по земле в ход жука"):""}
        ${game.user?.isGM?button("Вын. в начале хода", "hk-panel-recover", null, "Применить безопасное восстановление только в свой ход; спорные случаи разрешает Мастер"):""}
        ${button("Фокус", "hk-panel-focus", null, "Фокусировка Души")}
        ${button("Лист", "hk-panel-open", null, "Открыть лист")}
      </footer>
    </aside>
  `);

  html.find(".hk-panel-attack").on("click", async ev => {
    const item = actor.items.get(ev.currentTarget.dataset.itemId);
    if (item) await HK.rollWeaponAttack(actor, item, { sourceToken: selected.token });
  });
  html.find(".hk-panel-use-tech").on("click", async ev => HK.useTechnique(actor.items.get(ev.currentTarget.dataset.itemId), actor));
  html.find(".hk-panel-use-consumable").on("click", async ev => HK.useConsumable(actor.items.get(ev.currentTarget.dataset.itemId), actor));
  html.find(".hk-panel-recover").on("click", async () => { await HK.recoverStamina(actor); renderPanel(); });
  html.find(".hk-panel-dash").on("click", async () => game.hk?.useGroundDash?.(actor, selected.token));
  html.find(".hk-panel-speed-move").on("click", async () => {await game.hk?.useSpeedAction?.(actor,selected.token,"move");renderPanel();});
  html.find(".hk-panel-speed-minor").on("click", async () => {await game.hk?.useSpeedAction?.(actor,selected.token,"minor");renderPanel();});
  html.find(".hk-panel-focus").on("click", async () => { await HK.focusSoul(actor); renderPanel(); });
  html.find(".hk-panel-open").on("click", () => actor.sheet?.render(true));
  bindGroupButtons(html);

  $(document.body).append(html);
}

async function setActorTokenSize(actor, { width = 1, height = width, updateActiveTokens = true } = {}) {
  if (!actor?.isOwner) return ui.notifications.warn("Нет прав менять размер токена.");
  width = Math.max(0.25, n(width, 1));
  height = Math.max(0.25, n(height, width));
  await actor.update({
    "system.token.width": width,
    "system.token.height": height,
    "prototypeToken.width": width,
    "prototypeToken.height": height
  });
  if (updateActiveTokens) {
    const updates = actor.getActiveTokens(true, true).map(t => ({ _id: t.id, width, height }));
    if (updates.length) await canvas.scene.updateEmbeddedDocuments("Token", updates);
  }
  ui.notifications.info(`HKRPG: размер токена ${width}×${height}.`);
  renderPanel();
}

Hooks.once("ready", () => {
  game.hk = game.hk ?? {};
  game.hk.setActorTokenSize = setActorTokenSize;
  HK.setActorTokenSize = setActorTokenSize;
  renderPanel();
});

// Box selection emits controlToken for each token; defer one UI refresh until
// Foundry's controlled collection has settled. Immediate render could still
// see just one token and hide the group action.
let selectionRefreshQueued=false;
function refreshAfterSelection(){
 if(selectionRefreshQueued)return;
 selectionRefreshQueued=true;
 queueMicrotask(()=>{
  selectionRefreshQueued=false;
  renderPanel();
 });
}
Hooks.on("controlToken", refreshAfterSelection);
Hooks.on("deleteToken", refreshAfterSelection);
Hooks.on("createCombatant", refreshAfterSelection);
Hooks.on("deleteCombatant", refreshAfterSelection);
Hooks.on("updateActor", renderPanel);
Hooks.on("createItem", renderPanel);
Hooks.on("updateItem", renderPanel);
Hooks.on("deleteItem", renderPanel);
Hooks.on("canvasReady", renderPanel);
Hooks.on("updateCombat", refreshAfterSelection);
Hooks.on("deleteCombat", refreshAfterSelection);
