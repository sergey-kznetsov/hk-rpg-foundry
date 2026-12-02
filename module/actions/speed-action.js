/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 pp. 8, 116–118. KEEP: scene-turn, resource/action engine and dash route.
import { sceneTurnForActor } from "../mechanics/scene-turn.js";
import { effectiveMeta } from "../mechanics/effects.js";
import { previewTurnSpeed, planTurnSpeedDebit, sameTurnSpeedPlan } from "../mechanics/turn-speed.js";
import { combatForAttacker } from "../mechanics/attack-combat-context.js";
import { criticalDamageState, canActIndependently } from "../mechanics/damage-pools.js";
import { activeEntanglement } from "../mechanics/entanglement.js";
import { planEquipmentToggle, confirmedEquipmentToggle } from "../mechanics/equipment-toggle.js";
import { updateResourceFields, confirmedAttackDebitWrite } from "../mechanics/resource-plans.js";
import { actionMessageFlag, beginAction, configureAction, commitActionCost, resolveAction, publishAction } from "./action-engine.js";
import { renderActionChatCard } from "./action-chat-card.js";
import { directions, position, samePosition, openRoute } from "./ground-dash-action.js";
import { isActiveGM } from "./mystery-cast.js";

const NS="hk-rpg", FLAG="pendingSpeedAction", PATH="flags.hk-rpg."+FLAG;
const authorizedMoves=new Set();
const whole=v=>Number.isSafeInteger(v)&&v>=0;
const pendingFor=actor=>actor?.getFlag?.(NS,FLAG);
const warn=message=>{ui.notifications.warn("HKRPG: "+message);return false;};
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function context(actor,token=null){
  const turn=sceneTurnForActor(actor,token);
  if(!turn)return null;
  const budget=previewTurnSpeed(actor,turn.scope,Math.max(0,effectiveMeta(actor,"speed")));
  return budget.ok?{turn,budget}:null;
}
export function speedDisplay(actor,token=null){
  const current=context(actor,token);
  return {available:Boolean(current),remaining:current?.budget.remaining??null,
    maximum:current?.budget.maximum??null,pending:Boolean(pendingFor(actor))};
}
function actorMayAct(actor){
  return actor?.isOwner===true&&canActIndependently(actor)&&(!game.user?.isGM||isActiveGM());
}
function mayWalk(actor,token){
  const statuses=actor.system?.combat?.statuses??{};
  const critical=criticalDamageState(actor);
  return actorMayAct(actor)&&critical.allowed&&!critical.active&&actor.system?.pools?.heart?.value>0&&
    !statuses.grappled&&!statuses.immobilized&&!activeEntanglement(actor,token.document.uuid)&&
    actor.system?.derived?.character?.encumbrance!=="blocked";
}
function sameBudget(a,b){
  return Boolean(a?.ok&&b?.ok&&a.scope===b.scope&&a.maximum===b.maximum&&a.spent===b.spent&&
    JSON.stringify(a.records)===JSON.stringify(b.records));
}
function exactToken(actor,paid){
  if(canvas.scene?.id!==paid.sceneId)return null;
  return (canvas.tokens?.placeables??[]).find(t=>t.document?.uuid===paid.tokenUuid&&t.actor?.uuid===actor.uuid)??null;
}
function paidStillRecorded(actor,paid){
  const saved=pendingFor(actor);
  if(!paid?.action?.id||saved?.action?.id!==paid.action.id||paid.action.actorUuid!==actor.uuid||
      !whole(paid.cost)||!whole(paid.maximum)||!whole(paid.expectedSpent)||
      paid.action.costs?.values?.speed!==paid.cost||paid.action.kind!=="speed-"+paid.kind||
      !["move","equipment","minor"].includes(paid.kind))return false;
  const state=previewTurnSpeed(actor,paid.scope,paid.maximum);
  return state.ok&&state.records.some(r=>r.scope===paid.scope&&r.spent===paid.expectedSpent);
}
async function clearPaid(actor,paid){
  if(!paidStillRecorded(actor,paid))return false;
  const updated=await updateResourceFields(actor,{[PATH]:null});
  return !pendingFor(updated?.uuid===actor.uuid?updated:actor);
}
function canRecover(actor,paid){
  return actor?.isOwner===true&&(isActiveGM()||(!game.user?.isGM&&paid?.action?.requestedBy===game.user?.id));
}
async function complete(actor,paid,action){
  if(!canRecover(actor,paid)||!paidStillRecorded(actor,paid))return false;
  const token=exactToken(actor,paid);
  if(paid.kind==="move"){
    if(!token)return false;
    if(!samePosition(position(token.document),paid.destination)){
      if(!samePosition(position(token.document),paid.origin)||sceneTurnForActor(actor,token)?.scope!==paid.scope||
          !mayWalk(actor,token))return false;
      const route=openRoute(token,paid.origin,paid);
      if(!route||!samePosition(route.at(-1),paid.destination))return false;
      authorizedMoves.add(token.document.uuid);
      try{await token.document.move(route);}finally{authorizedMoves.delete(token.document.uuid);}
      const fresh=exactToken(actor,paid);
      if(!fresh||!samePosition(position(fresh.document),paid.destination))return false;
    }
  }else if(paid.kind==="equipment"){
    const item=actor.items?.get?.(paid.itemId);
    if(!item||item.parent!==actor||item.isOwner===false||!["weapon","shield","gear"].includes(item.type)||
        paid.field!=="equipped"||typeof paid.before!=="boolean"||paid.after!==!paid.before)return false;
    if(item.system?.[paid.field]!==paid.after){
      const turn=token&&sceneTurnForActor(actor,token);
      if(turn?.scope!==paid.scope||!actorMayAct(actor))return false;
      const plan=planEquipmentToggle(item,actor,{combat:turn.combat});
      if(!plan.ok||plan.field!==paid.field||plan.before!==paid.before||plan.after!==paid.after||
          !plan.combatManualSpeed||plan.combatManualSpeed.cost!==paid.sourceCost)return false;
      const updated=await item.update(plan.patch);
      if(!confirmedEquipmentToggle(item,actor,plan,updated))return false;
    }
  }
  if(!await clearPaid(actor,paid))return false;
  resolveAction(action,{spent:paid.cost,remainingAtPayment:Math.max(0,paid.maximum-paid.expectedSpent),
    ...(paid.kind==="move"?{cells:paid.cells,destination:paid.destination}:{}),
    ...(paid.kind==="equipment"?{itemId:paid.itemId,equipped:paid.after}:{})});
  publishAction(action);
  try{
    await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor,token:token?.document}),
      flags:{[NS]:{action:actionMessageFlag(action)}},content:renderActionChatCard({action,
        title:actor.name+" — "+({move:"Движение",equipment:"Смена снаряжения",minor:"Малое действие"}[paid.kind]),
        bodyHtml:"<p>"+(paid.kind==="move"?paid.cells+" кл. · "+esc(paid.direction):
          paid.kind==="equipment"?esc(action.source.itemName)+" · "+(paid.after?"взято":"убрано"):"Расход подтверждён")+
          ". Остаток Скорости после оплаты: "+Math.max(0,paid.maximum-paid.expectedSpent)+".</p>",
        notes:paid.kind==="move"?["Мастер разрешает провоцированные атаки, местность и особые способы движения."]:
          paid.kind==="minor"?["Эффект малого действия разрешён вручную Мастером."]:[]})});
  }catch(error){console.error("HKRPG | speed action chat failed after confirmed consequence",error);}
  return true;
}
async function recover(actor){
  const saved=pendingFor(actor);
  if(!saved||!canRecover(actor,saved)||!paidStillRecorded(actor,saved))return warn("Незавершённый расход Скорости требует проверки Мастера.");
  const paid=structuredClone(saved);
  let choice=null;
  await Dialog.prompt({title:"Незавершённый расход Скорости",content:
    '<p>Расход уже записан. Продолжение не списывает его второй раз.</p><select id="hkSpeedRecovery">'+
    '<option value="resume">Завершить действие</option>'+(isActiveGM()?'<option value="close">Закрыть после ручного решения, без возврата Скорости</option>':'')+'</select>',
    label:"Подтвердить",rejectClose:false,callback:html=>{choice=html.find("#hkSpeedRecovery").val();}});
  if(!choice)return false;
  if(!canRecover(actor,paid)||!paidStillRecorded(actor,paid))return warn("Запись действия изменилась.");
  if(choice==="close"&&isActiveGM())return await clearPaid(actor,paid)||warn("Закрытие не подтверждено.");
  if(choice!=="resume")return false;
  const action=paid.action;
  const committed=await commitActionCost(action,{perform:()=>pendingFor(actor),confirm:()=>paidStillRecorded(actor,paid)});
  if(!committed.ok||!await complete(actor,paid,action))return warn("Действие оплачено. Проверьте прежний ход, положение и снаряжение; Мастер может закрыть запись вручную.");
  return true;
}
async function reserve(actor,initial,details,cost,item=null){
  if(!actorMayAct(actor)||pendingFor(actor)||actor.getFlag(NS,"pendingGroundDash"))return warn("Завершите предыдущую операцию.");
  const live=context(actor,initial.turn.token);
  if(!live||!sameBudget(initial.budget,live.budget))return warn("Ход или запас Скорости изменился; подтвердите действие заново.");
  const plan=planTurnSpeedDebit(actor,live.turn.scope,live.budget.maximum,cost);
  if(!plan.ok)return warn("Недостаточно Скорости или неверная стоимость.");
  const started=beginAction({kind:"speed-"+details.kind,actor,item,context:{scope:live.turn.scope}});
  if(!started.ok)return warn("Действие недоступно.");
  const {action}=started;
  if(!configureAction(action,{costs:{speed:cost},parameters:details}).ok)return false;
  const paid={...details,scope:live.turn.scope,sceneId:live.turn.sceneId,tokenUuid:live.turn.token.document.uuid,
    maximum:live.budget.maximum,expectedSpent:plan.spent,cost,action:actionMessageFlag(action)};
  const updates={...plan.updates,[PATH]:paid};
  const committed=await commitActionCost(action,{perform:()=>{
    const again=context(actor,live.turn.token);
    if(!actorMayAct(actor)||!again||!sameTurnSpeedPlan(plan,planTurnSpeedDebit(actor,again.turn.scope,again.budget.maximum,cost))||
        pendingFor(actor)||actor.getFlag(NS,"pendingGroundDash"))throw Error("stale-speed-plan");
    return updateResourceFields(actor,updates);
  },confirm:returned=>confirmedAttackDebitWrite(actor,updates,returned)});
  if(!committed.ok)return warn("Расход не подтверждён. Сверьте запас и незавершённую операцию перед повтором.");
  if(!await complete(actor,paid,action))return warn("Скорость оплачена. Завершите действие через кнопку Скорости, не оплачивая повторно.");
  return true;
}

// Called from the existing equipment route while its Actor resource lock is held.
export async function useEquipmentSpeed(actor,item,plan){
  if(pendingFor(actor))return warn("Сначала завершите предыдущий расход Скорости.");
  const initial=context(actor);
  if(!initial||!actorMayAct(actor)||actor.getFlag(NS,"pendingGroundDash"))return warn("Смена снаряжения доступна в свой ход после завершения других операций.");
  const sourceCost=plan.combatManualSpeed?.cost;
  if(sourceCost===null&&!isActiveGM())return warn("Вес неизвестен; стоимость действия подтверждает Мастер.");
  let chosen=null;
  const gm=isActiveGM();
  await Dialog.prompt({title:"Смена снаряжения в бою",content:
    '<p>'+esc(item.name)+' · Осталось '+initial.budget.remaining+' Скорости.</p>'+
    (sourceCost===null?'<label>Стоимость по решению Мастера <input id="hkSpeedCost" type="number" min="0" step="1" value="1"/></label>':
      '<p>Обычное малое действие: '+sourceCost+' Скорости (с. 118).</p>')+
    (gm&&sourceCost!==null?'<label>Контекст <select id="hkGearSpeedMode"><option value="normal">Обычное действие</option><option value="belt">Свободная рука ↔ Пояс (с. 8, без расхода)</option></select></label>':'')+
    '<p>Подтвердите доступную руку, место предмета и решение Мастера. Вне стандартного действия требуется ручное разрешение.</p>',
    label:"Подтвердить",rejectClose:false,callback:html=>{
      const mode=gm&&sourceCost!==null?html.find("#hkGearSpeedMode").val():sourceCost===null?"manual":"normal";
      chosen={mode,cost:mode==="belt"?0:sourceCost===null?Number(html.find("#hkSpeedCost").val()):sourceCost};
    }});
  if(!chosen)return false;
  if(!whole(chosen.cost)||((chosen.mode==="belt"||chosen.mode==="manual")&&!isActiveGM()))return warn("Неверная стоимость или нет полномочий Мастера.");
  const live=context(actor,initial.turn.token);
  const fresh=live&&planEquipmentToggle(item,actor,{combat:live.turn.combat});
  if(!fresh?.ok||fresh.before!==plan.before||fresh.after!==plan.after||fresh.field!==plan.field||
    !fresh.combatManualSpeed||fresh.combatManualSpeed.cost!==sourceCost)return warn("Состояние предмета изменилось; повторите выбор.");
  return reserve(actor,initial,{kind:"equipment",itemId:item.id,field:plan.field,before:plan.before,
    after:plan.after,sourceCost,mode:chosen.mode},chosen.cost,item);
}

export async function useSpeedAction(actor,token,locks,kind="move"){
  if(!actor?.isOwner||(!game.user?.isGM&&!canActIndependently(actor)&&!pendingFor(actor)))return false;
  const lock=locks.acquireResourceWrite(actor);
  if(!lock)return warn("Запасы жука заняты другой операцией.");
  try{
    if(pendingFor(actor))return await recover(actor);
    if(!actorMayAct(actor)||actor.getFlag(NS,"pendingGroundDash"))return warn("Сначала завершите другую операцию.");
    const initial=context(actor,token);
    if(!initial||initial.budget.remaining<1)return warn("Нет доступной Скорости в свой ход.");
    let chosen=null;
    if(kind==="minor"){
      await Dialog.prompt({title:"Малое действие",content:'<p>Мастер определяет стоимость действия (с. 118); доступно '+initial.budget.remaining+
        ' Скорости.</p><label>Расход <input id="hkMinorSpeed" type="number" min="1" max="'+initial.budget.remaining+'" step="1" value="1"/></label><p>Подтвердите, что Мастер разрешил действие.</p>',
        label:"Учесть расход",rejectClose:false,callback:html=>{chosen=Number(html.find("#hkMinorSpeed").val());}});
      if(chosen===null)return false;
      if(!whole(chosen)||chosen<1)return warn("Неверная стоимость малого действия.");
      return await reserve(actor,initial,{kind:"minor"},chosen);
    }
    if(kind!=="move"||!canvas.grid?.isSquare||!mayWalk(actor,initial.turn.token))return warn("Обычное наземное перемещение недоступно; особый случай разрешает Мастер.");
    const source=initial.turn.token,origin=position(source.document);
    const limit=Math.min(initial.budget.remaining,100);
    await Dialog.prompt({title:"Обычное движение",content:'<p>Доступно '+initial.budget.remaining+' Скорости. Одна клетка по прямой или диагонали стоит 1.</p>'+
      '<label>Направление <select id="hkSpeedDir">'+directions.map(([label],i)=>'<option value="'+i+'">'+label+'</option>').join("")+'</select></label>'+
      '<label>Клеток <input id="hkSpeedCells" type="number" min="1" max="'+limit+'" step="1" value="1"/></label>'+
      '<p>Только свободная наземная траектория; Мастер учитывает провокации, местность и особые способы движения.</p>',
      label:"Переместиться",rejectClose:false,callback:html=>{chosen={index:Number(html.find("#hkSpeedDir").val()),cells:Number(html.find("#hkSpeedCells").val())};}});
    if(!chosen)return false;
    const dir=directions[chosen.index];
    if(!dir||!whole(chosen.cells)||chosen.cells<1||chosen.cells>limit||!mayWalk(actor,source)||!samePosition(position(source.document),origin))return warn("Маршрут или положение изменились.");
    const [direction,dx,dy]=dir,details={kind:"move",direction,dx,dy,cells:chosen.cells,origin};
    const route=openRoute(source,origin,details);
    if(!route)return warn("Маршрут занят или пересекает препятствие. Скорость не списана.");
    return await reserve(actor,initial,{...details,destination:route.at(-1)},chosen.cells);
  }catch(error){console.error("HKRPG | speed action needs review",error);return warn("Проверьте положение, Скорость и незавершённую операцию перед повтором.");}
  finally{locks.releaseResourceWrite(lock);}
}

// The existing GM move and ground dash remain exempt (forced movement and GM rulings).
// v13 preMoveToken is synchronous and cannot await an Actor write; use the explicit paid route.
export function preventUnaccountedTurnMove(document,movement){
  if(!document?.actor||game.user?.isGM||authorizedMoves.has(document.uuid))return;
  const origin=movement?.origin,destination=movement?.destination;
  if(!(origin&&destination&&!samePosition(origin,destination))&&!(movement?.pending?.distance>0))return;
  const viewed=game.combats?.viewed,active=game.combat;
  const combat=combatForAttacker({actor:document.actor,token:document,sceneId:document.parent?.id,
    viewed:viewed?.started?viewed:null,active:active?.started?active:null});
  if(!combat?.started)return;
  warn("В бою используйте «Движение» для учёта Скорости. Вынужденное перемещение проводит Мастер.");
  return false;
}
