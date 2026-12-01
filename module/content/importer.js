/*
 * Copyright © 2026 Sergey Kuznetsov. All rights reserved.
 * Licensed under the repository LICENSE; attribution is required for authorized use.
 * Original source: https://github.com/sergey-kznetsov/hk-rpg-foundry
 */
// module/content/importer.js
import {migrationContext,migrationAuthorized,persistMigrationHistory,migrationBackupPresent,acquireWorldMutation} from "./world-migration-guards.js";
const NS="hk-rpg",IMPORT_BACKUP_KEY="importCreationBackups";
export function registerImportCreationBackups(){
  game.settings.register(NS,IMPORT_BACKUP_KEY,{
    name:"HKRPG — журнал первичного импорта",
    hint:"До пяти журналов создания; это не полный backup мира и не разрешение на автоматическое удаление.",
    scope:"world",config:false,type:Array,default:[]
  });
}

const CONTENT_BASE = "systems/hk-rpg/data";
const ITEM_SEED_FILES = ["items-core.json", "rules-core.json"];

const ITEM_ROOT = "HKRPG — Предметы и правила";
const CREATURE_ROOT = "HKRPG — Монстры и существа";
const NPC_ROOT = "HKRPG — НИПы";

const ITEM_TYPE_FOLDERS = {
  weapon: ["Снаряжение", "Оружие"],
  shield: ["Снаряжение", "Щиты"],
  armor: ["Снаряжение", "Броня"],
  focus: ["Снаряжение", "Фокусировки"],
  charm: ["Амулеты"],
  condition: ["Правила", "Состояния"],
  trait: ["Правила", "Черты"],
  path: ["Правила", "Пути"],
  art: ["Правила", "Искусства"],
  spell: ["Правила", "Тайны"],
  consumable: ["Расходники"],
  gear: ["Снаряжение", "Прочее"]
};

const CONSUMABLE_KIND_FOLDERS = {
  food: "Еда",
  potion: "Зелья",
  alcohol: "Алкоголь",
  flask: "Склянки",
  poison: "Яды",
  trap: "Ловушки",
  misc: "Прочее",
  "еда": "Еда",
  "зелье": "Зелья",
  "зелья": "Зелья",
  "алкоголь": "Алкоголь",
  "склянка": "Склянки",
  "склянки": "Склянки",
  "яд": "Яды",
  "яды": "Яды",
  "ловушка": "Ловушки",
  "ловушки": "Ловушки"
};

const GEAR_KIND_FOLDERS = {
  tool: "Инструменты",
  tools: "Инструменты",
  treasure: "Сокровища",
  find: "Находки",
  finding: "Находки",
  belt: "Предметы пояса",
  gear: "Прочее",
  misc: "Прочее",
  "инструмент": "Инструменты",
  "инструменты": "Инструменты",
  "сокровище": "Сокровища",
  "сокровища": "Сокровища",
  "находка": "Находки",
  "находки": "Находки",
  "пояс": "Предметы пояса"
};

const CREATURE_CATEGORY_RULES = [
  { folder: "Адаптация Hallownest", names: ["Ползуны", "Топтуны", "Мстекрылы", "Жужжалка", "Аспиды", "Молодняк аспидов", "Опарыши", "Древние бальдры", "Младший бальдр", "Мшистики", "Лишайники", "Мшистые громилы", "Живень"] },
  { folder: "Великое Древо", names: ["Обил", "Ворокрыл", "Носложуки", "Трамаходы", "Корахват", "Громожуки", "Статики", "Панцирекруги", "Друлитки", "Таптики", "Моховички", "Моховики шаманы", "Мшистые колоссы"] },
  { folder: "Зона Оукшейда", names: ["Мерзкие Плеваки", "Камнескоки", "Пружехвосты", "Бронежуки", "Роющие кристалопанцири", "Эстиды", "Сниффиды"] },
  { folder: "Пыль и пустоши", names: ["Владыки пустоши", "Клятвошипы", "Смертобросы", "Пылевые дьяволы", "Жутестрах", "Игла жутестраха", "Тератера", "Существо из старых времен", "Странник Пустоши", "Пусточерви", "Пустоторождённые"] },
  { folder: "Летающие и роевые", names: ["Флафферы", "Булавочники", "Булавочники — крупная вариация", "Стаджеры", "Сприверы", "Бисерокрыл", "Узлокрыл", "Стрекозы", "Стрекозы — крупная вариация", "Личинка стрекозы", "Комары", "Даорокрыл"] },
  { folder: "Болота, грибы и гниль", names: ["Шерстяная тля", "Флурф", "Флурф-родитель", "Холможук", "Зеленые садовые слизни", "Тактики", "Трюфели", "Грузилы", "Гнилурны", "Гнильщики", "Кляксы", "Хлюпки"] },
  { folder: "Грёзы и тени", names: ["Чурлы", "Валдунид", "Неразлучники", "Неразлучники — крупная вариация", "Вриг", "Мрачлуны", "Архилуны", "Тени", "Меридиены", "Гробоносцы", "Накопитель", "Накопитель — крупная вариация", "Забытые"] },
  { folder: "Особые и крупные угрозы", names: ["Кракен", "Светопийцы", "Кукиты", "Струйщик", "Конькоспины", "Мосус Колосус", "Глулбы", "Пугличи"] }
];

const NPC_CATEGORY_RULES = [
  { folder: "Хранители порядка", names: ["Пчела-часовой", "Пчела-целитель", "Оса-страж", "Оса-рыцарь", "Жесткокрылый Смотритель", "Бабочка-разведчик", "Богомол-шпион", "Богомол-убийца", "Муравей-солдат"] },
  { folder: "Дивные видения", names: ["Богомол-охотник", "Улитка-шаман", "Термит-хранитель", "Таракан-алхимик", "Ткач-охотник", "Мотылёк-лампоносец"] },
  { folder: "Неприятные типы", names: ["Цикада-саботёр", "Ткач-колдун", "Блоха-разбойник", "Скорпион-воитель", "Скорпион-поработитель", "Скорпион-заклинатель пыли", "Цикада-барабанщик", "Саранча-прорицатель"] },
  { folder: "Пыль и оболочки", names: ["Малая Оболочка", "Рогатая Оболочка", "Летающая Оболочка", "Земляная Оболочка", "Оболочка Голода", "Оболочка-гигант", "Оболочка-волхв", "Драколич", "Скорпион-пылевой лич"] },
  { folder: "Серебряные муравьи и паладины", names: ["Серебряный муравей-привратник", "Серебряный муравей-щитоносец", "Серебряный муравей-лихач", "Скорпион-рыцарь шипа", "Мокрица-гладиатор", "Воин клана Жуков", "Хранитель Искусств клана Жуков", "Галловый паладин-новобранец (оса)", "Галловый паладин-защитник"] },
  { folder: "Осквернители", names: ["Ученик Осквернителя (оса)", "Избранный Осквернитель (оса)", "Паладин-Осквернитель (оса)"] },
  { folder: "Болото и кровь", names: ["Пиявка вызыватель духов", "Пиявка знахарь", "Пиявка маг крови", "Пиявка ведьмак", "Москит-болотник (Женский)", "Москит-подлец (Женский)", "Москит-ловец (Мужской)", "Клещ-засадник", "Клещ берсерк", "Клещ рейнджер", "Болотный слизняк-здоровяк", "Болотный слизняк маг крови", "Старейша болотных слизняков (Патриарх/Матриарх)", "Москит жрец гниения (Мужской)"] },
  { folder: "Жуки-ассасины", names: ["Жук-ассасин охотник", "Жук-ассасин призыватель грёз", "Жук-ассасин призыватель кошмаров", "Жук-ассасин лидер клана"] },
  { folder: "Расео и духи", names: ["Эн’Расео Скорби", "Эн’Расео Страха", "Эн’Расео Гнева", "Эн’Расео Одержимости", "Со’Расео Радости", "Со’Расео Любви", "Со’Расео Амбиций", "Со’Расео Усталости", "Призрак старицы"] }
];

function namesToCategoryMap(rules) {
  const map = new Map();
  for (const rule of rules) for (const name of rule.names) map.set(name, rule.folder);
  return map;
}

const CREATURE_CATEGORY_BY_NAME = namesToCategoryMap(CREATURE_CATEGORY_RULES);
const NPC_CATEGORY_BY_NAME = namesToCategoryMap(NPC_CATEGORY_RULES);

async function loadJson(path) {
  const response = await fetch(`${CONTENT_BASE}/${path}`, { cache: "no-cache" });
  if (!response.ok) throw new Error(`Не удалось загрузить ${path}: ${response.status}`);
  return response.json();
}

function sourceKey(doc) {
  const src = doc.system?.source ?? doc.system?.meta?.source ?? doc.system?.kind ?? "content";
  return `${doc.type}:${src}:${doc.name}`;
}

function defaultItemSystem(type, source, extra = {}) {
  const base = { description: extra.description ?? "", source, notes: extra.notes ?? "", effects: extra.effects ?? [] };
  if (type === "weapon") return foundry.utils.mergeObject(base, { quality: 1, weight: 1, hands: 1, equipped: false, attack: { stat: "pow", skill: "soldier", range: 1, damageBase: 2, damageType: "physical", kind: "melee", weaponTypes: [] }, cost: { stamTax: 1, stamInvestMax: 3 }, flags: { ignoreDR: 0, ignoreArmorAbsorb: false, pairable: false, provokesAdjacent: false }, price: 0 }, { inplace: false });
  if (type === "shield") return foundry.utils.mergeObject(base, { quality: 1, weight: 1, hands: 1, equipped: false, defense: { parryBonus: 0, dr: 0, durability: { value: 0, max: 0 }, absorption: 0, absorbDice: 0 }, price: 0 }, { inplace: false });
  if (type === "armor") return foundry.utils.mergeObject(base, { kind: "light", weight: 1, equipped: false, defense: { dr: 0, durability: { value: 5, max: 5 }, absorbBonus: 1, absorbRerolls: 0, dashJumpPenalty: 0, reactionStamTax: 0, equipStamCost: 0, drTypes: [] }, price: 0 }, { inplace: false });
  if (type === "focus") return foundry.utils.mergeObject(base, { quality: 1, focusType: "", damageBase: 0, range: "", hands: 1, weight: 0, attuned: false, price: 0 }, { inplace: false });
  if (type === "condition") return foundry.utils.mergeObject(base, { stackable: true, stacks: { value: 0, max: 3 }, duration: { type: "rounds", value: 0 }, modifiers: { attackDiceDelta: 0, defenseDiceDelta: 0, speedDelta: 0 } }, { inplace: false });
  if (type === "trait") return foundry.utils.mergeObject(base, { hunger: 0, fright: 0, appeal: 0, isSubtrait: false }, { inplace: false });
  if (type === "path") return foundry.utils.mergeObject(base, { category: extra.category ?? "martial", rank: 1, prepared: false }, { inplace: false });
  if (type === "art") return foundry.utils.mergeObject(base, { path: extra.path ?? "", rank: 1, prepared: false, cost: { stam: 0, soul: 0 } }, { inplace: false });
  if (type === "spell") return foundry.utils.mergeObject(base, { mystery: extra.mystery ?? "", rank: 1, prepared: false, cost: { soul: 1 }, range: extra.range ?? "touch" }, { inplace: false });
  if (type === "charm") return foundry.utils.mergeObject(base, { rarity: extra.rarity ?? "common", marks: extra.marks ?? 1, equipped: false, fragile: false, cursed: false }, { inplace: false });
  if (type === "consumable") return foundry.utils.mergeObject(base, { kind: extra.kind ?? "misc", quantity: 1, satiety: 0, effect: extra.effect ?? "", rarity: extra.rarity ?? "common", strength: 0, reusable: false, weight: 0, price: 0 }, { inplace: false });
  if (type === "gear") return foundry.utils.mergeObject(base, { kind: extra.kind ?? "gear", quality: 0, weight: 1, quantity: 1, equipped: false, price: 0 }, { inplace: false });
  return base;
}

export function defaultActorSystem(source, kind) {
  return {
    stats: {
      pow: { value: 3, half: 0 }, grace: { value: 3, half: 0 }, shell: { value: 3, half: 0 }, insight: { value: 3, half: 0 }
    },
    pools: {
      heart: { value: 7, max: 7 }, soul: { value: 3, max: 3 }, stam: { value: 3, max: 3 },
      satiety: { value: 0, max: 20 }, supplies: { value: 0, max: 0 }, essence: { value: 0, max: 0 }
    },
    meta: { speed: 6, size: "medium", hunger: 4, fright: 1, appeal: 1, marks: { value: 3, max: 3 }, absorption: 0, notes: `Импортировано из ${source}. Статблок требуется сверить и доавтоматизировать.` },
    source,
    kind
  };
}

// An index-only string is NOT a playable document. Never give it guessed
// health, stats, attack, prices or an empty item sheet in a user's world.
function hasDocumentedSystem(entry) {
  return entry && typeof entry === "object" && !Array.isArray(entry) &&
    typeof entry.name === "string" && entry.name.trim() &&
    entry.system && typeof entry.system === "object" &&
    !Array.isArray(entry.system) && Object.keys(entry.system).length>0;
}
function indexOnlyCount(raw,field) {
  const values=field==="items"
    ?Object.values(raw?.items??{}).flat():Array.isArray(raw)?raw:raw?.actors??[];
  return values.filter(x=>!hasDocumentedSystem(x)).length;
}
function normalizeItems(raw) {
  if(Array.isArray(raw))return raw.filter(hasDocumentedSystem);
  const source=raw.source??"HKRPG content",result=[];
  for(const [type,entries] of Object.entries(raw.items??{}))for(const entry of entries){
    if(!hasDocumentedSystem(entry))continue;
    const itemType=entry.type??type;
    const base=defaultItemSystem(itemType,entry.source??source,entry);
    const system=foundry.utils.mergeObject(base,entry.system,{inplace:false});
    result.push({name:entry.name,type:itemType,...(entry.img?{img:entry.img}:{}),system});
  }
  return result;
}
function normalizeActors(raw,kind) {
  const source=raw.source??"HKRPG content";
  const entries=Array.isArray(raw)?raw:raw.actors??[];
  return entries.filter(hasDocumentedSystem).map(entry=>{
    const baseSystem=defaultActorSystem(entry.system.source??source,kind);
    return {...entry,type:entry.type??"bug",
      system:foundry.utils.mergeObject(baseSystem,entry.system,{inplace:false})};
  });
}

function normalizedKind(value) {
  return String(value ?? "").trim().toLowerCase();
}

function inferConsumableFolder(item) {
  const kind = normalizedKind(item.system?.kind);
  if (CONSUMABLE_KIND_FOLDERS[kind]) return CONSUMABLE_KIND_FOLDERS[kind];

  const name = item.name.toLowerCase();
  if (/(мясо|растен|гриб|па[её]к|нектар|мед|амброз)/i.test(name)) return "Еда";
  if (/(брага|вино|пиво|эль|виски|медовуха|бренди|сидр)/i.test(name)) return "Алкоголь";
  if (/(склян|снаряд|мина|шип|силки|паутина|бомбардир|муравлев|саранчи|заводной|тотем)/i.test(name)) return "Склянки и ловушки";
  return "Прочее";
}

function inferGearFolder(item) {
  const kind = normalizedKind(item.system?.kind);
  if (GEAR_KIND_FOLDERS[kind]) return GEAR_KIND_FOLDERS[kind];

  const name = item.name.toLowerCase();
  if (/(кирка|лом|плащ|удочка|книга|набор|молот|пила|прибор)/i.test(name)) return "Инструменты";
  if (/(бальзам|бинты|заплатка|воск|брус|руда|лепесток|осколок|ячейка)/i.test(name)) return "Находки";
  if (/(подсумок|седло|светокамень|лампочка|фонарь|ловец|сальник|янтарь|сердце|клешня|накидка|крылья)/i.test(name)) return "Предметы пояса";
  return "Прочее";
}

function itemFolderPath(item) {
  const path = [ITEM_ROOT, ...(ITEM_TYPE_FOLDERS[item.type] ?? ["Прочее"] )];
  if (item.type === "consumable") path.push(inferConsumableFolder(item));
  if (item.type === "gear") path.push(inferGearFolder(item));
  return path;
}

function inferActorCategory(actor) {
  const explicit = actor.system?.category ?? actor.system?.folderCategory ?? actor.system?.role;
  if (explicit) return String(explicit);

  const kind = actor.system?.kind;
  if (kind === "creature") return CREATURE_CATEGORY_BY_NAME.get(actor.name) ?? "Прочие существа";
  if (kind === "npc") return NPC_CATEGORY_BY_NAME.get(actor.name) ?? "Прочие НИПы";
  return "Без категории";
}

function actorFolderPath(root, actor) {
  const source = String(actor.system?.source ?? "").trim() || "Без источника";
  return [root, source, inferActorCategory(actor)];
}

function folderParentId(folder) {
  return folder.folder?.id ?? folder.parent?.id ?? folder._source?.folder ?? null;
}

function findFolder(documentName, name, parentId) {
  return game.folders.find(f =>
    f.type === documentName &&
    f.name === name &&
    (folderParentId(f) ?? null) === (parentId ?? null)
  );
}

async function ensureFolderPath(documentName, names, cache = new Map()) {
  const cleanNames = names.filter(Boolean);
  let parent = null;

  for (const name of cleanNames) {
    const parentId = parent?.id ?? null;
    const key = `${documentName}:${parentId ?? "root"}:${name}`;
    let folder = cache.get(key) ?? findFolder(documentName, name, parentId);

    if (!folder) {
      folder = await Folder.create({
        name,
        type: documentName,
        folder: parentId,
        sorting: "a"
      });
    }

    cache.set(key, folder);
    parent = folder;
  }

  return parent;
}

async function moveExistingDocuments(documentName, docs, folderForDoc, existingByKey, folderCache) {
  if (!folderForDoc) return 0;

  const updates = [];
  for (const doc of docs) {
    const existing = existingByKey.get(sourceKey(doc));
    if (!existing) continue;

    const path = folderForDoc(doc);
    if (!path?.length) continue;

    const folder = await ensureFolderPath(documentName, path, folderCache);
    if (existing.folder?.id === folder.id) continue;

    updates.push({ _id: existing.id, folder: folder.id });
  }

  if (!updates.length) return 0;

  const cls = documentName === "Actor" ? Actor : Item;
  await cls.updateDocuments(updates);
  return updates.length;
}

async function createMissingDocuments(documentName, docs, { folderName, folderForDoc, organizeExisting = false, apply = true } = {}) {
  const cls = documentName === "Actor" ? Actor : Item;
  const collection = documentName === "Actor" ? game.actors : game.items;
  const existingByKey = new Map();
  const ambiguous = new Set();
  for(const d of collection){
    const key=d.getFlag("hk-rpg","sourceKey");
    if(!key)continue;
    if(existingByKey.has(key))ambiguous.add(key);
    else existingByKey.set(key,d);
  }
  for(const key of ambiguous)existingByKey.delete(key);
  const registry = await loadJson("content-registry.json");
  const registryByKey = new Map(registry.records.map(r => [r.legacyKey,r]));
  const existingById = new Map();
  for(const d of collection){
    const id=d.getFlag("hk-rpg","contentId");
    if(id)existingById.set(id,(existingById.get(id)??0)+1);
  }
  const pending = [];
  const seen = new Set();
  let conflicts = 0;
  const folderCache = new Map();

  const makePath = doc => {
    if (folderForDoc) return folderForDoc(doc);
    if (folderName) return [folderName];
    return null;
  };

  for (const doc of docs) {
    const key = sourceKey(doc);
    if (seen.has(key)) { conflicts++; continue; }
    seen.add(key);
    const record=registryByKey.get(key);
    // Only items and actor seeds with a documented origin may become world
    // documents. Registry ID and type are not inferred from display names.
    const expectedType=documentName==="Item"?doc.type:doc.system?.kind;
    if(!record||record.name!==doc.name||record.type!==expectedType||
      !["PARTIAL","DATA_READY","VERIFIED","DONE"].includes(record.state)){
      conflicts++;
      continue;
    }
    if(existingByKey.has(key)){
      const existing=existingByKey.get(key);
      // A source key is a provenance claim, not permission to replace a
      // differently typed, renamed or reassigned world document.
      if(existing.type!==doc.type||existing.name!==doc.name||
        (record&&existing.getFlag("hk-rpg","contentId")&&
         existing.getFlag("hk-rpg","contentId")!==record.id)||
        (record&&(existingById.get(record.id)??0)>1))conflicts++;
      continue;
    }
    if (record && existingById.has(record.id)) { conflicts++; continue; }
    if (ambiguous.has(key) || collection.some(d => d.name === doc.name && d.type === doc.type && !d.getFlag("hk-rpg","sourceKey"))) {
      conflicts++;
      continue;
    }

    const copy = foundry.utils.mergeObject(foundry.utils.deepClone(doc), {
      flags: { "hk-rpg": { sourceKey: key, contentId:record.id, contentState:record.state, importedAt: new Date().toISOString() } }
    }, { inplace: false });

    pending.push({copy,path:makePath(doc)});
  }

  // Planning creates neither folders nor documents.
  const partialPlanned=pending.filter(e=>e.copy.flags?.[NS]?.contentState==="PARTIAL").length;
  const report={planned:pending.length,partialPlanned,created:0,
    skipped:docs.length-pending.length-conflicts,moved:0,conflicts};
  if(apply!==true||!pending.length)return report;
  if(organizeExisting)return {...report,stopped:true,reason:"folder-move-requires-separate-backup"};
  const release=acquireWorldMutation("initial-import-"+documentName);
  if(!release)return {...report,stopped:true,reason:"world-mutation-busy"};
  try{
  const context=migrationContext(game);
  if(!context)return {...report,stopped:true,reason:"active-gm-or-world-changed"};
  const previous=game.settings.get(NS,IMPORT_BACKUP_KEY);
  const backup={world:context.world,systemVersion:context.systemVersion,
    createdAt:new Date().toISOString(),documentName,
    creations:pending.map(e=>({sourceKey:e.copy.flags?.[NS]?.sourceKey??null,
      contentId:e.copy.flags?.[NS]?.contentId??null,
      type:e.copy.type,name:e.copy.name,folderPath:e.path??[]}))};
  await persistMigrationHistory(game.settings,NS,IMPORT_BACKUP_KEY,previous,backup);
  const canWrite=()=>migrationAuthorized(game,context)&&
    migrationBackupPresent(game.settings,NS,IMPORT_BACKUP_KEY,backup);
  // Another client may have created or moved managed records while we
  // awaited the settings write. Revalidate source identities *before*
  // creating any folder, and once more immediately before bulk creation.
  const sourceWorldChanged=()=>{
    const live=Array.from(collection);
    return pending.some(entry=>{
      const flags=entry.copy.flags?.[NS]??{};
      return live.some(d=>
        d.getFlag?.(NS,"sourceKey")===flags.sourceKey||
        d.getFlag?.(NS,"contentId")===flags.contentId||
        (d.type===entry.copy.type&&d.name===entry.copy.name&&!d.getFlag?.(NS,"sourceKey")));
    });
  };
  if(sourceWorldChanged())return {...report,stopped:true,reason:"world-changed-after-preview"};
  const creations=[];
  for(const entry of pending){
    if(!canWrite())return {...report,stopped:true,reason:"import-authority-or-backup-changed"};
    if(entry.path?.length){
      const folder=await ensureFolderPath(documentName,entry.path,folderCache);
      if(!canWrite())return {...report,stopped:true,reason:"import-authority-or-backup-changed"};
      entry.copy.folder=folder.id;
    }
    creations.push(entry.copy);
  }
  if(!canWrite())return {...report,stopped:true,reason:"import-authority-or-backup-changed"};
  if(sourceWorldChanged())return {...report,stopped:true,reason:"world-changed-after-preview"};
  try{
    const returned=await cls.createDocuments(creations,{keepId:false});
    const rows=Array.from(returned??[]),expected=new Map(creations.map(d=>[d.flags?.[NS]?.sourceKey,d]));
    const allConfirmed=rows.length===creations.length&&rows.every(d=>{
      const key=d?.getFlag?.(NS,"sourceKey"),seed=expected.get(key);
      const live=d?.id&&(collection.get?.(d.id)??Array.from(collection).find(x=>x.id===d.id));
      return Boolean(seed&&live&&live.getFlag(NS,"contentId")===seed.flags[NS].contentId&&
        live.type===seed.type&&live.name===seed.name);
    })&&new Set(rows.map(d=>d.getFlag(NS,"sourceKey"))).size===rows.length;
    return allConfirmed?{...report,created:rows.length}:
      {...report,stopped:true,reason:"import-create-not-confirmed"};
  }catch(error){
    console.error("HKRPG | import creation uncertain; inspect journal before retry",error);
    return {...report,stopped:true,reason:"import-create-uncertain",detail:String(error)};
  }
  }finally{release();}
}

async function loadAllItems() {
  const raws=await Promise.all(ITEM_SEED_FILES.map(loadJson));
  return {items:raws.flatMap(normalizeItems),
    indexOnly:raws.reduce((sum,raw)=>sum+indexOnlyCount(raw,"items"),0)};
}
function activeGM() {return Boolean(migrationContext(game));}
const emptyImport=()=>({created:0,skipped:0,moved:0,conflicts:0});

export const HKContentImporter = {
  async previewAll() {
    if(!activeGM())return ui.notifications.warn("Предпросмотр импорта доступен только активному Мастеру.");
    const items=await this.importItems({apply:false});
    const creatures=await this.importCreatures({apply:false});
    const npcs=await this.importNpcs({apply:false});
    const report={dryRun:true,items,creatures,npcs};
    console.log("HKRPG | import dry-run preview",report);
    return report;
  },
  async importItems({apply=true}={}) {
    if(typeof apply!=="boolean")return {dryRun:true,skipped:"invalid-apply",created:0};
    if (!activeGM()) return ui.notifications.warn("Импорт HKRPG доступен только активному Мастеру.");
    const {items,indexOnly}=await loadAllItems();
    const result=items.length
      ?await createMissingDocuments("Item",items,{folderForDoc:itemFolderPath,apply})
      :emptyImport();
    result.indexOnly=indexOnly;
    ui.notifications.info(apply
      ?`HKRPG: создано ${result.created} предметов/правил (${result.partialPlanned??0} PARTIAL). ${indexOnly} записей только в индексе; фиктивные карточки не создавались. Папки не переносились.`
      :`HKRPG: предпросмотр предметов — запланировано ${result.planned??0}, конфликтов ${result.conflicts}, индекс-only ${indexOnly}. Изменений нет.`);
    return result;
  },

  async importCreatures({apply=true}={}) {
    if(typeof apply!=="boolean")return {dryRun:true,skipped:"invalid-apply",created:0};
    if (!activeGM()) return ui.notifications.warn("Импорт HKRPG доступен только активному Мастеру.");
    const raw=await loadJson("actors-creatures.json");
    const actors=normalizeActors(raw,"creature");
    const result=actors.length
      ?await createMissingDocuments("Actor",actors,{folderForDoc:a=>actorFolderPath(CREATURE_ROOT,a),apply})
      :emptyImport();
    result.indexOnly=indexOnlyCount(raw,"actors");
    ui.notifications.info(`HKRPG: документных существ ${apply?"создано":"запланировано"} ${apply?result.created:result.planned??0}; ${result.indexOnly} — только названия без статблоков.`);
    return result;
  },

  async importNpcs({apply=true}={}) {
    if(typeof apply!=="boolean")return {dryRun:true,skipped:"invalid-apply",created:0};
    if (!activeGM()) return ui.notifications.warn("Импорт HKRPG доступен только активному Мастеру.");
    const raw=await loadJson("actors-npcs.json");
    const actors=normalizeActors(raw,"npc");
    const result=actors.length
      ?await createMissingDocuments("Actor",actors,{folderForDoc:a=>actorFolderPath(NPC_ROOT,a),apply})
      :emptyImport();
    // Detailed NPCs use the guarded source synchronizer.
    if(result.stopped)return result;
    const manual=game.hk?.syncManualActors;
    if(typeof manual!=="function")throw Error("HKRPG: документная синхронизация НИПов не загружена");
    const detailed=await manual({apply});
    if(detailed?.skipped)return detailed;
    result.planned=(result.planned??0)+
      (detailed.preview?.filter(p=>!p.blocked&&(
        p.create||p.fields?.length||p.embedded?.length)).length??0);
    result.created+=detailed.createdActors??0;
    result.updated=detailed.updatedActors??0;
    result.embeddedCreated=detailed.embeddedCreated??0;
    result.embeddedUpdated=detailed.embeddedUpdated??0;
    result.conflicts+=detailed.conflicts??0;
    result.indexOnly=Math.max(0,indexOnlyCount(raw,"actors")-(detailed.sourceActors??0));
    ui.notifications.info(`HKRPG: НИПы — ${apply?"создано":"запланировано"} ${apply?result.created:result.planned}, обновлено ${result.updated}; ${result.indexOnly} остаются индексом без статблоков.`);
    return result;
  },

  async organizeContent() {
    if (!activeGM()) return ui.notifications.warn("Организация HKRPG доступна только активному Мастеру.");
    const items = await this.importItems();
    if(items?.stopped)return {items,stopped:true};
    const creatures = await this.importCreatures();
    if(creatures?.stopped)return {items,creatures,stopped:true};
    const npcs = await this.importNpcs();
    if(npcs?.stopped)return {items,creatures,npcs,stopped:true};
    const summary = { items, creatures, npcs };
    ui.notifications.info("HKRPG: папки контента обновлены.");
    console.log("HKRPG | content organize", summary);
    return summary;
  },

  async importAll() {
    if (!activeGM()) return ui.notifications.warn("Импорт HKRPG доступен только активному Мастеру.");
    const items = await this.importItems();
    if(items?.stopped)return {items,stopped:true};
    const creatures = await this.importCreatures();
    if(creatures?.stopped)return {items,creatures,stopped:true};
    const npcs = await this.importNpcs();
    if(npcs?.stopped)return {items,creatures,npcs,stopped:true};
    const summary = { items, creatures, npcs };
    console.log("HKRPG | content import", summary);
    ChatMessage.create({
      content: `<h2>HKRPG: импорт контента</h2>
        <p><b>Документные предметы и правила:</b> создано ${items.created}, из них PARTIAL: ${items.partialPlanned??0}; индекс без полных данных: ${items.indexOnly}</p>
        <p><b>Монстры и существа:</b> создано ${creatures.created}; индекс без статблоков: ${creatures.indexOnly}</p>
        <p><b>Документные НИПы:</b> создано ${npcs.created}, обновлено ${npcs.updated}; индекс без статблоков: ${npcs.indexOnly}. НИПы пока PARTIAL.</p>`
    });
    return summary;
  }
};
