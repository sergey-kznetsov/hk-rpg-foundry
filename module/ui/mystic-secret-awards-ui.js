/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// Seven schools, canonical bundled source library. KEEP resumable two-document
// grant and share the progression lock with the milestone/Path UI.
import {previewMysticSecretAward,previewMysticSecretRecovery,planMysticSecretAward,
 planMysticSecretCompletion,buildMysticSpellItem} from "../mechanics/mystic-secret-awards.js";
import {loadDocumentedSourceItems} from "../mechanics/character-wizard-source-catalog.js";
import {withProgressionLock} from "./milestone-ui.js";
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const owned=(actor,path)=>path?.parent?.uuid===actor.uuid&&actor.items?.get?.(path.id)===path;
const sources=()=>loadDocumentedSourceItems({types:new Set(["spell"])});
async function finishGrant(actor,path,item,allowed){
 if(!allowed()||!owned(actor,path))return null;
 const liveItem=actor.items.get(item?.id),plan=planMysticSecretCompletion(actor,path,liveItem);
 if(!plan.allowed)return ui.notifications.warn("Тайна уже создана, но оформление требует проверки: "+plan.reason+". Не создавайте вторую копию.");
 const expected=plan.update["flags.hk-rpg.pathAdvancement"];
 await path.update(structuredClone(plan.update));
 if(JSON.stringify(actor.items.get(path.id)?.flags?.["hk-rpg"]?.pathAdvancement)!==JSON.stringify(expected))
  return ui.notifications.warn("Выдача не подтверждена. Откройте тот же Путь для восстановления.");
 ui.notifications.info("Изучена Тайна «"+liveItem.name+"». Ожидающих: "+(plan.pending-1)+". Подготовка отдельно.");
 actor.sheet?.render(false);return plan;
}
export async function openMysticSecretAward(actor,path){
 return withProgressionLock(actor,async allowed=>{
  if(!owned(actor,path))return null;
  // Recovery must work even when the source library is temporarily unavailable.
  const recovery=previewMysticSecretRecovery(actor,path);
  if(recovery.allowed){
   const yes=await Dialog.confirm({title:"Завершить ранее созданную Тайну",content:"<p>«"+esc(recovery.recoveryItem.name)+"» уже находится у жука. Записать её в историю Пути без создания копии?</p>",defaultYes:false});
   if(!yes||!allowed()||!owned(actor,path))return null;
   const again=previewMysticSecretRecovery(actor,path);
   if(!again.allowed||again.recoveryItem?.id!==recovery.recoveryItem.id||JSON.stringify(again.recoveryPlan.update)!==JSON.stringify(recovery.recoveryPlan.update))return ui.notifications.warn("Данные выдачи изменились.");
   return finishGrant(actor,path,again.recoveryItem,allowed);
  }
  const catalog=await sources();
  if(!allowed()||!owned(actor,path))return null;
  const first=previewMysticSecretAward(actor,path,catalog);
  if(!first.allowed)return ui.notifications.warn("Выдача Тайны недоступна: "+first.reason);
  const options=first.options.map(x=>'<option value="'+esc(x.value)+'">'+esc(x.name)+" — Сложность "+x.complexity+(x.castingRankSufficient?"":" (применение с Ранга "+x.minimumRank+")")+'</option>').join("");
  const choice=await Dialog.prompt({title:"Изучить Тайну: "+path.name,content:'<p>Ожидает Тайн: '+first.pending+'. Один Ранг даёт одну Тайну школы (с. 47). Изучение не означает подготовку или разрешение сотворять заклинание.</p><select id="hkMysticSecret">'+options+'</select><p>Новые сложные эффекты разрешает Мастер. Базовая Сложность не должна превышать удвоенный Мистический Ранг (с. 57–58).</p>',label:"Проверить выбор",rejectClose:false,callback:html=>String(html.find("#hkMysticSecret").val()??"")});
  if(!choice||!allowed()||!owned(actor,path))return null;
  const planned=planMysticSecretAward(actor,path,catalog,choice);
  if(!planned.allowed||planned.snapshotId!==first.snapshotId)return ui.notifications.warn("Данные изменились.");
  const confirmed=await Dialog.confirm({title:"Подтвердить изучение",content:"<p>Изучить «"+esc(planned.choice.name)+"» на Пути «"+esc(path.name)+"»? Одна неподготовленная карточка, без расхода Души и Ячеек.</p>"+(!planned.choice.castingRankSufficient?"<p>Требуемый Ранг для базового сотворения ещё не достигнут.</p>":""),defaultYes:false});
  if(!confirmed||!allowed()||!owned(actor,path))return null;
  const liveCatalog=await sources();
  if(!allowed()||!owned(actor,path))return null;
  const live=planMysticSecretAward(actor,path,liveCatalog,choice);
  if(!live.allowed||live.snapshotId!==planned.snapshotId||JSON.stringify(live.sourceItem)!==JSON.stringify(planned.sourceItem))return ui.notifications.warn("Источник или персонаж изменился. Ничего не создано.");
  const copy=buildMysticSpellItem(live.sourceItem,path);
  if(!copy)return ui.notifications.warn("Данные Тайны недоступны.");
  const created=await actor.createEmbeddedDocuments("Item",[copy]);
  if(created?.length!==1)return ui.notifications.warn("Создание не подтверждено. Проверьте лист перед повтором.");
  return finishGrant(actor,path,created[0],allowed);
 });
}
export const openBloomSecretAward=openMysticSecretAward;
