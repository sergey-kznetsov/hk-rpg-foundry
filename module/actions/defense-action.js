/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
import { actionFromMessage, beginAction, configureAction, publishAction, resolveAction } from "./action-engine.js";
import { rerollIndices, resolvedParryDamage } from "../mechanics/combat.js";
import { defenseReactionPreview, verifyDefenseRolls } from "../mechanics/defense-reactions.js";
import {sameReactionTurn,reflectionReceipt,ART_REFLECTION_PATH,readReflection} from "../mechanics/art-reactions.js";

export function reactionAttackFromMessage(message) {
  const attack = message?.getFlag?.("hk-rpg", "attackDamage");
  if (attack) return attack;
  const action = actionFromMessage(message);
  const grapple = message?.getFlag?.("hk-rpg", "grappleAttack");
  if (action?.kind !== "grapple" || action.status !== "awaiting-resolution" || !grapple) return null;
  return {
    ...grapple,
    grapple: true,
    successes: grapple.attackSuccesses,
    amount: 0,
    restrictedTargetUuid: message.getFlag("hk-rpg", "grappleTargetUuid") ?? null
  };
}

export function defenseResponses(messages, attackMessageId, actorUuid) {
  return Array.from(messages ?? []).filter(message => {
    const response = message.getFlag?.("hk-rpg", "defenseResponse");
    return response?.attackMessageId === attackMessageId && response.targetUuid === actorUuid;
  });
}

export async function rollDefenseAction({ actor, attackMessage, attack, request, tokenUuid, evaluate }) {
  if (!Number.isSafeInteger(request.invested) || request.invested < 0) {
    return { ok: false, reason: "invalid-investment" };
  }
  const plan = defenseReactionPreview(actor, attack, request);
  if (!plan.allowed) return { ok: false, reason: plan.reason };
  const glorySpend = request.glorySpend ?? 0;
  if (!Number.isSafeInteger(glorySpend) || glorySpend < 0 || glorySpend > plan.cost)
    return { ok: false, reason: "invalid-glory-stamina" };
  const attackActionId = actionFromMessage(attackMessage)?.id ?? null;
  const started = beginAction({
    kind: "defense",
    actor,
    item: actor.items?.get?.(plan.shieldId ?? plan.weaponId),
    target: { mode: "assigned", selectedUuid: actor.uuid, referenceTokenUuid: tokenUuid },
    context: { attackMessageId: attackMessage.id, attackActionId }
  });
  if (!started.ok) return started;
  const { action } = started;
  const parameters = {
    method: plan.method,
    shieldId: plan.shieldId ?? null,
    weaponId: plan.weaponId ?? null,
    invested: plan.invested,
    ...(plan.art?{artItemId:plan.artItemId,artScope:plan.artScope}:{})
  };
  const configured = configureAction(action, {
    costs: { stam: plan.cost - glorySpend, ...(glorySpend ? { gloryStam: glorySpend } : {}) },
    parameters,
    deferCost: true
  });
  if (!configured.ok) return configured;

  const rolls = [];
  let indices = [];
  if (plan.dice > 0) {
    const initial = await evaluate(plan.dice);
    rolls.push(initial);
    const values = initial.terms?.find(term => Array.isArray(term.results))?.results?.map(die => die.result) ?? [];
    if (values.length !== plan.dice) return { ok: false, reason: "wrong-dice-pool" };
    indices = rerollIndices(values, plan.rerolls);
    for (let i = 0; i < indices.length; i++) {
      // Each entry in indices corresponds to one additional recorded roll.
      rolls.push(await evaluate(1));
    }
  }
  const successes = rolls.length > 0
    ? verifyDefenseRolls(rolls, { rerollIndices: indices }, plan.rerolls) : 0;
  if (successes === null) return { ok: false, reason: "unverified-defense-roll" };
  const result = {
    dice: plan.dice, rerollIndices: indices, successes, attackSuccesses: attack.successes
  };
  const resolved = resolveAction(action, result);
  if (!resolved.ok) return resolved;
  const published = publishAction(action, { awaitingResolution: true });
  if (!published.ok) return published;
  return {
    ok: true, action, rolls, plan,
    response: {
      attackMessageId: attackMessage.id, actionId: attackActionId, targetUuid: actor.uuid,
      ...parameters, ...result, cost: plan.cost, defenseActionId: action.id,
      ...(glorySpend ? { glorySpend } : {})
    }
  };
}

export function checkRecordedDefense({ actor, attackMessage, attack, messages, users }) {
  const invalid = reason => ({ kind: "invalid", reason });
  const candidates = defenseResponses(messages, attackMessage.id, actor.uuid);
  if (!candidates.length) return { kind: "none" };
  if (candidates.length !== 1) return invalid("multiple-replies");

  const [reply] = candidates;
  const response = reply.getFlag("hk-rpg", "defenseResponse");
  const attackAction = actionFromMessage(attackMessage);
  if (attackAction && response.actionId !== attackAction.id) return invalid("action-mismatch");
  const author = users?.get?.(reply.author?.id ?? reply.user?.id ?? reply.user) ?? reply.author;
  if (!author || !actor.testUserPermission?.(author, "OWNER")) return invalid("reply-not-owner");
  if (response.attackSuccesses !== attack.successes ||
      !Number.isSafeInteger(response.invested) || response.invested < 0) {
    return invalid("stale-attack-or-investment");
  }
  const defenseAction = actionFromMessage(reply);
  const glorySpend = response.glorySpend ?? 0;
  if (!Number.isSafeInteger(glorySpend) || glorySpend < 0 || glorySpend > response.cost ||
      (glorySpend > 0 && !defenseAction)) return invalid("invalid-glory-stamina");
  if (response.defenseActionId != null || reply.getFlag("hk-rpg", "action") != null) {
    if (!defenseAction || defenseAction.id !== response.defenseActionId || defenseAction.kind !== "defense" ||
        defenseAction.status !== "awaiting-resolution" || defenseAction.actorUuid !== actor.uuid ||
        defenseAction.target?.selectedUuid !== actor.uuid || defenseAction.requestedBy !== author.id ||
        defenseAction.context?.attackMessageId !== attackMessage.id ||
        defenseAction.context.attackActionId !== (attackAction?.id ?? null) ||
        defenseAction.costs?.deferred !== true || defenseAction.costs.committed !== false ||
        defenseAction.costs.values?.stam !== response.cost - glorySpend ||
        (defenseAction.costs.values?.gloryStam ?? 0) !== glorySpend) {
      return invalid("defense-action-mismatch");
    }
    const matches = (snapshot, fields) => fields.every(key => snapshot?.[key] === response[key]);
    if (!matches(defenseAction.parameters, ["method", "invested", "shieldId", "weaponId"]) ||
        !matches(defenseAction.result, ["dice", "successes", "attackSuccesses"]) ||
        JSON.stringify(defenseAction.result?.rerollIndices) !== JSON.stringify(response.rerollIndices)) {
      return invalid("defense-action-mismatch");
    }
  }
  const plan = defenseReactionPreview(actor, attack, { ...response, allowGlory: false });
  if(plan.art&&(!defenseAction||defenseAction.parameters?.artItemId!==response.artItemId||
    !sameReactionTurn(plan.artScope,response.artScope)||!sameReactionTurn(defenseAction.parameters?.artScope,response.artScope)))return invalid("reaction-art-context-mismatch");
  if(!plan.art&&(response.artItemId!=null||response.artScope!=null||defenseAction?.parameters?.artItemId!=null))return invalid("unexpected-reaction-art");
  if (!plan.allowed || plan.cost !== response.cost || plan.dice !== response.dice ||
      (defenseAction && plan.invested !== response.invested)) return invalid("reaction-no-longer-available");
  const rolls = reply.rolls ?? [];
  let successes = 0;
  if (plan.dice === 0) {
    if (rolls.length !== 0 || response.successes !== 0) return invalid("malformed-zero-dice");
  } else {
    const dice = rolls[0]?.terms?.find(term => Array.isArray(term.results))?.results;
    if (dice?.length !== plan.dice) return invalid("wrong-dice-pool");
    const verified = verifyDefenseRolls(rolls, response, plan.rerolls);
    if (verified === null || verified !== response.successes) return invalid("unverified-defense-roll");
    successes = verified;
  }
  const parried = ["shield", "weapon","aspid-shield","aspid-weapon"].includes(response.method);
  const payment = { defenseCost: plan.cost, ...(glorySpend ? { defenseGlory: glorySpend } : {}) };
  let artDefense=null;
  if(plan.art){
    const updates={...plan.art.updates};
    let reflection=null;
    if(plan.art.spec.trigger==="ranged-parry"&&successes>0){
      reflection=reflectionReceipt(actor,attack,attackMessage.id,reply.id,defenseAction.id,successes);
      if(!reflection||readReflection(actor,attackMessage.id))return invalid("reflection-receipt-conflict");
      updates[ART_REFLECTION_PATH+"."+attackMessage.id]=reflection;
    }
    artDefense={name:plan.art.spec.name,contentId:plan.art.spec.contentId,
      soakBonus:plan.soakBonus??0,updates,reflection};
    if(plan.art.spec.trigger==="incoming-soak")return {kind:"resolved",reply,response,successes,method:response.method,
      payload:{...attack,...payment},artDefense};
  }
  if (attack.grapple === true) {
    return { kind: "resolved", reply, response, successes, method: response.method, ...payment };
  }
  if (attack.area === true && attack.fixedDamage === true) {
    return {
      kind: "resolved", reply, response, successes, method: response.method,
      payload: { ...attack, amount: successes < attack.successes ? attack.amount : 0, ...payment }
    };
  }
  const calculated = resolvedParryDamage({
    baseDamage: attack.baseDamage,
    attackSuccesses: attack.successes,
    parrySuccesses: successes,
    attackerInvestment: attack.invested,
    capBonus: attack.damageCapBonus,
    cruel: parried && attack.cruel === true,
    defenderExtraStamina: parried ? response.invested : 0
  });
  return {
    kind: "resolved", reply, response, successes, method: response.method,
    ...(artDefense?{artDefense}:{}),
    payload: {
      ...attack, amount: calculated.amount,
      degradeArmor: calculated.remaining > 0 && attack.degradeArmor,
      ...payment
    }
  };
}
