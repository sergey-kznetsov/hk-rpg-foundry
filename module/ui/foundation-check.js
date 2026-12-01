/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// MP-03: Foundry 13 Settings UI for the existing read-only readiness summary.
// This UI deliberately has no apply, migration, import, setting write, or restore action.
const FORMAT="HKRPG_READINESS_SUMMARY_V1";
const MENU_KEY="foundationReadiness";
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
  ["Конфликтов описаний",count(m.descriptions.conflicts,"description.conflicts")],
  ["Предлагаемых обновлений иконок",count(m.icons.planned,"icons.planned")],
  ["Конфликтов иконок",count(m.icons.conflicts,"icons.conflicts")],
  ["Блокирующих проблем",count(m.blockers,"blockers")]
 ];
 const hasBlockers=m.blockers>0||w.unmatchedManagedItems>0||m.descriptions.conflicts>0||m.icons.conflicts>0;
 return '<section class="hk-foundation-readiness" style="min-width:320px;max-width:640px">'+
  '<p><b>Режим: только чтение.</b> Никакие персонажи, Item и настройки мира не изменяются.</p>'+
  '<table style="width:100%"><tbody>'+rows.map(([label,value])=>
   '<tr><th scope="row" style="text-align:left;padding:3px 8px 3px 0">'+label+'</th><td style="text-align:right">'+value+'</td></tr>').join('')+'</tbody></table>'+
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

export function registerFoundationReadinessMenu(){
 const DialogV2=globalThis.foundry?.applications?.api?.DialogV2;
 if(!DialogV2||!globalThis.game?.settings?.registerMenu)
  throw Error("HKRPG: Foundry 13 DialogV2 and settings menu required");
 class FoundationReadinessMenu extends DialogV2 {
  constructor(){
   super({
    window:{title:"Фарлум — проверка мира"},
    content:'<p>Предварительная проверка мира и план импорта без записи данных. Не запускает создание или обновление предметов.</p>'+
      '<p>Результат покажет количество карточек, возможные конфликты и вопросы, требующие внимания Мастера.</p>',
    buttons:[
     {action:"run",label:"Проверить мир",default:true,callback:()=>openFoundationReadiness()},
     {action:"preview-import",label:"План импорта",callback:()=>openFoundationImportPreview()},
     {action:"close",label:"Закрыть"}
    ]
   });
  }
 }
 game.settings.registerMenu("hk-rpg",MENU_KEY,{
  name:"Фарлум: проверка мира",
  label:"Проверить мир (без изменений)",
  hint:"Проверка импортированных документов и предварительный план импорта для Foundry 13. Ничего не изменяет.",
  icon:"fa-solid fa-shield-halved",
  type:FoundationReadinessMenu,
  restricted:true
 });
}
