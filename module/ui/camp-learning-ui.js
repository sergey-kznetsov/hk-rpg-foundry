/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
import {readCamp,previewCampLearning,planCampAttempt,planCampGrant,planManualCampAction,planCloseCamp} from "../mechanics/camp-learning.js";
import {actorInStartedCombat} from "../mechanics/technique-kind.js";
import {loadDocumentedSourceItems} from "../mechanics/character-wizard-source-catalog.js";
import {withProgressionLock,commitProgression} from "./milestone-ui.js";
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const combat=a=>actorInStartedCombat(a,[...Array.from(game.combats??[]),game.combat,game.combats?.viewed]);
const same=(a,b)=>a?.ok&&b?.ok&&JSON.stringify(a.updates)===JSON.stringify(b.updates);
const load=()=>loadDocumentedSourceItems({types:new Set(["art","spell"])});
async function recover(actor,allowed,catalog){
 let p=planCampGrant(actor,[]);
 if(!p.ok)p=planCampGrant(actor,catalog??await load());
 if(!p.ok||!allowed())return ui.notifications.warn("Незавершённое обучение: "+p.reason);
 if(p.stage==="create"){
  const created=await actor.createEmbeddedDocuments("Item",[structuredClone(p.copy)],{keepId:true});
  if(created?.length!==1||created[0]?.id!==p.copy._id)return ui.notifications.warn("Создание не подтверждено. Повторно откройте обучение, не тратьте новое действие.");
  p=planCampGrant(actor,[]);
 }
 if(!p.ok||p.stage!=="complete"||!await commitProgression(actor,p,allowed))return ui.notifications.warn("Карточка могла быть создана; завершите тот же журнал.");
 ui.notifications.info("Изучено: "+p.name+". Техника пока не подготовлена.");actor.sheet?.render(false);return p;
}
export function campDisplay(a){
 const p=readCamp(a);
 return {valid:p.ok,managed:p.managed===true,active:!!p.rest,open:!!p.rest&&!p.rest.closed,remaining:p.remaining??0,capacity:p.rest?(p.rest.long?2:1):0,sleep:p.rest?.sleep??0,pending:p.pending?.name??null,projects:(p.projects??[]).filter(x=>x.successes<x.threshold)};
}
export async function openCampLearning(actor){
 return withProgressionLock(actor,async permitted=>{
  const allowed=()=>permitted()&&!combat(actor),p=readCamp(actor);
  if(!allowed()||!p.ok)return ui.notifications.warn("Учёт Лагеря недоступен.");
  if(p.pending){
   if(await Dialog.confirm({title:"Завершить изучение",content:"<p>"+esc(p.pending.name)+". Завершить ранее зарезервированную карточку без нового Действия Лагеря?</p>",defaultYes:false})&&allowed())return recover(actor,allowed);
   return;
  }
  if(!p.remaining)return ui.notifications.warn("Нет свободных Действий Лагеря. Мастер оформляет следующий фактический Отдых.");
  const catalog=await load(),v=previewCampLearning(actor,catalog);
  if(!allowed()||!v.ok)return ui.notifications.warn("Нет доступной новой техники: "+v.reason);
  const choice=await Dialog.prompt({title:"Учёба — осталось действий: "+p.remaining,content:"<p>Выберите известную по книге технику. Не новый бесплатный ранг; результат проверки навыка вводится Мастером.</p><select id='hkCampSource'>"+v.options.map((o,i)=>"<option value='"+i+"'>"+esc(o.label)+" ("+o.successes+"/"+(o.threshold??"3+")+")</option>").join("")+"</select>",label:"Выбрать",rejectClose:false,callback:h=>{const s=h.find("#hkCampSource").val();return s==null||s===""?null:v.options[Number(s)];}});
  if(!choice||!allowed())return;
  const draft=await Dialog.prompt({title:choice.name,content:"<p>Практика: 3 успеха. Исследование: 3 или больше. Тренировка: суммируются реальные успехи ученика и учителя. Наставник должен владеть техникой, Мастер отдельно подтверждает его действие. Совместное списание у двух управляемых жуков пока вручную.</p><label>Метод <select id='hkCampKind'><option value='"+(choice.type==="art"?"practice":"research")+"'>"+(choice.type==="art"?"Практика":"Исследование")+"</option><option value='training'>Тренировка с наставником</option></select></label><label>Сложность <input id='hkCampThreshold' type='number' min='1' step='1' value='"+(choice.threshold??3)+"' "+(choice.threshold!==null?"readonly":"")+"></label><label>Успехи ученика <input id='hkCampStudent' type='number' min='0' step='1' value='0'></label><label>Успехи наставника <input id='hkCampTeacher' type='number' min='0' step='1' value='0'></label><label>Наставник (только Тренировка) <input id='hkCampMentor'></label><label>Навык, основание, результат броска и условия <textarea id='hkCampNote'></textarea></label>",label:"Проверить попытку",rejectClose:false,callback:h=>{const val=id=>h.find("#"+id).val(),num=id=>{const x=val(id);return x===""||x==null?NaN:Number(x);};const kind=val("hkCampKind");return {contentId:choice.contentId,kind,threshold:num("hkCampThreshold"),student:num("hkCampStudent"),teacher:num("hkCampTeacher"),mentor:kind==="training"?val("hkCampMentor"):null,note:val("hkCampNote"),mentorConfirmed:kind==="training"};}});
  if(!draft||!allowed())return;
  const id=foundry.utils.randomID(16),first=planCampAttempt(actor,p.rest.id,draft,catalog,id);
  if(!first.ok)return ui.notifications.warn("Попытка недоступна: "+first.reason);
  const yes=await Dialog.confirm({title:"Записать одно Действие Лагеря",content:"<p>"+esc(choice.name)+": "+first.total+"/"+first.threshold+". Даже 0 успехов расходует действие.</p><p>"+esc(draft.note)+"</p>"+(draft.kind==="training"?"<p>Подтвердите владение техникой наставником, его отдельное действие и фактические броски обеих сторон. Автоматически списывается только действие ученика.</p>":"")+(first.pending?"<p>При завершении будет создана одна неподготовленная карточка, без новой вехи.</p>":""),defaultYes:false});
  if(!yes||!allowed()||JSON.stringify(readCamp(actor).ledger)!==JSON.stringify(p.ledger))return;
  const liveCatalog=await load(),live=planCampAttempt(actor,p.rest.id,draft,liveCatalog,id);
  if(!same(first,live)||!await commitProgression(actor,live,allowed))return ui.notifications.warn("Действие не подтверждено. Проверьте журнал, прежде чем повторять.");
  if(live.pending)return recover(actor,allowed,liveCatalog);
  ui.notifications.info("Действие записано: "+live.total+"/"+live.threshold);actor.sheet?.render(false);return live;
 });
}
export async function openManualCampAction(actor){
 return withProgressionLock(actor,async permitted=>{
  const allowed=()=>permitted()&&!combat(actor),p=readCamp(actor);
  if(!allowed()||!p.ok||p.pending||!p.remaining)return ui.notifications.warn("Нет свободного действия Лагеря.");
  const choice=await Dialog.prompt({title:"Учесть ручное Действие Лагеря",content:"<p>Уход, ремонт, ремесло, помощь в тренировке или другое действие Мастера. Эффекты и расход материалов разрешаются отдельно.</p><select id='hkManualCampKind'><option value='care'>Уход</option><option value='repair'>Ремонт</option><option value='craft'>Ремесло</option><option value='teaching'>Обучение другого жука</option><option value='other'>Другое</option></select><textarea id='hkManualCampNote' placeholder='Что было сделано, результат'></textarea>",label:"Проверить",rejectClose:false,callback:h=>({action:h.find("#hkManualCampKind").val(),note:h.find("#hkManualCampNote").val()})});
  if(!choice||!allowed())return;
  const first=planManualCampAction(actor,p.rest.id,choice.action,choice.note);
  if(!first.ok)return ui.notifications.warn("Нужно описать действие.");
  if(!await Dialog.confirm({title:"Подтвердить расход действия",content:"<p>"+esc(choice.note)+". Будет учтено одно действие, без автоматических эффектов.</p>",defaultYes:false})||!allowed()||JSON.stringify(readCamp(actor).ledger)!==JSON.stringify(p.ledger))return;
  const live=planManualCampAction(actor,p.rest.id,choice.action,choice.note);
  if(!same(first,live)||!await commitProgression(actor,live,allowed))return ui.notifications.warn("Запись не подтверждена.");
  actor.sheet?.render(false);return live;
 });
}

export async function closeCamp(actor){
 return withProgressionLock(actor,async allowed=>{
  const p=readCamp(actor);
  if(!p.ok||!p.rest||p.pending||p.rest.closed)return;
  if(!await Dialog.confirm({title:"Завершить Лагерь",content:"<p>Закрыть оставшиеся действия ("+p.remaining+"), сохранив прогресс обучения? Новые действия появятся после следующего фактического Отдыха.</p>",defaultYes:false})||!allowed()||JSON.stringify(readCamp(actor).ledger)!==JSON.stringify(p.ledger))return;
  const live=planCloseCamp(actor,p.rest.id);
  if(!await commitProgression(actor,live,allowed))return ui.notifications.warn("Закрытие Лагеря не подтверждено.");
  actor.sheet?.render(false);
 });
}
