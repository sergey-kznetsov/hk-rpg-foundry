/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// MP-03: Foundry 13 Settings UI for the existing read-only readiness summary.
// This UI deliberately has no apply, migration, import, setting write, or restore action.
const FORMAT="HKRPG_READINESS_SUMMARY_V1";
const CONFLICT_FORMAT="HKRPG_LOCAL_CONFLICT_REVIEW_V1";
const esc=value=>String(value??"").replace(/[&<>"\x27]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","\x27":"&#39;"}[c]));
const MENU_KEY="foundationReadiness";
const DESCRIPTION_REASON_LABELS={
 "custom-description-preserved":"Авторские описания сохранены",
 "custom-rule-field-preserved":"Пользовательские изменения игровых полей сохранены",
 "unproven-identity":"Не подтверждена идентичность",
 "duplicate-world-identity":"Дублируются управляемые карточки",
 "invalid-sync-baseline":"Неисправен снимок синхронизации",
 "source-item-seed-mismatch":"Исходник не совпадает с реестром",
 "missing-source-description":"Нет описания в исходнике",
 "missing-approved-description":"Нет одобренного описания в исходнике",
 "duplicate-approved-target":"Дублируются источниковые цели",
 other:"Прочие расхождения"
};
const ICON_REASON_LABELS={
 "custom-art-preserved":"Авторская иллюстрация сохранена",
 "image-edited-after-sync":"Иллюстрация изменена после синхронизации",
 "unproven-identity":"Не подтверждена идентичность",
 "duplicate-identity":"Дублируется идентичность иконки",
 "invalid-baseline":"Некорректен снимок изображения",
 "approved-icon-seed-mismatch":"Иконка не совпадает с источником",
 "duplicate-approved-target":"Дублируются источниковые цели",
 other:"Прочие расхождения"
};
function fixedReasonHtml(reasonCounts,total,labels,tag){
 if(reasonCounts===undefined)return "";
 if(!reasonCounts||typeof reasonCounts!=="object"||Array.isArray(reasonCounts)||
   Object.keys(reasonCounts).some(key=>!Object.hasOwn(labels,key)))
  throw Error("HKRPG: invalid fixed reason counts "+tag);
 let sum=0;
 const rows=[];
 for(const [key,label] of Object.entries(labels)){
  const value=count(reasonCounts[key],"reasons."+tag+"."+key);
  sum+=value;
  if(value>0)rows.push("<li>"+label+": <b>"+value+"</b></li>");
 }
 if(sum!==count(total,"total."+tag))
  throw Error("HKRPG: inconsistent fixed reason counts "+tag);
 return rows.length?"<ul>"+rows.join("")+"</ul>":"<p>Расхождений этого типа нет.</p>";
}
const count=(value,label)=>{
 if(!Number.isSafeInteger(value)||value<0)throw Error("HKRPG: invalid readiness count: "+label);
 return value;
};

// A safe-to-share report must be limited to known counters and fixed messages.
// Never show private document names, UUIDs, notes, image paths or conflict patches.
export function foundationReadinessHtml(summary){
 if(summary?.format!==FORMAT||summary?.privacySafe!==true||summary?.dryRun!==true||
    summary?.writeOperations!==0||summary?.foundryE2EVerified!==false||
    !summary.source||!summary.world||!summary.migration||
    !summary.migration.descriptions||!summary.migration.icons)
  throw Error("HKRPG: expected a private-safe read-only summary");
 const s=summary.source,w=summary.world,m=summary.migration;
 const rows=[
  ["Исходниковых карточек Item",count(s.itemCards,"itemCards")],
  ["Одобренных иконок",count(s.approvedIcons,"approvedIcons")],
  ["Непроверенных сведений из книги",count(s.unresolvedBookFacts,"unresolvedBookFacts")],
  ["Предметов в библиотеке мира",count(w.libraryItems,"libraryItems")],
  ["Актёров в мире",count(w.actors,"actors")],
  ["Предметов внутри актёров",count(w.embeddedItems,"embeddedItems")],
  ["Подтверждённых управляемых Item",count(w.provenManagedItems,"provenManagedItems")],
  ["Item с неподтверждённым происхождением",count(w.unmatchedManagedItems,"unmatchedManagedItems")],
  ["Предлагаемых восстановлений описаний",count(m.descriptions.planned,"description.planned")],
  ["Расхождений игровых полей и описаний",count(m.descriptions.conflicts,"description.conflicts")],
  ["Предлагаемых обновлений иконок",count(m.icons.planned,"icons.planned")],
  ["Конфликтов иконок",count(m.icons.conflicts,"icons.conflicts")],
  ["Блокирующих проблем",count(m.blockers,"blockers")]
 ];
 const hasBlockers=m.blockers>0||w.unmatchedManagedItems>0||m.descriptions.conflicts>0||m.icons.conflicts>0;
 const details=m.descriptions.reasonCounts===undefined&&m.icons.reasonCounts===undefined?"":(
  '<details><summary>Типы расхождений без имён и ID</summary>'+
  '<p><b>Игровые поля и описания</b></p>'+
  fixedReasonHtml(m.descriptions.reasonCounts,m.descriptions.conflicts,DESCRIPTION_REASON_LABELS,"descriptions")+
  '<p><b>Иллюстрации</b></p>'+
  fixedReasonHtml(m.icons.reasonCounts,m.icons.conflicts,ICON_REASON_LABELS,"icons")+
  '<p>Сохранённые авторские изменения — не основание их перезаписывать. Суммарные количества не равны числу уникальных карточек.</p>'+
  '</details>'
 );
 return '<section class="hk-foundation-readiness" style="min-width:320px;max-width:640px">'+
  '<p><b>Режим: только чтение.</b> Никакие персонажи, Item и настройки мира не изменяются.</p>'+
  '<table style="width:100%"><tbody>'+rows.map(([label,value])=>
   '<tr><th scope="row" style="text-align:left;padding:3px 8px 3px 0">'+label+'</th><td style="text-align:right">'+value+'</td></tr>').join('')+'</tbody></table>'+details+
  (hasBlockers?'<p><b>Найдены вопросы для ручной проверки.</b> Не применяйте миграции до разбора конфликтов и полного архива мира.</p>':
   '<p><b>Явных блокирующих проблем в сводке нет.</b> Это не подтверждает успешную работу Foundry 13.</p>')+
  '<p>Перед любым изменением создайте резервную копию мира. Это предварительный анализ, а не итоговый тест Foundry и не разрешение на обновление.</p>'+
  '<p>Для обращения к разработчику можно отправить скриншот этих чисел; персональные сведения здесь не выводятся.</p></section>';
}

// A dry-run reports *numeric* skipped counters for records already in the
// world. Nonzero skipped is normal, not a failed/blocked operation. Reject
// string skipped reasons, mutations and incomplete write confirmations.
const readOnlyImportPart=part=>part&&part.created===0&&part.moved===0&&
 Number.isSafeInteger(part.skipped)&&part.skipped>=0&&!part.stopped&&
 ["updated","embeddedCreated","embeddedUpdated"].every(key=>
  part[key]===undefined||part[key]===0);
export function foundationImportHtml(report){
 if(report?.dryRun!==true||report?.stopped||
    !readOnlyImportPart(report.items)||!readOnlyImportPart(report.creatures)||
    !readOnlyImportPart(report.npcs))
  throw Error("HKRPG: expected a read-only import preview");
 const rows=[
  ["Новых документных Item",count(report.items.planned??0,"import.items.planned")],
  ["Из них PARTIAL",count(report.items.partialPlanned??0,"import.items.partialPlanned")],
  ["Предметов только в индексе",count(report.items.indexOnly??0,"import.items.indexOnly")],
  ["Новых документных НИПов",count(report.npcs.planned??0,"import.npcs.planned")],
  ["НИПов только в индексе",count(report.npcs.indexOnly??0,"import.npcs.indexOnly")],
  ["Новых существ с документными данными",count(report.creatures.planned??0,"import.creatures.planned")],
  ["Существ только в индексе",count(report.creatures.indexOnly??0,"import.creatures.indexOnly")],
  ["Конфликтов импорта",count(report.items.conflicts??0,"import.items.conflicts")+
   count(report.npcs.conflicts??0,"import.npcs.conflicts")+
   count(report.creatures.conflicts??0,"import.creatures.conflicts")]
 ];
 return '<section style="min-width:320px;max-width:640px">'+
  '<p><b>План импорта: только чтение.</b> Новые документы и папки не создавались.</p>'+
  '<table style="width:100%"><tbody>'+rows.map(([label,value])=>
   '<tr><th scope="row" style="text-align:left;padding:3px 8px 3px 0">'+label+'</th><td style="text-align:right">'+value+'</td></tr>').join('')+'</tbody></table>'+
  '<p>PARTIAL и записи только в индексе не являются готовыми правилами или существами. Перед применением импорта необходима отдельная резервная копия мира.</p></section>';
}

export async function openFoundationImportPreview(){
 if(!globalThis.game?.user?.isGM){
  globalThis.ui?.notifications?.warn("HKRPG: план импорта доступен только Мастеру.");
  return {skipped:"not-gm"};
 }
 try{
  const preview=await game.hk?.previewImportContent?.();
  const content=foundationImportHtml(preview);
  new foundry.applications.api.DialogV2({
   window:{title:"Фарлум — план импорта"},
   content,
   buttons:[{action:"close",label:"Закрыть",default:true}]
  }).render({force:true});
  return preview;
 }catch(error){
  console.error("HKRPG | read-only import preview failed",error);
  ui.notifications.error("HKRPG: не удалось составить план импорта. Проверьте консоль браузера.");
  return {error:"import-preview-failed"};
 }
}

export async function openFoundationReadiness(){
 if(!globalThis.game?.user?.isGM){
  globalThis.ui?.notifications?.warn("HKRPG: проверка мира доступна только Мастеру.");
  return {skipped:"not-gm"};
 }
 try{
  const summary=await game.hk?.previewWorldReadinessSummary?.();
  if(summary?.skipped){
   ui.notifications.warn("HKRPG: просмотр доступен активному Мастеру мира.");
   return summary;
  }
  const content=foundationReadinessHtml(summary);
  new foundry.applications.api.DialogV2({
   window:{title:"Фарлум — результат проверки мира"},
   content,
   buttons:[{action:"close",label:"Закрыть",default:true}]
  }).render({force:true});
  return summary;
 }catch(error){
  console.error("HKRPG | read-only foundation preflight failed",error);
  ui.notifications.error("HKRPG: не удалось проверить мир. Подробности в консоли браузера.");
  return {error:"preflight-failed"};
 }
}


const CONFLICT_PAGE_SIZE=60;
const stages={blocker:"Блокер",description:"Поля карточки",icon:"Иллюстрация"};
export function foundationConflictHtml(review,{page=0}={}){
 if(review?.format!==CONFLICT_FORMAT||review?.localOnly!==true||
    review?.privacySafeToShare!==false||review?.dryRun!==true||
    review?.writeOperations!==0||review?.foundryE2EVerified!==false||
    review?.requiresWorldBackupBeforeApply!==true||
    !Array.isArray(review.rows)||!review.counts||
    !Number.isSafeInteger(page)||page<0)
  throw Error("HKRPG: expected a private read-only local conflict review");
 const c=review.counts;
 for(const k of ["blockers","descriptions","icons","totalRows"])count(c[k],"conflicts."+k);
 if(c.totalRows!==review.rows.length||
    c.totalRows!==c.blockers+c.descriptions+c.icons)
  throw Error("HKRPG: incomplete private conflict report");
 const pages=Math.max(1,Math.ceil(c.totalRows/CONFLICT_PAGE_SIZE));
 if(page>=pages)throw Error("HKRPG: conflict page outside report");
 const first=page*CONFLICT_PAGE_SIZE,rows=review.rows.slice(first,first+CONFLICT_PAGE_SIZE);
 const reasons=Object.entries(review.byReason??{}).sort((a,b)=>b[1]-a[1]);
 const summary='<details><summary>Причины расхождений (по категориям)</summary><ul>'+
  reasons.map(([reason,n])=>'<li>'+esc(reason)+': '+count(n,"conflict reason")+'</li>').join("")+'</ul></details>';
 return '<section class="hk-conflict-review" style="min-width:520px;max-width:950px">'+
  '<p><b>Локальный разбор, только чтение.</b> Никаких миграций, импортов или исправлений не выполняется.</p>'+
  '<p><b>Конфиденциально:</b> здесь есть имена и ID предметов/актёров. Не публикуйте полный экран или данные без проверки.</p>'+
  '<p>Блокирующих сообщений: <b>'+c.blockers+'</b>; расхождений полей: <b>'+c.descriptions+
  '</b>; расхождений иконок: <b>'+c.icons+'</b>. Одна карточка может встречаться несколько раз и в нескольких категориях.</p>'+
  summary+
  '<p>Страница '+(page+1)+' / '+pages+'; строки '+(c.totalRows?first+1:0)+'–'+Math.min(first+CONFLICT_PAGE_SIZE,c.totalRows)+' из '+c.totalRows+'.</p>'+
  '<div style="max-height:440px;overflow:auto"><table style="width:100%;font-size:0.9em"><thead><tr>'+
  '<th>Тип</th><th>Документ и владелец</th><th>Источник / ID</th><th>Поле</th><th>Причина</th>'+
  '</tr></thead><tbody>'+rows.map(r=>{
   const title=r.documentName||"(не найден в снимке)";
   const owner=r.parentName?" · у "+r.parentName:"";
   const provenance=r.contentId||"—";
   const location=r.documentId||"—";
   return '<tr><td>'+esc(stages[r.stage]??"Неизвестный тип")+'</td>'+
    '<td><b>'+esc(title)+'</b>'+esc(owner)+'<small style="display:block">Документ: '+esc(location)+'</small></td>'+
    '<td>'+esc(provenance)+'</td><td>'+esc(r.field??"—")+'</td><td>'+esc(r.reason)+'</td></tr>';
  }).join("")+'</tbody></table></div>'+
  '<p>Это диагностика происхождения и пользовательских правок, не список разрешённых автоматических изменений. Для изменений мира необходимы отдельная резервная копия, анализ каждого документа и решение Мастера.</p></section>';
}

export async function openFoundationConflictReview(){
 if(!globalThis.game?.user?.isGM){
  globalThis.ui?.notifications?.warn("HKRPG: локальный разбор доступен только Мастеру.");
  return {skipped:"not-gm"};
 }
 try{
  const review=await game.hk?.previewWorldConflictReview?.();
  if(review?.skipped){
   ui.notifications.warn("HKRPG: разбор доступен только активному Мастеру мира.");
   return review;
  }
  // Validate fully before rendering any private document information.
  foundationConflictHtml(review);
  const pages=Math.max(1,Math.ceil(review.rows.length/CONFLICT_PAGE_SIZE));
  const show=page=>{
   const buttons=[];
   if(page>0)buttons.push({action:"previous",label:"Предыдущие 60",callback:()=>show(page-1)});
   if(page+1<pages)buttons.push({action:"next",label:"Следующие 60",callback:()=>show(page+1)});
   buttons.push({action:"close",label:"Закрыть",default:true});
   new foundry.applications.api.DialogV2({
    window:{title:"Фарлум — разбор конфликтов ("+(page+1)+"/"+pages+")"},
    content:foundationConflictHtml(review,{page}),
    buttons
   }).render({force:true});
  };
  show(0);
  return {dryRun:true,writeOperations:0,counts:review.counts,localOnly:true};
 }catch(error){
  // Never log a private conflict payload, names, IDs or user-authored text.
  console.error("HKRPG | private conflict review failed",error?.message??"unknown error");
  ui.notifications.error("HKRPG: не удалось построить локальный разбор. Данные не изменены.");
  return {error:"conflict-review-failed"};
 }
}

export function registerFoundationReadinessMenu(){
 const DialogV2=globalThis.foundry?.applications?.api?.DialogV2;
 if(!DialogV2||!globalThis.game?.settings?.registerMenu)
  throw Error("HKRPG: Foundry 13/14 DialogV2 and settings menu required");
 class FoundationReadinessMenu extends DialogV2 {
  constructor(){
   super({
    window:{title:"Фарлум — проверка мира"},
    content:'<p>Предварительная проверка мира и план импорта без записи данных. Не запускает создание или обновление предметов.</p>'+
      '<p>Результат покажет количество карточек, возможные конфликты и вопросы, требующие внимания Мастера.</p>',
    buttons:[
     {action:"run",label:"Проверить мир",default:true,callback:()=>openFoundationReadiness()},
     {action:"preview-import",label:"План импорта",callback:()=>openFoundationImportPreview()},
     {action:"review-conflicts",label:"Разобрать конфликты (локально)",callback:()=>openFoundationConflictReview()},
     {action:"close",label:"Закрыть"}
    ]
   });
  }
 }
 game.settings.registerMenu("hk-rpg",MENU_KEY,{
  name:"Фарлум: проверка мира",
  label:"Проверить мир (без изменений)",
  hint:"Проверка импортированных документов и предварительный план импорта для Foundry 13/14. Ничего не изменяет.",
  icon:"fa-solid fa-shield-halved",
  type:FoundationReadinessMenu,
  restricted:true
 });
}
