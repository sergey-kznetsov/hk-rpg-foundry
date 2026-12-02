import {foundryBinding} from "../foundry-compat.js";
/*
 * Copyright © 2026 Sergey Kuznetsov. All rights reserved.
 * Licensed under the repository LICENSE; attribution is required for authorized use.
 * Original source: https://github.com/sergey-kznetsov/hk-rpg-foundry
 */
// module/sheets/actor-sheet.js
import { HK } from "../hk.js";
import { inspectTraitSelections } from "../mechanics/trait-selection.js";
import { isStandaloneTechnique } from "../mechanics/technique-kind.js";
import {previewArtRequirements} from "../mechanics/art-requirements.js";
import {augmentState} from "../mechanics/art-augment-state.js";
import {recoverWeaponUpgrade} from "../mechanics/weapon-upgrade-purchase.js";
import {actorPlayStatuses} from "../mechanics/equipment-play-status.js";
import {openPathAdvancement} from "../ui/path-advancement-ui.js";
import {openMinorAdvancement} from "../ui/path-minor-advancement-ui.js";
import {pathPoolContribution} from "../mechanics/path-advancement.js";
import {minorAdvancementState,describeMinorAward} from "../mechanics/path-minor-advancements.js";
import {nightmareFlameState} from "../mechanics/mystic-path-passives.js";
import {toggleNightmareFlame} from "../ui/nightmare-flame-ui.js";
import {isBookMysticPath} from "../mechanics/mystic-secret-awards.js";
import {openMysticSecretAward} from "../ui/mystic-secret-awards-ui.js";
import {isSourceBloomCharge} from "../mechanics/spell-long-shot.js";
import {slingLongShotPath} from "../mechanics/sling-long-shot.js";
import {openBloomChargeLongShot} from "../ui/spell-long-shot-ui.js";
import {chooseWeaponFromSourceCatalog} from "../ui/source-weapon-picker.js";
import {openSourceCatalog} from "../ui/source-catalog.js";
import {activeEntanglement} from "../mechanics/entanglement.js";
import {staminaAvailability} from "../mechanics/glory-stamina.js";
import {imbalanceState} from "../mechanics/turn-stamina.js";
import {criticalStateLabel} from "../mechanics/damage-pools.js";
import {canChooseCriticalState} from "../actions/critical-state-action.js";
import {proficiencySkills} from "../mechanics/proficiencies.js";
import {speedDisplay} from "../actions/speed-action.js";
import {standardODDisplay} from "../actions/standard-delayed-action.js";
import {openMilestone,milestoneDisplay,openNewPath,openMasteryExample} from "../ui/milestone-ui.js";
import {campDisplay,openCampLearning,openManualCampAction,closeCamp} from "../ui/camp-learning-ui.js";
import {masteryProfiles} from "../mechanics/mastery-rules.js";
import {specialMinorProfiles} from "../mechanics/special-minor-advancements.js";
import {planTechniquePreparation,actorInStartedCombat} from "../mechanics/technique-kind.js";
import {readSoulFocus} from "../mechanics/soul-focus.js";
import {openRestPreparation,acquirePreparationLock,releasePreparationLock} from "../ui/rest-preparation-ui.js";

export class HKBugSheet extends (foundryBinding("ActorSheet")) {
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["hk", "sheet", "actor"],
      template: "systems/hk-rpg/templates/actor-bug-sheet.hbs",
      width: 960,
      height: 940
    });
  }

  getData(options) {
    const data = super.getData(options);
    const byType = (type) => this.actor.items.filter(i => i.type === type);

    data.system = this.actor.system;
    data.grappleStatus = this.actor.system?.combat?.statuses?.grappled ?? null;
    data.entangleStatus = activeEntanglement(this.actor);
    data.pendingGroundDash = Boolean(this.actor.getFlag("hk-rpg", "pendingGroundDash"));
    data.turnSpeed = speedDisplay(this.actor);
    data.standardOD = standardODDisplay(this.actor);
    data.imbalance = imbalanceState(this.actor).value;
    data.paidImbalanceRemoval = Boolean(this.actor.getFlag("hk-rpg", "paidImbalanceRemoval"));
    data.criticalLabel = criticalStateLabel(this.actor);
    data.canChooseCriticalState = canChooseCriticalState(this.actor);
    data.proficiencySkills = proficiencySkills(this.actor);
    data.milestone = milestoneDisplay(this.actor);
    data.camp=campDisplay(this.actor);
    data.isPlayerCharacter = this.actor.system?.kind==="character";
    const naturalProfiles=specialMinorProfiles(this.actor);
    data.proficiencyMasteries=masteryProfiles(this.actor).map(p=>({...p,label:p.label+(p.limit?"; "+(naturalProfiles.find(x=>x.sourceId==="mastery-etiquette")?.limit??p.limit)+" применений за сцену":"")}));
    data.masteryCanConfirm=data.proficiencyMasteries.some(p=>p.example&&!p.selected&&!data.proficiencyMasteries.some(q=>q.active&&q.key===p.key));
    data.proficiencyStats = Object.entries(HK.statLabels).map(([key, name]) => ({ key, name }));
    data.gloryStamina = staminaAvailability(this.actor).glory;
    data.pendingWeaponUpgrade = this.actor.getFlag("hk-rpg","weaponUpgradePending") ?? null;
    data.isActiveGM = game.user?.isGM && (!game.users.activeGM || game.users.activeGM.id === game.user.id);
    data.canControlMysticFlame = this.actor.isOwner === true;
    data.weapons = byType("weapon");
    data.armors = byType("armor");
    data.conditions = byType("condition");
    data.hasSourceBleeding = data.conditions.some(i=>i.flags?.["hk-rpg"]?.contentId==="condition-0002");
    const selection=inspectTraitSelections(this.actor);
    data.traits=selection.rows.map(r=>({_id:r.id,name:r.name,hunger:r.hunger===null?"не определён":r.hunger,subtrait:r.subtrait,minorDetail:naturalProfiles.find(p=>p.id===r.id&&(p.qualityBonus||p.modification||p.limit!==null))?.detail??""}));
    data.paths = byType("path").map(i=>({
      _id:i.id,name:i.name,system:i.system,
      poolBonus:pathPoolContribution(i),
      pendingMinor:i.getFlag("hk-rpg","pathAdvancement")?.pendingMinorAdvancements??0,
      pendingMystic:i.getFlag("hk-rpg","pathAdvancement")?.pendingMysticSecrets??0,
      mysticSecretCanManage:isBookMysticPath(i)&&
       (i.getFlag("hk-rpg","pathAdvancement")?.pendingMysticSecrets??0)>0,
      minorAwards:minorAdvancementState(i).awards.map(describeMinorAward).join("; "),
      nightmareFlame:nightmareFlameState(this.actor,i)
    }));
    const focus=readSoulFocus(this.actor);
    const augment=augmentState(this.actor);
    data.artAugment=["waiting","stale","invalid"].includes(augment.status)?augment.record:null;
    data.artAugmentLabel=({waiting:"ожидание: −2 к проверкам кроме Впитывания",stale:"прошлый бой; проверить запись",invalid:"проверьте журнал"})[augment.status]??"";
    data.artFocus=focus?.kind==="art"?focus:null;
    data.artFocusLabel=({waiting:"ожидает следующего хода",ready:"одно применение готово",interrupted:"прервана"})[focus?.phase]??"проверьте журнал";
    data.arts = byType("art").filter(isStandaloneTechnique).map(i=>({_id:i.id,name:i.name,system:i.system,artPreview:previewArtRequirements(this.actor,i),focused:focus?.kind==="art"&&focus.itemId===i.id?focus.phase:null}));
    data.spells = byType("spell").filter(isStandaloneTechnique).map(i=>({
      _id:i.id,name:i.name,system:i.system,
      bloomChargeLongShot:isSourceBloomCharge(this.actor,i)&&!!slingLongShotPath(this.actor)
    }));
    data.abilities = [...byType("art"),...byType("spell")].filter(i=>!isStandaloneTechnique(i));
    data.charms = byType("charm");
    data.consumables = byType("consumable");
    data.gear = [...byType("gear"), ...byType("shield"), ...byType("focus")];
    data.itemTypes = HK.itemTypes.map(type => ({ type, label: game.i18n.localize(HK.itemTypeLabels[type] ?? type) }));
    data.playStatuses=actorPlayStatuses(this.actor).filter(r=>["weapon","armor","shield","focus","charm","gear","consumable"].includes(r.type));
    const activeSize = data.system?.derived?.character?.sizeKey ?? data.system?.builder?.sizeTemplate ?? "medium";
    data.sizeOptions = HK.sizeTemplateOptions().map(option => ({ ...option, selected: option.key === activeSize }));
    data.characterWarnings = data.system?.derived?.character?.warnings ?? [];
    data.hasCharacterWarnings = data.characterWarnings.length > 0;
    return data;
  }

  activateListeners(html) {
    super.activateListeners(html);

    html.find(".hk-escape-grapple").on("click", async () => HK.escapeGrapple(this.actor));
    html.find(".hk-release-grapple").on("click", async () => HK.releaseGrapple(this.actor));
    html.find(".hk-ground-dash").on("click", async () => game.hk?.useGroundDash?.(this.actor));
    html.find(".hk-speed-move").on("click", async () => {await game.hk?.useSpeedAction?.(this.actor,null,"move");this.render(false);});
    html.find(".hk-speed-minor").on("click", async () => {await game.hk?.useSpeedAction?.(this.actor,null,"minor");this.render(false);});
    html.find(".hk-set-imbalance").on("click", async () => game.hk?.setImbalance?.(this.actor));
    html.find(".hk-remove-imbalance").on("click", async () => game.hk?.removeImbalance?.(this.actor));
    html.find(".hk-choose-critical").on("click", async () => game.hk?.chooseCriticalState?.(this.actor));
    html.find(".hk-escape-entangle").on("click", async () => {
      await game.hk?.escapeEntangle?.(this.actor);
      this.render(false);
    });
    html.find(".hk-recover-weapon-upgrade").on("click", async () => {
      const record=this.actor.getFlag("hk-rpg","weaponUpgradePending");
      const weapon=this.actor.items.get(record?.weaponId);
      try{
        const result=await recoverWeaponUpgrade(this.actor,weapon);
        if(result.ok)ui.notifications.info("HKRPG: операция улучшения проверена: "+result.reason);
        else ui.notifications.error("HKRPG: восстановление требует проверки мастера ("+result.reason+"). Баланс не изменён.");
      }catch(err){
        ui.notifications.error("HKRPG: ошибка восстановления; проверьте журнал и состояние персонажа.");
        console.error("HKRPG | weapon upgrade recovery",err);
      }
      this.render(false);
    });

    html.find(".hk-open-character-wizard").on("click", () => game.hk?.openCharacterWizard?.());
    html.find(".hk-open-source-catalog").on("click", async () => {
      await openSourceCatalog(this.actor);
      this.render(false);
    });
    html.find(".hk-choose-source-weapon").on("click",async()=>{
      await chooseWeaponFromSourceCatalog(this.actor);
      this.render(false);
    });
    html.find(".hk-award-milestone").on("click",async()=>{await openMilestone(this.actor);this.render(false);});
    html.find(".hk-confirm-mastery-example").on("click",async()=>{await openMasteryExample(this.actor);this.render(false);});
    html.find(".hk-learn-new-path").on("click",async()=>{await openNewPath(this.actor);this.render(false);});
    html.find(".hk-preview-path-rank").on("click", async ev => {
      const path=this.actor.items.get(ev.currentTarget.dataset.itemId);
      if(path?.type==="path")await openPathAdvancement(this.actor,path);
    });
    html.find(".hk-resolve-minor-advancement").on("click", async ev => {
      const path=this.actor.items.get(ev.currentTarget.dataset.itemId);
      if(path?.type==="path")await openMinorAdvancement(this.actor,path);
    });
    html.find(".hk-learn-bloom-secret").on("click", async ev => {
      const path=this.actor.items.get(ev.currentTarget.dataset.itemId);
      if(path?.type==="path")await openMysticSecretAward(this.actor,path);
    });
    html.find(".hk-toggle-nightmare-flame").on("click", async ev => {
      const path=this.actor.items.get(ev.currentTarget.dataset.itemId);
      if(path?.type==="path")await toggleNightmareFlame(this.actor,path);
    });
    html.find(".hk-roll").on("click", async ev => this._rollStat(ev.currentTarget.dataset.stat));
    html.find(".hk-roll-skill").on("click", async ev => this._rollSkill(ev.currentTarget.dataset.stat, ev.currentTarget.dataset.skill));
    html.find(".hk-roll-proficiency").on("click", async ev => {
      const { currentTarget } = ev;
      const statKey = currentTarget.closest(".row")?.querySelector("select")?.value;
      if (statKey) await HK.rollCheck(this.actor, { statKey, proficiencyKey: currentTarget.dataset.skill });
    });

    html.find(".hk-apply-size-template").on("click", async () => {
      const key = html.find("[name='system.builder.sizeTemplate']")?.val?.() ?? "medium";
      await HK.applySizeTemplate(this.actor, key);
    });

    html.find(".hk-sync-maximums").on("click", async () => HK.syncActorMaximums(this.actor));
    html.find(".hk-roll-initiative").on("click", async () => HK.rollInitiative(this.actor));
    html.find(".hk-recover-stamina").on("click", async () => HK.recoverStamina(this.actor));
    html.find(".hk-preview-bleeding-turn").on("click", async () => game.hk?.resolveBleedingTurn?.(this.actor));
    html.find(".hk-manage-od").on("click", async () => {await game.hk?.manageStandardOD?.(this.actor);this.render(false);});
    html.find(".hk-resolve-od").on("click", async () => {await game.hk?.resolveStandardODTurn?.(this.actor);this.render(false);});
    html.find(".hk-burn-od").on("click", async () => {await game.hk?.burnStandardOD?.(this.actor);this.render(false);});
    html.find(".hk-focus-soul").on("click", async () => HK.focusSoul(this.actor));
    html.find(".hk-focus-art").on("click", async ev => {await HK.focusArt(this.actor,this.actor.items.get(ev.currentTarget.dataset.itemId));this.render(false);});
    html.find(".hk-discard-art-focus").on("click", async()=>{await HK.discardArtFocus(this.actor);this.render(false);});
    html.find(".hk-close-art-augment").on("click",async()=>{await HK.closeArtAugment(this.actor);this.render(false);});
    const restThenPrepare=async long=>{
      const result=await HK.rest(this.actor,{long,returnReceipt:true});
      if(result?.ok===true&&!result.dead&&this.actor.system?.kind==="character"&&
       await Dialog.confirm({title:"Подготовка после Отдыха",content:"<p>Изменить подготовленный набор Искусств и Тайн? Отдых уже оформлен; запасы повторно не изменятся.</p>",defaultYes:false}))await openRestPreparation(this.actor,{restConfirmed:true});
    };
    html.find(".hk-rest-short").on("click",async()=>restThenPrepare(false));
    html.find(".hk-rest-long").on("click",async()=>restThenPrepare(true));
    html.find(".hk-rest-preparation").on("click",async()=>openRestPreparation(this.actor));
    html.find(".hk-camp-learning").on("click",async()=>{await openCampLearning(this.actor);this.render(false);});
    html.find(".hk-camp-manual").on("click",async()=>{await openManualCampAction(this.actor);this.render(false);});
    html.find(".hk-camp-close").on("click",async()=>{await closeCamp(this.actor);this.render(false);});

    html.find(".hk-attack").on("click", async ev => {
      const weapon = this.actor.items.get(ev.currentTarget.dataset.itemId);
      if (!weapon) return ui.notifications.warn("Оружие не найдено.");
      await HK.rollWeaponAttack(this.actor, weapon);
    });

    html.find(".hk-use-consumable").on("click", async ev => HK.useConsumable(this.actor.items.get(ev.currentTarget.dataset.itemId), this.actor));
    html.find(".hk-use-tech").on("click", async ev => HK.useTechnique(this.actor.items.get(ev.currentTarget.dataset.itemId), this.actor));
    html.find(".hk-preview-spell-long-shot").on("click", async ev => {
      const spell=this.actor.items.get(ev.currentTarget.dataset.itemId);
      if(spell?.type==="spell")await openBloomChargeLongShot(this.actor,spell);
    });
    html.find(".hk-toggle-equip").on("click", async ev => HK.toggleEquip(this.actor.items.get(ev.currentTarget.dataset.itemId)));

    html.find(".hk-toggle-prepared").on("click", async ev => {
      const item = this.actor.items.get(ev.currentTarget.dataset.itemId);
      if(!isStandaloneTechnique(item)||!this.actor.isOwner)return;
      const prepLock=acquirePreparationLock(this.actor);if(!prepLock)return;
      try{
        const inCombat=()=>actorInStartedCombat(this.actor,[...Array.from(game.combats??[]),game.combat,game.combats?.viewed]);
        const gm=()=>game.user?.isGM===true&&game.users?.activeGM?.id===game.user.id;
        const userId=game.user.id,combat=inCombat();
        const first=planTechniquePreparation(this.actor,item,{duringCombat:combat,gmConfirmed:gm()});
        if(!first.ok)return ui.notifications.warn("Подготовка техники недоступна: "+first.reason);
        const yes=await Dialog.confirm({title:"Подготовка техник",content:"<p>Подтвердите Отдых или разрешённое Мастером изменение подготовки. Ячейки общие для Искусств и Тайн.</p>",defaultYes:false});
        if(!yes||game.user.id!==userId||inCombat()!==combat)return;
        const live=planTechniquePreparation(this.actor,item,{duringCombat:combat,gmConfirmed:gm()});
        if(!live.ok||live.before!==first.before||live.used!==first.used||live.max!==first.max)return ui.notifications.warn("Подготовка изменилась.");
        await item.update(live.update);
        if(this.actor.items.get(item.id)?.system?.prepared!==live.after)ui.notifications.warn("Подготовка не подтверждена.");
        this.render(false);
      }finally{releasePreparationLock(prepLock);}
    });

    html.find(".hk-sync-token-size").on("click", async () => {
      const width = Math.max(0.25, Number(html.find("[name='system.token.width']")?.val?.() ?? this.actor.system?.token?.width ?? 1));
      const height = Math.max(0.25, Number(html.find("[name='system.token.height']")?.val?.() ?? this.actor.system?.token?.height ?? width));
      if (HK.setActorTokenSize) await HK.setActorTokenSize(this.actor, { width, height, updateActiveTokens: true });
      else ui.notifications.warn("HKRPG: модуль изменения размера токена ещё не загружен.");
    });

    html.find(".hk-create-item").on("click", async ev => {
      const type = ev.currentTarget.dataset.type;
      const label = ev.currentTarget.dataset.label || type;
      if (!HK.itemTypes.includes(type)) return ui.notifications.warn(`Неизвестный тип предмета: ${type}`);
      await this.actor.createEmbeddedDocuments("Item", [{ name: label, type }]);
    });

    html.find(".item-edit").on("click", ev => {
      const li = ev.currentTarget.closest(".item");
      this.actor.items.get(li?.dataset?.itemId)?.sheet?.render(true);
    });

    html.find(".item-delete").on("click", async ev => {
      const li = ev.currentTarget.closest(".item");
      const id = li?.dataset?.itemId;
      if (id) await this.actor.deleteEmbeddedDocuments("Item", [id]);
    });
  }

  async _updateObject(event, formData) {
    for(const key of ["system.currency.geo","system.currency.paleOre"]){
      if(!Object.hasOwn(formData,key))continue;
      const raw=formData[key],value=Number(raw);
      if(raw===""||!Number.isSafeInteger(value)||value<0){
        ui.notifications.error("HKRPG: Гео и Бледная руда должны быть целыми неотрицательными числами.");
        return false;
      }
      formData[key]=value;
      if(this.actor.getFlag("hk-rpg","weaponUpgradePending")&&
        value!==this.actor.system?.currency?.[key.split(".").at(-1)]){
        ui.notifications.error("HKRPG: сначала восстановите незавершённое улучшение оружия.");
        return false;
      }
    }
    return super._updateObject(event,formData);
  }

  async _rollStat(statKey) {
    return HK.rollCheck(this.actor, { statKey });
  }

  async _rollSkill(statKey, skillKey) {
    return HK.rollCheck(this.actor, { statKey, skillKey });
  }
}

function refreshTimedCombatEffects(combat) {
  for (const sheet of Object.values(ui.windows ?? {})) {
    if (!(sheet instanceof HKBugSheet) || !sheet.rendered) continue;
    const actor = sheet.actor;
    const entangled = actor.getFlag("hk-rpg", "entangledByBloom")?.combatId === combat.id &&
      Boolean(sheet.element.find(".hk-entangle-status").length) !== Boolean(activeEntanglement(actor));
    const glory = sheet.element.find("[data-glory-stamina]").data("gloryStamina");
    const critical = game.user?.isGM && game.users?.activeGM?.id === game.user.id &&
      Boolean(sheet.element.find(".hk-choose-critical").length) !== canChooseCriticalState(actor);
    const speed=speedDisplay(actor);
    const shown=sheet.element.find("[data-turn-speed]").attr("data-turn-speed")??"";
    const current=speed.available?String(speed.remaining)+"/"+String(speed.maximum):"";
    if (entangled || critical || glory !== staminaAvailability(actor).glory || shown!==current) sheet.render(false);
  }
}

Hooks.on("updateCombat", (combat, changes) => {
  if (["round", "turn", "started"].some(key => Object.hasOwn(changes, key))) refreshTimedCombatEffects(combat);
});
Hooks.on("deleteCombat", refreshTimedCombatEffects);
