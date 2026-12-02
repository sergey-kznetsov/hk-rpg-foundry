/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 pp. 106–107, 120. Active GM confirms ordinary application and scene removal.
// The existing damage transaction writes each tick and its new reserve together.
import {OD_TYPES,STANDARD_OD_PATH,readStandardOD,standardODTurn,planStandardOD,sameStandardODPlan} from "../mechanics/standard-delayed-state.js";
import {previewDelayedDamageMerge,previewDelayedDamageTick,previewDelayedDamageBurn} from "../mechanics/delayed-damage.js";
import {planResourceDebit,resourcePlanCurrent,updateResourceFields,confirmedAttackDebitWrite} from "../mechanics/resource-plans.js";
import {isActiveGM} from "./mystery-cast.js";
import {sceneTurnForActor} from "../mechanics/scene-turn.js";
import {staminaAvailability} from "../mechanics/glory-stamina.js";
import {chooseGloryStamina} from "../ui/glory-stamina-dialog.js";
import {beginAction,configureAction,commitActionCost,resolveAction,publishAction,actionMessageFlag} from "./action-engine.js";
import {renderActionChatCard} from "./action-chat-card.js";
import {canActIndependently} from "../mechanics/damage-pools.js";
const rules={merge:previewDelayedDamageMerge,tick:previewDelayedDamageTick,burn:previewDelayedDamageBurn};
const ns="hk-rpg", inFlight=new Set();
const warn=message=>{ui.notifications.warn("HKRPG: "+message);return false;};
const plan=(actor,combat,params)=>planStandardOD(actor,combat,{...params,confirmed:true},rules);
const currentCombat=()=>globalThis.game?.combat??null;
const gmOwns=actor=>actor?.isOwner===true&&isActiveGM();
const actorCanWrite=actor=>actor?.isOwner===true&&(!game.user?.isGM||isActiveGM());
const subtype={fire:"огонь",poison:"яд"};
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export function standardODDisplay(actor){
  const state=readStandardOD(actor);
  return {valid:Boolean(state),active:Boolean(state&&(state.fire.value>0||state.poison.value>0)),
    fire:state?.fire.value??null,poison:state?.poison.value??null};
}

// The public damage API cannot supply this receipt. Check it again in the
// internal damage write and include it in the confirmedDamageWrite whitelist.
export function validStandardODReceipt(actor,receipt,payload){
  if(!gmOwns(actor)||!receipt||!Object.hasOwn(OD_TYPES,receipt.type))return false;
  const p=plan(actor,currentCombat(),{type:receipt.type,operation:"tick"});
  return Boolean(p.ok&&p.rawDamage===payload.amount&&payload.damageType==="natural"&&
    payload.damageSubtype===subtype[receipt.type]&&payload.ignoreDR===Number.MAX_SAFE_INTEGER&&
    JSON.stringify(p.after)===JSON.stringify(receipt.state));
}

export async function resolveStandardODTurn(actor,combat,{applyDamage,notify=false}={}){
  if(!gmOwns(actor)||!combat?.id||currentCombat()?.id!==combat.id||inFlight.has(actor.uuid))return false;
  inFlight.add(actor.uuid);
  const userId=game.user.id,turn=standardODTurn(actor,combat);
  const current=()=>gmOwns(actor)&&game.user.id===userId&&currentCombat()?.id===combat.id&&
    JSON.stringify(standardODTurn(actor,currentCombat()))===JSON.stringify(turn);
  let changed=false;
  try{
    if(!turn)return false;
    if(!readStandardOD(actor))return warn("Повреждённая запись обычного ОУ; требуется проверка Мастера.");
    for(const type of Object.keys(OD_TYPES)){
      if(!current())return false;
      const p=plan(actor,combat,{type,operation:"tick"});
      if(!p.ok){
        if(!["no-delayed-damage","not-own-turn-or-processed"].includes(p.reason))return warn("ОУ требует проверки: "+p.reason);
        continue;
      }
      const payload={amount:p.rawDamage,damageType:"natural",damageSubtype:subtype[type],
        ignoreDR:Number.MAX_SAFE_INTEGER,sourceName:"ОУ: "+OD_TYPES[type]};
      const receipt={type,state:p.after};
      await applyDamage(actor,payload,{beforeWrite:()=>current()&&sameStandardODPlan(p,plan(actor,currentCombat(),{type,operation:"tick"})),
        standardODReceipt:receipt});
      const saved=readStandardOD(actor);
      if(JSON.stringify(saved)!==JSON.stringify(p.after))return warn("ОУ не подтверждён; сверьте запасы и запись до повтора.");
      changed=true;
    }
    if(notify&&!changed)ui.notifications.info("Обычный ОУ уже обработан или отсутствует.");
    return changed;
  }catch(error){console.error("HKRPG | standard OD turn",error);return warn("Проверьте ОУ и запасы перед повтором.");}
  finally{inFlight.delete(actor.uuid);}
}

async function publish(actor,action,title,before,after){
  resolveAction(action,{before,after});
  publishAction(action);
  try{await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor}),flags:{[ns]:{action:actionMessageFlag(action)}},
    content:renderActionChatCard({action,title:actor.name+" — "+title,bodyHtml:"<p>"+before+" → "+after+".</p>"})});}
  catch(error){console.error("HKRPG | OD chat after confirmed write",error);}
  return true;
}

export async function manageStandardOD(actor,locks){
  if(!gmOwns(actor))return false;
  const first=readStandardOD(actor),userId=game.user.id;
  if(!first)return warn("Некорректная запись ОУ.");
  let chosen=null;
  await Dialog.prompt({title:"Обычный отложенный урон",content:
    '<p>Огонь: '+first.fire.value+'; яд: '+first.poison.value+'.</p><label>Тип <select id="hkODType"><option value="fire">Огонь</option><option value="poison">Яд</option></select></label>'+
    '<label>Действие <select id="hkODOperation"><option value="merge">Наложить (большее значение)</option><option value="clear">Снять весь тип по правилу источника</option></select></label>'+
    '<label>Входящий ОУ <input id="hkODAmount" type="number" min="1" step="1" value="1"/></label>'+
    '<p>Подтвердите источник, сопротивление цели и обычное правило (с. 120). Для Плакуна, Краха, парализующего яда, неугасимого огня и прочих исключений используйте ручное разрешение. При завершении сцены снимите яд, если этого требует его источник.</p>',
    label:"Подтвердить",rejectClose:false,callback:html=>{const raw=html.find("#hkODAmount").val();chosen={type:html.find("#hkODType").val(),operation:html.find("#hkODOperation").val(),amount:raw===""?NaN:Number(raw)};}});
  if(!chosen||!gmOwns(actor)||game.user.id!==userId||!["merge","clear"].includes(chosen.operation))return false;
  const lock=locks.acquireResourceWrite(actor);if(!lock)return warn("Запасы жука заняты.");
  try{
    if(!gmOwns(actor)||game.user.id!==userId||JSON.stringify(readStandardOD(actor))!==JSON.stringify(first))return warn("ОУ изменился; откройте действие заново.");
    const p=plan(actor,currentCombat(),chosen);if(!p.ok)return warn("Неверный ОУ: "+p.reason);
    if(!p.changed)return true;
    const updated=await updateResourceFields(actor,p.updates);
    if(!confirmedAttackDebitWrite(actor,p.updates,updated))return warn("Запись не подтверждена.");
    ui.notifications.info(OD_TYPES[p.type]+": "+p.before[p.type].value+" → "+p.after[p.type].value);
    return true;
  }catch(error){console.error("HKRPG | OD management",error);return warn("Сверьте запись ОУ.");}
  finally{locks.releaseResourceWrite(lock);}
}

export async function burnStandardOD(actor,locks){
  if(!actorCanWrite(actor)||!canActIndependently(actor))return false;
  const turn=sceneTurnForActor(actor),first=readStandardOD(actor),userId=game.user.id;
  const total=staminaAvailability(actor).total;
  if(!turn||currentCombat()?.id!==turn.combat.id||!first||!Number.isSafeInteger(total)||total<1)return warn("Снятие ОУ доступно в свой ход при наличии Выносливости.");
  const types=Object.keys(OD_TYPES).filter(type=>first[type].value>0&&first[type].combatId===turn.combat.id&&first[type].round===turn.combat.round);
  if(!types.length)return warn("Нет обычного ОУ или начало хода ещё не разрешено.");
  let chosen=null;
  await Dialog.prompt({title:"Снять обычный ОУ",content:
    '<label>Тип <select id="hkBurnType">'+types.map(type=>'<option value="'+type+'">'+OD_TYPES[type]+' ('+first[type].value+')</option>').join("")+'</select></label>'+
    '<label>Единиц (столько же Выносливости) <input id="hkBurnAmount" type="number" min="1" max="'+total+'" value="1" step="1"/></label>'+
    '<p>Подтвердите, что нет эффекта, запрещающего снятие ОУ (включая передозировку «Паучьим укусом»).</p>',
    label:"Подтвердить",rejectClose:false,callback:html=>{chosen={type:html.find("#hkBurnType").val(),amount:Number(html.find("#hkBurnAmount").val())};}});
  if(!chosen||!types.includes(chosen.type)||!Number.isSafeInteger(chosen.amount)||chosen.amount<1||chosen.amount>first[chosen.type].value)return false;
  const glory=await chooseGloryStamina(actor,chosen.amount);if(glory===null)return false;
  const lock=locks.acquireResourceWrite(actor);if(!lock)return warn("Запасы жука заняты.");
  try{
    const live=sceneTurnForActor(actor,turn.token);
    if(!actorCanWrite(actor)||!canActIndependently(actor)||game.user.id!==userId||live?.scope!==turn.scope||
      currentCombat()?.id!==turn.combat.id||JSON.stringify(readStandardOD(actor))!==JSON.stringify(first))return warn("Ход или ОУ изменился.");
    const p=plan(actor,live.combat,{...chosen,operation:"burn",available:staminaAvailability(actor).total});
    const debit=planResourceDebit(actor,{stam:chosen.amount},{gloryStamina:glory});
    if(!p.ok||!debit.ok)return warn("Недостаточно Выносливости или ОУ изменился.");
    const started=beginAction({kind:"standard-od-removal",actor,context:{scope:turn.scope,type:chosen.type}});if(!started.ok)return false;
    const action=started.action;
    if(!configureAction(action,{costs:{stam:chosen.amount-glory,...(glory?{gloryStam:glory}:{})}}).ok)return false;
    const updates={...debit.updates,...p.updates};
    const committed=await commitActionCost(action,{perform:()=>{
      if(!actorCanWrite(actor)||game.user.id!==userId||sceneTurnForActor(actor,turn.token)?.scope!==turn.scope||
         !resourcePlanCurrent(actor,debit)||!sameStandardODPlan(p,plan(actor,currentCombat(),{...chosen,operation:"burn",available:staminaAvailability(actor).total})))throw Error("stale OD");
      return updateResourceFields(actor,updates);
    },confirm:returned=>confirmedAttackDebitWrite(actor,updates,returned)});
    if(!committed.ok)return warn("Расход не подтверждён. Сверьте ОУ и Выносливость перед повтором.");
    return await publish(actor,action,"Снятие ОУ: "+OD_TYPES[chosen.type],p.before[chosen.type].value,p.after[chosen.type].value);
  }catch(error){console.error("HKRPG | OD removal",error);return warn("Сверьте ОУ и Выносливость перед повтором.");}
  finally{locks.releaseResourceWrite(lock);}
}
