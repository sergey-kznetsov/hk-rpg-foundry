/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
import {milestoneBaseline,milestonePathCredit,milestoneMinorOptions,planMilestone} from "../mechanics/milestone-progression.js";
import {bookProficiencies} from "../mechanics/proficiencies.js";
import {updateResourceFields,confirmedAttackDebitWrite} from "../mechanics/resource-plans.js";
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const busy=new Set();
export const progressionGM=actor=>actor?.isOwner===true&&actor.system?.kind==="character"&&game.user?.isGM===true&&game.users?.activeGM?.id===game.user.id;
export async function withProgressionLock(actor,fn){
 if(!progressionGM(actor)||!actor.uuid||busy.has(actor.uuid))return null;
 const id=game.user.id;busy.add(actor.uuid);
 try{return await fn(()=>progressionGM(actor)&&game.user.id===id);}
 catch(error){console.error("HKRPG | progression",error);ui.notifications.warn("Прогрессия не подтверждена; сверьте журнал и лист перед повтором.");return null;}
 finally{busy.delete(actor.uuid);}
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
async function chooseProficiency(actor){
 const existing=actor.getFlag("hk-rpg","proficiencies")??[];
 if(!Array.isArray(existing))return null;
 const options=existing.filter(p=>p&&p.rank<3&&Array.isArray(p.skills)).map(p=>({label:p.name+" — Ранг "+p.rank+" → "+(p.rank+1),kind:"rank",name:p.name,old:p}));
 options.push(...bookProficiencies.filter(p=>!existing.some(e=>e?.name?.toLocaleLowerCase("ru-RU")===p.name.toLocaleLowerCase("ru-RU"))).map(p=>({label:"Новое Умение: "+p.name,kind:"new",name:p.name,skills:p.skills})),{label:"Новое собственное Умение",kind:"custom"});
 const selected=await select("Ранг Умения",options,"Один ранг: повысить существующее Умение или изучить новое. С. 45–47.");
 if(!selected)return null;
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
  credit:s.credit??null,pending:s.pending??null};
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
  if(first.credit!==null)return ui.notifications.warn("Сначала оформите Ранг Пути за веху "+first.credit+" в списке Путей.");
  const number=first.last+1,snapshot=JSON.stringify(first);
  const choice=number%2?await select("Веха "+number,milestoneMinorOptions(actor),"Выберите одно Малое Продвижение. Качество природных предметов и специальные мастерства пока требуют отдельного решения."):await chooseProficiency(actor);
  if(!choice||!allowed())return null;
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
