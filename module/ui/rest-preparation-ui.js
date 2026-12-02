/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
import {isStandaloneTechnique,planTechniquePreparation,planRestPreparation,actorInStartedCombat} from "../mechanics/technique-kind.js";
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const combat=a=>actorInStartedCombat(a,[...Array.from(game.combats??[]),game.combat,game.combats?.viewed]);
const busy=new Set();
export function acquirePreparationLock(actor){if(!actor?.uuid||busy.has(actor.uuid))return null;busy.add(actor.uuid);return actor.uuid;}
export function releasePreparationLock(key){if(key)busy.delete(key);}
export async function openRestPreparation(actor,{restConfirmed=false}={}){
 if(!actor?.uuid||!actor.isOwner||actor.system?.kind!=="character"||busy.has(actor.uuid)||combat(actor))return ui.notifications.warn("Подготовка набора доступна владельцу жука во время Отдыха вне боя.");
 const user=game.user?.id,rows=Array.from(actor.items??[]).filter(isStandaloneTechnique),limit=actor.system?.derived?.techSlots;
 if(!rows.length||!Number.isSafeInteger(limit)||limit<0)return ui.notifications.warn("Нет известных техник или не определены Ячейки.");
 const lock=acquirePreparationLock(actor);if(!lock)return;
 const still=()=>actor.isOwner===true&&game.user?.id===user&&!combat(actor);
 try{
  if(!restConfirmed&&!await Dialog.confirm({title:"Подготовка во время Отдыха",content:"<p>Подтвердите, что персонаж отдыхает. Подготовка сама по себе не повторяет Отдых, не восстанавливает запасы и не изучает новые техники.</p>",defaultYes:false}))return;
  if(!still())return;
  const initial=JSON.stringify(rows.map(i=>[i.id,i.system?.prepared]));
  const selected=await Dialog.prompt({title:"Ячейки Техники — "+limit,content:"<p>Выберите до "+limit+" известных Искусств и Тайн суммарно. Снятие прежней подготовки выполняется первым.</p>"+rows.map(i=>"<label style='display:block'><input type='checkbox' name='hkRestTechnique' value='"+esc(i.id)+"' "+(i.system?.prepared?"checked":"")+"> "+esc(i.name)+" ("+(i.type==="art"?"Искусство":"Тайна")+")</label>").join(""),label:"Проверить набор",rejectClose:false,callback:h=>h.find("input[name=hkRestTechnique]:checked").map((_,el)=>el.value).get()});
  if(!Array.isArray(selected)||!still())return;
  const opts={duringCombat:false,restConfirmed:true};
  const first=planRestPreparation(actor,selected,opts);
  if(!first.ok||first.max!==limit||JSON.stringify(Array.from(actor.items??[]).filter(isStandaloneTechnique).map(i=>[i.id,i.system?.prepared]))!==initial)return ui.notifications.warn("Набор недоступен или изменился: "+(first.reason??"повторите выбор"));
  if(!first.updates.length)return ui.notifications.info("Подготовка не изменилась.");
  const yes=await Dialog.confirm({title:"Подтвердить подготовку",content:"<p>Выбрано "+selected.length+" / "+limit+". Изменений: "+first.updates.length+". Запасы и изученные техники останутся прежними.</p>",defaultYes:false});
  if(!yes||!still())return;
  const live=planRestPreparation(actor,selected,opts);
  if(!live.ok||JSON.stringify(live)!==JSON.stringify(first))return ui.notifications.warn("Подготовка изменилась, повторите выбор.");
  let changed=0;
  const expected=first.before.map(row=>({...row}));
  for(const step of live.updates){
   const now=planRestPreparation(actor,selected,opts);
   if(!still()||!now.ok||now.max!==limit||JSON.stringify(now.before)!==JSON.stringify(expected))break;
   const i=actor.items.get(step.id),p=planTechniquePreparation(actor,i,{duringCombat:combat(actor)});
   if(!p.ok||p.after!==step.prepared)break;
   await i.update(structuredClone(p.update));
   if(actor.items.get(step.id)?.system?.prepared!==step.prepared)break;
   expected.find(row=>row.id===step.id).prepared=step.prepared;changed++;
  }
  if(changed!==live.updates.length)return ui.notifications.warn("Подготовка выполнена частично ("+changed+"/"+live.updates.length+"). Проверьте ячейки и повторите только выбор набора, не Отдых.");
  ui.notifications.info("Набор техник подготовлен: "+selected.length+"/"+limit+".");
 }catch(error){console.error("HKRPG | Rest preparation",error);ui.notifications.warn("Результат подготовки требует проверки. Не повторяйте сам Отдых.");}
 finally{releasePreparationLock(lock);actor.sheet?.render(false);}
}
