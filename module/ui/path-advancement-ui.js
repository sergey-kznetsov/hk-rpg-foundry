/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// Keep the existing Path plan; reserve/confirm the managed milestone on Actor.
import {previewPathAdvancement,planPathAdvancement} from "../mechanics/path-advancement.js";
import {milestonePathCredit,planMilestonePathClaim,planMilestonePathCompletion} from "../mechanics/milestone-progression.js";
import {withProgressionLock,commitProgression} from "./milestone-ui.js";
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const owned=(actor,path)=>path?.parent?.uuid===actor.uuid&&actor.items?.get?.(path.id)===path;
async function finish(actor,path,allowed){
 const plan=planMilestonePathCompletion(actor,path);
 if(!await commitProgression(actor,plan,allowed)){ui.notifications.warn("Ранг мог быть записан, но веха не закрыта. Повторно откройте тот же Путь для восстановления.");return false;}
 return true;
}
export async function openPathAdvancement(actor,path){
 return withProgressionLock(actor,async allowed=>{
  if(!owned(actor,path))return null;
  let ledger=milestonePathCredit(actor);
  if(!ledger.ok)return ui.notifications.warn("Журнал вех повреждён.");
  if(ledger.pending?.fromRank===0)return ui.notifications.warn("Сначала завершите новый Путь кнопкой в журнале вех.");
  if(ledger.pending&&ledger.pending.pathId!==path.id)return ui.notifications.warn("Сначала завершите ранее выбранный Путь.");
  if(ledger.pending&&path.system?.rank===ledger.pending.toRank){
   if(await finish(actor,path,allowed)){ui.notifications.info("Ранее повышенный Ранг подтверждён без повторной выдачи.");actor.sheet?.render(false);}
   return null;
  }
  const first=previewPathAdvancement(actor,path);
  if(!first.allowed)return ui.notifications.warn("Путь недоступен: "+first.reason);
  const options=first.options.filter(o=>!ledger.pending||o.value===ledger.pending.mode);
  let mode=ledger.pending?.mode??null;
  if(!mode){
   mode=await Dialog.prompt({title:"Повысить Путь: "+first.pathName,content:"<p>"+esc(first.pathName)+": "+first.rank+" → "+first.nextRank+". +1 Метка. "+(ledger.managed?"Веха "+ledger.credit+".":"Для старого персонажа подтвердите веху вручную.")+"</p><select id='hkPathMode'>"+options.map(o=>"<option value='"+esc(o.value)+"'>"+esc(o.label)+"</option>").join("")+"</select><p>Текущие запасы не восстанавливаются.</p>"+(first.mysticReminder?"<p>"+esc(first.mysticReminder)+"</p>":""),label:"Выбрать",rejectClose:false,callback:html=>html.find("#hkPathMode").val()});
  }
  if(!mode||!allowed()||!owned(actor,path))return null;
  const before=planPathAdvancement(actor,path,mode);
  if(!before.allowed||before.rank!==first.rank||before.milestone!==first.milestone)return ui.notifications.warn("Данные Пути изменились.");
  const ok=await Dialog.confirm({title:ledger.pending?"Завершить ранее зарезервированный Ранг":"Подтвердить Ранг Пути",content:"<p>"+esc(path.name)+": "+before.rank+" → "+before.nextRank+". "+esc(before.option.label)+"</p>",defaultYes:false});
  if(!ok||!allowed()||!owned(actor,path))return null;
  let live=planPathAdvancement(actor,path,mode);
  if(!live.allowed||JSON.stringify(live.update)!==JSON.stringify(before.update))return ui.notifications.warn("Путь изменился; повторите выбор.");
  ledger=milestonePathCredit(actor);
  if(ledger.managed&&!ledger.pending){
   const reserve=planMilestonePathClaim(actor,path,mode);
   if(!await commitProgression(actor,reserve,allowed))return ui.notifications.warn("Награда не зарезервирована. Ранг не изменён.");
  }
  live=planPathAdvancement(actor,path,mode);
  if(!allowed()||!owned(actor,path)||!live.allowed||JSON.stringify(live.update)!==JSON.stringify(before.update))return ui.notifications.warn("Ранг не подтверждён; проверьте зарезервированную награду.");
  await path.update(structuredClone(live.update));
  const saved=actor.items.get(path.id);
  if(saved?.system?.rank!==live.nextRank||JSON.stringify(saved.flags?.["hk-rpg"]?.pathAdvancement)!==JSON.stringify(live.update["flags.hk-rpg.pathAdvancement"]))return ui.notifications.warn("Запись Пути не подтверждена. Не повторяйте награду без проверки.");
  if(ledger.managed&&!await finish(actor,saved,allowed))return null;
  ui.notifications.info("Путь "+saved.name+" повышен до Ранга "+live.nextRank+".");actor.sheet?.render(false);return live;
 });
}
