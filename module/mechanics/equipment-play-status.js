/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// MP-06/07: player-readable status; source fields decide what actually executes.
// This module does not enable effects, roll dice or write to Foundry documents.
const number=x=>typeof x==="number"&&Number.isFinite(x)?x:0;
const hasEffects=s=>Array.isArray(s.effects)&&s.effects.length>0;
export function itemPlayStatus(item={}){
 const s=item.system??{},type=item.type;
 const worn=s.equipped===true,auto=hasEffects(s);
 const base={type,name:String(item.name??""),itemId:item.id??item._id??null,
  state:"manual",label:"По решению Мастера",detail:"Правило описано в карточке. Автоматическое применение не подтверждено.",
  equipped:worn,usable:false,automated:false,requiresGM:true};
 if(type==="weapon")return {...base,state:worn?"ready":"stored",
  label:worn?"Готово к атаке":"В инвентаре",
  detail:worn?"Атака доступна через лист/HUD. Точность, Выносливость и урон рассчитываются при действии; отдельные специальные свойства могут требовать Мастера.":"Сначала экипируйте оружие, чтобы оно появилось среди доступных атак.",
  usable:worn,automated:worn,requiresGM:!!s.attack?.manualResolution};
 if(type==="armor") {
  const ready=worn&&number(s.defense?.durability?.value)>0;
  return {...base,state:ready?"ready":worn?"broken":"stored",
   label:ready?"Надета: ПУ учитывается":worn?"Без прочности":"Не надета",
   detail:ready?"Текущее ПУ и Впитывание учитываются в расчёте защиты. Износ проверяется по атаке.":"Снятая или разрушенная броня не даёт защиты.",
   usable:ready,automated:ready,requiresGM:false};
 }
 if(type==="shield"){
  const ready=worn&&(!s.defense?.wallMode||number(s.defense?.durability?.value)>0);
  return {...base,state:ready?"ready":"stored",label:ready?"Щит доступен":"Щит не готов",
   detail:ready?"Для подходящей атаки можно выбрать парирование; расход Выносливости и кубики рассчитываются при защите.":"Экипируйте исправный щит; часть атак нельзя парировать.",
   usable:ready,automated:ready,requiresGM:false};
 }
 if(type==="focus")return {...base,state:s.attuned?"ready":"stored",
  label:s.attuned?"Настроена":"Не настроена",
  detail:s.attuned?"Фокусировка связана с выбранной техникой. Её применение зависит от техники.":"Для настройки нужен Отдых и известная техника.",
  usable:s.attuned===true,automated:false,requiresGM:true};
 if(type==="charm")return {...base,state:!worn?"stored":auto?"ready":"manual",
  label:!worn?"Не надет":auto?"Надет: есть числовые эффекты":"Надет: эффект вручную",
  detail:!worn?"Чтобы пользоваться амулетом, наденьте его, соблюдая лимит Меток.":auto?
   "Указанные числовые эффекты участвуют в расчётах; условные способности проверяет Мастер.":
   "Метки заняты, но особая способность не активируется автоматически. Примените её с Мастером по описанию.",
  usable:worn,automated:worn&&auto,requiresGM:!auto};
 if(type==="consumable")return {...base,state:number(s.quantity)>0?"ready":"empty",
  label:number(s.quantity)>0?"Можно использовать":"Закончился",
  detail:number(s.quantity)>0?"Кнопка применения работает для поддерживаемых правил; ситуативные эффекты проверяет Мастер.":"Количество предметов равно нулю.",
  usable:number(s.quantity)>0,automated:!s.manualResolution&&number(s.quantity)>0,
  requiresGM:!!s.manualResolution};
 if(type==="art"||type==="spell")return {...base,state:s.prepared?"ready":"stored",
  label:s.prepared?"Подготовлена":"Не подготовлена",
  detail:s.prepared?"Сверьте стоимость и применимость техники. Специальные эффекты разрешает Мастер.":"Подготовьте технику, если она занимает ячейку.",
  usable:s.prepared===true,automated:!s.manualResolution&&s.prepared===true,
  requiresGM:!!s.manualResolution};
 if(type==="gear")return {...base,state:worn?"manual":"stored",
  label:worn?"На персонаже":"В инвентаре",
  detail:worn?"Вес учитывается. Ситуативное использование описано в карточке.":"Вес учитывается даже без экипирования.",
  usable:worn,automated:worn&&auto,requiresGM:!auto};
 if(type==="trait"||type==="path"||type==="condition")return {...base,
  state:auto?"ready":"manual",label:auto?"Пассивные числовые эффекты":"Часть правил вручную",
  detail:auto?"Подтверждённые числовые эффекты учитываются движком; дополнительные условия проверяет Мастер.":"Сверьте особые условия в описании.",
  usable:true,automated:auto,requiresGM:!auto};
 return base;
}
export function actorPlayStatuses(actor={}){
 return Array.from(actor.items??[]).map(item=>itemPlayStatus(item));
}
