/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
import {milestoneBaseline,milestonePathCredit,milestoneMinorOptions,planMilestone} from "../mechanics/milestone-progression.js";
import {bookProficiencies} from "../mechanics/proficiencies.js";
import {masteryProfiles,planMasteryExample} from "../mechanics/mastery-rules.js";
import {loadDocumentedSourceItems} from "../mechanics/character-wizard-source-catalog.js";
import {previewMilestoneTechniques,planTechniqueReservation,planTechniqueRecovery,previewNewPaths,planNewPathReservation,planNewPathRecovery} from "../mechanics/milestone-source-grants.js";
import {updateResourceFields,confirmedAttackDebitWrite} from "../mechanics/resource-plans.js";
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const busy=new Set();
export const progressionGM=actor=>actor?.isOwner===true&&actor.system?.kind==="character"&&game.user?.isGM===true&&game.users?.activeGM?.id===game.user.id;
export function acquireProgressionLock(actor){if(!progressionGM(actor)||!actor.uuid||busy.has(actor.uuid))return null;busy.add(actor.uuid);return actor.uuid;}
export function releaseProgressionLock(key){if(key)busy.delete(key);}
export async function withProgressionLock(actor,fn){
 const key=acquireProgressionLock(actor);if(!key)return null;
 const id=game.user.id;
 try{return await fn(()=>progressionGM(actor)&&game.user.id===id);}
 catch(error){console.error("HKRPG | progression",error);ui.notifications.warn("Прогрессия не подтверждена; сверьте журнал и лист перед повтором.");return null;}
 finally{releaseProgressionLock(key);}
}
export async function commitProgression(actor,plan,allowed){
 if(!plan?.ok||!allowed())return false;
 const result=await updateResourceFields(actor,plan.updates);
 return confirmedAttackDebitWrite(actor,plan.updates,result);
}
async function select(title,options,description){
 if(!options.length)return null;
 return await Dialog.prompt({title,content:"<p>"+esc(description)+"</p><select id='hkMilestoneChoice'>"+
 options.map((o,i)=>"<option value='"+i+"'>"+esc(o.label)+"</option>").join("")+"</select>",
 label:"Выбрать",rejectClose:false,callback:html=>{const v=html.find("#hkMilestoneChoice").val();return v==null||v===""?null:options[Number(v)]??null;}});
}
async function chooseProficiency(actor,catalog){
 const existing=actor.getFlag("hk-rpg","proficiencies")??[];
 if(!Array.isArray(existing))return null;
 const options=existing.filter(p=>p&&p.rank<3&&Array.isArray(p.skills)).map(p=>({label:p.name+" — Ранг "+p.rank+" → "+(p.rank+1),kind:"rank",name:p.name,old:p}));
 options.push(...bookProficiencies.filter(p=>!existing.some(e=>e?.name?.toLocaleLowerCase("ru-RU")===p.name.toLocaleLowerCase("ru-RU"))).map(p=>({label:"Новое Умение: "+p.name,kind:"new",name:p.name,skills:p.skills})),{label:"Новое собственное Умение",kind:"custom"});
 const alternative=previewMilestoneTechniques(actor,catalog);
 if(alternative.ok)options.push(...alternative.proficiencies.map(name=>({label:"Вместо Ранга 2 «"+name+"» — изучить технику",kind:"technique-choice",proficiency:name})));
 const selected=await select("Ранг Умения",options,"Один ранг: повысить существующее Умение, изучить новое или заменить повышение до Ранга 2 изучением техники. С. 45–47.");
 if(!selected)return null;
 if(selected.kind==="technique-choice"){
  const choice=await select("Изучить одну технику",alternative.options.map(o=>({...o,label:(o.type==="art"?"Искусство: ":"Тайна: ")+o.label+(o.type==="spell"&&o.minimumRank>1?" (сотворение с Ранга "+o.minimumRank+")":"")})),"Ранг Умения останется 1; техника неподготовлена. Изучение не заменяет проверку условий применения.");
  return choice?{kind:"technique",proficiency:selected.proficiency,contentId:choice.contentId,label:choice.label}:null;
 }
 if(selected.kind==="custom"){
  return await Dialog.prompt({title:"Собственное Умение",content:"<label>Название <input id='hkProfName'></label>"+[0,1,2,3].map(i=>"<label>Навык "+(i+1)+" <input id='hkProf"+i+"'></label>").join(""),label:"Проверить",rejectClose:false,
   callback:html=>({kind:"new",name:html.find("#hkProfName").val(),skills:[0,1,2,3].map(i=>html.find("#hkProf"+i).val())})});
 }
 if(selected.kind==="rank"&&selected.old.rank===2){
  const mastery=await select("Мастерство",selected.old.skills.map(s=>({label:s,value:s})),"При Ранге 3 выберите один навык. Особый бонус пока разрешает Мастер.");
  if(!mastery)return null;
  return {kind:"rank",name:selected.name,mastery:mastery.value};
 }
 return selected;
}
export function milestoneDisplay(actor){
 const s=milestonePathCredit(actor);
 return {valid:s.ok,managed:s.managed===true,last:s.last??null,next:s.managed?s.last+1:null,
  credit:s.credit??null,pending:s.pending??null,pendingTechnique:s.pendingTechnique??null,newPathPending:s.pending?.fromRank===0};
}
export async function openMilestone(actor){
 return withProgressionLock(actor,async allowed=>{
  const first=milestonePathCredit(actor);
  if(!first.ok)return ui.notifications.warn("Журнал вех требует ручной проверки.");
  if(!first.managed){
   const base=await Dialog.prompt({title:"Подключить учёт вех",content:"<p>Для старого персонажа подтвердите последнюю уже полученную веху. Существующие характеристики, Пути, навыки и предметы не изменятся; старые награды повторно не выдаются.</p><input id='hkMilestoneBase' type='number' min='0' step='1' value='0'>",
    label:"Подтвердить текущую веху",rejectClose:false,callback:html=>{const v=html.find("#hkMilestoneBase").val();return v===""?null:Number(v);}});
   if(base===null||base===undefined)return null;
   const p=milestoneBaseline(actor,base);
   if(!await commitProgression(actor,p,allowed))return ui.notifications.warn("Начальная веха не подтверждена.");
   return actor.sheet?.render(false);
  }
  if(first.pendingTechnique)return resumeGrant(actor,allowed,"technique",true);
  if(first.credit!==null)return ui.notifications.warn("Сначала оформите Ранг Пути за веху "+first.credit+" в списке Путей.");
  const number=first.last+1,snapshot=JSON.stringify(first);
  const catalog=number%2===0?await loadDocumentedSourceItems({types:new Set(["art","spell"])}):[];
  if(!allowed())return null;
  const choice=number%2?await select("Веха "+number,milestoneMinorOptions(actor),"Выберите одно Малое Продвижение. Для природного оружия записывается максимум Качества или одна модификация; Износ, специальные инструменты, существующие ручные бонусы и применения проверяет Мастер."):await chooseProficiency(actor,catalog);
  if(!choice||!allowed())return null;
  if(choice.kind==="technique"){
   const id=foundry.utils.randomID(16),plan=planTechniqueReservation(actor,number,choice,catalog,id);
   if(!plan.ok)return ui.notifications.warn("Награда недоступна: "+plan.reason);
   const yes=await Dialog.confirm({title:"Изучить вместо Ранга Умения",content:"<p>"+esc(plan.award.name)+" вместо повышения «"+esc(plan.award.proficiency)+"» до Ранга 2. Умение не повышается. Одна неподготовленная техника; "+([2,4].includes(number)?"награда Пути остаётся.":"дополнительных наград нет.")+"</p>",defaultYes:false});
   if(!yes||!allowed()||JSON.stringify(milestonePathCredit(actor))!==snapshot)return null;
   const liveCatalog=await loadDocumentedSourceItems({types:new Set(["art","spell"])});
   const live=planTechniqueReservation(actor,number,choice,liveCatalog,id);
   if(!live.ok||JSON.stringify(live.updates)!==JSON.stringify(plan.updates)||!await commitProgression(actor,live,allowed))return ui.notifications.warn("Резервирование не подтверждено; проверьте журнал.");
   return resumeGrant(actor,allowed,"technique",false);
  }
  const before=planMilestone(actor,number,choice);
  if(!before.ok)return ui.notifications.warn("Награда недоступна: "+before.reason);
  const confirmed=await Dialog.confirm({title:"Подтвердить веху "+number,content:"<p>Одна награда за достигнутую сюжетную веху. "+esc(choice.label??choice.name)+"</p>"+([2,4].includes(number)?"<p>После подтверждения станет доступен один Ранг Пути.</p>":""),defaultYes:false});
  if(!confirmed||!allowed()||JSON.stringify(milestonePathCredit(actor))!==snapshot)return null;
  const live=planMilestone(actor,number,choice);
  if(!live.ok||JSON.stringify(live.updates)!==JSON.stringify(before.updates)||!await commitProgression(actor,live,allowed))return ui.notifications.warn("Запись вехи не подтверждена; повторно проверьте лист.");
  ui.notifications.info("Веха "+number+" оформлена.");
  actor.sheet?.render(false);return live;
 });
}

// Shared recovery for both source-grant types. The reserved embedded ID is
// used on every attempt; never issue a different item on an uncertain write.
async function resumeGrant(actor,allowed,kind,confirmRecovery){
 const plan=kind==="path"?planNewPathRecovery:planTechniqueRecovery;
 const types=kind==="path"?["path"]:["art","spell"];
 let first=plan(actor,[]);
 let catalog=[];
 if(!first.ok){catalog=await loadDocumentedSourceItems({types:new Set(types)});first=plan(actor,catalog);}
 if(!allowed()||!first.ok)return ui.notifications.warn("Незавершённая выдача: "+first.reason+". Проверьте журнал и лист.");
 const snapshot=JSON.stringify(milestonePathCredit(actor));
 if(confirmRecovery){
  const name=first.claim?.name??first.award?.name;
  const yes=await Dialog.confirm({title:"Завершить зарезервированную награду",content:"<p>"+esc(name)+". "+(first.stage==="complete"?"Карточка уже создана; подтверждаем только журнал.":"Карточка ещё не найдена; повторяем создание с тем же ID.")+"</p>",defaultYes:false});
  if(!yes||!allowed()||JSON.stringify(milestonePathCredit(actor))!==snapshot)return null;
 }
 let live=plan(actor,catalog);
 if(!live.ok||live.stage!==first.stage||!allowed())return ui.notifications.warn("Состояние выдачи изменилось.");
 if(live.stage==="create"){
  const expected=live.copy._id;
  const created=await actor.createEmbeddedDocuments("Item",[structuredClone(live.copy)],{keepId:true});
  if(created?.length!==1||created[0]?.id!==expected)return ui.notifications.warn("Создание не подтверждено. Повторно откройте зарезервированную награду.");
  live=plan(actor,[]);
 }
 if(!live.ok||live.stage!=="complete"||!allowed()||!await commitProgression(actor,live,allowed))return ui.notifications.warn("Карточка могла быть создана, но журнал не завершён. Откройте ту же награду.");
 ui.notifications.info("Награда оформлена: "+(live.item?.name??live.award?.name??live.claim?.name));
 actor.sheet?.render(false);return live;
}
export async function openNewPath(actor){
 return withProgressionLock(actor,async allowed=>{
  const state=milestonePathCredit(actor);
  if(!state.ok||!state.managed)return ui.notifications.warn("Сначала подключите журнал вех.");
  if(state.pending?.fromRank===0)return resumeGrant(actor,allowed,"path",true);
  const catalog=await loadDocumentedSourceItems({types:new Set(["path"])});
  if(!allowed())return null;
  const first=previewNewPaths(actor,catalog),snapshot=JSON.stringify(milestonePathCredit(actor));
  if(!first.ok)return ui.notifications.warn("Новый Путь недоступен: "+first.reason);
  const choice=await select("Новый Путь — веха "+first.milestone,first.options.map(o=>({...o,label:o.name+" — "+(o.category==="mystic"?"Мистический":"Военный")})),"Выберите новый Путь вместо повышения существующего. Один Ранг, одна Метка; Мастер подтверждает возможность обучения.");
  if(!choice||!allowed())return null;
  const mode=await select("Награда нового Пути",choice.options,"Один бонус: повышение запаса либо Малое Продвижение. При максимуме запаса доступно только Малое Продвижение.");
  if(!mode||!allowed())return null;
  const id=foundry.utils.randomID(16),plan=planNewPathReservation(actor,choice.sourceId,mode.value,catalog,id);
  if(!plan.ok)return ui.notifications.warn("Новый Путь недоступен: "+plan.reason);
  const yes=await Dialog.confirm({title:"Подтвердить новый Путь",content:"<p>"+esc(choice.name)+", Ранг 1. "+esc(mode.label)+". "+(choice.category==="mystic"?"Одна ожидающая Тайна школы. ":"")+"Веха "+first.milestone+" расходуется один раз.</p>",defaultYes:false});
  if(!yes||!allowed()||JSON.stringify(milestonePathCredit(actor))!==snapshot)return null;
  const current=await loadDocumentedSourceItems({types:new Set(["path"])});
  const live=planNewPathReservation(actor,choice.sourceId,mode.value,current,id);
  if(!live.ok||JSON.stringify(live.updates)!==JSON.stringify(plan.updates)||!await commitProgression(actor,live,allowed))return ui.notifications.warn("Резервирование Пути не подтверждено.");
  return resumeGrant(actor,allowed,"path",false);
 });
}

export async function openMasteryExample(actor){
 return withProgressionLock(actor,async allowed=>{
  const options=masteryProfiles(actor).filter(p=>p.example&&!p.selected&&!masteryProfiles(actor).some(q=>q.active&&q.key===p.key)).map(p=>({...p,label:p.name+" — "+p.mastery}));
  const chosen=await select("Книжный пример Мастерства",options,"Только для уже выбранного Мастерства Ранга 3. Не включайте, если бонус уже внесён вручную.");
  if(!chosen||!allowed())return null;
  const first=planMasteryExample(actor,chosen.name,chosen.mastery);
  if(!first.ok)return ui.notifications.warn("Пример Мастерства недоступен.");
  const yes=await Dialog.confirm({title:"Подтвердить книжный пример",content:"<p>"+esc(first.example)+"</p><p>Это пример из с.46, не обязательная награда. Подтвердите отсутствие уже учтённого вручную бонуса. Атлетика меняет Нагрузку, Выживание — максимум Припасов, Восприятие отображает дальность чувств. Остальные условия вручную; текущие запасы не пополняются.</p>",defaultYes:false});
  if(!yes||!allowed())return null;
  const live=planMasteryExample(actor,chosen.name,chosen.mastery);
  if(!live.ok||JSON.stringify(live.updates)!==JSON.stringify(first.updates)||!await commitProgression(actor,live,allowed))return ui.notifications.warn("Мастерство не подтверждено; проверьте лист.");
  actor.sheet?.render(false);return live;
 });
}
