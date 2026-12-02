/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 pp.48–56. One lifecycle shared by all 19 source Augments.
// Auto = numeric effect; hybrid = attack plus explicitly manual
// consequences; manual = the effect itself must be resolved by the GM.
import {artRequirements} from "./art-requirements.js";
import {planManualArtUse,ART_TURN_PATH} from "./art-focus.js";
import {planResourceDebit} from "./resource-plans.js";
import {effectiveWeaponStats} from "./weapon-modifications.js";
import {imbalanceState} from "./turn-stamina.js";
import {previewAttackTurnTax} from "./attack-turn-tax.js";
import {AUGMENT_PATH,augmentState,readAugment} from "./art-augment-state.js";
const fail=reason=>({ok:false,reason});
const id=i=>i?.getFlag?.("hk-rpg","contentId")??i?.flags?.["hk-rpg"]?.contentId;
const specs=Object.freeze({
 "art-0012":["Замах",1,0,[],"hybrid",{damageDelta:-1,suppressHeavy:true,removeImbalance:1,note:"Снят 1 Дисбаланс при активации, если был; штрафы тяжёлого оружия учитываются Мастером."}],
 "art-0021":["Взвешенный Удар",0,0,["heavy"],"hybrid",{suppressHeavy:true,note:"Не накладывать Дисбаланс за тяжёлое оружие; обычный тяжёлый Дисбаланс пока учитывается Мастером."}],
 "art-0026":["Удар Стрекозы",2,0,["unarmed"],"manual",{note:"Заменить урон парализующим ядом до Проницательности."}],
 "art-0028":["Хватка Богомола",1,0,["unarmed"],"manual",{note:"Захваченная цель: +1 урон, автоуспех, особый предел, возможен урон Выносливости."}],
 "art-0030":["Разящий Циклон",3,0,["nail"],"manual",{note:"Один бросок против каждого соседнего враждебного жука по горизонтали."}],
 "art-0031":["Лихой Удар",2,0,["nail"],"hybrid",{damageDelta:1,melee:true,note:"Мастер разрешает прямое движение 2 клетки + дополнительная вложенная Выносливость, без провокаций."}],
 "art-0032":["Великий Удар",3,0,["nail"],"auto",{damageDelta:2,rangeDelta:1,melee:true}],
 "art-0034":["Солнечное Сплетение",1,1,["needle"],"manual",{externalCost:true,note:"Условная цена Души; дальность 4, возврат/движение, бесплатная повторная атака."}],
 "art-0035":["Пронзание",3,0,["needle","nail"],"manual",{melee:true,note:"После ближней атаки бесплатный захват и особое перемещение."}],
 "art-0036":["Связка Ударов",3,0,["needle"],"manual",{note:"Цепочка целей, отдельные броски."}],
 "art-0037":["Разрушающий Удар",1,0,["fang"],"hybrid",{note:"При попадании: 1 Дисбаланс, запрет уклонения до начала следующего хода и Рывка/Прыжка до конца следующего хода; Мастер применяет последствия."}],
 "art-0038":["Сокрушительный удар",2,0,["fang","natural"],"manual",{note:"+2 урон, Износ или Дисбаланс, дополнительные затраты и предел по оставшемуся Качеству."}],
 "art-0040":["Удар под Дых",1,0,["fang"],"hybrid",{note:"Если цель не уклонилась, Мастер отбрасывает её на 3 клетки."}],
 "art-0041":["Животный инстинкт",2,0,["natural","fang"],"manual",{externalCost:true,note:"Урон Панцирю, бонус за недостающие Сердца/состояния, бессознательность."}],
 "art-0044":["Хватка Хищника",2,0,["natural"],"hybrid",{note:"При успешной атаке бесплатная попытка захвата и дополнительный штраф цели; Мастер разрешает отдельно."}],
 "art-0046":["Подбивающий Удар",2,0,["hook"],"manual",{reaction:true,note:"Вместо урона особое состояние замедления; реактивный вариант отдельно."}],
 "art-0050":["Выстрел по Кривой",1,1,["sling"],"manual",{note:"Движение снаряда, укрытия, последовательные цели и остаток Скорости."}],
 "art-0052":["Рассыпной Выстрел",2,1,["sling"],"manual",{note:"Короткий Конус, дополнительные Души увеличивают размер."}],
 "art-0053":["Паучий Выстрел",2,0,["sling","hook"],"manual",{externalCost:true,note:"Расход ловушки и размещение на цели, особая активация/скрытие."}]
});
export function augmentSpec(item){
 const contentId=id(item),s=specs[contentId],r=artRequirements(item);
 if(!s||!r||item.name!==s[0]||r.activation!==(s[5].reaction?"augmentOrReaction":"augment")||
  r.costMode!=="fixed"||item.system?.cost?.stam!==s[1]||item.system?.cost?.soul!==s[2]||
  item.system?.manualResolution!==true||!String(item.system.sourceLocator??"").includes("RUS v1.8")||
  JSON.stringify([...r.weaponAlternatives].sort())!==JSON.stringify([...s[3]].sort())||
  Boolean(r.conditionalCost||r.statCost||r.itemCost)!==Boolean(s[5].externalCost))return null;
 return {contentId,name:s[0],stam:s[1],soul:s[2],tags:s[3],route:s[4],...s[5]};
}
export function augmentCoverage(items){
 return Array.from(items??[]).filter(i=>["augment","augmentOrReaction"].includes(i.system?.artRules?.activation))
 .map(i=>({id:id(i),name:i.name,route:augmentSpec(i)?.route??"unsupported"}));
}
const owned=(a,i)=>i?.parent===a&&i?.isOwner!==false&&Array.from(a.items??[]).includes(i);
export function planAugmentActivation(actor,item,combat,{gmConfirmed=false,externalPaid=false,glorySpend=0}={}){
 const spec=augmentSpec(item);
 if(!spec||gmConfirmed!==true)return fail("unsupported-or-unconfirmed-augment");
 const prior=augmentState(actor,combat);
 if(["waiting","invalid"].includes(prior.status)||prior.record?.imbalanceRemoval)return fail("existing-augment-needs-resolution");
 if(spec.externalCost?externalPaid!==true||glorySpend!==0:externalPaid!==false)return fail("special-cost-needs-gm");
 const use=planManualArtUse(actor,item,combat);
 if(!use.ok)return use;
 const debit=spec.externalCost?{ok:true,updates:{},before:{}}:planResourceDebit(actor,{stam:spec.stam,soul:spec.soul},{gloryStamina:glorySpend});
 if(!debit.ok)return debit;
 let imbalanceRemoval=null;
 if(spec.removeImbalance){
  const imbalance=imbalanceState(actor);
  if(!imbalance.known||actor.getFlag?.("hk-rpg","turnStaminaImbalance")||actor.getFlag?.("hk-rpg","paidImbalanceRemoval"))return fail("imbalance-needs-resolution");
  if(imbalance.value>0){
   if(!imbalance.condition?.id||imbalance.condition.isOwner===false)return fail("imbalance-item-unavailable");
   imbalanceRemoval={itemId:imbalance.condition.id,before:imbalance.value,after:imbalance.value-1};
  }
 }
 const record={version:1,phase:"waiting",actorUuid:actor.uuid,itemId:item.id,contentId:spec.contentId,name:spec.name,
  combatId:combat.id,combatantId:combat.combatant.id,round:combat.round,imbalanceRemoval,
  payment:spec.externalCost?{mode:"gm-confirmed"}:{mode:"base",stam:spec.stam,soul:spec.soul,glorySpend}};
 return {...use,record,before:debit.before,gloryBefore:debit.gloryBefore,
  updates:{...debit.updates,...use.updates,[AUGMENT_PATH]:record}};
}
export function planAugmentSetupRecovery(actor){
 const r=readAugment(actor),op=r?.imbalanceRemoval;
 if(!r||r.actorUuid!==actor?.uuid||r.contentId!=="art-0012"||r.phase!=="waiting"||!op||
  !Number.isSafeInteger(op.before)||op.before<1||op.before>3||op.after!==op.before-1)return fail("no-verified-setup");
 const live=imbalanceState(actor);
 if(!live.known||live.condition?.id!==op.itemId||live.condition?.isOwner===false||![op.before,op.after].includes(live.value))
  return fail("imbalance-changed");
 return {ok:true,record:r,operation:op,condition:live.condition,needsWrite:live.value===op.before,
  updates:{[AUGMENT_PATH]:{...r,imbalanceRemoval:null}}};
}
function liveSpec(actor,record){
 const item=Array.from(actor.items??[]).find(i=>i.id===record.itemId);
 const spec=owned(actor,item)?augmentSpec(item):null;
 return spec?.contentId===record.contentId&&spec.name===record.name?spec:null;
}
export function augmentWeaponMatches(spec,weapon,kind){
 if(!weapon||weapon.type!=="weapon"||weapon.system?.equipped!==true)return false;
 const e=effectiveWeaponStats(weapon.system??{});
 if(!e.valid)return null;
 if(spec.melee&&kind!=="melee")return false;
 if(!spec.tags.length)return true;
 // Unarmed is not inferable from a name or absence of a weapon class.
 if(spec.tags.includes("unarmed"))return null;
 return spec.tags.some(t=>t==="heavy"?e.weight>=2:e.weaponTypes.includes(t));
}
const ledger=actor=>actor?.getFlag?.("hk-rpg","artTurn")??actor?.flags?.["hk-rpg"]?.artTurn;
const turnRecord=(r,scope)=>({scope,itemId:r.itemId,mode:"augment",contentId:r.contentId});
const currentLedgerOK=(actor,r,scope)=>{
 const prior=ledger(actor);
 return prior==null||typeof prior.scope==="string"&&typeof prior.itemId==="string"&&(prior.scope!==scope||prior.itemId===r.itemId);
};
export function previewAugmentedAttack(actor,weapon,combat,{kind,grapple=false,documented=true,actionId=null}={}){
 const state=augmentState(actor,combat);
 const inactive={ok:true,active:false,waiting:false,penalty:0,damageDelta:0,rangeDelta:0,updates:{}};
 if(state.status==="invalid")return fail("invalid-augment-ledger");
 if(state.status!=="waiting")return inactive;
 const r=state.record,spec=liveSpec(actor,r);
 if(!spec||r.imbalanceRemoval)return fail("augment-setup-or-card-needs-gm");
 const match=augmentWeaponMatches(spec,weapon,kind);
 if(match===false)return {...inactive,waiting:true,penalty:-2,record:r};
 if(!state.ownTurn||!documented||grapple||match!==true||spec.route==="manual")return fail("augment-needs-manual-resolution");
 if(!currentLedgerOK(actor,r,state.scope))return fail("ordinary-art-already-used");
 return {...inactive,active:true,waiting:true,record:r,route:spec.route,name:spec.name,note:spec.note??"",
  damageDelta:spec.damageDelta??0,rangeDelta:spec.rangeDelta??0,suppressHeavy:spec.suppressHeavy===true,
  updates:{[AUGMENT_PATH]:{...r,phase:"used",usedScope:state.scope,actionId},[ART_TURN_PATH]:turnRecord(r,state.scope)}};
}
export function planCloseAugment(actor,combat,{gmConfirmed=false,resolved=false,manualAttackCount=null}={}){
 const state=augmentState(actor,combat),r=state.record;
 if(actor?.isOwner!==true||gmConfirmed!==true||!["waiting","stale","invalid"].includes(state.status)||!r||r.imbalanceRemoval)return fail("no-closable-augment");
 if(resolved&&(state.status!=="waiting"||!state.ownTurn||!liveSpec(actor,r)||!currentLedgerOK(actor,r,state.scope)))return fail("manual-use-needs-own-turn");
 let tax=null;
 if(resolved){
  tax=previewAttackTurnTax(actor,combat);
  if(!tax.allowed||tax.scope!==state.scope||!Number.isSafeInteger(manualAttackCount)||manualAttackCount<0||tax.count+manualAttackCount>=10000)
   return fail("manual-attack-count-needs-confirmation");
 }
 const updates={[AUGMENT_PATH]:state.status==="invalid"?null:{...r,phase:"closed",resolution:resolved?"gm-resolved":"gm-correction"}};
 // Even a GM correction must not grant an extra ordinary Art in a turn
 // already occupied by waiting. No refund; only a GM-confirmed actual count.
 if(state.status==="waiting"&&state.ownTurn&&currentLedgerOK(actor,r,state.scope))updates[ART_TURN_PATH]=turnRecord(r,state.scope);
 if(tax&&manualAttackCount>0)updates["flags.hk-rpg.turnAttackTax"]={scope:tax.scope,count:tax.count+manualAttackCount};
 return {ok:true,updates};
}
