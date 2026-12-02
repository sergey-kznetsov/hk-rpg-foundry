/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 pp.48–56,117. Fixed base costs only: effect resolution remains
// GM-controlled except the explicitly supported current-turn Breather attack.
import {artRequirements} from "./art-requirements.js";
import {planManualArtUse,ART_TURN_PATH} from "./art-focus.js";
import {previewAttackTurnTax} from "./attack-turn-tax.js";
import {planResourceDebit} from "./resource-plans.js";
const fail=reason=>({ok:false,reason});
const whole=v=>Number.isSafeInteger(v)&&v>=0;
const sourceId=i=>i?.getFlag?.("hk-rpg","contentId")??i?.flags?.["hk-rpg"]?.contentId;
const specs=Object.freeze({
 "art-0002":["Разоружающий Выстрел","normal",2,0],
 "art-0015":["Передышка","normal",0,0],
 "art-0017":["Разгром","normal",3,0],
 "art-0020":["Выпад","normal",3,0],
 "art-0023":["Шипы","special",2,1],
 "art-0024":["Ошеломляющий Удар","normal",2,0],
 "art-0029":["Взмах Оленя","special",1,0],
 "art-0033":["Крикетный Удар","normal",2,0],
 "art-0039":["Ударная Волна","special",2,0],
 "art-0043":["Безумство Хищника","normal",2,0],
 "art-0047":["Упорство Богомола","normal",2,0],
 "art-0048":["Коса Ветров","special",1,1],
 "art-0051":["Град Выстрелов","normal",3,0],
 "art-0054":["Бросок Бальдра","special",2,0]
});
export const BREATHER_PATH="flags.hk-rpg.artBreather";
const flag=(a,k)=>a?.getFlag?.("hk-rpg",k)??a?.flags?.["hk-rpg"]?.[k];
export function fixedArtPaymentSpec(item){
 const id=sourceId(item),s=specs[id],r=artRequirements(item);
 if(!s||!r||item.name!==s[0]||r.activation!==s[1]||r.costMode!=="fixed"||
  r.conditionalCost||r.statCost||r.itemCost||item.system?.manualResolution!==true||
  !String(item.system?.sourceLocator??"").includes("RUS v1.8")||
  item.system.cost?.stam!==s[2]||item.system.cost?.soul!==s[3])return null;
 return {contentId:id,activation:s[1],stam:s[2],soul:s[3],breather:id==="art-0015"};
}
// The following exceptions are not equivalent to a normal one-use ledger.
// GM adjudicates the whole special route until its proper triggers exist.
const manualExceptions=Object.freeze({
 "art-0016":["Точный Удар","Отдельный лимит раз за ход, до трёх накоплений; не занимает обычный лимит."],
 "art-0045":["Подсечка","Совмещается с другим Искусством; требуется учёт следующей неудачной атаки."],
 "art-0049":["Естественный Отбор","Повтор при подтверждённых Вратах Смерти, бессознательности или смерти цели."],
 "art-0015":["Передышка","Учитывается отдельным маршрутом, без фиктивной оплаты."]
});
export function exceptionalArtManualReason(item){
 const entry=manualExceptions[sourceId(item)];
 return entry&&item?.type==="art"&&item.name===entry[0]?entry[1]:null;
}
export function planFixedArtPayment(actor,item,combat,{glorySpend=0,gmConfirmed=false}={}){
 const spec=fixedArtPaymentSpec(item);
 if(!spec||spec.breather)return fail("unsupported-fixed-art");
 if(gmConfirmed!==true)return fail("gm-confirmation-required");
 const use=planManualArtUse(actor,item,combat);
 if(!use.ok)return use;
 const debit=planResourceDebit(actor,{stam:spec.stam,soul:spec.soul},{gloryStamina:glorySpend});
 if(!debit.ok)return debit;
 const payment={stam:spec.stam,soul:spec.soul,glorySpend};
 const ledger={...use.updates[ART_TURN_PATH],mode:"paid-base",contentId:spec.contentId,payment};
 // One Actor update: the old ordinary-use ledger rejects a second payment.
 // Do not touch turnAttackTax or claim attack/effect resolution.
 return {...use,payment,before:debit.before,gloryBefore:debit.gloryBefore,
  updates:{...debit.updates,...use.updates,[ART_TURN_PATH]:ledger}};
}
export function planBreatherActivation(actor,item,combat){
 if(!fixedArtPaymentSpec(item)?.breather)return fail("unsupported-breather");
 const use=planManualArtUse(actor,item,combat);
 if(!use.ok)return use;
 const tax=previewAttackTurnTax(actor,combat);
 if(!tax.allowed||tax.scope!==use.scope||tax.count!==0)return fail("attack-already-made-or-ambiguous");
 if(flag(actor,"artBreather")?.scope===use.scope)return fail("breather-already-recorded");
 const ledger={scope:use.scope,itemId:item.id,contentId:"art-0015",phase:"ready"};
 return {...use,updates:{...use.updates,[BREATHER_PATH]:ledger}};
}
export function previewBreatherAttack(actor,tax,{documented=true,grapple=false}={}){
 const saved=flag(actor,"artBreather"),scope=tax?.scope??null;
 const inactive={ok:true,active:false,discount:0,updates:{}};
 if(!saved||!scope||saved.scope!==scope)return inactive;
 if(!tax.allowed||saved.contentId!=="art-0015"||typeof saved.itemId!=="string"||
  !["ready","used"].includes(saved.phase)||!whole(tax.count))return fail("invalid-breather-ledger");
 if(saved.phase==="used"||tax.count>0)return fail("breather-one-attack-per-turn");
 if(!documented||grapple)return fail("breather-needs-ordinary-weapon");
 return {ok:true,active:true,discount:1,updates:{[BREATHER_PATH]:{...saved,phase:"used"}}};
}
export function discountedAttackSpend(cost,preview){
 if(!whole(cost)||preview?.ok!==true||![0,1].includes(preview.discount))return null;
 return Math.max(0,cost-preview.discount);
}
