/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// MP-06: first safe, guided creator; no changes before final confirmation.
import {starterWizardCatalog,wizardDraftPreview,wizardActorData} from "../mechanics/character-wizard-draft.js";
import {wizardPathSummary,wizardBlockedTraitReason} from "../mechanics/character-wizard-trait-choices.js";
import {verifiedWizardSourceItems} from "../mechanics/character-wizard-source-catalog.js";
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const steps=[
 ["Начало","Имя и размер"],["Черты","Особенности жука"],["Путь","Как вы развиваетесь"],
 ["Снаряжение","Оружие, защита"],["Амулеты","Метки и ограничения"],
 ["История","Внешность и прошлое"],["Проверка","Перед созданием"]
];
const explain={
 trait:"До семи основных черт; подчёрты не занимают этот лимит, но требуют родителя. Варианты Голода, конкретный выбор и социальные бонусы указываются в карточке. Черты без подтверждённого правила источника пока недоступны.",
 path:"Жук начинает с первого Ранга одного Пути. Воинский путь увеличивает максимум Выносливости, мистический — Души. Каждый Ранг добавляет Метку для амулетов.",
 primary:"Средний стартовый комплект: одно оружие либо фокусировка. Оружие уже можно использовать в бою; фокусировку надо настроить во время отдыха на известную технику.",
 secondary:"Выберите щит либо броню. Броня снижает получаемый урон, щит позволяет парировать. Износ и ограничения учитываются по реальным данным предмета.",
 charm:"Средний старт: один Необычный либо два Обычных амулета. Они занимают Метки. Многие особые эффекты требуют отдельного решения Мастера — надетый амулет не означает выполненную автоматизацию."
};
function catalogItems(items,types,query=""){
 const term=query.trim().toLocaleLowerCase("ru-RU");
 return items.filter(i=>types.includes(i.type)&&(!term||
  String(i.name).toLocaleLowerCase("ru-RU").includes(term)||
  String(i.system?.description??"").toLocaleLowerCase("ru-RU").includes(term)));
}
function traitInputs(item,draft,all){
 const spec=item.system?.traitSpec??{},current=draft.traitSelections?.[item.id]??{};
 const attr='data-trait-id="'+esc(item.id)+'"';
 let html='';
 if(spec.choiceLabel){
  const opts=spec.choiceOptions??[];
  if(opts.length)html+='<label>'+esc(spec.choiceLabel)+'<select class="hk-wz-trait-option" data-option="choice" '+attr+'><option value="">— Выбрать —</option>'+
   opts.map(v=>'<option value="'+esc(v)+'"'+(current.choice===v?' selected':'')+'>'+esc(v)+'</option>').join('')+'</select></label>';
  else html+='<label>'+esc(spec.choiceLabel)+'<input class="hk-wz-trait-option" data-option="choice" '+attr+
    ' maxlength="120" value="'+esc(current.choice??"")+'" placeholder="Выбор по описанию черты"/></label>'+
    '<small>Допустимость свободного выбора уточняет Мастер.</small>';
 }
 if(spec.costMode==="variant")html+='<label>Вариант и Голод<select class="hk-wz-trait-option" data-option="variant" '+attr+
  '><option value="">— Выбрать —</option>'+(spec.variants??[]).map(v=>'<option value="'+esc(v.name)+'"'+
  (current.variant===v.name?' selected':'')+'>'+esc(v.name)+' · '+v.hunger+' Голода</option>').join('')+'</select></label>';
 if(spec.socialChoice){
  const options=[['fright','Жуть +0,5'],['appeal','Привлекательность +0,5'],
   ...(spec.socialChoice==='bothAllowed'?[['both','Оба +0,5']]:[])];
  html+='<label>Социальный бонус<select class="hk-wz-trait-option" data-option="social" '+attr+
   '><option value="">— Выбрать —</option>'+options.map(([value,label])=>
   '<option value="'+value+'"'+(current.social===value?' selected':'')+'>'+label+'</option>').join('')+'</select></label>';
 }
 if(spec.requiresParent){
  const parents=(draft.traits??[]).map(id=>all.find(x=>x.id===id)).filter(x=>
   x&&x.id!==item.id&&(spec.parentIds??[]).includes(x.system?.traitSpec?.sourceId));
  html+='<label>Родительская черта<select class="hk-wz-trait-option" data-option="parentId" '+attr+
   '><option value="">'+(parents.length===1?'Автоматически: '+esc(parents[0].name):'— Выберите родителя —')+'</option>'+
   parents.map(p=>'<option value="'+esc(p.id)+'"'+(current.parentId===p.id?' selected':'')+'>'+esc(p.name)+'</option>').join('')+'</select></label>'+
   (!parents.length?'<small>Сначала добавьте подходящую основную черту.</small>':'');
 }
 if(spec.requiredSize||Number.isFinite(spec.minShell))html+='<small>Требование: '+
  (spec.requiredSize?'размер '+esc(spec.requiredSize)+' ':'')+
  (Number.isFinite(spec.minShell)?'Панцирь не ниже '+spec.minShell:'')+'</small>';
 return html?'<div class="hk-wz-trait-options">'+html+'</div>':'';
}
function itemList(items,draft,group,types,query=""){
 const chosen=group==="trait"?draft.traits:group==="charm"?draft.charms:
  [draft[group]].filter(Boolean);
 const matches=catalogItems(items,types,query);
 const pinned=items.filter(i=>types.includes(i.type)&&chosen.includes(i.id));
 const shown=[...pinned,...matches.filter(i=>!chosen.includes(i.id))];
 return '<div class="hk-wz-catalog">'+shown.slice(0,45).map(item=>{
  const marked=chosen.includes(item.id);
  const s=item.system??{};
  const pathInfo=group==="path"?wizardPathSummary(item):null;
  const detail=group==="trait"?(s.traitSpec?.requiresParent?"Подчерта · ":"Основная черта · ")+
   (s.traitSpec?.costMode==="variant"?"Голод зависит от варианта":"Голод "+(s.hunger??"по размеру")):
   group==="charm"?(s.rarity??"Редкость неизвестна")+" · "+(s.marks??"?")+" Метки":
   group==="path"?(pathInfo?.categoryLabel??"Категория не проверена")+" · Ранг 1 · +1 Метка, +1 "+(pathInfo?.poolLabel??""):
    group==="primary"?"Атака/фокусировка":"Броня/щит";
  const img=String(item.img??"");
  const image=img.startsWith("systems/hk-rpg/")?
   '<img class="hk-wz-img" src="'+esc(img)+'" alt=""/>':"";
  return '<article class="hk-wz-item'+(marked?' hk-wz-selected':'')+'">'+image+
   '<div class="hk-wz-item-body"><b>'+esc(item.name)+'</b><small>'+esc(detail)+'</small>'+
   '<details><summary>Для чего и как работает</summary><p>'+esc(s.description)+'</p>'+
   (s.sourceLocator?'<small>Источник: '+esc(s.sourceLocator)+'</small>':"")+'</details>'+
   (group==="trait"&&marked?traitInputs(item,draft,items):"")+'</div>'+
   '<button type="button" class="hk-wz-pick" data-group="'+esc(group)+'" data-id="'+esc(item.id)+'">'+
   (marked?"Убрать":"Выбрать")+'</button></article>';
 }).join("")+(shown.length>45?'<p>Показаны первые 45 из '+shown.length+'. Используйте поиск.</p>':"")+
 (!matches.length?'<p>Подходящие записи не найдены. Проверьте импорт библиотеки у Мастера.</p>':"")+'</div>';
}
function traitStepWarnings(preview,draft,items){
 const chosen=(draft.traits??[]).map(id=>items.find(i=>i.id===id)?.name).filter(Boolean);
 const issues=preview.errors.filter(issue=>
   chosen.some(name=>issue.startsWith(name+":"))||
   /^(Голод |Не более семи основных|Черта |Одна и та же карточка)/.test(issue));
 return issues.length?'<div class="hk-wz-step-errors"><b>Проверьте черты:</b><ul>'+
  issues.map(issue=>'<li>'+esc(issue)+'</li>').join('')+'</ul></div>':'';
}
function stepBody(draft,templates,items,step,search,blockedTraits=[]){
 const preview=wizardDraftPreview(draft,templates,items);
 if(step===0){
  return '<p>Создадим нового жука по книге. Выбор сохраняется только после последнего шага. Уже существующие персонажи не изменятся.</p>'+
   '<label>Как зовут жука?<input class="hk-wz-field" data-field="name" type="text" value="'+esc(draft.name)+'" placeholder="Имя персонажа"/></label>'+
   '<h3>Размер и начальные характеристики</h3><div class="hk-wz-sizes">'+Object.values(templates).map(t=>
   '<label class="hk-wz-size"><input class="hk-wz-field" type="radio" data-field="size" name="hkWzSize" value="'+esc(t.key)+'"'+
   (draft.size===t.key?" checked":"")+'/>'+'<b>'+esc(t.label)+'</b><small>Мощь '+t.stats.pow+
   ' · Грация '+t.stats.grace+' · Панцирь '+t.stats.shell+' · Прониц. '+t.stats.insight+
   '</small><small>Сердца '+t.pools.heart+' · Душа '+t.pools.soul+' · Выносливость '+t.pools.stam+
   ' · Скорость '+t.meta.speed+' · начальный Голод '+t.meta.hungerStart+
   '</small></label>').join("")+'</div>'+
   '<p class="hk-wz-note">Параметры шаблона уже даны правилами. Черты изменят их позже; не нужно самостоятельно рассчитывать половинки характеристики.</p>';
 }
 if(step===1){
  return '<p>'+esc(explain.trait)+'</p><p><b>Выбрано основных черт: '+preview.traitCount+
   '/7; подчерт: '+preview.subtraitCount+'. Голод: '+preview.hunger+' / '+preview.maxHunger+'.</b></p>'+
   '<label>Найти черту<input class="hk-wz-search" type="search" value="'+esc(search[step]??"")+'" placeholder="Название или описание"/></label><button type="button" class="hk-wz-refresh">Найти</button>'+
   itemList(items,draft,"trait",["trait"],search[step])+
   traitStepWarnings(preview,draft,items)+
   (blockedTraits.length?'<details class="hk-wz-blocked"><summary>Ещё '+blockedTraits.length+
    ' черт из книги — пока только с Мастером</summary><p>Они не потеряны: карточки уже есть, но условия нельзя подтвердить автоматически.</p><ul>'+
    blockedTraits.map(i=>'<li><b>'+esc(i.name)+'</b>: '+esc(wizardBlockedTraitReason(i))+
     (i.system?.sourceLocator?' <small>('+esc(i.system.sourceLocator)+')</small>':'')+'</li>').join('')+
    '</ul></details>':'')+
   '<p class="hk-wz-note">Черты с ненапечатанной ценой Голода или неявными родительскими правилами пока остаются для решения Мастера. После выбора варианта или родителя ограничения пересчитываются.</p>';
 }
 if(step===2){
  return '<p>'+esc(explain.path)+'</p>'+
   '<label>Найти Путь<input class="hk-wz-search" type="search" value="'+esc(search[step]??"")+'"/></label><button type="button" class="hk-wz-refresh">Найти</button>'+
   itemList(items,draft,"path",["path"],search[step])+
    (preview.pathSummary?'<p class="hk-wz-note"><b>Выбран: '+esc(preview.pathSummary.name)+'.</b> '+esc(preview.pathSummary.rule)+'</p>':"");
 }
 if(step===3){
  return '<p>'+esc(explain.primary)+'</p>'+
   '<h3>1. Оружие или фокусировка</h3><label>Поиск<input class="hk-wz-search" type="search" value="'+esc(search[step]??"")+'"/></label><button type="button" class="hk-wz-refresh">Найти</button>'+
   itemList(items,draft,"primary",["weapon","focus"],search[step])+
   '<h3>2. Броня или щит</h3><p>'+esc(explain.secondary)+'</p>'+
   itemList(items,draft,"secondary",["armor","shield"],search[step])+
   '<p class="hk-wz-note">Вес выбранного: '+preview.carriedWeight+' / Нагрузка '+preview.carry+'. Эквипировка назначается при создании. Фокусировка требует отдельной настройки.</p>';
 }
 if(step===4){
  return '<p>'+esc(explain.charm)+'</p><p><b>Занято Меток: '+preview.marksUsed+' / '+preview.marks+'.</b></p>'+
   '<label>Найти амулет<input class="hk-wz-search" type="search" value="'+esc(search[step]??"")+'"/></label><button type="button" class="hk-wz-refresh">Найти</button>'+
   itemList(items,draft,"charm",["charm"],search[step])+
   '<p class="hk-wz-note">Неизвестная в книге редкость не считается Обычной по умолчанию. Такие амулеты можно добавить после решения Мастера.</p>';
 }
 if(step===5){
  return '<p>Внешность и история не дают скрытых бонусов. Это ответы на вопросы «кто я?» и «почему я отправился в путь?».</p>'+
   '<label>Как выглядит жук?<textarea class="hk-wz-field" data-field="appearance" rows="4">'+esc(draft.appearance)+'</textarea></label>'+
   '<label>История персонажа<textarea class="hk-wz-field" data-field="history" rows="4">'+esc(draft.history)+'</textarea></label>'+
   '<p class="hk-wz-note">Искусства, Тайны, умения, социальные варианты черт и рецепты требуют следующих этапов конструктора. После создания доступно дальнейшее редактирование персонажа с Мастером.</p>';
 }
 return '<h3>'+esc(draft.name||"Безымянный жук")+'</h3>'+
  '<p>Размер: '+esc(templates[draft.size]?.label??"не выбран")+
  ' · Черты: '+preview.traitCount+' / 7, подчёрты '+preview.subtraitCount+' · Голод: '+preview.hunger+'/'+preview.maxHunger+
  ' · Метки: '+preview.marksUsed+'/'+preview.marks+
  ' · Нагрузка: '+preview.carriedWeight+'/'+preview.carry+
  ' · Ранг Пути: '+preview.pathRank+' · Гео: '+preview.starterGeo+'</p>'+
  '<p>Выбранные карточки: '+esc([...(draft.traits??[]),draft.path,draft.primary,draft.secondary,...(draft.charms??[])]
   .filter(Boolean).map(id=>items.find(i=>i.id===id)?.name??"неизвестная").join(" · "))+'</p>'+
  (preview.errors.length?
    '<div class="hk-wz-errors"><h4>Нужно исправить перед созданием</h4><ul>'+
    preview.errors.map(s=>'<li>'+esc(s)+'</li>').join("")+'</ul></div>':
    '<p class="hk-wz-ok">Основные стартовые ограничения выполнены. Можно создать нового жука.</p>')+
  '<details><summary>Важные ограничения первой версии</summary><ul>'+
   preview.notes.map(s=>'<li>'+esc(s)+'</li>').join("")+'</ul>'+
   '<li>Эффекты со статусом «решает Мастер» не будут выдаваться за автоматически работающие.</li></details>';
}
export async function openCharacterWizard(HK){
 const templates=HK?.sizeTemplates??{};
 // Do not require world migration to access built-in, documented rules.
 // Exact source registry + bundled seeds are the authority; a world Item is
 // preferred only if its provenance is complete and unambiguous.
 let documentedItems;
 try{
  const paths=["content-registry.json","items-core.json","rules-core.json"];
  const responses=await Promise.all(paths.map(file=>
   fetch("systems/hk-rpg/data/"+file,{cache:"no-cache"})));
  if(responses.some(response=>!response.ok))throw Error("source file unavailable");
  const [registry,items,rules]=await Promise.all(responses.map(response=>response.json()));
  documentedItems=verifiedWizardSourceItems({registry,books:[
   {seed:"items-core",data:items},{seed:"rules-core",data:rules}
  ],worldItems:Array.from(game.items??[])});
 }catch(error){
  console.error("HKRPG | wizard source verification failed",error);
  ui.notifications.error("HKRPG: нельзя проверить исходники каталога. Создание жука недоступно.");
  return null;
 }
 const catalog=starterWizardCatalog(documentedItems);
 const blockedTraits=documentedItems.filter(item=>item.type==="trait"&&
   !catalog.some(allowed=>allowed.id===item.id)&&wizardBlockedTraitReason(item));
 const draft={name:"",size:"medium",traits:[],traitSelections:{},path:null,primary:null,secondary:null,charms:[],appearance:"",history:""};
 const search={},title="Создание жука — пошаговый мастер";
 let step=0,creating=false;
 const render=()=>{
  const preview=wizardDraftPreview(draft,templates,catalog);
  return '<div class="hk-wz-top"><b>Шаг '+(step+1)+' из '+steps.length+': '+esc(steps[step][0])+
   '</b><span>'+esc(steps[step][1])+'</span></div>'+
   '<div class="hk-wz-content">'+stepBody(draft,templates,catalog,step,search,blockedTraits)+'</div>'+
   '<div class="hk-wz-nav"><button type="button" class="hk-wz-back"'+(!step?' disabled':'')+'>Назад</button>'+
   '<button type="button" class="'+(step===steps.length-1?"hk-wz-create":"hk-wz-next")+'"'+
   ((step===steps.length-1&&!preview.valid)||creating?' disabled':'')+'>'+
   (step===steps.length-1?"Создать жука":"Далее")+'</button></div>';
 };
 const dialog=new Dialog({title,content:'<div class="hk-wizard-root">'+render()+'</div>',
  buttons:{cancel:{label:"Закрыть без сохранения"}},default:"cancel",
  render:html=>{
   const root=html.find(".hk-wizard-root");
   const redraw=()=>root.html(render());
   html.on("input change",".hk-wz-field",event=>{
    const field=event.currentTarget.dataset.field;
    draft[field]=event.currentTarget.value;
   });
   html.on("input",".hk-wz-search",event=>{
    search[step]=event.currentTarget.value;
    // Explicit refresh avoids replacing a selected option on blur.
   });
   html.on("keydown",".hk-wz-search",event=>{if(event.key==="Enter"){event.preventDefault();redraw();}});
   html.on("click",".hk-wz-refresh",redraw);
   html.on("input change",".hk-wz-trait-option",event=>{
    const id=event.currentTarget.dataset.traitId,field=event.currentTarget.dataset.option;
    if(!draft.traits.includes(id)||!["choice","variant","social","parentId"].includes(field))return;
    draft.traitSelections[id]={...(draft.traitSelections[id]??{}),[field]:event.currentTarget.value};
   });
   html.on("click",".hk-wz-pick",event=>{
    const {group,id}=event.currentTarget.dataset;
    if(!catalog.some(item=>item.id===id))return;
    if(group==="trait"||group==="charm"){
     const field=group==="trait"?"traits":"charms";
     draft[field]=draft[field].includes(id)?draft[field].filter(x=>x!==id):[...draft[field],id];
     if(group==="trait"&&!draft.traits.includes(id))delete draft.traitSelections[id];
    }else if(["path","primary","secondary"].includes(group)){
     draft[group]=draft[group]===id?null:id;
    }
    redraw();
   });
   html.on("click",".hk-wz-back",()=>{step=Math.max(0,step-1);redraw();});
   html.on("click",".hk-wz-next",()=>{step=Math.min(steps.length-1,step+1);redraw();});
   html.on("click",".hk-wz-create",async()=>{
    if(creating)return;
    const preview=wizardDraftPreview(draft,templates,catalog);
    if(!preview.valid){redraw();return;}
    const accepted=await Dialog.confirm({title:"Подтвердить создание",
     content:"<p>Будет создан <b>новый</b> персонаж «"+esc(draft.name)+"» со стартовыми предметами. Уже существующие жуки не изменятся.</p>",defaultYes:false});
    if(!accepted)return;
    creating=true;redraw();
    try{
     const data=wizardActorData(draft,templates,catalog,{makeId:()=>foundry.utils.randomID(16)});
     data.ownership={default:0,[game.user.id]:3};
     const created=await Actor.create(data,{renderSheet:false});
     if(!created)throw Error("Foundry не создала Actor");
     ui.notifications.info("Создан жук: "+created.name+". Обязательные особые выборы уточните с Мастером.");
     dialog.close();
     created.sheet?.render(true);
    }catch(error){
     console.error("HKRPG | character wizard creation failed",error);
     ui.notifications.error("Не удалось создать жука. Проверьте права на создание Actor и журнал Мастера.");
    }finally{creating=false;}
    redraw();
   });
  }
 },{width:770,height:790,resizable:true});
 dialog.render(true);
 return dialog;
}
// Player-facing entry point; the system's own character sheet also has a button.
// Foundry 13's directory hook is optional; no world state changes on render.
Hooks.on("renderActorDirectory",(app,html)=>{
 const root=html?.find?html:$(html);
 if(root.find(".hk-open-character-wizard").length)return;
 const host=root.find(".directory-header").first();
 if(!host.length)return;
 host.append('<button type="button" class="hk-open-character-wizard">Создать жука пошагово</button>');
 host.find(".hk-open-character-wizard").on("click",()=>game.hk?.openCharacterWizard?.());
});
