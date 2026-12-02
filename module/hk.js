/*
 * Copyright © 2026 Sergey Kuznetsov. All rights reserved.
 * Licensed under the repository LICENSE; attribution is required for authorized use.
 * Original source: https://github.com/sergey-kznetsov/hk-rpg-foundry
 */
// module/hk.js
import { effectiveMeta, effectivePoolMax, effectiveSkill, effectiveStat, effectiveStatHalf, checkStatDice, selectEquippedArmor, damageAfterAbsorption, conditionalTraitModifiers, sumActiveConditionModifier } from "./mechanics/effects.js";
import { attackDice, attackDamage, resolvedParryDamage, defenseProfile, rerollIndices } from "./mechanics/combat.js";
import {canActIndependently,criticalDamageState,CRITICAL_STATE_PATH,previewDamagePools} from "./mechanics/damage-pools.js";
import {planResourceDebit,planPoolReconciliation,resourcePlanCurrent,commitResourcePlan,resourceWriteConfirmed,updateResourceFields,resourceWriteBusy,validRestResources,confirmedAttackDebitWrite} from "./mechanics/resource-plans.js";
import {readCamp,planCampRest} from "./mechanics/camp-learning.js";
import {acquireProgressionLock,releaseProgressionLock,progressionGM} from "./ui/milestone-ui.js";
import {actorInStartedCombat as campInCombat} from "./mechanics/technique-kind.js";
import {staminaAvailability} from "./mechanics/glory-stamina.js";
import {chooseGloryStamina} from "./ui/glory-stamina-dialog.js";
import {planEquipmentToggle,confirmedEquipmentToggle} from "./mechanics/equipment-toggle.js";
import {validDamageMessageId,validateDamageInput,damageAuthority,damageOperationContext,damageAlreadyApplied,sameDamageDefense,confirmedDamageWrite} from "./mechanics/damage-transaction.js";
import {previewBleedingTurn,previewDelayedDamageMerge,previewOrdinaryStatusMerge,previewDelayedDamageBurn,previewDelayedDamageTick,previewPoisonCoating,previewPoisonHit,previewPoisonSceneEnd} from "./mechanics/delayed-damage.js";
import {previewDamageResistances} from "./mechanics/damage-resistances.js";
import { shieldUsable, shieldParryProfile, remainingAttackSuccesses } from "./mechanics/equipment.js";
import { modifiedArmorWear } from "./mechanics/equipment-modifications.js";
import { effectiveWeaponStats } from "./mechanics/weapon-modifications.js";
import {previewArtRequirements} from "./mechanics/art-requirements.js";
import {previewBreatherAttack,discountedAttackSpend} from "./mechanics/art-payment.js";
import {previewAugmentedAttack} from "./mechanics/art-augments.js";
import {artWaitingPenalty} from "./mechanics/art-augment-state.js";
import {reactionTurn,validReflectionMessage} from "./mechanics/art-reactions.js";
import {publishArtReflection} from "./actions/art-reflection-action.js";
import {grappleAttackStat,grappledPenalty,grappleEscapeThreshold} from "./mechanics/grapple.js";
import {confirmGrapple,previewEscape,spendEscapeStamina,finishEscape,releaseGrapple,resolveOpposedEscape,prepareHolderResistance,spendHolderResistance} from "./mechanics/grapple-actions.js";
import { weaponInitiativeBonus, lowerInitiativeRerolls, weaponMode, initiativeTotal, lowestDieIndex } from "./mechanics/initiative.js";
import {previewTurnStamina,sameTurnStaminaPreview,beginImbalanceTurn,completePendingImbalanceTurn} from "./mechanics/turn-stamina.js";
import {previewAttackTurnTax,sameAttackTurnTax,attackStaminaSpend,endedAttackTurnRecords} from "./mechanics/attack-turn-tax.js";
import {planGroupInitiative,groupInitiativeFingerprint,initiativeTieRuleText} from "./mechanics/group-initiative.js";
import {resolveGroupCombat} from "./mechanics/group-initiative-combat.js";
import {combatForAttacker,requiresOrdinaryAttackRules} from "./mechanics/attack-combat-context.js";
import {pathAttackStatChoices} from "./mechanics/path-attack-stat.js";
import {slingDoubleSixBonus} from "./mechanics/martial-path-bonuses.js";
import {previewSlingLongShot} from "./mechanics/sling-long-shot.js";
import { gripDamageBonus, shieldIgnored, boomerangReturns, whipParryPenalty, reachGrapplePowPenalty } from "./mechanics/special-weapons.js";
import { planRest, restFoodMinimum } from "./mechanics/rest.js";
import { physiologyTraits } from "./mechanics/physiology-traits.js";
import { bodyTraits } from "./mechanics/body-traits.js";
import {sensoryMysticTraits,facetedRange} from "./mechanics/sensory-mystic-traits.js";
import { inspectTraitSelections } from "./mechanics/trait-selection.js";
import { initiativeTraitDice } from "./mechanics/attribute-traits.js";
import { isStandaloneTechnique } from "./mechanics/technique-kind.js";
import {previewFoodUse,foodUseInActiveCombat} from "./mechanics/source-consumables.js";
import {previewFocusAttunement} from "./mechanics/focus-rules.js";
import { HKActor } from "./documents/actor.js";
import { HKItem } from "./documents/item.js";
import { HKCombat } from "./documents/combat.js";
import { HKCombatant } from "./documents/combatant.js";
import { HKBugSheet } from "./sheets/actor-sheet.js";
import { HKWeaponSheet, HKArmorSheet, HKGenericItemSheet } from "./sheets/item-sheets.js";
import { HKContentImporter,registerImportCreationBackups } from "./content/importer.js";
import {openCharacterWizard} from "./ui/character-wizard.js";
import {openBookNpc} from "./ui/book-npc.js";
import {openIncomingDefense,openAttackReactionMenu} from "./ui/incoming-defense.js";
import {bindCounterattackApproval} from "./ui/counterattack-approval.js";
import {checkRecordedDefense,defenseResponses,reactionAttackFromMessage} from "./actions/defense-action.js";
import {applyDamageBatch,planDamageConsequence,publishDamageReceipts} from "./actions/damage-action.js";
import {resolveGrappleAction} from "./actions/grapple-action.js";
import {rollCheckAction} from "./actions/check-action.js";
import {activateBombardierFall,areaTargetMatches,areaTargetsFromMessage,isBombardierFall} from "./actions/area-action.js";
import {applyHealingPollen,castHealingPollen,POLLEN_ID} from "./actions/pollen-action.js";
import {castEntangle,ENTANGLE_ID,escapeEntangle,resolveEntangle} from "./actions/entangle-action.js";
import {castCharge,resolveCharge} from "./actions/charge-action.js";
import {useGroundDash} from "./actions/ground-dash-action.js";
import {useSpeedAction,useEquipmentSpeed,preventUnaccountedTurnMove} from "./actions/speed-action.js";
import {removeImbalance,setImbalance} from "./actions/imbalance-action.js";
import {chooseCriticalState} from "./actions/critical-state-action.js";
import {focusSoul,resolveSoulFocusForTurn} from "./actions/soul-focus-action.js";
import {focusArt,resolveArtFocusForTurn,discardArtFocus,recordManualArt,closeArtAugment} from "./actions/art-focus-action.js";
import {BLEEDING_PATH,resolveBleedingTurn} from "./actions/bleeding-action.js";
import {STANDARD_OD_PATH} from "./mechanics/standard-delayed-state.js";
import {resolveStandardODTurn,validStandardODReceipt,manageStandardOD,burnStandardOD} from "./actions/standard-delayed-action.js";
import {BLOOM_CHARGE_ID} from "./mechanics/spell-long-shot.js";
import {preventEntangledMovement} from "./mechanics/entanglement.js";
import {actionMessageFlag,actionFromMessage,beginAction,configureAction,commitActionCost,resolveAction,publishAction,recordActionResolution} from "./actions/action-engine.js";
import {sceneTurnForActor} from "./mechanics/scene-turn.js";
import {tokenDistanceInSpaces} from "./mechanics/square-range.js";
import {renderActionChatCard,bindActionChatCard} from "./actions/action-chat-card.js";
import {beginWeaponAttackAction,configureWeaponAttackAction,resolveWeaponAttackAction,publishWeaponAttackAction} from "./actions/attack-action.js";
import { syncApprovedIcons,registerApprovedIconBackups } from "./content/approved-icon-sync.js";
import { syncApprovedDescriptions,registerApprovedDescriptionBackups } from "./content/approved-description-sync.js";
import {previewWorldReadiness} from "./content/world-readiness.js";
import {registerFoundationReadinessMenu} from "./ui/foundation-check.js";
import {terrainMovementPreview} from "./mechanics/movement-defense-traits.js";
import {jumpActionPreview,defensiveRollPreview} from "./mechanics/contextual-actions.js";
import {outerLayerDefensePreview,resilientStatusPreview,poisonDefensePreview} from "./mechanics/defense-status-previews.js";
import { syncDocumentedEquipment,registerDocumentedEquipmentBackups } from "./content/documented-equipment-sync.js";
import { registerWorldContentBackups } from "./content/library-sync-backup.js";
import { registerManualActorBackups } from "./content/manual-actor-backup.js";

function n(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function esc(value) {
  const div = document.createElement("div");
  div.textContent = String(value ?? "");
  return div.innerHTML.replaceAll('"',"&quot;").replaceAll("'","&#39;");
}

function asBool(value) {
  return value === true || value === "true" || value === 1 || value === "1";
}

async function actorFromUuid(uuid) {
  if (!uuid) return null;
  const doc = await fromUuid(uuid);
  if (doc instanceof Actor) return doc;
  if (doc?.actor instanceof Actor) return doc.actor;
  return null;
}

function uniqueActors(actors) {
  const map = new Map();
  for (const actor of actors.filter(Boolean)) map.set(actor.uuid, actor);
  return Array.from(map.values());
}

const pendingDamage = new Set();
const pendingActorDamage = new Set();
const pendingResourceWrites = new Set();
function acquireResourceWrite(actor){
  const key=actor?.uuid;
  if(actor?.isOwner!==true||resourceWriteBusy(key,pendingResourceWrites,pendingActorDamage,pendingAttackStamina,pendingTurnStamina))return null;
  pendingResourceWrites.add(key);return key;
}
const actionResourceLocks = {
  acquireResourceWrite,
  releaseResourceWrite: key => pendingResourceWrites.delete(key)
};
const pendingTurnStamina = new Set();
const pendingAttackStamina = new Set();
const pendingGrapple = new Set();
let pendingGroupInitiative = false;
function combatantFor(actor,token=null){
  const list=Array.from(game.combat?.combatants??[]);
  const tokenId=token?.document?.id??token?.id;
  if(tokenId)return list.find(c=>c.tokenId===tokenId&&c.actor?.uuid===actor?.uuid)??null;
  const matches=list.filter(c=>c.actor?.uuid===actor?.uuid);
  return matches.length===1?matches[0]:null;
}

function controlledTokenForActor(actor) {
  const controlled = canvas?.tokens?.controlled ?? [];
  return controlled.find(t => t.actor?.uuid === actor?.uuid) ?? actor?.getActiveTokens(true, true)?.[0] ?? null;
}

function selectedTargetActors() {
  const targeted = Array.from(game.user.targets ?? []).map(t => t.actor).filter(Boolean);
  const controlled = Array.from(canvas?.tokens?.controlled ?? []).map(t => t.actor).filter(Boolean);
  return { targeted: uniqueActors(targeted), controlled: uniqueActors(controlled) };
}

export const HK = {
  sizeTemplates: {
    small: { key: "small", label: "Мелкий", size: "small", stats: { pow: 2, insight: 3, shell: 3, grace: 4 }, pools: { heart: 6, stam: 3, soul: 3 }, meta: { speed: 7, hunger: -1, hungerStart: -1, hungerMax: 15, fright: 1, appeal: 1.5, marks: 3 } },
    medium: { key: "medium", label: "Средний", size: "medium", stats: { pow: 3, insight: 3, shell: 3, grace: 3 }, pools: { heart: 7, stam: 3, soul: 3 }, meta: { speed: 6, hunger: 4, hungerStart: 4, hungerMax: 20, fright: 1, appeal: 1, marks: 3 } },
    large: { key: "large", label: "Большой", size: "large", stats: { pow: 4, insight: 3, shell: 4, grace: 2 }, pools: { heart: 8, stam: 3, soul: 3 }, meta: { speed: 5, hunger: 9, hungerStart: 9, hungerMax: 25, fright: 1.5, appeal: 1, marks: 3 } }
  },

  itemTypes: ["weapon", "shield", "armor", "focus", "condition", "trait", "path", "art", "spell", "charm", "consumable", "gear"],
  itemTypeLabels: { weapon: "HKRPG.Weapon", shield: "HKRPG.Shield", armor: "HKRPG.Armor", focus: "HKRPG.Focus", condition: "HKRPG.Condition", trait: "HKRPG.Trait", path: "HKRPG.Path", art: "HKRPG.Art", spell: "HKRPG.Spell", charm: "HKRPG.Charm", consumable: "HKRPG.Consumable", gear: "HKRPG.Gear" },
  statLabels: { pow: "Мощь", grace: "Грация", shell: "Панцирь", insight: "Проницательность" },
  skillLabels: { soldier: "Солдат", scout: "Разведчик", lore: "Лор", craft: "Ремесло", survival: "Выживание", social: "Общение" },

  content: HKContentImporter,
  effectiveStat,
  effectiveStatHalf,
  checkStatDice,
  conditionalTraitModifiers,
  effectiveSkill,
  effectivePoolMax,
  effectiveMeta,

  distancePenalty(extraSquares) { return Math.max(0, Math.floor(Number(extraSquares) || 0)); },
  clampNumber(value, min = 0, max = Number.POSITIVE_INFINITY) { const parsed = Number(value); return Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : min; },
  sizeTemplateOptions() { return Object.values(HK.sizeTemplates).map(template => ({ key: template.key, label: template.label })); },

  async applySizeTemplate(actor, key = "medium") {
    const template = HK.sizeTemplates[key] ?? HK.sizeTemplates.medium;
    const updates = {
      "system.builder.sizeTemplate": template.key,
      "system.meta.size": template.size,
      "system.meta.speed": template.meta.speed,
      "system.meta.hunger": template.meta.hunger,
      "system.meta.fright": template.meta.fright,
      "system.meta.appeal": template.meta.appeal,
      "system.meta.marks.value": template.meta.marks,
      "system.meta.marks.max": template.meta.marks,
      "system.pools.heart.value": template.pools.heart,
      "system.pools.heart.max": template.pools.heart,
      "system.pools.soul.value": template.pools.soul,
      "system.pools.soul.max": template.pools.soul,
      "system.pools.stam.value": template.pools.stam,
      "system.pools.stam.max": template.pools.stam,
      "system.pools.satiety.max": Math.max(10, template.meta.hunger),
      "system.stats.pow.value": template.stats.pow,
      "system.stats.pow.half": 0,
      "system.stats.grace.value": template.stats.grace,
      "system.stats.grace.half": 0,
      "system.stats.shell.value": template.stats.shell,
      "system.stats.shell.half": 0,
      "system.stats.insight.value": template.stats.insight,
      "system.stats.insight.half": 0
    };
    await actor.update(updates);
    ui.notifications.info(`HKRPG: применён шаблон размера «${template.label}».`);
    return updates;
  },

  async syncActorMaximums(actor) {
    if(!actor?.isOwner)return ui.notifications.warn("Нет прав на персонажа.");
    if(!inspectTraitSelections(actor).hungerComplete)return ui.notifications.warn("HKRPG: определите Голод всех черт, прежде чем синхронизировать запасы.");
    const key=acquireResourceWrite(actor);
    if(!key)return ui.notifications.warn("HKRPG: другая операция с запасами уже выполняется.");
    try{
      const plan=planPoolReconciliation(actor);
      if(!plan.ok)return ui.notifications.warn("HKRPG: запасы не проверены ("+plan.reason+").");
      if(!Object.keys(plan.updates).length)return {};
      const details=Object.entries(plan.updates).map(([path,value])=>{
        const pool=path.split(".")[2],labels={heart:"Сердца",soul:"Душа",stam:"Выносливость",satiety:"Сытость",supplies:"Припасы",essence:"Эссенция"};
        return labels[pool]+": "+plan.before[pool]+" → "+value;
      }).join("; ");
      const accepted=await Dialog.confirm({title:"HKRPG: уменьшение текущих запасов",
        content:"<p>"+esc(details)+"</p><p>Проверьте, не является ли превышение временным запасом или особым эффектом. Базовые максимумы не меняются. Отмена ничего не списывает.</p>",defaultYes:false});
      if(!accepted)return false;
      if(!inspectTraitSelections(actor).hungerComplete||!resourcePlanCurrent(actor,plan))
        return ui.notifications.warn("HKRPG: запасы или максимумы изменились. Повторите предпросмотр.");
      const result=await commitResourcePlan(actor,plan);
      if(!result.ok)return ui.notifications.warn("HKRPG: изменение запасов не подтверждено ("+result.reason+"). Проверьте данные перед повтором.");
      ui.notifications.info("HKRPG: подтверждённое уменьшение запасов выполнено.");
      return plan.updates;
    }finally{pendingResourceWrites.delete(key);}
  },

  _resultsFromRoll(roll) { const term = roll.terms?.find(t => Array.isArray(t?.results)); return term?.results?.map(r => r.result) ?? []; },
  countSuccesses(roll,successAt=5) { return HK._resultsFromRoll(roll).filter(v => v >= successAt).length; },
  hasSix(roll) { return HK._resultsFromRoll(roll).some(v => v === 6); },

  rollCheck(actor, { statKey, skillKey = null, proficiencyKey = null } = {}) {
    const currentCombat = () => [game.combats?.viewed, game.combat].find(combat =>
      combat?.started && combat.id &&
      Array.from(combat.combatants ?? []).some(combatant => combatant.actor?.uuid === actor?.uuid)
    ) ?? null;
    return rollCheckAction(HK, actor, { statKey, skillKey, proficiencyKey, currentCombat });
  },

  async rollPool({ dice, speaker, flavor, successAt=5 }) {
    const d = Math.max(0, Math.floor(Number(dice) || 0));
    const roll = await (new Roll(d > 0 ? `${d}d6` : "0")).evaluate();
    const succ = HK.countSuccesses(roll,successAt);
    const message=await roll.toMessage({ speaker, flavor: `${flavor} | успехов: ${succ}` });
    return { roll, succ, message };
  },

  async rerollOneFailureFromHalf({ roll, speaker, label }) {
    const term = roll.terms?.find(t => Array.isArray(t?.results));
    const idx = term?.results?.findIndex(r => r.result < 5) ?? -1;
    if (idx < 0) return HK.countSuccesses(roll);
    const rr = await (new Roll("1d6")).evaluate();
    const old = term.results[idx].result;
    term.results[idx].result = Math.max(old, rr.total);
    const succ = HK.countSuccesses(roll);
    await rr.toMessage({ speaker, flavor: `Переброс (.5 ${label}): ${old} → ${rr.total}. Итог успехов: ${succ}` });
    return succ;
  },

  async rerollFailedDice({roll,count,speaker,label,successAt=5}) {
    const term=roll.terms?.find(t=>Array.isArray(t?.results));
    const values=term?.results?.map(r=>r.result)??[];
    for(const idx of rerollIndices(values,count,successAt)){
      const rr=await(new Roll("1d6")).evaluate();
      term.results[idx].result=Math.max(values[idx],rr.total);
      await rr.toMessage({speaker,flavor:`Переброс (${label}): ${values[idx]} → ${rr.total}; сохранён ${term.results[idx].result}`});
    }
    return HK.countSuccesses(roll,successAt);
  },

  getSquaresBetween(tokenA, tokenB) {
    return tokenDistanceInSpaces(canvas?.grid,tokenA,tokenB);
  },

  getEquippedArmor(actor) {
    return selectEquippedArmor(actor.items);
  },

  sumConditionModifier(actor, key) {
    return sumActiveConditionModifier(actor.items,key)
      + grappledPenalty(key,Boolean(actor.system?.combat?.statuses?.grappled));
  },

  async applyAttackDamageToActor(targetActor, payload = {}, {beforeWrite=null,defenseReply=null,bleedingReceipt=null,standardODReceipt=null,artDefense=null} = {}) {
    if (!targetActor) return ui.notifications.warn("Не выбран получатель урона.");
    if(!validateDamageInput(payload))return ui.notifications.warn("Некорректная величина урона, стоимость защиты или ID операции.");
    const operationContext=damageOperationContext(game,targetActor);
    if(!damageAuthority(game,targetActor,payload.messageId,operationContext))return ui.notifications.warn("Нет полномочий применить этот урон: карточки обрабатывает активный Мастер.");
    if(payload.restrictedTargetUuid&&payload.restrictedTargetUuid!==targetActor.uuid)return ui.notifications.warn("Этот бросок получил особый переброс против другой цели.");
    if(damageAlreadyApplied(targetActor,payload.messageId))return ui.notifications.warn("Урон из этой карточки уже применён.");
    const lock=String(targetActor.uuid??"");
    if(!lock)return ui.notifications.warn("У цели нет устойчивого UUID; урон не применён.");
    if(resourceWriteBusy(lock,pendingActorDamage,pendingResourceWrites,pendingAttackStamina,pendingTurnStamina))return ui.notifications.warn("Этот жук уже получает урон; дождитесь завершения обработки предыдущей атаки.");
    pendingActorDamage.add(lock);
    try{

    if(artDefense&&(!payload.messageId||!defenseReply||typeof beforeWrite!=="function"||!beforeWrite()||!game.user?.isGM))return ui.notifications.warn("Искусство Реакции требует проверенного ответа защиты.");
    const rawDamage = payload.amount;
    const defenseCost=payload.defenseCost??0;
    const requestedPool=payload.targetPool??"heart";
    if(requestedPool!=="heart"&&!game.user?.isGM)
      return ui.notifications.warn("Урон по отдельному запасу подтверждает Мастер.");
    const beforePool=previewDamagePools(targetActor,{damage:0,defenseCost,defenseGlory:payload.defenseGlory,requestedPool});
    if(!beforePool.allowed)
      return ui.notifications.warn("Урон не применён: "+beforePool.reason+". Требуется проверка Мастера.");
    const damageType = String(payload.damageType ?? "physical");
    const damageSubtype=String(payload.damageSubtype??"");
    const ignoreDR = Math.max(0, n(payload.ignoreDR));
    const sourceName = String(payload.sourceName ?? "атака");
    const degradeArmor = asBool(payload.degradeArmor);
    // Older saved chat cards stored only a Boolean; treat them as one six.
    const attackSixes=Math.max(0,Math.floor(n(payload.attackSixes, degradeArmor?1:0)));

    const captureDefense=()=>{
      const armor=HK.getEquippedArmor(targetActor);
      const softBody=bodyTraits(targetActor.items,targetActor.system).softBody;
      const resistance=previewDamageResistances(targetActor,{category:damageType,subtype:damageSubtype,armor:armor?.system});
      const defense=defenseProfile({damageType,damageSubtype,resistanceDice:resistance.resistanceDice,armor:armor?.system,shell:HK.effectiveStat(targetActor,"shell"),shellHalf:HK.effectiveStatHalf(targetActor,"shell"),
        modifier:HK.sumConditionModifier(targetActor,"defenseDiceDelta")+conditionalTraitModifiers(targetActor).soakDice+(artDefense?.soakBonus??0),soakPenalty:payload.soakPenalty,ignoreDR,ignoreArmorAbsorb:asBool(payload.ignoreArmorAbsorb),softBody});
      const absorption=Math.max(0,HK.effectiveMeta(targetActor,"absorption"));
      const durability=armor?n(armor.system?.defense?.durability?.value):null;
      const wear=Boolean(rawDamage>0&&degradeArmor&&armor&&modifiedArmorWear({armor:armor.system,damageType,damageSubtype,attackSixes}).wear);
      return {armor, snapshot:{armorId:armor?.id??null,durability,wear,defense,resistance,absorption}};
    };
    const initialDefense=captureDefense();
    const {armor}=initialDefense;
    const {defense,resistance,absorption}=initialDefense.snapshot;
    const targetDR=defense.dr;
    let absorbSucc=0;
    if(rawDamage>0&&defense.dice>0){
      const speaker=ChatMessage.getSpeaker({actor:targetActor});
      const absorbThreshold=n(payload.absorbThreshold)===4?4:5;
      const res=await HK.rollPool({dice:defense.dice,speaker,successAt:absorbThreshold,flavor:`Впитывание: ${targetActor.name} (${defense.dice}d6, броня +${defense.armorDice}; успех ${absorbThreshold}+)`});
      absorbSucc=await HK.rerollFailedDice({roll:res.roll,count:defense.rerolls,speaker,label:"Впитывание",successAt:absorbThreshold});
    }
    if(!damageAuthority(game,targetActor,payload.messageId,operationContext))
      return ui.notifications.warn("Полномочия изменились во время броска; урон не применён.");
    if(!sameDamageDefense(initialDefense.snapshot,captureDefense().snapshot))
      return ui.notifications.warn("Защита цели изменилась во время броска; урон не применён. Повторите после проверки Мастера.");
    const consequence=planDamageConsequence(targetActor,{
      beforePool,requestedPool,amount:rawDamage,defense,successes:absorbSucc,absorption,resistance
    });
    if(!consequence.ok)
      return ui.notifications.warn("Урон не применён: целевой запас или состояние изменились ("+
        consequence.reason+"). Повторите после проверки Мастера.");
    const {plan,damage:dealtDamage,afterDR,absorbed,vulnerabilityExtra}=consequence;
    if(damageAlreadyApplied(targetActor,payload.messageId))
      return ui.notifications.warn("Урон из этой карточки уже применён.");
    if(beforeWrite&&!beforeWrite())
      return ui.notifications.warn("Ответ защиты или карточка атаки изменились. Подтвердите результат заново.");
    const update={...plan.updates,...(artDefense?.updates??{})};
    if(bleedingReceipt)update[BLEEDING_PATH]=bleedingReceipt;
    if(standardODReceipt){
      if(!validStandardODReceipt(targetActor,standardODReceipt,payload))return ui.notifications.warn("HKRPG: запись ОУ изменилась.");
      update[STANDARD_OD_PATH]=standardODReceipt.state;
    }
    if(payload.messageId)update[`flags.hk-rpg.appliedDamage.${payload.messageId}`]=true;
    let updatedTarget;
    try{updatedTarget=await updateResourceFields(targetActor,update);}
    catch(error){
      console.error("HKRPG | damage write failed or uncertain",error);
      return ui.notifications.warn("Результат списания не подтверждён. Проверьте запасы и отметку карточки перед повтором.");
    }
    if(!confirmedDamageWrite(targetActor,update,payload.messageId)&&
       !(updatedTarget?.uuid===targetActor.uuid&&confirmedDamageWrite(updatedTarget,update,payload.messageId)))
      return ui.notifications.warn("Списание или отметка карточки не подтверждены. Проверьте запасы перед повтором.");

    let armorWear="none";
    if (initialDefense.snapshot.wear) {
      if (armor) {
        const dv = Math.max(0, n(armor.system?.defense?.durability?.value));
        const currentWear=captureDefense().snapshot;
        if(!damageAuthority(game,targetActor,payload.messageId,operationContext)||currentWear.armorId!==initialDefense.snapshot.armorId||currentWear.durability!==initialDefense.snapshot.durability||currentWear.wear!==initialDefense.snapshot.wear){
          armorWear="manual";
        }else if(dv>0){
          try{
            const updated=await armor.update({"system.defense.durability.value":dv-1});
            const liveArmor=updated?.uuid===armor.uuid?updated:armor;
            armorWear=liveArmor.system?.defense?.durability?.value===dv-1?"applied":"manual";
          }
          catch(error){
            armorWear="manual";
            console.error("HKRPG | armor wear failed after stamped damage; GM must check durability",error);
          }
        }
      }
    }
    if(armorWear==="manual")
      ui.notifications.warn("Урон учтён. Проверьте Прочность брони вручную.");

    const failures=await publishDamageReceipts({
      attackMessage:game.messages?.get?.(payload.messageId),defenseReply,actor:targetActor,
      attackMessageId:payload.messageId,damage:dealtDamage,plan,armorWear
    });
    if(failures.length){
      console.warn("HKRPG | damage saved; chat receipts are incomplete",failures);
      ui.notifications.warn("Запасы обновлены. Статус карточек требует проверки.");
    }

    const poolLabel={heart:"Сердца",stam:"Выносливость",soul:"Душа"}[plan.pool];
    const resistanceNote=resistance.resistanceDice?
      " Сопротивление "+resistance.resistanceDice+"d6 (совпавший вид урона).":"";
    const vulnerabilityNote=vulnerabilityExtra>0?
      " Уязвимость +"+vulnerabilityExtra+" невпитываемого урона.":"";
    const needsCriticalChoice=plan.pool==="heart"&&plan.next===0&&dealtDamage>0;
    const criticalNote=plan.updates[CRITICAL_STATE_PATH]?.mode==="dead"?" Жук погиб.":
      plan.critical&&plan.next===0?" При 0 Выносливости жук погибает. Старый статус сверяет Мастер.":
      needsCriticalChoice?" Сердца достигли 0. Мастер подтверждает состояние жука.":"";
    try{await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: targetActor }),
      ...(needsCriticalChoice?{flags:{"hk-rpg":{criticalTargetUuid:targetActor.uuid}}}:{}),
      content: `<div class="hk-chat-card"><h3>HKRPG: урон применён</h3><p><b>${esc(targetActor.name)}</b> получает <b>${dealtDamage}</b> урона от <b>${esc(sourceName)}</b>.</p><p class="hk-muted">Сырой урон: ${rawDamage}; после ПУ: ${afterDR}; ПУ: ${targetDR}; впитано: ${absorbSucc}; поглощено: ${absorbed} (показатель ${absorption}); ${poolLabel}: ${plan.previous} → ${plan.next}.${resistanceNote}${vulnerabilityNote}${criticalNote}</p>${needsCriticalChoice?'<button type="button" class="hk-chat-critical-state">Мастер: решить состояние жука</button>':""}</div>`
    });}catch(error){console.error("HKRPG | damage chat failed after saved Actor debit",error);}

    return { target: targetActor, rawDamage, afterDR, targetDR, absorbSucc, absorption,
      finalDamage:dealtDamage,vulnerabilityExtra,defenseCost,armorWear,
      resistanceDice:resistance.resistanceDice,damageSubtype,targetPool:plan.pool,previous:plan.previous,next:plan.next };
    }finally{pendingActorDamage.delete(lock);}
  },

  async applyAttackDamageToActors(targetActors, payload = {}) {
    const actors = uniqueActors(Array.isArray(targetActors) ? targetActors : [targetActors]);
    if (!actors.length) return ui.notifications.warn("Нет целей для применения урона.");
    const results = [];
    for (const actor of actors) results.push(await HK.applyAttackDamageToActor(actor, payload));
    return results;
  },

  async resolveShieldParry(actor,payload) {
    if(!Number.isInteger(payload.successes)||payload.successes<1||!Number.isInteger(payload.baseDamage)||!Number.isInteger(payload.invested))
      return ui.notifications.warn("Для парирования требуется новая карточка атаки.");
    if(payload.parryable!==true)return ui.notifications.warn("Эту атаку нельзя автоматически парировать обычным щитом.");
    const shields=actor.items.filter(i=>i.type==="shield"&&shieldUsable(i.system));
    if(!shields.length)return ui.notifications.warn("У цели нет экипированного пригодного щита.");
    let choice=null;
    await Dialog.prompt({title:"Парирование щитом: "+actor.name,
      content:`<p>Атака: ${payload.successes} успехов. Каждый успех парирования отменяет один успех атаки.</p><div class="form-group"><label>Щит</label><select id="hkParryShield">${shields.map(i=>`<option value="${esc(i.id)}">${esc(i.name)}</option>`).join("")}</select></div><div class="form-group"><label>Дополнительно вложить Выносливость</label><input id="hkParryInvest" type="number" min="0" max="${Math.max(0,n(actor.system?.pools?.stam?.value)-1)}" value="0"/></div><p>Базовый налог 1; учитываются тяжёлая броня и перегруз.</p>${n(payload.nonadjacentParryPenalty)>0?'<div class="form-group"><label>Атакующий находится не рядом</label><input id="hkWhipFar" type="checkbox"/></div>':""}`,
      label:"Парировать",rejectClose:false,callback:html=>{choice={id:html.find("#hkParryShield").val(),invested:Math.max(0,Math.floor(n(html.find("#hkParryInvest").val()))),adjacent:!html.find("#hkWhipFar").is(":checked")};}});
    if(!choice)return null;
    const shield=actor.items.get(choice.id);
    if(shield?.type!=="shield")return null;
    const armor=HK.getEquippedArmor(actor);
    const p=shieldParryProfile({shield:shield.system,pow:HK.effectiveStat(actor,"pow"),powHalf:HK.effectiveStatHalf(actor,"pow"),
      grace:HK.effectiveStat(actor,"grace"),graceHalf:HK.effectiveStatHalf(actor,"grace"),powDice:HK.checkStatDice(actor,"pow"),invested:choice.invested,ranged:payload.ranged===true,
      armorTax:armor?.system?.defense?.reactionStamTax,encumbranceTax:actor.system?.derived?.staminaSurcharge,modifier:HK.sumConditionModifier(actor,"defenseDiceDelta")-whipParryPenalty(payload,choice.adjacent)+artWaitingPenalty(actor)});
    if(!p.allowed||p.cost>n(actor.system?.pools?.stam?.value))return ui.notifications.warn("Парирование недоступно: проверьте щит и Выносливость.");
    const speaker=ChatMessage.getSpeaker({actor});
    const {roll}=await HK.rollPool({dice:p.dice,speaker,flavor:`Парирование ${shield.name}: ${p.dice}d6; налог ${p.tax}; вложено ${p.investment}`});
    const successes=await HK.rerollFailedDice({roll,count:p.rerolls,speaker,label:"Парирование"});
    const damage=resolvedParryDamage({baseDamage:payload.baseDamage,attackSuccesses:payload.successes,
      parrySuccesses:successes,attackerInvestment:payload.invested,capBonus:payload.damageCapBonus,
      cruel:payload.cruel===true,defenderExtraStamina:p.investment});
    const remaining=damage.remaining;
    await ChatMessage.create({speaker,content:`<p><b>${esc(actor.name)}</b>: парирование ${successes} успехов, атака ${payload.successes} → ${remaining}; ${remaining?"остаточный урон до защиты "+damage.amount:"атака полностью парирована"}${damage.cruelBonus?" (Жестокое: +1 при дополнительной Выносливости защитника)":""}. Расход Выносливости: ${p.cost} при применении результата.</p>`});
    return {...payload,amount:damage.amount,degradeArmor:remaining>0&&payload.degradeArmor,defenseCost:p.cost};
  },

  // GM checks owner-authored reaction rolls from the same attack and target.
  // No second roll, silent cost or automatic movement. On invalid data, fail
  // closed rather than silently applying the attack.
  async resolveRecordedDefense(targetActor,message,payload){
    return checkRecordedDefense({actor:targetActor,attackMessage:message,
      attack:payload,messages:game.messages,users:game.users});
  },

  async handleChatDamageButton(button, message) {
    // One authoritative GM client; players may still roll attacks.
    if(!game.user.isGM || game.users?.activeGM?.id!==game.user.id)
      return ui.notifications.warn("Урон из чата применяет активный Мастер.");
    if(!message?.id||!validDamageMessageId(message.id))return ui.notifications.warn("Не найдено сообщение атаки.");
    const saved=message.getFlag("hk-rpg","attackDamage");
    if(!saved)return ui.notifications.warn("Старая карточка атаки. Сделайте новый бросок.");
    const payload={...saved,messageId:message.id};
    const attackSnapshot=JSON.stringify(saved);
    if(saved.reflectionOrigin){
      const reflector=await actorFromUuid(saved.reflectionOrigin.actorUuid);
      if(!validReflectionMessage(reflector,message))return ui.notifications.warn("Перенаправление не подтверждено журналом исходной Реакции.");
    }
    const attackActionId=actionFromMessage(message)?.id??null;

    const mode = button.dataset.mode ?? "stored";
    let actors = [];
    const area = payload.area===true ? areaTargetsFromMessage(message) : null;
    const tokenForAreaActor = (targetArea, actorUuid) => (canvas?.tokens?.placeables??[]).find(token=>
      token.actor?.uuid===actorUuid&&areaTargetMatches(targetArea,token,canvas?.scene?.id));
    if(payload.area===true||mode==="area"){
      if(payload.area!==true||mode!=="area"||!area||canvas?.scene?.id!==area.sceneId)
        return ui.notifications.warn("Для обрушения откройте исходную сцену и используйте кнопку площадного действия.");
      const currentTargets=area.recipients.map(({actorUuid})=>tokenForAreaActor(area,actorUuid)?.actor);
      if(currentTargets.some(actor=>!actor))
        ui.notifications.warn("Некоторые исходные токены больше недоступны. Проверьте их последствия вручную.");
      actors=currentTargets.filter(actor=>actor&&!damageAlreadyApplied(actor,message.id));
      if(!actors.length) return ui.notifications.info("Среди доступных целей обрушения нет оставшихся для применения.");
    }
    if (mode === "stored") actors = [await actorFromUuid(saved.targetUuid)];
    if (mode === "targeted") actors = selectedTargetActors().targeted;
    if (mode === "controlled") actors = selectedTargetActors().controlled;
    if(mode==="choose"||mode==="choose-parry"){
      const tokens=(canvas?.tokens?.placeables??[]).filter(token=>token.actor?.uuid&&token.document?.uuid&&
        (!payload.restrictedTargetUuid||token.actor.uuid===payload.restrictedTargetUuid)&&
        !damageAlreadyApplied(token.actor,message.id));
      if(!tokens.length)return ui.notifications.warn("На сцене нет доступных получателей для этой карточки.");
      const options=tokens.map(token=>{
        const replies=defenseResponses(game.messages,message.id,token.actor.uuid).length;
        const note=replies===1?" · есть ответ защиты":replies>1?" · несколько ответов защиты":"";
        const label=esc(token.name)+" ("+esc(token.document.id?.slice(-4)??token.id?.slice(-4))+")"+note;
        return `<option value="${esc(token.document.uuid)}">${label}</option>`;
      }).join("");
      let uuid=null;
      await Dialog.prompt({title:"Получатель урона",
        content:`<div class="form-group"><label>Токен на сцене</label><select id="hkDamageTarget">${options}</select></div>`,
        label:mode==="choose-parry"?"Выбрать для парирования":"Применить урон",rejectClose:false,callback:html=>{uuid=html.find("#hkDamageTarget").val();}});
      if(!uuid)return;
      const selected=tokens.find(token=>token.document.uuid===uuid);
      if(!selected||!canvas?.tokens?.placeables?.includes(selected))
        return ui.notifications.warn("Выбранный токен больше не доступен на сцене.");
      actors=[selected.actor];
    }

    actors = uniqueActors(actors.filter(Boolean));
    if (!actors.length) return ui.notifications.warn("Нет цели. Выбери токен или назначь Target, затем нажми кнопку в чате снова.");
    const outcomes=await applyDamageBatch(actors,async actor=>{
      if(!damageAuthority(game,actor,message.id)){
        ui.notifications.warn("Активный Мастер изменился. Урон цели не применён.");
        return {status:"authority-changed"};
      }
      if(payload.restrictedTargetUuid&&payload.restrictedTargetUuid!==actor.uuid){
        ui.notifications.warn("Этот бросок привязан к другой цели.");
        return {status:"restricted"};
      }
      const lock=message.id+":"+actor.uuid;
      if(pendingDamage.has(lock)||damageAlreadyApplied(actor,message.id)){
        ui.notifications.warn("Урон из этой карточки уже применён к "+actor.name+" или обрабатывается.");
        return {status:damageAlreadyApplied(actor,message.id)?"already-applied":"pending"};
      }
      pendingDamage.add(lock);
      try{
        // Target-linked owner response wins over the old GM-only shield option.
        // Post-roll target declaration: the response belongs to its Actor,
        // never to the attacker\'s provisional Target at roll time.
        const recorded=await HK.resolveRecordedDefense(actor,message,payload);
        if(recorded.kind==="invalid"){
          ui.notifications.warn("HKRPG: ответ защиты требует проверки Мастера ("+recorded.reason+"). Урон не применён.");
          return {status:"invalid-defense"};
        }
        let resolved;
        if(recorded.kind==="resolved"){
          if(recorded.artDefense&&!await Dialog.confirm({title:"Искусство Реакции: "+recorded.artDefense.name,
            content:"<p>Подтвердите реальный триггер и объявленную цель. Расход Выносливости "+recorded.payload.defenseCost+
             " и журнал Искусства будут записаны вместе с результатом атаки. "+(recorded.artDefense.soakBonus?"Впитывание +"+recorded.artDefense.soakBonus+" кубиков.":recorded.artDefense.reflection?"После исходного урона создаётся перенаправленная атака с первоначальными успехами.":"Перенаправления нет: парирование без успехов.")+"</p>",defaultYes:false}))return {status:"cancelled"};
          if(area&&recorded.method==="dodge"){
            const confirmed=await Dialog.confirm({
              title:"Уклонение от обрушения: "+actor.name,
              content:"<p>Подтвердите, что жук выполнил обязательное перемещение на 1 клетку и Дисбаланс учтён. При отмене эта цель останется ожидающей.</p>",
              defaultYes:false
            });
            if(!confirmed)return {status:"cancelled"};
          }
          resolved=recorded.payload;
        }
        else if(mode==="choose-parry")resolved=await HK.resolveShieldParry(actor,payload);
        else{
          {
            const confirm=await Dialog.confirm({
             title:"Реакция не получена: "+actor.name,
             content:"<p>Для этой цели не найден ответ защиты. Применить атаку без реакции?</p><p>Отмена оставит запасы без изменений. Защищающийся может открыть меню правой кнопкой по числу успехов атаки.</p>",
             defaultYes:false});
            if(!confirm)return {status:"cancelled"};
          }
          resolved=payload;
        }
        if(!resolved||typeof resolved!=="object"||!Number.isFinite(resolved.amount))return {status:"cancelled"};
        const replySnapshot=JSON.stringify(recorded.response);
        const beforeWrite=()=>{
          const live=game.messages?.get?.(message.id);
          if(!live||JSON.stringify(live.getFlag("hk-rpg","attackDamage"))!==attackSnapshot||
             (actionFromMessage(live)?.id??null)!==attackActionId)return false;
          if(area){
            const liveArea=areaTargetsFromMessage(live);
            if(JSON.stringify(liveArea)!==JSON.stringify(area)||!tokenForAreaActor(liveArea,actor.uuid))return false;
          }
          const current=checkRecordedDefense({actor,attackMessage:live,attack:payload,
            messages:game.messages,users:game.users});
          return current.kind===recorded.kind&&current.reply?.id===recorded.reply?.id&&
            JSON.stringify(current.response)===replySnapshot&&JSON.stringify(current.artDefense)===JSON.stringify(recorded.artDefense);
        };
        if(!beforeWrite()){
          ui.notifications.warn("Ответ защиты или карточка атаки изменились. Подтвердите результат заново.");
          return {status:"changed"};
        }
        const result=await HK.applyAttackDamageToActor(actor,resolved,{
          beforeWrite,defenseReply:recorded.reply,artDefense:recorded.artDefense??null
        });
        if(result?.target?.uuid===actor.uuid&&recorded.artDefense?.reflection){
          const reflected=await publishArtReflection(actor,message.id,recorded.reply.id);
          if(!reflected.ok)ui.notifications.warn("Исходная атака учтена. Восстановите перенаправление с карточки защиты: "+reflected.reason);
        }
        return {status:result?.target?.uuid===actor.uuid?"applied":"unconfirmed",result};
      }
      finally{pendingDamage.delete(lock);}
    });
    const unexpected=outcomes.filter(outcome=>outcome.error);
    if(unexpected.length){
      console.error("HKRPG | target damage processing interrupted",unexpected.map(outcome=>outcome.error));
      ui.notifications.warn("Часть результатов не подтверждена. Проверьте запасы и отметки целей перед повтором.");
    }
    if(outcomes.length>1){
      const count=outcomes.filter(outcome=>outcome.status==="applied").length;
      ui.notifications.info(`Подтверждены результаты для ${count} из ${outcomes.length} выбранных целей.`);
    }
    return outcomes.filter(outcome=>Object.hasOwn(outcome,"result")).map(outcome=>outcome.result);
  },

  async confirmGrappleFromChat(message){
    if(!game.user?.isGM||(game.users.activeGM&&game.users.activeGM.id!==game.user.id))
      return ui.notifications.warn("Подтверждать захват может только активный Мастер.");
    if(actionFromMessage(message)?.kind==="grapple"){
      return resolveGrappleAction(message,{
        actorFromUuid,acquireResourceWrite,releaseResourceWrite:key=>pendingResourceWrites.delete(key)
      });
    }
    const saved=message?.getFlag("hk-rpg","grappleAttack");
    if(!message?.id||!saved?.targetUuid||!saved.attackerUuid||!Number.isInteger(saved.attackSuccesses)||saved.attackSuccesses<1)
      return ui.notifications.warn("В карточке захвата нет однозначной цели или успехов.");
    const target=await actorFromUuid(saved.targetUuid);
    if(!target||target.uuid!==saved.targetUuid)
      return ui.notifications.warn("Связанная цель захвата больше недоступна.");
    const lock=message.id+":"+target.uuid;
    if(pendingGrapple.has(lock))return ui.notifications.warn("Этот захват уже обрабатывается.");
    pendingGrapple.add(lock);
    try{
      if(target.getFlag("hk-rpg","appliedGrapples")?.[message.id])
        return ui.notifications.warn("Эта карточка захвата уже была разрешена.");
      if(target.system?.combat?.statuses?.grappled)
        return ui.notifications.warn("Цель уже схвачена. Освободите её до нового захвата.");
      let defense=null;
      await Dialog.prompt({title:"Подтверждение захвата: "+target.name,
        content:'<p>Атака набрала '+saved.attackSuccesses+
          ' успех(ов). Сначала разрешите защитную реакцию цели, затем укажите число отменённых успехов.</p>'+
          '<div class="form-group"><label>Успехи защиты</label><input id="hkGrappleDefense" type="number" min="0" max="'+
          saved.attackSuccesses+'" value="0"/></div>'+
          '<p>При отсутствии оставшихся успехов статус не накладывается; урона нет.</p>',
        label:"Разрешить результат",rejectClose:false,
        callback:html=>{defense=Number(html.find("#hkGrappleDefense").val());}
      });
      if(defense===null)return null;
      const result=await confirmGrapple({target,attackMessageId:message.id,payload:saved,defenseSuccesses:defense});
      if(!result.ok)return ui.notifications.warn("Захват не применён: "+result.reason);
      await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:target}),
        content:'<div class="hk-chat-card"><h3>Результат захвата</h3><p>'+
          esc(target.name)+(result.caught?' схвачен. Осталось успехов: '+result.remaining+
          '. Штраф −1 к атаке/защите; самостоятельное перемещение запрещено.':
          ' защитился от захвата. Наложения состояния нет.')+'</p></div>'});
      return result;
    }finally{pendingGrapple.delete(lock);}
  },

  async escapeGrapple(actor){
    if(!actor?.isOwner)return ui.notifications.warn("Нет прав на персонажа.");
    const active=actor.system?.combat?.statuses?.grappled;
    if(!active)return ui.notifications.warn("Персонаж не схвачен.");
    const turn=sceneTurnForActor(actor);
    if(!turn)return ui.notifications.warn("Попытка освобождения доступна в свой ход в начатом бою. Спорные случаи решает Мастер.");
    const initialStatus=JSON.stringify(active);
    const lock="escape:"+actor.uuid;
    if(pendingGrapple.has(lock))return ui.notifications.warn("Освобождение уже обрабатывается.");
    pendingGrapple.add(lock);
    let resourceLock=null;
    let paid=false;
    try{
      let selection=null;
      const maxExtra=Math.max(0,(staminaAvailability(actor).total??0)-1);
      await Dialog.prompt({title:"Попытка освобождения: "+actor.name,
        content:'<p>По книге (с. 117) попытка стоит 1 Выносливость; можно вложить больше. '+
          (active.escapeRequired!==null?'Из сети требуется '+active.escapeRequired+' успех(ов).':
            'Обычный захват требует состязания с Мощью схватившего; решение подтверждает мастер.')+
          '</p><div class="form-group"><label>Проверка</label><select id="hkEscapeStat">'+
          '<option value="pow">Мощь</option><option value="grace">Грация</option></select></div>'+
          '<div class="form-group"><label>Дополнительно вложить Выносливость (0..'+maxExtra+
          ')</label><input type="number" id="hkEscapeExtra" min="0" max="'+maxExtra+'" value="0"/></div>',
        label:"Потратить Выносливость и бросить",rejectClose:false,
        callback:html=>selection={stat:html.find("#hkEscapeStat").val(),
          extraStamina:Number(html.find("#hkEscapeExtra").val())}});
      if(!selection)return null;
      const preview=previewEscape(actor,selection);
      if(!preview.valid)return ui.notifications.warn("Освобождение недоступно: "+preview.reason);
      const glory=await chooseGloryStamina(actor,preview.cost);
      if(glory===null)return null;
      resourceLock=acquireResourceWrite(actor);
      if(!resourceLock)return ui.notifications.warn("Запасы жука заняты другой операцией.");
      if(sceneTurnForActor(actor,turn.token)?.scope!==turn.scope||
         JSON.stringify(actor.system?.combat?.statuses?.grappled)!==initialStatus)
        return ui.notifications.warn("Ход или захват изменился. Откройте попытку заново.");
      const started=beginAction({kind:"escape",actor,target:{mode:"assigned",selectedUuid:actor.uuid,sceneId:turn.sceneId},
        context:{turnScope:turn.scope,attackMessageId:active.attackMessageId}});
      if(!started.ok)return null;
      const {action}=started;
      configureAction(action,{costs:{stam:preview.cost-glory,...(glory?{gloryStam:glory}:{})},
        parameters:{stat:selection.stat,invested:selection.extraStamina}});
      const debit=await commitActionCost(action,{
        perform:()=>spendEscapeStamina(actor,preview,{glorySpend:glory}),
        confirm:result=>result?.ok===true
      });
      if(!debit.ok)return ui.notifications.warn("Расход освобождения не подтверждён. Сверьте запасы жука перед повтором.");
      paid=true;
      const dice=Math.max(0,Math.floor(HK.checkStatDice(actor,selection.stat))+selection.extraStamina+conditionalTraitModifiers(actor).statDice+artWaitingPenalty(actor));
      const speaker=ChatMessage.getSpeaker({actor});
      const result=await HK.rollPool({dice,speaker,flavor:"Освобождение: "+actor.name+
        " ("+selection.stat+" "+dice+"d6; Выносливость "+preview.cost+")"});
      let successes=result.succ;
      if(HK.effectiveStatHalf(actor,selection.stat))
        successes=await HK.rerollOneFailureFromHalf({roll:result.roll,speaker,label:"Освобождение"});
      const outcome=await finishEscape(actor,{status:preview.status,successes});
      if(!outcome.ok)return ui.notifications.warn("Попытка оплачена. Мастер сверяет бросок и состояние захвата.");
      resolveAction(action,{successes,opposed:outcome.opposed,escaped:outcome.escaped});
      publishAction(action,{awaitingResolution:outcome.opposed});
      await ChatMessage.create({speaker,
        flags:{"hk-rpg":{
          action:actionMessageFlag(action),
          ...(outcome.opposed?{grappleEscapeAttempt:{
            attackerUuid:preview.status.attackerUuid,targetUuid:actor.uuid,
            attackMessageId:preview.status.attackMessageId,escapeSuccesses:successes,
            escapeStat:selection.stat,spentStamina:preview.cost,glorySpend:glory
          }}:{}),
          ...(preview.status.cruelEscape===true?{attackDamage:{
            amount:2,damageType:"physical",targetUuid:actor.uuid,restrictedTargetUuid:actor.uuid,
            sourceName:"Жестокое: освобождение из "+preview.status.weaponName,
            ignoreDR:0,ignoreArmorAbsorb:false,degradeArmor:false,
            attackSixes:0,soakPenalty:0,absorbThreshold:5
          }}:{})
        }},
        content:renderActionChatCard({action,title:"Освобождение: "+actor.name,
          bodyHtml:'<p>Успехов: '+successes+'.</p>'+(outcome.opposed?
            '<p>Схвативший может сопротивляться Мощью и вложить Выносливость.</p>':
            outcome.escaped?'<p>Захват снят.</p>':'<p>Захват сохраняется.</p>'),
          notes:preview.status.cruelEscape?["«Жестокое»: 2 впитываемого физического урона за попытку, при любом результате."]:[],
          buttons:[
            ...(outcome.opposed?[{action:"escape-resolve",label:"Мастер: разрешить сопротивление",visibility:"gm"}]:[]),
            ...(preview.status.cruelEscape?[{action:"attack-apply",label:"Мастер: применить 2 впитываемого урона",visibility:"gm",dataset:{mode:"stored"}}]:[])
          ]})});
      return outcome;
    }catch(error){
      console.error("HKRPG | escape needs review",error);
      ui.notifications.warn(paid?"Попытка оплачена. Сверьте бросок и состояние захвата.":"Попытка освобождения не подтверждена.");
      return null;
    }finally{
      if(resourceLock)pendingResourceWrites.delete(resourceLock);
      pendingGrapple.delete(lock);
    }
  },

  async resolveOpposedEscapeFromChat(message){
    if(!game.user?.isGM||game.users?.activeGM?.id!==game.user.id)
      return ui.notifications.warn("Разрешать встречную проверку может только активный Мастер.");
    const attempt=message?.getFlag("hk-rpg","grappleEscapeAttempt");
    if(!message?.id||!validDamageMessageId(message.id)||!attempt?.targetUuid||!attempt?.attackerUuid||
      attempt.targetUuid===attempt.attackerUuid||
      !Number.isInteger(attempt.escapeSuccesses)||attempt.escapeSuccesses<0)
      return ui.notifications.warn("В сообщении отсутствует проверенная попытка освобождения.");
    const target=await actorFromUuid(attempt.targetUuid);
    if(!target||target.uuid!==attempt.targetUuid)
      return ui.notifications.warn("Цель больше недоступна.");
    const active=target.system?.combat?.statuses?.grappled;
    if(!active||active.attackMessageId!==attempt.attackMessageId||
      active.attackerUuid!==attempt.attackerUuid||active.escapeRequired!==null)
      return ui.notifications.warn("Исходный захват изменился или уже завершён.");
    if(target.getFlag("hk-rpg","resolvedEscapeAttempts")?.[message.id])
      return ui.notifications.warn("Эта попытка освобождения уже была разрешена.");
    const lock="opposed:"+message.id+":"+target.uuid;
    if(pendingGrapple.has(lock))return ui.notifications.warn("Встречная проверка уже обрабатывается.");
    pendingGrapple.add(lock);
    const userId=game.user.id;
    const expected=JSON.stringify(attempt);
    const expectedGrapple=JSON.stringify(active);
    const stillCurrent=()=>game.user?.id===userId&&game.users?.activeGM?.id===userId&&
      JSON.stringify(game.messages?.get(message.id)?.getFlag("hk-rpg","grappleEscapeAttempt"))===expected&&
      JSON.stringify(target.system?.combat?.statuses?.grappled)===expectedGrapple&&
      !target.getFlag("hk-rpg","resolvedEscapeAttempts")?.[message.id];
    let targetLock=null;
    let holderLock=null;
    try{
      const holder=await actorFromUuid(attempt.attackerUuid);
      const saved=message.getFlag("hk-rpg","grappleResistanceResult");
      if(saved&&(!holder||saved.holderUuid!==holder.uuid||!Number.isSafeInteger(saved.successes)||saved.successes<0||
        !holder.getFlag("hk-rpg","paidGrappleResistance")?.[message.id]))
        return ui.notifications.warn("Записи сопротивления требуют сверки Мастера.");
      if(!saved&&holder?.getFlag("hk-rpg","paidGrappleResistance")?.[message.id])
        return ui.notifications.warn("Сопротивление уже оплачено. Сверьте броски в чате и разрешите захват вручную.");
      let selection=saved?{resist:true}:null;
      if(!saved)await Dialog.prompt({title:"Встречная проверка освобождения",
        content:'<p>У жука '+esc(target.name)+' успехов: '+attempt.escapeSuccesses+
          '. Схвативший может сопротивляться. Если он отказывается, для освобождения нужен хотя бы один успех.</p>'+
          '<div class="form-group"><label>Решение схватившего</label><select id="hkHolderResist">'+
          '<option value="no">Не сопротивляется</option>'+
          '<option value="yes">Сопротивляется Мощью</option></select></div>'+
          '<p>Только при сопротивлении: отдельно укажите подтверждённые бонусы природного оружия и дополнительных придатков.</p>'+
          '<div class="form-group"><label>Бонус природного оружия (кубики)</label><input id="hkNaturalBonus" type="number" min="0" max="20" value="0"/></div>'+
          '<div class="form-group"><label>Бонус дополнительных придатков (кубики)</label><input id="hkAppendageBonus" type="number" min="0" max="2" value="0"/></div>'+
          '<div class="form-group"><label>Дополнительно вложить Выносливость</label><input id="hkHolderInvest" type="number" min="0" value="0"/></div>'+
          '<p>При равенстве успехов сопротивление схватившего отменяет освобождение (общее правило спасбросков, с. 6).</p>',
        label:"Разрешить",rejectClose:false,callback:html=>selection={
          resist:html.find("#hkHolderResist").val()==="yes",
          naturalWeaponBonus:Number(html.find("#hkNaturalBonus").val()),
          appendageBonus:Number(html.find("#hkAppendageBonus").val()),
          investedStamina:Number(html.find("#hkHolderInvest").val())
        }});
      if(!selection||!stillCurrent())return null;
      targetLock=acquireResourceWrite(target);
      if(!targetLock)return ui.notifications.warn("Состояние схваченного жука занято другой операцией.");
      let holderSuccesses=saved?.successes??0;
      if(selection.resist&&!saved){
        if(!holder)return ui.notifications.warn("Схвативший недоступен. Выберите отсутствие сопротивления либо разрешите вручную.");
        if(!Number.isInteger(selection.naturalWeaponBonus)||selection.naturalWeaponBonus<0||selection.naturalWeaponBonus>20||
          !Number.isInteger(selection.appendageBonus)||selection.appendageBonus<0||selection.appendageBonus>2)
          return ui.notifications.warn("Недопустимые бонусы захвата. Проверьте природное оружие и придатки.");
        const profile=prepareHolderResistance(holder,{
          powDice:Math.max(0,Math.floor(HK.checkStatDice(holder,"pow"))),
          naturalWeaponBonus:selection.naturalWeaponBonus,
          appendageBonus:selection.appendageBonus,
          investedStamina:selection.investedStamina});
        if(!profile.valid)return ui.notifications.warn("Неверное вложение или недостаточно Выносливости.");
        const glory=await chooseGloryStamina(holder,profile.cost);
        if(glory===null)return null;
        if(!stillCurrent())
          return ui.notifications.warn("Статус изменился во время разрешения.");
        holderLock=acquireResourceWrite(holder);
        if(!holderLock)return ui.notifications.warn("Запасы схватившего жука заняты другой операцией.");
        const debit=await spendHolderResistance(holder,profile,{glorySpend:glory,attemptMessageId:message.id});
        if(!debit.ok)return ui.notifications.warn("Выносливость схватившего изменилась: "+debit.reason);
        const speaker=ChatMessage.getSpeaker({actor:holder});
        const dice=Math.max(0,profile.dice+conditionalTraitModifiers(holder).statDice+artWaitingPenalty(holder));
        const roll=await HK.rollPool({dice,speaker,
          flavor:"Сопротивление захвату: Мощь "+dice+
            "d6, вложено "+profile.cost+" Выносливости"+(glory?" (Славы "+glory+")":"")});
        holderSuccesses=roll.succ;
        if(HK.effectiveStatHalf(holder,"pow"))
          holderSuccesses=await HK.rerollOneFailureFromHalf({roll:roll.roll,speaker,label:"Сопротивление захвату"});
        const live=game.messages?.get(message.id);
        if(!live||!stillCurrent())return ui.notifications.warn("Сопротивление оплачено. Сверьте броски и состояние.");
        await live.setFlag("hk-rpg","grappleResistanceResult",{holderUuid:holder.uuid,successes:holderSuccesses});
        if(live.getFlag("hk-rpg","grappleResistanceResult")?.successes!==holderSuccesses)
          return ui.notifications.warn("Сопротивление оплачено. Сверьте броски в чате.");
      }
      if(!stillCurrent())return ui.notifications.warn("Исходный захват изменился. Сверьте состояние жука.");
      const result=await resolveOpposedEscape({target,attemptMessageId:message.id,attempt,
        resist:selection.resist,holderSuccesses});
      if(!result.ok)return ui.notifications.warn("Встречная проверка не применена: "+result.reason);
      const action=actionFromMessage(message);
      if(action?.kind==="escape"){
        const receipt=await recordActionResolution(message,{targetUuid:target.uuid,outcome:"escape-applied",
          details:{targetName:target.name,escaped:result.escaped,tie:result.tie,holderSuccesses}});
        if(!receipt.ok)ui.notifications.warn("Результат записан. Сверьте карточку освобождения.");
      }
      await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:target}),
        content:'<div class="hk-chat-card"><h3>Результат освобождения</h3>'+
          '<p>'+esc(target.name)+': '+attempt.escapeSuccesses+' успехов; '+
          (selection.resist?'сопротивление '+holderSuccesses+' успехов.':'схвативший не сопротивлялся.')+'</p>'+
          '<p>'+(result.escaped?'Захват снят.':result.tie?'Равенство успехов. Захват сохраняется.':'Захват сохраняется.')+
          '</p></div>'});
      return result;
    }catch(error){
      console.error("HKRPG | opposed escape needs review",error);
      ui.notifications.warn("Сверьте состояние захвата и отметку о расходе перед повтором.");
      return null;
    }finally{
      if(holderLock)pendingResourceWrites.delete(holderLock);
      if(targetLock)pendingResourceWrites.delete(targetLock);
      pendingGrapple.delete(lock);
    }
  },

  async releaseGrapple(actor){
    if(!game.user?.isGM||(game.users.activeGM&&game.users.activeGM.id!==game.user.id))
      return ui.notifications.warn("Снять подтверждённый захват вручную может только активный Мастер.");
    if(!actor?.system?.combat?.statuses?.grappled)return ui.notifications.warn("Персонаж не схвачен.");
    const lock=acquireResourceWrite(actor);
    if(!lock)return ui.notifications.warn("Состояние жука занято другой операцией.");
    try{
      const result=await releaseGrapple(actor);
      if(result.ok)ui.notifications.info("Снят захват: "+actor.name);
      return result;
    }finally{pendingResourceWrites.delete(lock);}
  },

  async rollSelectedInitiatives({overwrite=false}={}){
    if(!game.user?.isGM||(game.users?.activeGM&&game.users.activeGM.id!==game.user.id))
      return ui.notifications.warn("Групповая инициатива доступна только активному Мастеру.");
    if(pendingGroupInitiative)return ui.notifications.warn("Групповая инициатива уже выполняется.");
    const selected=Array.from(canvas?.tokens?.controlled??[]);
    if(selected.length<2)return ui.notifications.warn("Выделите не менее двух токенов на карте.");
    const sceneId=canvas?.scene?.id;
    const locate=()=>resolveGroupCombat({
      sceneId:canvas?.scene?.id,tokens:canvas?.tokens?.controlled,
      viewed:game.combats?.viewed??null,active:game.combat??null,
      sceneCombats:game.combats?.combats??[]
    });
    const location=locate(),combat=location.combat;
    if(!combat){
      const reason=location.reason==="ambiguous-combat"?
        "Найдено несколько подходящих сражений. Выберите нужное в трекере боя.":
        "Выбранные токены не найдены в просмотренном сражении на текущей сцене. Выберите нужный бой в трекере и проверьте, что токены добавлены в него.";
      return ui.notifications.warn(reason);
    }
    const plan=planGroupInitiative(selected,combat.combatants,{overwrite});
    if(!plan.eligible.length)
      return ui.notifications.warn("Нет выбранных участников без инициативы. Для повторного броска используйте отдельную кнопку.");
    const summary=plan.eligible.map(e=>"<li>"+esc(e.label)+
      (e.previousInitiative!==null?" (текущая "+e.previousInitiative+")":" (ещё не бросал)")+"</li>").join("");
    const skipped=plan.skipped.length?"<p>Не изменятся: "+plan.skipped.map(e=>esc(e.label)+" ("+
      esc(e.reason)+")").join("; ")+"</p>":"";
    pendingGroupInitiative=true;
    try{
      const confirmed=await Dialog.confirm({
        title:overwrite?"Переброс инициативы выбранных токенов":"Инициатива выбранных токенов",
        content:"<p><b>"+(overwrite?"Повторно бросить и ПЕРЕЗАПИСАТЬ":"Впервые бросить")+
          " инициативу только перечисленным участникам?</b></p><ul>"+summary+
          "</ul>"+skipped+"<p>Невыбранные токены не изменятся. Итог каждого броска — сумма граней d6, а не количество успехов.</p>",
        defaultYes:false
      });
      if(!confirmed)return null;
      const confirmedLocation=locate();
      if(!game.user?.isGM||(game.users?.activeGM&&game.users.activeGM.id!==game.user.id)||
        confirmedLocation.combat?.id!==combat.id||confirmedLocation.source!==location.source||
        canvas?.scene?.id!==sceneId)
        return ui.notifications.warn("Просматриваемое сражение или права Мастера изменились. Повторите действие.");
      const now=Array.from(canvas?.tokens?.controlled??[]);
      const second=planGroupInitiative(now,confirmedLocation.combat.combatants,{overwrite});
      if(groupInitiativeFingerprint(selected,plan)!==groupInitiativeFingerprint(now,second))
        return ui.notifications.warn("Выбранные токены или их инициатива изменились. Повторите подтверждение.");
      const results=[];
      for(const entry of second.eligible){
        // Another client's edit may arrive after confirmation. Never overwrite it silently.
        const liveLocation=locate();
        const current=Array.from(liveLocation.combat?.combatants??[]).find(c=>String(c.id)===entry.combatantId);
        const currentInit=current?.initiative==null?null:Number(current.initiative);
        if(!current||current.actor?.uuid!==entry.actorUuid||current.tokenId!==entry.tokenId||
          currentInit!==entry.previousInitiative||!entry.actor.isOwner||!current.isOwner||
          liveLocation.combat?.id!==combat.id||liveLocation.source!==location.source){
          ui.notifications.warn("Сражение или состав группы изменились во время бросков. Оставшиеся участники не затронуты.");
          break;
        }
        const outcome=await HK.rollInitiative(entry.actor,{
          sourceToken:entry.token,combatantOverride:current,combatOverride:combat,
          saveGuard:()=>{const live=locate();
            return live.combat?.id===combat.id&&live.source===location.source&&
              canvas?.scene?.id===sceneId&&game.user?.isGM===true&&
              (!game.users?.activeGM||game.users.activeGM.id===game.user.id);}
        });
        if(!outcome?.saved){
          ui.notifications.warn("Не удалось записать инициативу токена: "+entry.label+".");
          break;
        }
        results.push({name:entry.label,total:outcome.total,combatantId:entry.combatantId});
      }
      if(results.length)await ChatMessage.create({speaker:ChatMessage.getSpeaker(),
        content:'<div class="hk-chat-card"><h3>Групповая инициатива</h3><p>Записано: '+
          results.map(r=>esc(r.name)+" — "+r.total).join("; ")+
          '.</p><p>'+esc(initiativeTieRuleText())+'</p></div>'});
      return {rolled:results,skipped:second.skipped,completed:results.length===second.eligible.length};
    }finally{pendingGroupInitiative=false;}
  },

  async rollInitiative(actor,{sourceToken=null,combatantOverride=null,combatOverride=null,saveGuard=null}={}){
    if(!actor?.isOwner)return ui.notifications.warn("Нет прав на персонажа.");
    const expectedInitiative=combatantOverride?.initiative??null;
    const traitDice=initiativeTraitDice(actor);
    const dice=Math.max(0,Math.floor(HK.checkStatDice(actor,"grace"))+traitDice+artWaitingPenalty(actor));
    const bonus=weaponInitiativeBonus(actor.items),speaker=ChatMessage.getSpeaker({actor});
    const {roll}=await HK.rollPool({dice,speaker,flavor:"Инициатива: "+dice+"d6 (черты "+traitDice+"; сумма, не успехи)"});
    const values=HK._resultsFromRoll(roll).slice();
    if(HK.effectiveStatHalf(actor,"grace")&&values.length){
      const idx=lowestDieIndex(values),rr=await(new Roll("1d6")).evaluate();
      const old=values[idx];values[idx]=Math.max(old,rr.total);
      await rr.toMessage({speaker,flavor:"Переброс Инициативы: "+old+" → "+rr.total+"; сохранён "+values[idx]});
    }
    const total=initiativeTotal(values,bonus);
    const scope=combatOverride??game.combat??null;
    const candidate=combatantOverride??combatantFor(actor,sourceToken??controlledTokenForActor(actor));
    const combatant=Array.from(scope?.combatants??[]).find(c=>
      c.id===candidate?.id&&c.actor?.uuid===actor.uuid&&
      (!sourceToken||c.tokenId===(sourceToken.document?.id??sourceToken.id)))??null;
    let saved=false;
    if(combatant?.isOwner&&actor.isOwner&&
      (!combatantOverride||combatant.initiative===expectedInitiative)&&
      (!saveGuard||saveGuard())){
      const updated=await combatant.update({initiative:total});
      saved=combatant.initiative===total||updated?.initiative===total;
    }
    await ChatMessage.create({speaker,content:`<p><b>${esc(actor.name)}</b>: Инициатива ${total} (сумма ${values.join(" + ")||"0"}, оружие +${bonus}). ${saved?"Записана в трекер боя.":"Результат в чате; подходящий доступный участник боя не найден."}</p>`});
    return {total,values,bonus,saved};
  },

  async rollWeaponAttack(actor, weapon, { sourceToken = null } = {}) {
    if (!actor || !weapon) return ui.notifications.warn("Нужны жук и оружие.");
    if(weapon.type==="weapon"&&weapon.system?.equipped!==true)return ui.notifications.warn("Сначала экипируйте оружие на листе персонажа.");
    if(!actor.isOwner)return ui.notifications.warn("Нет прав на персонажа.");
    if(actor.system?.derived?.character?.encumbrance==="blocked")return ui.notifications.warn("Превышена удвоенная Нагрузка. Сначала разгрузите жука.");
    const targets = Array.from(game.user.targets ?? []);
    const targetToken = targets.length === 1 ? targets[0] : null;
    const attackerToken = sourceToken ?? controlledTokenForActor(actor);
    const targetActor = targetToken?.actor ?? null;
    const battle=()=>combatForAttacker({actor,token:attackerToken,
      sceneId:canvas?.scene?.id,viewed:game.combats?.viewed,active:game.combat})??
      game.combat??null;
    const combatContext=battle();

    const w = weapon.system?.attack ?? {};
    const effective=effectiveWeaponStats(weapon.system??{});
    if(!effective.valid)return ui.notifications.warn("Неверная комбинация модификаций оружия: "+effective.errors.join(" "));
    const weaponAttack={...w,range:effective.range,rangedRange:effective.rangedRange};
    let statKey = grappleAttackStat(w),attackKind=w.kind??"melee";
    const skillKey = w.skill ?? null;
    let baseDamage = effective.damageBase;
    const documented=requiresOrdinaryAttackRules(weapon,combatContext);
    const grappleAttack=w.grappleAttack===true;
    const started=beginWeaponAttackAction({actor,weapon,attackerToken,
      referenceTarget:targetToken,combat:combatContext,grapple:grappleAttack});
    if(!started.ok)return ui.notifications.warn("Действие атаки недоступно: "+started.reason+".");
    const attackAction=started.action;
    const damageType = String(w.damageType ?? "physical");
    const damageSubtype=String(w.damageSubtype??"");
    let range = facetedRange(actor,effective.range,attackKind);
    const dualMode=documented&&effective.rangedRange>0;
    const pathAttackCandidates=[
      ...pathAttackStatChoices(actor,{kind:attackKind,baseStat:statKey,weight:effective.weight,
        weaponTypes:effective.weaponTypes,grapple:grappleAttack}),
      ...(dualMode?pathAttackStatChoices(actor,{kind:"ranged",baseStat:"grace",
        weight:effective.weight,weaponTypes:effective.weaponTypes,grapple:grappleAttack}):[])
    ];
    const pathStatChoices=[...new Map(pathAttackCandidates.map(choice=>[choice.pathName,choice])).values()];
    const ownInitiative=Array.from(combatContext?.combatants??[]).find(c=>
      c?.tokenId===(attackerToken?.document?.id??attackerToken?.id)&&
      c?.actor?.uuid===actor.uuid)?.initiative;
    // The target is not declared yet: do not grant target-specific Initiative
    // rerolls using a provisional Target which might not receive this hit.
    const conditionalRerolls=0;
    const ignoreDR = Math.max(0, n(weapon.system?.flags?.ignoreDR));
    const ignoreArmorAbsorb=asBool(weapon.system?.flags?.ignoreArmorAbsorb);
    const quality=effective.quality;

    let distSq = null;
    if (attackerToken && targetToken) distSq = HK.getSquaresBetween(attackerToken, targetToken);
    const autoExtra = distSq == null ? 0 : Math.max(0, distSq - range);
    let autoRangePenalty = HK.distancePenalty(autoExtra);
    const longShotOption=previewSlingLongShot(actor,{kind:dualMode?"ranged":attackKind,
      baseRange:dualMode?facetedRange(actor,effective.rangedRange,"ranged"):range,distance:distSq});

    const surcharge=Math.max(0,n(actor.system?.derived?.staminaSurcharge));
    const taxPreview=documented?previewAttackTurnTax(actor,combatContext,attackerToken):null;
    if(documented&&!taxPreview.allowed)
      return ui.notifications.warn("Сейчас не ход этого жука ("+taxPreview.reason+
        "). Для обычной атаки дождитесь своего хода; для ответной — отправьте приватный запрос Мастеру из карточки атаки в чате.");
    const breather=previewBreatherAttack(actor,taxPreview,{documented,grapple:grappleAttack});
    if(!breather.ok)return ui.notifications.warn("Передышка: "+breather.reason+". Мастер проверяет исключения вручную.");
    const aug=previewAugmentedAttack(actor,weapon,combatContext,{kind:attackKind,documented,grapple:grappleAttack,actionId:attackAction.id});
    if(!aug.ok)return ui.notifications.warn("Усиление: "+aug.reason+". Мастер завершает особый маршрут с листа.");
    if(aug.active&&breather.active)return ui.notifications.warn("Передышка не совместима с Усилением.");
    if(aug.active&&aug.route==="hybrid"&&(!game.user?.isGM||game.users?.activeGM?.id!==game.user.id))return ui.notifications.warn("Для этого Усиления активный Мастер подтверждает особые условия и последствия; обычная атака не выполнена.");
    if(aug.active){
      range+=aug.rangeDelta;
      autoRangePenalty=distSq==null?0:HK.distancePenalty(Math.max(0,distSq-range));
      baseDamage+=aug.damageDelta;
    }
    const baseTax=Math.max(0,(documented?0:n(weapon.system?.cost?.stamTax))+surcharge);
    const stamTax=baseTax+(documented?taxPreview.tax:0);
    const stamina=staminaAvailability(actor);
    if(stamina.total===null)return ui.notifications.warn("HKRPG: некорректная Выносливость.");
    const investMax=documented?stamina.total+breather.discount:
      Math.max(0,n(weapon.system?.cost?.stamInvestMax));
    const weaponSnapshot=JSON.stringify(weapon.system??{});
    const attackCombat=combatContext?.id??null;
    const reactionWindow=documented?reactionTurn(combatContext):null;
    const maxInvest=Math.min(investMax,Math.max(0,stamina.total-stamTax+breather.discount));

    const minInvest=documented&&!aug.active?1:0;
    if(stamina.total+breather.discount<stamTax||maxInvest<minInvest)return ui.notifications.warn("Недостаточно Выносливости для цены и Налога атаки.");
    let invested = minInvest;
    let rangePenalty = autoRangePenalty;
    let confirmed = false;
    let grappleAtReach=distSq!=null&&distSq>1;
    let appendageDice=0;
    let confirmedBeast=false;
    let selectedPathAttackStat="";
    let requestedLongShot=false;
    let usedLongShot=null;
    let augmentConfirmed=aug.route!=="hybrid";

    const content = `
      <div class="hk-dialog-help">
        <p><b>${esc(actor.name)}</b> атакует: <b>${esc(weapon.name)}</b>.</p>
        <p><b>Цель не закрепляется за броском.</b> ${targetActor ? "Текущий Target «"+esc(targetActor.name)+"» используется только для оценки расстояния." : "Можно бросить без Target, затем объявить цель."} Защищающийся откроет меню правой кнопкой мыши по числу успехов в чате.</p>
        <p>Дальность оружия: <b>${range}</b>. ${distSq == null ? "Дистанция не измерена автоматически." : `Дистанция: <b>${distSq}</b>; штраф дальности: <b>-${autoRangePenalty}</b> куб.`}</p>
        <p>Выносливость: сейчас <b>${stamina.normal}</b>${stamina.glory?` + ${stamina.glory} Славы`:""}; налог атаки <b>${stamTax}</b>${documented?` (ранее атак в этом ходу: ${taxPreview.count}, налог +${taxPreview.tax})`:""}${surcharge?`, включая +${surcharge} за перегруз`:""}. Налог не усиливает бросок и урон. ${breather.active?"Передышка: −1 к цене этой атаки; вложение в бросок сохраняется. Повторная обычная атака в этом ходу недоступна.":""}</p>
      </div>
      ${aug.active?`<p><b>Усиление: ${esc(aug.name)}</b>. Базовая цена уже оплачена; дополнительные вложения от 0, Налог отдельно. ${esc(aug.note??"")}</p>${aug.route==="hybrid"?'<label><input id="hkAugConfirmed" type="checkbox"/> Мастер подтвердил особые условия и отдельные последствия.</label>':""}`:aug.waiting?'<p>Неподходящее оружие: Усиление сохраняется; −2 кубика.</p>':""}
      ${grappleAttack?'<p><b>Захват:</b> успешная атака не наносит урона; состояние и освобождение подтверждает мастер.</p>':""}
      ${grappleAttack?'<div class="form-group"><label>Дополнительные придатки для этого захвата (0–2)</label><input id="hkGrappleAppendages" type="number" min="0" max="2" step="1" value="0"/></div>':""}
      ${grappleAttack&&n(w.grappleReachPowPenalty)>0?`<div class="form-group"><label>Захват на расстоянии Досягаемости (−${n(w.grappleReachPowPenalty)} к Мощи)</label><input id="hkGrappleReach" type="checkbox" ${grappleAtReach?"checked":""}/></div>`:""}
      ${dualMode?`<div class="form-group"><label>Режим атаки</label><select id="hkWeaponMode"><option value="melee">Ближний бой (Мощь, ${range} кл.)</option><option value="ranged" ${distSq!=null&&distSq>range?"selected":""}>Дистанционный (Грация, ${effective.rangedRange} кл.)</option></select></div>`:""}
       ${pathStatChoices.length?`<div class="form-group"><label>Способность Пути: характеристика атаки</label><select id="hkPathAttackStat"><option value="">Обычная характеристика оружия</option>${pathStatChoices.map(choice=>`<option value="${esc(choice.pathName)}">${esc(choice.label)}</option>`).join("")}</select><small>Действует только для соответствующего режима и веса оружия. Выбор добровольный.</small></div>`:""}
      ${longShotOption.eligible?`<div class="form-group"><label>Праща, «Длинный выстрел»: до ${longShotOption.extendedRange} клеток (обычно ${longShotOption.originalRange}); штраф −${longShotOption.penalty} куб. измерен автоматически</label><input id="hkLongShot" type="checkbox"/><small>Только дистанционный режим оружия; при выборе точный штраф ставится автоматически, без ручного снижения.</small></div>`:""}
      ${effective.beastDamageBonus?`<p>Бонус против Зверя (+${effective.beastDamageBonus}) требует объявленной цели; применяется Мастером после проверки вида. В общий бросок не включён.</p>`:""}
      ${weapon.system?.flags?.provokesAdjacent?'<p><b>Провокация:</b> если рядом есть противник, атака провоцирует его ответную атаку. Мастер разрешает реакцию вручную.</p>':""}
      ${weapon.system?.flags?.fireFromCover?'<p>Пращепульта допускает стрельбу по дуге из укрытия; укрытие учитывается Мастером.</p>':""}
      ${n(w.lowerInitiativeRerolls)>0?`<p>Переброс против меньшей Инициативы требует заранее определённого противника. При отложенном выборе цели не применяется автоматически; решает Мастер.</p>`:""}
      <div class="form-group"><label>Вложенная выносливость (${minInvest}..${maxInvest})</label><input id="hkInvest" type="number" value="${minInvest}" min="${minInvest}" max="${maxInvest}"/></div>

      ${documented&&n(w.twoHandDamageBonus)>0?'<div class="form-group"><label>Оружие удерживается двумя или более руками</label><input id="hkTwoHands" type="checkbox"/></div>':""}
      ${documented&&n(w.afterMoveDamageBonus)>0?'<div class="form-group"><label>Сразу после Рывка, Прыжка или Удара с отскоком</label><input id="hkAfterMove" type="checkbox"/></div>':""}
      <div class="form-group"><label>Штраф дальности</label><input id="hkRangePenalty" type="number" value="${autoRangePenalty}" min="0"/></div>
    `;

    await Dialog.prompt({
      title: `Атака: ${weapon.name}`,
      content,
      label: "Бросить",
      rejectClose: false,
      callback: html => {
        confirmed = true;
        invested = Math.floor(HK.clampNumber(html.find("#hkInvest")?.val?.() ?? minInvest, minInvest, maxInvest));
        if(aug.active&&aug.route==="hybrid")augmentConfirmed=html.find("#hkAugConfirmed").is(":checked");

        if(grappleAttack&&n(w.grappleReachPowPenalty)>0)grappleAtReach=html.find("#hkGrappleReach").is(":checked");
        if(grappleAttack)appendageDice=Number(html.find("#hkGrappleAppendages").val()??0);
        selectedPathAttackStat=String(html.find("#hkPathAttackStat").val()??"");
        requestedLongShot=html.find("#hkLongShot").is(":checked");
         // No beast bonus for an unbound target.
        if(documented&&html.find("#hkAfterMove").is(":checked"))baseDamage+=Math.max(0,n(w.afterMoveDamageBonus));
        if(documented)baseDamage+=gripDamageBonus(w,html.find("#hkTwoHands").is(":checked"));
        rangePenalty = Math.floor(HK.clampNumber(html.find("#hkRangePenalty")?.val?.() ?? autoRangePenalty, 0, 99));
        if(dualMode){
          const mode=weaponMode(weaponAttack,html.find("#hkWeaponMode").val());
          if(mode){statKey=grappleAttack?"pow":mode.stat;attackKind=mode.kind;range=facetedRange(actor,mode.range,mode.kind)+(aug.active?aug.rangeDelta:0);}
          // The displayed distance modifier was calculated for melee. If left
          // untouched, recompute for the selected mode; otherwise honor manual modifier.
          if(rangePenalty===autoRangePenalty)rangePenalty=distSq==null?0:HK.distancePenalty(Math.max(0,distSq-range));
        }
      }
    });

    if(!confirmed)return;
    if(!augmentConfirmed)return ui.notifications.warn("Подтвердите особые условия Усиления; атака не оплачена.");
    const selectedAug=previewAugmentedAttack(actor,weapon,combatContext,{kind:attackKind,documented,grapple:grappleAttack,actionId:attackAction.id});
    if(JSON.stringify(selectedAug)!==JSON.stringify(aug))return ui.notifications.warn("Режим оружия не совпадает с выбранным Усилением; Мастер уточняет маршрут.");
    if(grappleAttack&&(!Number.isSafeInteger(appendageDice)||appendageDice<0||appendageDice>2))
      return ui.notifications.warn("Для захвата укажите от 0 до 2 дополнительных придатков.");
    let chosenPathStat=null;
    if(selectedPathAttackStat){
      const eligible=pathAttackStatChoices(actor,{kind:attackKind,baseStat:statKey,
        weight:effective.weight,weaponTypes:effective.weaponTypes,grapple:grappleAttack});
      chosenPathStat=eligible.find(choice=>choice.pathName===selectedPathAttackStat)??null;
      if(!chosenPathStat)return ui.notifications.warn("Способность Пути не подходит для выбранного режима или веса оружия. Выносливость не потрачена.");
      statKey=chosenPathStat.statKey;
    }
    if(requestedLongShot){
      const longShotCheck=previewSlingLongShot(actor,{kind:attackKind,baseRange:range,distance:distSq});
      if(!longShotCheck.eligible)return ui.notifications.warn("Длинный выстрел недоступен для выбранного режима и расстояния: "+longShotCheck.reason+". Выносливость не потрачена.");
      usedLongShot=longShotCheck;
      range=longShotCheck.extendedRange;
      rangePenalty=longShotCheck.penalty;
    }
    if(confirmedBeast)baseDamage+=effective.beastDamageBonus;
    baseDamage=Math.max(0,baseDamage);
    if(documented&&distSq!=null&&distSq>range)return ui.notifications.warn("Цель за пределами дальности выбранного режима атаки.");
    const spend=discountedAttackSpend(attackStaminaSpend({invested,turnTax:stamTax}),breather);
    if(spend===null)return ui.notifications.warn("Неправильная стоимость атаки.");
    const glorySpend=await chooseGloryStamina(actor,spend);
    if(glorySpend===null)return null;
    const reachPenalty=grappleAttack?reachGrapplePowPenalty(w,grappleAtReach):0;
    const configured=configureWeaponAttackAction(attackAction,{
      staminaCost:spend,glorySpend,invested,turnTax:stamTax,surcharge,attackKind,statKey,range,artDiscount:breather.discount,augment:aug.active?{contentId:aug.record.contentId,name:aug.name,route:aug.route,note:aug.note,damageDelta:aug.damageDelta,rangeDelta:aug.rangeDelta,suppressHeavy:aug.suppressHeavy}:null,
      measuredDistance:distSq,rangePenalty,combatId:attackCombat,
      grappleOptions:grappleAttack?{appendageDice,reachPenalty}:undefined
    });
    if(!configured.ok)return ui.notifications.warn("Действие атаки не настроено: "+configured.reason+".");
    const lock=String(actor.uuid);
    if(resourceWriteBusy(lock,pendingAttackStamina,pendingActorDamage,pendingResourceWrites,pendingTurnStamina))
      return ui.notifications.warn("HKRPG: другая операция с запасами уже выполняется.");
    pendingAttackStamina.add(lock);
    try{
      if(weapon.type==="weapon"&&weapon.system?.equipped!==true)
        return ui.notifications.warn("Оружие снято во время выбора атаки. Выносливость не списана.");
      if(!actor.isOwner)return ui.notifications.warn("Нет прав на жука.");
      if(JSON.stringify(weapon.system??{})!==weaponSnapshot||
         Math.max(0,n(actor.system?.derived?.staminaSurcharge))!==surcharge||
         actor.system?.derived?.character?.encumbrance==="blocked"||
         (battle()?.id??null)!==attackCombat)
        return ui.notifications.warn("HKRPG: оружие, нагрузка или бой изменились. Откройте атаку заново.");
      const available=staminaAvailability(actor);
      if(JSON.stringify(available)!==JSON.stringify(stamina))
        return ui.notifications.warn("Выносливость изменилась во время выбора. Откройте атаку заново.");
      const rechecked=documented?previewAttackTurnTax(actor,battle(),attackerToken):null;
      if(documented&&!sameAttackTurnTax(taxPreview,rechecked))
        return ui.notifications.warn("Ход или счётчик атак изменился. Откройте атаку заново.");
      const liveBreather=previewBreatherAttack(actor,rechecked,{documented,grapple:grappleAttack});
      if(JSON.stringify(liveBreather)!==JSON.stringify(breather))return ui.notifications.warn("Состояние Передышки изменилось; откройте атаку заново.");
      const liveAug=previewAugmentedAttack(actor,weapon,battle(),{kind:attackKind,documented,grapple:grappleAttack,actionId:attackAction.id});
      if(JSON.stringify(liveAug)!==JSON.stringify(aug))return ui.notifications.warn("Усиление изменилось; откройте атаку заново.");
      if(aug.active&&aug.route==="hybrid"&&(!game.user?.isGM||game.users?.activeGM?.id!==game.user.id))return ui.notifications.warn("Требуется активный Мастер.");
      const debit=planResourceDebit(actor,{stam:spend},{gloryStamina:glorySpend});
      if(!debit.ok)return ui.notifications.warn("HKRPG: некорректный план списания атаки.");
      const update={...debit.updates,...liveBreather.updates,...liveAug.updates};
      if(documented&&rechecked.writeCounter)update["flags.hk-rpg.turnAttackTax"]=rechecked.record;
      const committed=await commitActionCost(attackAction,{
        lockKey:"attack:"+actor.uuid,
        // A zero-cost action can still need a turn counter write.
        perform:async()=>Object.keys(update).length?updateResourceFields(actor,update):null,
        confirm:changed=>!Object.keys(update).length||confirmedAttackDebitWrite(actor,update,changed)
      });
      if(!committed.ok){
        console.warn("HKRPG | action cost was not confirmed",committed.reason);
        return ui.notifications.warn("HKRPG: списание атаки или счётчик не подтверждены. Проверьте запасы перед повтором.");
      }
    }catch(error){
      console.error("HKRPG | attack debit uncertain",error);
      return ui.notifications.warn("HKRPG: результат списания атаки не подтверждён. Проверьте запасы перед повтором.");
    }finally{pendingAttackStamina.delete(lock);}

    const statDice = Math.max(0,HK.checkStatDice(actor, statKey)-reachPenalty);
    const skillDice = !documented&&skillKey ? Math.max(0, HK.effectiveSkill(actor, skillKey)) : 0;
    const conditionDice = HK.sumConditionModifier(actor, "attackDiceDelta")+effective.attackDiceModifier+conditionalTraitModifiers(actor).attackDice+aug.penalty;
    const dice = attackDice({stat:statDice,skill:skillDice,quality,invested,modifier:conditionDice+appendageDice,rangePenalty});

    const { roll, succ: initialSucc, message: attackRollMessage } = await HK.rollPool({
      dice,
      speaker: ChatMessage.getSpeaker({ actor }),
      flavor: `Атака ${weapon.name}${usedLongShot?" (Праща: Длинный выстрел, штраф −"+usedLongShot.penalty+")":""}: ${HK.statLabels[statKey] ?? statKey}${chosenPathStat?" ("+chosenPathStat.pathName+": "+chosenPathStat.ability+")":""}${!documented&&skillKey ? "+" + (HK.skillLabels[skillKey] ?? skillKey) : ""} + качество(${quality}) + влож(${invested}) + сост(${conditionDice})${appendageDice?" + придатки("+appendageDice+")":""}${reachPenalty?" - досягаемость("+reachPenalty+")":""} - дальн(${rangePenalty}) = ${dice}d6`
    });

    const rerolls=Math.max(0,Math.floor(n(w.rerolls)))+Math.max(0,Math.floor(HK.effectiveStatHalf(actor,statKey)))+conditionalRerolls;
    const standardSucc=rerolls?await HK.rerollFailedDice({roll,count:rerolls,speaker:ChatMessage.getSpeaker({actor}),label:"Атака"}):initialSucc;
    // Sling Guru (RUS v1.8 p.35): each final six scores a second success.
    // Apply only after all attack rerolls; preserve natural six count for armor wear.
    const slingBullseye=slingDoubleSixBonus(actor,HK._resultsFromRoll(roll));
    const succ=standardSucc+slingBullseye.bonus;
    const attackSixes=HK._resultsFromRoll(roll).filter(value=>value===6).length;
    const damageResult=grappleAttack?null:attackDamage(baseDamage,succ,invested,effective.damageCapBonus);
    const resolved=resolveWeaponAttackAction(attackAction,{
      dice,successes:succ,damage:damageResult?.amount??0,damageType,damageSubtype,
      attackSixes,missed:succ<=0
    });
    if(!resolved.ok)return ui.notifications.warn("Результат действия атаки не сохранён: "+resolved.reason+".");

    // Return is checked for any thrown boomerang attack, hit or miss.
    if(w.returnOnGrace===true&&attackKind==="ranged"){
      const rr=await(new Roll("1d6")).evaluate(),grace=HK.effectiveStat(actor,"grace")+HK.effectiveStatHalf(actor,"grace")/2;
      await rr.toMessage({speaker:ChatMessage.getSpeaker({actor}),flavor:`Возврат ${weapon.name}: ${rr.total} против Грации ${grace}; ${boomerangReturns(rr.total,grace)?"возвращается":"не возвращается — положение предмета определяет Мастер"}`});
    }
    if (succ <= 0) {
      publishWeaponAttackAction(attackAction,{awaitingResolution:false});
      const missCard=await ChatMessage.create({
        speaker: ChatMessage.getSpeaker({ actor }),
        flags:{"hk-rpg":{action:actionMessageFlag(attackAction)}},
        content: renderActionChatCard({action:attackAction,title:`${actor.name} — ${grappleAttack?"захват":"атака"}: ${weapon.name}`,
          bodyHtml:`<p><b>${esc(actor.name)}</b> не набирает успехов. Защита не требуется.</p>`})
      });
      if(attackRollMessage?.setFlag&&missCard?.id){
        try{await attackRollMessage.setFlag("hk-rpg","attackCardMessageId",missCard.id);}
        catch(error){console.warn("HKRPG | could not link missed attack roll to action card",error?.message);}
      }
      return { roll, succ, damage: 0 };
    }

    if(grappleAttack){
      const escapeRequired=grappleEscapeThreshold(w,quality);
      publishWeaponAttackAction(attackAction,{awaitingResolution:true});
      const grappleCard=await ChatMessage.create({
        speaker:ChatMessage.getSpeaker({actor}),
        flags:{"hk-rpg":{action:actionMessageFlag(attackAction),grappleAttack:{
          attackerUuid:actor.uuid,targetUuid:"",weaponUuid:weapon.uuid,
          weaponName:weapon.name,attackSuccesses:succ,escapeRequired,cruelEscape:effective.cruel,
          ranged:attackKind==="ranged"||attackKind==="thrown",parryable:!shieldIgnored(w,attackKind),
          attackWeaponWeight:effective.weight,hasReachPenalty:n(w.grappleReachPowPenalty)>0
        }}},
        content:renderActionChatCard({
          action:attackAction,title:`${actor.name} — захват: ${weapon.name}`,
          bodyHtml:`<p>Успехи захвата: ${succ}. Цель может защититься. Обычный урон отсутствует.</p>`,
          notes:[escapeRequired!==null?`Для освобождения из сети нужно успехов: ${escapeRequired}.`:
            "При освобождении схвативший может сопротивляться Мощью."],
          buttons:[
            {action:"attack-react",label:"Защититься от захвата",contextmenu:true},
            {action:"grapple-confirm",label:"Мастер: разрешить захват",visibility:"gm"}
          ]
        })
      });
      if(attackRollMessage?.setFlag&&grappleCard?.id){
        try{await attackRollMessage.setFlag("hk-rpg","attackCardMessageId",grappleCard.id);}
        catch(error){console.warn("HKRPG | could not link grapple roll to action card",error?.message);}
      }
      return {roll,succ,damage:0,grapple:true,targetActor};
    }

    const {cap:addCap,extra:addDamage,amount:rawDamage}=damageResult;
    const degradeArmor = attackSixes>0;
    // The target is declared AFTER the roll. A preliminary Target is only a
    // distance/initiative reference, never a permanent damage recipient.
    const targetUuid = "";

    publishWeaponAttackAction(attackAction,{awaitingResolution:true});
    const actionId=attackAction.id;
    const attackBody=`
        <div class="hk-attack-card">
        <p><b>Попадание:</b> <button type="button" class="hk-attack-reaction-number" data-hk-action="attack-react" data-hk-action-id="${esc(actionId)}" data-hk-visibility="all" data-hk-contextmenu="true" title="ПКМ: объявить цель и выбрать реакцию" aria-label="Открыть меню реакции на ${succ} успехов">${succ}</button> успех(ов). <b>Сырой урон до защиты цели:</b> ${rawDamage}.</p>
        <p>Защищающийся: нажмите <b>правой кнопкой на число успехов</b> (или кнопку «Ответить на атаку»), выберите своего жука и действие. Мастер применяет урон после реакции.</p>
        ${usedLongShot?`<p>Праща «Длинный выстрел»: исходная дальность ${usedLongShot.originalRange}, удвоенная ${usedLongShot.extendedRange}, измеренный штраф −${usedLongShot.penalty} куб. (за ${usedLongShot.extraSquares} дополнительн. клеток).</p>`:""}
        ${slingBullseye.bonus?`<p>Праща, Ранг 3 «В яблочко»: ${slingBullseye.sixes} шестёрок дают дополнительно ${slingBullseye.bonus} успех(ов). Базовый бросок: ${standardSucc}; итог: ${succ}.</p>`:""}
        ${ignoreArmorAbsorb?"<p>Бонусы Впитывания и перебросы от брони не действуют; собственный Панцирь цели сохраняется.</p>":""}
        ${weapon.system?.flags?.provokesAdjacent?"<p>Провоцируемая атака соседнего противника: проверить вручную.</p>":""}
        ${weapon.system?.flags?.fireFromCover?"<p>Допустима стрельба из укрытия по дуге (вручную).</p>":""}
        ${effective.soakPenalty?`<p>Впитывание цели: −${effective.soakPenalty} куб.</p>`:""}
        ${effective.absorbThreshold===4?"<p>Мясницкое: Впитывание цели успешно уже на 4+.</p>":""}
        ${effective.cruel?"<p>Жестокое: при добровольном вложении дополнительной Выносливости в парирование и оставшемся попадании урон +1 автоматически; другие реакции и урон захваченной цели разрешает мастер.</p>":""}
        ${effective.arcane||effective.pipette||effective.dreamforged||effective.trick?"<p>Ситуативные эффекты Чародейского, Пипетки, Грёз и Обманки разрешает мастер.</p>":""}
        ${n(w.hookShellReduction)>0?`<p>При попадании: за 1 Выносливость можно уменьшить Панцирь на ${n(w.hookShellReduction)} (общий предел 2). Пока применяется мастером вручную.</p>`:""}
        ${shieldIgnored(w,attackKind)?"<p>Метательная атака игнорирует щиты и укрытие (укрытие учитывается Мастером).</p>":""}
        ${n(w.adjacentDodgePenalty)>0?`<p>Хлыст: уклонение рядом −${n(w.adjacentDodgePenalty)}; парирование не рядом −${n(w.nonadjacentParryPenalty)}.</p>`:""}
        ${n(w.bleedOnDamage)>0?`<p>После нанесения урона: за ${n(w.bleedStamCost)} Выносливость добавить ${n(w.bleedOnDamage)} кровотечения (вручную).</p>`:""}
        ${n(w.nextAttackOrDefensePenalty)>0?`<p>Следующий бросок атаки или защиты цели −${n(w.nextAttackOrDefensePenalty)} кость (вручную).</p>`:""}
        ${n(w.extraSelfImbalance)>0?`<p>Доп. Дисбаланс атакующего ${n(w.extraSelfImbalance)}; Дисбаланс цели ${n(w.targetImbalanceUnlessDodged)} без уклонения; Скорость цели и соседей −${n(w.nearbyNextTurnSpeedLoss)} на следующий ход (вручную).</p>`:""}
        <p class="hk-muted">База ${baseDamage}; доп. урон от успехов ${addDamage}/${addCap}; тип ${esc(damageType)}${damageSubtype?"; разновидность "+esc(damageSubtype):""}; игнор ПУ ${ignoreDR}; ${degradeArmor ? "шестёрок: "+attackSixes+"; обычная броня теряет 1 Прочность, Устойчивая к этому урону — только при двух шестёрках" : "шестёрок нет — броня не портится"}.</p>
        </div>`;
    const attackCard=await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      flags:{"hk-rpg":{action:actionMessageFlag(attackAction),attackDamage:{amount:rawDamage,baseDamage:Math.floor(baseDamage),successes:succ,invested,ranged:attackKind==="ranged"||attackKind==="thrown",parryable:damageType==="physical"&&["melee","ranged","thrown"].includes(attackKind)&&!shieldIgnored(w,attackKind),nonadjacentParryPenalty:n(w.nonadjacentParryPenalty),restrictedTargetUuid:conditionalRerolls?targetUuid:"",soakPenalty:effective.soakPenalty,absorbThreshold:effective.absorbThreshold,damageCapBonus:effective.damageCapBonus,cruel:effective.cruel,hookShellReduction:Math.min(2,Math.max(0,Math.floor(n(w.hookShellReduction)))),damageType,damageSubtype,ignoreDR,ignoreArmorAbsorb,degradeArmor,attackSixes,sourceName:weapon.name,targetUuid,attackerUuid:actor.uuid,attackerTokenUuid:attackerToken?.document?.uuid??null,
        declaredRange:range,measuredDistance:distSq,rangePenalty,
        attackWeaponWeight:effective.weight,reactionTurn:reactionWindow,attackKind}}},
      content:renderActionChatCard({action:attackAction,
        title:`${actor.name} — атака: ${weapon.name}`,bodyHtml:attackBody,
        buttons:[
          {action:"attack-react",label:"Ответить на атаку",visibility:"all"},
          {action:"attack-apply",label:"Мастер: применить к объявленной цели",visibility:"gm",dataset:{mode:"choose"}}
        ]})
    });
    // Foundry's ordinary dice total is also right-clickable: link the
    // initial Roll.toMessage to this resolved attack card by explicit ID.
    // Failing to attach the optional link never invalidates the attack roll.
    if(attackRollMessage?.setFlag&&attackCard?.id){
      try{await attackRollMessage.setFlag("hk-rpg","attackCardMessageId",attackCard.id);}
      catch(error){console.warn("HKRPG | could not link native dice total to attack card",error?.message);}
    }

    return { roll, succ, damage: rawDamage, targetActor };
  },

  // Own-turn, GM-only. Two-document imbalance decay uses a persisted
  // recovery stamp plus a resumable pending record, never a blind double refill.
  async recoverStamina(actor,{combat=game.combat}={}){
    if(!game.user?.isGM||game.users?.activeGM?.id!==game.user.id)
      return ui.notifications.warn("Начало хода и восстановление Выносливости подтверждает активный Мастер.");
    if(!combat||game.combat?.id!==combat.id)
      return ui.notifications.warn("Нет активного сражения.");
    const plan=previewTurnStamina(actor,combat);
    const retry=plan.reason==="imbalance-decay-pending";
    if(!plan.allowed&&!retry){
      if(plan.reason==="imbalance-needs-gm"||plan.reason==="nonzero-remainder-needs-gm"||
         plan.reason==="unsettled-imbalance")
        ui.notifications.info("Выносливость: требуется решение Мастера ("+plan.reason+"). Система ничего не изменила.");
      return plan;
    }
    const lock=actor.uuid;
    if(resourceWriteBusy(lock,pendingTurnStamina,pendingAttackStamina,pendingActorDamage,pendingResourceWrites)){
      ui.notifications.warn("HKRPG: запасы заняты другой операцией. Проверьте восстановление Выносливости в начале хода вручную.");
      return {allowed:false,reason:"in-progress"};
    }
    const gmId=game.user.id,combatId=combat.id,round=combat.round,turn=combat.turn,combatantId=combat.combatant?.id;
    const canContinue=()=>game.user?.isGM===true&&game.user.id===gmId&&game.users?.activeGM?.id===gmId&&
      game.combat?.id===combatId&&game.combat?.round===round&&game.combat?.turn===turn&&
      game.combat?.combatant?.id===combatantId&&game.combat?.combatant?.actor?.uuid===actor.uuid&&actor.isOwner===true;
    const stageOptions={canContinue,currentCombat:()=>game.combat};
    pendingTurnStamina.add(lock);
    try{
      const second=previewTurnStamina(actor,game.combat);
      if(retry){
        if(second.reason!=="imbalance-decay-pending"||second.stamp!==plan.stamp)
          return {allowed:false,reason:"pending-imbalance-changed"};
      }else if(!sameTurnStaminaPreview(plan,second))
        return {allowed:false,reason:"changed-after-preview"};
      if(!canContinue())return {allowed:false,reason:"turn-authority-changed"};
      if(retry||second.mode==="imbalance-recover"){
        const result=retry?
          await completePendingImbalanceTurn(actor,game.combat,stageOptions):
          await beginImbalanceTurn(actor,game.combat,second,stageOptions);
        if(!result.ok){
          ui.notifications.warn("Дисбаланс: операция не завершена ("+result.reason+"). Требуется проверка Мастера.");
          return {...result,allowed:false};
        }
        try{
          await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor}),
            content:"<p><b>"+esc(actor.name)+"</b>: начало своего хода, Выносливость "+
              result.recoveredTo+" (Дисбаланс "+result.imbalanceBefore+
              " → "+result.imbalanceAfter+"). Изменение состояния подтверждено.</p>"});
        }catch(error){console.error("HKRPG | imbalance recovery chat failed",error);}
        return {...result,allowed:true,applied:true};
      }
      await updateResourceFields(actor,second.update);
      if(!resourceWriteConfirmed(actor,second.update)){
        ui.notifications.warn("HKRPG: восстановление или отметка хода не подтверждены; проверьте запасы.");
        return {allowed:false,reason:"recovery-write-not-confirmed",stamp:second.stamp};
      }
      if(second.mode==="recover"){
        try{
          await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor}),
            content:"<p><b>"+esc(actor.name)+"</b>: начало собственного хода, Выносливость "+
              second.current+" → "+second.maximum+" (Дисбаланс 0; RUS v1.8, с. 9, 119–120).</p>"});
        }catch(error){console.error("HKRPG | stamina recovery chat failed",error);}
      }
      return {...second,applied:true};
    }catch(error){
      console.error("HKRPG | stamina or imbalance write failed; inspect pending state",error);
      ui.notifications.warn("Ошибка восстановления Выносливости/Дисбаланса. Проверьте состояние жука перед повтором.");
      return {allowed:false,reason:"stamina-write-failed-check-pending",stamp:plan.stamp};
    }finally{pendingTurnStamina.delete(lock);}
  },

  previewTurnStamina(actor,{combat=game.combat}={}){
    return previewTurnStamina(actor,combat);
  },

  async spendResources(actor,costs,{gloryStamina}={}) {
    if(!actor?.isOwner)return false;
    const glory=gloryStamina??await chooseGloryStamina(actor,costs?.stam??0);
    if(glory===null)return false;
    const key=acquireResourceWrite(actor);
    if(!key)return false;
    try{
      const plan=planResourceDebit(actor,costs,{gloryStamina:glory});
      if(!plan.ok)return false;
      const result=await commitResourcePlan(actor,plan);
      if(!result.ok){
        console.error("HKRPG | resource debit not confirmed",result);
        ui.notifications.warn("HKRPG: списание не подтверждено. Проверьте запасы перед повтором.");
      }
      return result.ok;
    }finally{pendingResourceWrites.delete(key);}
  },

  async spendSoul(actor, amount = 1) {
    return HK.spendResources(actor,{soul:amount});
  },

  async spendStamina(actor, amount = 1) {
    return HK.spendResources(actor,{stam:amount});
  },

  async focusSoul(actor) {
    return focusSoul(HK,actor,actionResourceLocks);
  },
  async focusArt(actor,item){return focusArt(actor,item,actionResourceLocks);},
  async discardArtFocus(actor){return discardArtFocus(actor,actionResourceLocks);},
  async closeArtAugment(actor){return closeArtAugment(actor,actionResourceLocks);},

  async rest(actor, { long = false, sleepActions = null, returnReceipt = false } = {}) {
    if(!actor?.isOwner)return ui.notifications.warn("Нет прав на персонажа.");
    if(criticalDamageState(actor).dead)return ui.notifications.warn("Жук погиб. Отдых ему недоступен.");
    if(long&&!inspectTraitSelections(actor).hungerComplete)return ui.notifications.warn("HKRPG: неопределённый Голод. Продолжительный отдых разрешите вручную или заполните варианты черт.");
    const lock=acquireResourceWrite(actor);
    if(!lock)return ui.notifications.warn("HKRPG: другая операция с запасами уже выполняется.");
    let progressionLock=null;
    try{
    if(actor.system?.kind==="character"&&progressionGM(actor)){
      progressionLock=acquireProgressionLock(actor);
      if(!progressionLock)return ui.notifications.warn("Другая операция прогрессии или Лагеря выполняется.");
    }
    if(sleepActions===null){
      let choice=null;
      await Dialog.prompt({title:long?"Продолжительный отдых":"Перерыв",
        content:`<p>Действий лагеря: ${long?2:1}. Выберите число действий Сна. Остальные действия разрешаются отдельно.</p><div class="form-group"><label>Сон</label><select id="hkSleep"><option value="0">0 — без сна</option><option value="1" selected>1</option>${long?'<option value="2">2</option>':""}</select></div>`,
        label:"Отдыхать",rejectClose:false,callback:html=>{choice=n(html.find("#hkSleep").val());}});
      if(choice===null)return;
      sleepActions=choice;
    }
    if(long&&!inspectTraitSelections(actor).hungerComplete)return ui.notifications.warn("HKRPG: Голод изменился во время выбора сна; отдых не применён.");
    const pools=actor.system.pools??{};
    if(!actor.isOwner)return ui.notifications.warn("Нет прав на персонажа.");
    const critical=criticalDamageState(actor);
    if(critical.dead)return ui.notifications.warn("Жук погиб. Отдых ему недоступен.");
    const input={long,sleepActions,satiety:pools.satiety?.value,hunger:HK.effectiveMeta(actor,"hunger"),minimum:restFoodMinimum(actor.items),physiology:physiologyTraits(actor.items,actor.system),
      heart:pools.heart?.value,heartMax:HK.effectivePoolMax(actor,"heart"),soul:pools.soul?.value,soulMax:HK.effectivePoolMax(actor,"soul"),mystic:sensoryMysticTraits(actor.items,actor.system),body:bodyTraits(actor.items,actor.system)};
    if(!validRestResources(input))return ui.notifications.warn("HKRPG: некорректные запасы или число действий Сна; отдых не выполнен.");
    const p=planRest(input);
    if(p.blocked)return ui.notifications.warn("Сытость ниже -100: жук погиб. Отдых отменён.");
    const updates={};
    if(actor.system?.kind==="character"){
      const camp=readCamp(actor),gm=()=>game.user?.isGM===true&&game.users?.activeGM?.id===game.user.id;
      const inCombat=()=>campInCombat(actor,[...Array.from(game.combats??[]),game.combat,game.combats?.viewed]);
      if(!camp.ok||camp.pending)return ui.notifications.warn("Сначала проверьте или завершите журнал обучения Лагеря.");
      if(camp.managed&&!gm())return ui.notifications.warn("Учтённый Отдых оформляет активный Мастер.");
      if(gm()){
        if(!progressionLock)return ui.notifications.warn("Полномочия изменились, повторите Отдых.");
        if(inCombat())return ui.notifications.warn("Учтённый Отдых доступен вне активного боя.");
        const yes=await Dialog.confirm({title:"Подтвердить фактический Отдых",content:"<p>Мастер подтверждает, что группа действительно отдыхает. Сон: "+p.sleepActions+"/"+p.campActions+". "+(camp.remaining?"Предыдущий Лагерь: неиспользованных действий "+camp.remaining+". Они будут закрыты без награды. ":"")+"Не создавайте новый Отдых для повторной попытки обучения. Мастер ограничивает частоту Перерывов.</p>",defaultYes:false});
        if(!yes||!gm()||!actor.isOwner||inCombat()||JSON.stringify(readCamp(actor).ledger)!==JSON.stringify(camp.ledger)||
          actor.system.pools?.satiety?.value!==input.satiety||actor.system.pools?.heart?.value!==input.heart||actor.system.pools?.soul?.value!==input.soul||
          restFoodMinimum(actor.items)!==input.minimum||JSON.stringify(physiologyTraits(actor.items,actor.system))!==JSON.stringify(input.physiology)||JSON.stringify(sensoryMysticTraits(actor.items,actor.system))!==JSON.stringify(input.mystic)||JSON.stringify(bodyTraits(actor.items,actor.system))!==JSON.stringify(input.body)||
          HK.effectiveMeta(actor,"hunger")!==input.hunger||HK.effectivePoolMax(actor,"heart")!==input.heartMax||HK.effectivePoolMax(actor,"soul")!==input.soulMax||criticalDamageState(actor).dead)return;
        const plan=planCampRest(actor,{long,sleepActions:p.sleepActions,dead:p.state.dead,id:foundry.utils.randomID(16),confirmed:true,discardRemaining:true});
        if(!plan.ok)return ui.notifications.warn("Лагерь не оформлен: "+plan.reason);
        Object.assign(updates,plan.updates);
      }
    }
    if(p.satiety!==n(pools.satiety?.value))updates["system.pools.satiety.value"]=p.satiety;
    if(p.heart!==n(pools.heart?.value))updates["system.pools.heart.value"]=p.heart;
    if(p.soul!==n(pools.soul?.value))updates["system.pools.soul.value"]=p.soul;
    if(actor.getFlag("hk-rpg","deathDoorSinceRest"))updates["flags.hk-rpg.deathDoorSinceRest"]=false;
    if(critical.managed&&p.heart>0)updates[CRITICAL_STATE_PATH]=null;
    try{
      if(Object.keys(updates).length)await updateResourceFields(actor,updates);
      if(!resourceWriteConfirmed(actor,updates))throw Error("rest write not confirmed");
    }catch(error){
      console.error("HKRPG | rest write uncertain",error);
      return ui.notifications.warn("HKRPG: отдых не подтверждён. Проверьте запасы перед повтором.");
    }
    try{await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor}),content:`<b>${esc(actor.name)}</b>: ${long?"продолжительный отдых":"перерыв"}. Сон: ${p.sleepActions}/${p.campActions}; Сытость -${p.loss} (итог ${p.satiety}); Сердца ${p.heart}; Душа ${p.soul}.${p.fullAttributeRecovery?" Линька: восстановите весь урон Характеристикам вручную.":p.attributeRecovery?" Восстановление 1 урона всем Характеристикам — примените вручную.":""}${p.glorySoulManual?" Бледный пух: запас Души полон; +1 Душа Славы — учтите вручную.":""}${p.state.dead?" Жук погиб от голода.":""}${p.campActions>p.sleepActions?" Остальные Действия Лагеря разрешаются отдельно.":""}`});}
    catch(error){console.error("HKRPG | rest chat failed after confirmed write",error);}
    return returnReceipt?{ok:true,updates,dead:p.state.dead}:updates;
    }finally{releaseProgressionLock(progressionLock);pendingResourceWrites.delete(lock);}
  },

  async useConsumable(item, actor = item?.actor) {
    if(isBombardierFall(item)&&game.user?.isGM)return activateBombardierFall(item);
    if(!item||!actor||!actor.isOwner)
      return ui.notifications.warn("HKRPG: нельзя использовать чужой предмет.");
    if(!inspectTraitSelections(actor).hungerComplete)return ui.notifications.warn("HKRPG: неопределённый Голод. Приём пищи разрешите вручную или заполните варианты черт.");
    const key=item.uuid??actor.uuid+":"+item.id;
    if(foodUsesInFlight.has(key))
      return ui.notifications.warn("HKRPG: применение этой порции уже выполняется.");
    const resourceKey=acquireResourceWrite(actor);
    if(!resourceKey)return ui.notifications.warn("HKRPG: другая операция с запасами уже выполняется.");
    foodUsesInFlight.add(key);
    try{
      const combat=foodUseInActiveCombat(actor,game.combat);
      const maximum=HK.effectivePoolMax(actor,"satiety")||
        actor.system?.pools?.satiety?.max;
      const plan=previewFoodUse(item,actor,{inCombat:combat,satietyMax:maximum});
      if(!plan.ok){
        const reason=plan.reason==="manual-food-resolution"
          ?"Нектар, мёд и амброзия требуют ручного разрешения особых эффектов Мастером."
          :["plant-diet-restricted","meat-diet-restricted"].includes(plan.reason)
            ?"Эта пища не даёт Сытости из-за черты рациона. Порция не списана; при необходимости разрешите вручную."
          :plan.reason==="not-food"
            ?"Автоматически разрешается только обычная еда; зелья, яды и другие расходники требуют отдельного правила."
            :"Приём пищи недоступен ("+plan.reason+").";
        return ui.notifications.warn("HKRPG: "+reason);
      }
      // Item first. On Actor failure, refund the portion only if neither
      // the actor nor its inventory changed. No claim of server atomicity.
      const fields={};
      if(plan.satietyAfter!==plan.satietyBefore)
        fields["system.pools.satiety.value"]=plan.satietyAfter;
      if(plan.staminaCost)
        fields["system.pools.stam.value"]=plan.staminaAfter;
      try{
        await item.update({"system.quantity":plan.quantityAfter});
        if(item.system.quantity!==plan.quantityAfter)
          throw Error("HKRPG: item quantity update was not applied");
      }catch(error){
        console.error("HKRPG | could not consume food portion",error);
        return ui.notifications.error("HKRPG: списание порции не подтверждено; запасы не изменялись. Проверьте количество перед повтором.");
      }
      // Item.update awaited: verify the original resource and combat snapshot again.
      // Do not refund on a concurrent change; let the GM reconcile the consumed portion.
      if(!actor.isOwner||item.parent!==actor||item.system?.quantity!==plan.quantityAfter||
        actor.system?.pools?.satiety?.value!==plan.satietyBefore||actor.system?.pools?.stam?.value!==plan.staminaBefore||
        (HK.effectivePoolMax(actor,"satiety")||actor.system?.pools?.satiety?.max)!==maximum||
        foodUseInActiveCombat(actor,game.combat)!==combat||!inspectTraitSelections(actor).hungerComplete){
        return ui.notifications.error("HKRPG: порция списана, но условия изменились. Мастер должен сверить количество и запасы; повтор не выполняйте.");
      }
      try{
        if(Object.keys(fields).length)await actor.update(fields);
        if(actor.system?.pools?.satiety?.value!==plan.satietyAfter||
          actor.system?.pools?.stam?.value!==plan.staminaAfter)
          throw Error("HKRPG: Actor resource write was not applied");
      }catch(error){
        console.error("HKRPG | food resource update failed",error);
        if(item.system?.quantity===plan.quantityAfter&&
          actor.system?.pools?.satiety?.value===plan.satietyBefore&&
          actor.system?.pools?.stam?.value===plan.staminaBefore){
          try{await item.update({"system.quantity":plan.quantityBefore});}
          catch(rollbackError){console.error("HKRPG | unsafe food refund requires GM",rollbackError);}
        }
        return ui.notifications.error("HKRPG: приём пищи не завершён. Мастер должен сверить количество и запасы; автоматическая компенсация возможна только при неизменных данных.");
      }
      try{
        await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor}),
          content:`<b>${esc(actor.name)}</b> съедает порцию «${esc(item.name)}». Сытость: ${plan.satietyBefore} → ${plan.satietyAfter}; Выносливость: ${plan.staminaBefore} → ${plan.staminaAfter}.${plan.manualNotes?" <i>Порча при хранении проверяется Мастером.</i>":""}`});
      }catch(error){console.error("HKRPG | food chat message not sent",error);}
      return true;
    }finally{foodUsesInFlight.delete(key);pendingResourceWrites.delete(resourceKey);}
  },

  async useTechnique(item, actor = item?.actor) {
    if (!item || !["art", "spell"].includes(item.type) || !actor) return ui.notifications.warn("Нужно Искусство или Тайна на листе жука.");
    if(!canActIndependently(actor))return ui.notifications.warn("Жук не может применять техники в этом состоянии.");
    if (!isStandaloneTechnique(item)) return ui.notifications.warn("HKRPG: это способность Пути или НИПа, а не самостоятельная техника.");
    if(actor.system?.kind==="character"&&item.type==="art"){
      if(!actor.isOwner||item.parent!==actor)return ui.notifications.warn("Искусство не принадлежит жуку.");
      return recordManualArt(actor,item,actionResourceLocks);
    }
    if(item.getFlag?.("hk-rpg","contentId")===POLLEN_ID)return castHealingPollen(item,actor,actionResourceLocks);
    if(item.getFlag?.("hk-rpg","contentId")===ENTANGLE_ID)return castEntangle(HK,item,actor,actionResourceLocks);
    if(item.getFlag?.("hk-rpg","contentId")===BLOOM_CHARGE_ID)return castCharge(HK,item,actor,actionResourceLocks);
    if (item.system?.manualResolution === true) {
      if(item.type==="art"&&actor.isOwner&&item.parent===actor){
        const preview=previewArtRequirements(actor,item);
        return ui.notifications.warn("HKRPG: Искусство разрешается Мастером вручную. "+preview.summary+". Ресурсы не списаны.");
      }
      return ui.notifications.warn("HKRPG: эта техника разрешается Мастером вручную; ресурсы не списаны.");
    }
    if(!actor.isOwner||item.parent!==actor)return ui.notifications.warn("HKRPG: техника не принадлежит этому персонажу.");
    const soulCost=item.system?.cost?.soul===undefined?0:item.system.cost.soul;
    const stamCost=item.system?.cost?.stam===undefined?0:item.system.cost.stam;
    if(!await HK.spendResources(actor,{soul:soulCost,stam:stamCost}))
      return ui.notifications.warn("HKRPG: стоимость техники не списана или результат не подтверждён; проверьте запасы.");
    try{await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: `<b>${esc(actor.name)}</b> применяет <b>${esc(item.name)}</b>.<p>Стоимость: ${stamCost} Выносливости, ${soulCost} Души.</p>${item.system?.description ? `<p>${esc(item.system.description)}</p>` : ""}` });}
    catch(error){console.error("HKRPG | technique chat failed after confirmed debit",error);}
    return true;
  },

  async toggleEquip(item) {
    const actor=item?.actor??item?.parent;
    const equipmentCombat=()=>globalThis.canvas?.scene?.id
      ?combatForAttacker({actor,
       token:controlledTokenForActor(actor),sceneId:globalThis.canvas.scene.id,
       viewed:game.combats?.viewed,active:game.combat})??game.combat??null
      :game.combat??null;
    if(actor?.getFlag?.("hk-rpg","pendingSpeedAction"))return ui.notifications.warn("HKRPG: сначала завершите предыдущий расход Скорости из листа или HUD.");
    const plan=planEquipmentToggle(item,actor,{combat:equipmentCombat()});
    if(!plan.ok){
      const reason=plan.reason==="combat-armor-requires-gm"
        ?"Надевание/снятие брони в бою: Мастер учитывает стоимость 1/2/3 Выносливости по с. 96; бесплатного переключения нет."
        :plan.reason==="other-armor-equipped"?"Сначала снимите другую броню."
        :"Экипировка недоступна ("+plan.reason+").";
      return ui.notifications.warn("HKRPG: "+reason);
    }
    const lock=acquireResourceWrite(actor);
    if(!lock)return ui.notifications.warn("HKRPG: другая операция с запасами или экипировкой уже выполняется.");
    try{
      if(item.type==="focus"&&plan.after){
        const pre=previewFocusAttunement(actor,item,{duringRest:true});
        if(!pre.ok)return ui.notifications.warn("HKRPG: настройка невозможна ("+pre.reason+").");
        const accepted=await Dialog.confirm({
          title:"HKRPG: настройка магической фокусировки",
          content:"<p>По книге (с. 98) настройка проводится во время Отдыха. Подтвердите, что персонаж отдыхает и выбранная известная Техника «"+
            esc(pre.technique)+"» действительно ему доступна. Одновременно можно быть настроенным только на одну фокусировку.</p>",
          defaultYes:false
        });
        if(!accepted)return false;
        const again=previewFocusAttunement(actor,item,{duringRest:true});
        if(!again.ok||again.techniqueId!==pre.techniqueId||again.technique!==pre.technique)
          return ui.notifications.warn("HKRPG: фокусировка изменилась; повторите настройку.");
      }
      if(plan.combatManualSpeed)return await useEquipmentSpeed(actor,item,plan);
      const again=planEquipmentToggle(item,actor,{combat:equipmentCombat()});
      if(!again.ok||again.field!==plan.field||again.before!==plan.before||
        Boolean(again.combatManualSpeed)!==Boolean(plan.combatManualSpeed)||
        (plan.combatManualSpeed&&again.combatManualSpeed.cost!==plan.combatManualSpeed.cost))
        return ui.notifications.warn("HKRPG: состояние экипировки изменилось; повторите выбор.");
      const updated=await item.update(plan.patch,item.type==="focus"?{hkRpgFocusAttune:true}:{});
      if(!confirmedEquipmentToggle(item,actor,plan,updated))
        return ui.notifications.warn("HKRPG: экипировка не подтверждена; проверьте состояние предмета.");
      return true;
    }catch(error){
      console.error("HKRPG | equipment write uncertain",error);
      return ui.notifications.warn("HKRPG: результат экипировки не подтверждён; проверьте предмет перед повтором.");
    }finally{pendingResourceWrites.delete(lock);}
  }
};

const foodUsesInFlight=new Set();
const boundDamageButtons=new WeakSet();
function bindDamageButtons(message,html){
   const root=html?.querySelectorAll?html:html?.[0];
   bindCounterattackApproval(message,root);
   bindActionChatCard(message,root,{
     "attack-react":()=>openAttackReactionMenu(HK,message),
     "attack-apply":({control})=>HK.handleChatDamageButton(control,message),
     "area-apply":({control})=>HK.handleChatDamageButton(control,message),
     "healing-apply":()=>applyHealingPollen(message,actionResourceLocks),
     "entangle-apply":()=>resolveEntangle(HK,message,actionResourceLocks),
     "charge-apply":()=>resolveCharge(message,actionResourceLocks),
     "escape-resolve":()=>HK.resolveOpposedEscapeFromChat(message),
     "grapple-confirm":()=>HK.confirmGrappleFromChat(message)
   });
   // A native Foundry Roll total is a separate ChatMessage. Its persisted
   // link points to the attack card, not to an unverified current Target.
   const linkedId=message?.getFlag?.("hk-rpg","attackCardMessageId");
   if(typeof linkedId==="string"&&validDamageMessageId(linkedId)){
     for(const total of root?.querySelectorAll(".dice-total")??[]){
       if(boundDamageButtons.has(total))continue;
       boundDamageButtons.add(total);
       total.title="ПКМ: объявить цель и выбрать реакцию на эту атаку";
       total.addEventListener("contextmenu",async event=>{
         event.preventDefault();
         event.stopPropagation();
         const attackMessage=game.messages?.get?.(linkedId);
         if(reactionAttackFromMessage(attackMessage)?.attackerUuid)
           await openAttackReactionMenu(HK,attackMessage);
       });
     }
   }
   for(const button of root?.querySelectorAll(".hk-art-reflection-retry")??[]){
     button.hidden=!game.user?.isGM||game.users?.activeGM?.id!==game.user.id;
     if(button.hidden||boundDamageButtons.has(button))continue;
     boundDamageButtons.add(button);
     button.addEventListener("click",async ev=>{
       ev.preventDefault();button.disabled=true;
       try{
         const response=message.getFlag("hk-rpg","defenseResponse");
         const actor=response?.targetUuid?await actorFromUuid(response.targetUuid):null;
         const result=await publishArtReflection(actor,response?.attackMessageId,message.id);
         if(!result.ok)ui.notifications.warn("Перенаправление: "+result.reason);
         else ui.notifications.info("Перенаправление подтверждено; повторной оплаты нет.");
       }finally{button.disabled=false;}
     });
   }
   for(const button of root?.querySelectorAll(".hk-chat-resolve-escape")??[]){
     if(boundDamageButtons.has(button))continue;
     boundDamageButtons.add(button);
     button.addEventListener("click",async ev=>{
       ev.preventDefault();button.disabled=true;
       try{await HK.resolveOpposedEscapeFromChat(message);}
       finally{button.disabled=false;}
     });
   }
   for(const button of root?.querySelectorAll(".hk-chat-critical-state")??[]){
     button.hidden=!game.user?.isGM||game.users?.activeGM?.id!==game.user.id;
     if(button.hidden||boundDamageButtons.has(button))continue;
     boundDamageButtons.add(button);
     button.addEventListener("click",async ev=>{
       ev.preventDefault();button.disabled=true;
       try{
         const uuid=message.getFlag("hk-rpg","criticalTargetUuid");
         const actor=typeof uuid==="string"?await actorFromUuid(uuid):null;
         if(actor)await chooseCriticalState(actor,actionResourceLocks);
       }finally{button.disabled=false;}
     });
   }
   for(const button of root?.querySelectorAll(".hk-chat-apply-grapple")??[]){
     if(boundDamageButtons.has(button))continue;
     boundDamageButtons.add(button);
     button.addEventListener("click",async ev=>{
       ev.preventDefault();button.disabled=true;
       try{await HK.confirmGrappleFromChat(message);}
       finally{button.disabled=false;}
     });
   }
  
  for(const button of root?.querySelectorAll(".hk-chat-defend")??[]){
    if(boundDamageButtons.has(button))continue;
    boundDamageButtons.add(button);
    button.addEventListener("click",async event=>{
      event.preventDefault();
      button.disabled=true;
      try{await game.hk?.respondToAttackFromChat?.(message);}
      finally{button.disabled=false;}
    });
  }
  for(const element of root?.querySelectorAll(".hk-attack-reaction-number, .hk-attack-reaction-open")??[]){
    if(element.dataset.hkAction)continue;
    if(boundDamageButtons.has(element))continue;
    boundDamageButtons.add(element);
    const open=async event=>{
      event.preventDefault();
      event.stopPropagation();
      if(element.disabled)return;
      element.disabled=true;
      try{await openAttackReactionMenu(HK,message);}
      finally{element.disabled=false;}
    };
    element.addEventListener("contextmenu",open);
    element.addEventListener("click",open);
  }
  for(const button of root?.querySelectorAll(".hk-chat-apply-damage")??[]){
    if(boundDamageButtons.has(button))continue;
    boundDamageButtons.add(button);
    button.addEventListener("click",async ev=>{
      ev.preventDefault();button.disabled=true;
      try{await HK.handleChatDamageButton(button,message);}
      finally{button.disabled=false;}
    });
  }
}
Hooks.on("renderChatMessage",bindDamageButtons);
Hooks.on("renderChatMessageHTML",bindDamageButtons);
Hooks.on("preMoveToken",preventEntangledMovement);
Hooks.on("preMoveToken",preventUnaccountedTurnMove);

function exposeHKApi() {
  const api = {
    HK,
    content: HKContentImporter,
    importContent: () => HKContentImporter.importAll(),
    openCharacterWizard: () => openCharacterWizard(HK),
    respondToAttackFromChat: (message, options={}) => openIncomingDefense(HK,message,options),
    chooseAttackReactionFromChat: message => openAttackReactionMenu(HK,message),
    previewImportContent: () => HKContentImporter.previewAll(),
    organizeContent: () => HKContentImporter.organizeContent(),
    importItems: () => HKContentImporter.importItems(),
    syncApprovedIcons: options => syncApprovedIcons(options),
    syncApprovedDescriptions: options => syncApprovedDescriptions(options),
    // Read-only GM preflight. Never trigger writes, backup deletion, or migration.
    previewWorldReadiness: () => previewWorldReadiness(),
    previewWorldReadinessSummary: () => previewWorldReadiness({summaryOnly:true}),
    // Private on-screen GM review; contains document names/IDs and is NEVER logged.
    previewWorldConflictReview: () => previewWorldReadiness({localConflicts:true}),
    // Source-backed, pure scene preview: never applies GM terrain decisions or spends Stamina.
    previewTerrainMovement: (actor, context={}) => terrainMovementPreview(actor, context),
    previewJumpAction: (actor, context={}) => jumpActionPreview(actor, context),
    previewDefensiveRoll: (actor, context={}) => defensiveRollPreview(actor, context),
    previewOuterLayerDefense: (actor, context={}) => outerLayerDefensePreview(actor, context),
    previewResilientStatus: (actor, context={}) => resilientStatusPreview(actor, context),
    previewPoisonDefense: (actor, context={}) => poisonDefensePreview(actor, context),
    syncDocumentedEquipment: options => syncDocumentedEquipment(options),
    importCreatures: () => HKContentImporter.importCreatures(),
    importNpcs: () => HKContentImporter.importNpcs(),
    recoverStamina: (actor, options) => HK.recoverStamina(actor, options),
    previewTurnStamina: (actor, options) => HK.previewTurnStamina(actor, options),
    previewDamagePools: (actor, options={}) => previewDamagePools(actor,options),
    // Advisory plans only; operation keys must be persisted by a future resolver.
    previewBleedingTurn: (actor, options={}) => previewBleedingTurn(actor,options.combat??game.combat,options),
    resolveBleedingTurn: actor => resolveBleedingTurn(actor,game.combat,{
      applyDamage:HK.applyAttackDamageToActor,locks:actionResourceLocks,notify:true
    }),
    resolveStandardODTurn: actor => resolveStandardODTurn(actor,game.combat,{applyDamage:HK.applyAttackDamageToActor,notify:true}),
    manageStandardOD: actor => manageStandardOD(actor,actionResourceLocks),
    burnStandardOD: actor => burnStandardOD(actor,actionResourceLocks),
    previewDelayedDamageMerge,previewOrdinaryStatusMerge,previewDelayedDamageBurn,
    previewDelayedDamageTick,previewPoisonCoating,previewPoisonHit,previewPoisonSceneEnd,
    previewAttackTurnTax: (actor, options={}) => previewAttackTurnTax(actor,options.combat===undefined?game.combat:options.combat,options.sourceToken??null),
    focusSoul: (actor, options) => HK.focusSoul(actor, options),
    rest: (actor, options) => HK.rest(actor, options),
    useConsumable: (item, actor) => HK.useConsumable(item, actor),
    useTechnique: (item, actor) => HK.useTechnique(item, actor),
    toggleEquip: item => HK.toggleEquip(item),
    rollInitiative: (actor, options) => HK.rollInitiative(actor, options),
    rollSelectedInitiatives: options => HK.rollSelectedInitiatives(options),
    rollWeaponAttack: (actor, weapon, options) => HK.rollWeaponAttack(actor, weapon, options),
    rollCheck: (actor, options) => HK.rollCheck(actor, options),
    useGroundDash: (actor, token) => useGroundDash(actor,token,actionResourceLocks),
    useSpeedAction: (actor,token,kind="move") => useSpeedAction(actor,token,actionResourceLocks,kind),
    removeImbalance: actor => removeImbalance(actor,actionResourceLocks),
    setImbalance: actor => setImbalance(actor,actionResourceLocks),
    chooseCriticalState: actor => chooseCriticalState(actor,actionResourceLocks),
    openBookNpc,
    escapeGrapple: actor => HK.escapeGrapple(actor),
    escapeEntangle: actor => escapeEntangle(HK,actor,actionResourceLocks),
    resolveOpposedEscapeFromChat: message => HK.resolveOpposedEscapeFromChat(message),
    releaseGrapple: actor => HK.releaseGrapple(actor),
    applyAttackDamageToActor: (actor, payload) => HK.applyAttackDamageToActor(actor, payload),
    applySizeTemplate: (actor, key) => HK.applySizeTemplate(actor, key),
    syncActorMaximums: actor => HK.syncActorMaximums(actor)
  };
  game.hk = Object.assign(game.hk ?? {}, api);
  return game.hk;
}

Hooks.once("init", () => {
  console.log("HK-RPG | init");
  // Only a GM can change a world setting. The default implements the owner's
  // requested simple campaign start, not a purported book restriction.
  game.settings.register("hk-rpg","wizardStartMode",{
    name:"Стартовый комплект при создании жука",
    hint:"Простой старт Фарлума (домашнее правило): оружие до 100 Гео, без бесплатных амулетов, броня/щит необязательны, 100 Гео. Рекомендации среднего старта дополнения: полный список оружия, щит/броня и амулеты, 200 Гео.",
    scope:"world",config:true,type:String,default:"campaign",
    choices:{"campaign":"Фарлум — простой старт","book-medium":"Дополнение — средний старт"}
  });
  game.settings.register("hk-rpg","wizardCampaignTraitLimit",{
    name:"Максимум основных черт на простом старте",
    hint:"Домашнее правило Фарлума. Книга v1.8 (с. 11) допускает до 7 основных черт; можно установить более строгий предел только для режима «Простой старт».",
    scope:"world",config:true,type:Number,default:5,
    range:{min:1,max:7,step:1}
  });
  registerApprovedIconBackups();
  registerApprovedDescriptionBackups();
  registerDocumentedEquipmentBackups();
  registerWorldContentBackups();
  registerManualActorBackups();
  registerImportCreationBackups();
  registerFoundationReadinessMenu();
  exposeHKApi();
  CONFIG.Actor.documentClass = HKActor;
  CONFIG.Item.documentClass = HKItem;
  // Native Combat Tracker initiative button must use the HK d6 sum.
  CONFIG.Combat.documentClass = HKCombat;
  CONFIG.Combatant.documentClass = HKCombatant;
  Actors.unregisterSheet("core", ActorSheet);
  Actors.registerSheet("hk-rpg", HKBugSheet, { types: ["bug"], makeDefault: true });
  Items.unregisterSheet("core", ItemSheet);
  Items.registerSheet("hk-rpg", HKWeaponSheet, { types: ["weapon"], makeDefault: true });
  Items.registerSheet("hk-rpg", HKArmorSheet, { types: ["armor"], makeDefault: true });
  Items.registerSheet("hk-rpg", HKGenericItemSheet, { types: ["shield", "focus", "condition", "trait", "path", "art", "spell", "charm", "consumable", "gear"], makeDefault: true });
});

Hooks.once("ready", () => {
  exposeHKApi();
  // Serial migration: the image reconciliation finishes before full document
  // snapshots are taken. This avoids overwriting a concurrent icon upgrade.
  void (async () => {
    try {
      await syncApprovedIcons({apply:true,auto:true});
    } catch (error) {
      console.error("HKRPG | automatic approved icon repair failed",error);
      ui.notifications.error("HKRPG: автоматическое восстановление иконок не удалось.");
    }
    try {
      await syncDocumentedEquipment({apply:true,auto:true});
    } catch (error) {
      console.error("HKRPG | automatic documented equipment upgrade failed",error);
      ui.notifications.error("HKRPG: автоматическое обновление описаний и механик не удалось; резервная копия и изменения проверяются отдельно.");
    }
    try {
      // All approved illustrated items (including PARTIAL charms), not only equipment.
      // Backup-first, sourceKey/contentId-verified, preserves custom descriptions.
      await syncApprovedDescriptions({apply:true,auto:true});
    } catch (error) {
      console.error("HKRPG | automatic approved Item description repair failed",error);
      ui.notifications.error("HKRPG: восстановление пустых описаний не удалось; пользовательские правки не затронуты.");
    }
  })();
});

// The active GM is the sole writer. updateCombat fires only on a real turn/round
// transition; duplicate events are ignored using the Actor's persisted turn stamp.
Hooks.on("updateCombat",(combat,change)=>{
  if(!game.user?.isGM||game.users?.activeGM?.id!==game.user.id)return;
  if(!Object.prototype.hasOwnProperty.call(change??{},"turn")&&
     !Object.prototype.hasOwnProperty.call(change??{},"round")&&
     !Object.prototype.hasOwnProperty.call(change??{},"started"))return;
  if(game.combat?.id!==combat?.id)return;
  // The old count is inapplicable as soon as the combatant turn changes.
  // The active GM also removes ended-turn flags when those actors are inactive.
  for(const row of endedAttackTurnRecords(combat)){
    void (async()=>{
      if(row.actor.flags?.["hk-rpg"]?.turnAttackTax?.scope!==row.scope)return;
      if(game.combat?.id!==combat.id||
         game.combat?.combatant?.actor?.uuid===row.actor.uuid)return;
      const lock=acquireResourceWrite(row.actor);
      if(!lock)return; // Old scope is already inapplicable; cleanup is optional.
      try{await row.actor.update({"flags.hk-rpg.turnAttackTax":null});}
      finally{pendingResourceWrites.delete(lock);}
    })().catch(error=>console.error("HKRPG | attack-tax reset failed; next turn remains isolated",error));
  }
  const actor=combat.combatant?.actor;
  if(actor?.isOwner)void (async()=>{
    await resolveBleedingTurn(actor,combat,{applyDamage:HK.applyAttackDamageToActor,locks:actionResourceLocks});
    await resolveStandardODTurn(actor,combat,{applyDamage:HK.applyAttackDamageToActor});
    // Do not recover resources for a turn which ended while damage was resolving.
    if(game.combat?.id!==combat.id||game.combat?.combatant?.actor?.uuid!==actor.uuid)return;
    await resolveSoulFocusForTurn(actor,combat,actionResourceLocks);
    await resolveArtFocusForTurn(actor,combat,actionResourceLocks);
    await HK.recoverStamina(actor,{combat});
  })().catch(error=>console.error("HKRPG | own-turn resolution needs review",error));
});

