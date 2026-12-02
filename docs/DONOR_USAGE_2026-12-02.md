# Реестр исследований и заимствований

| Источник и закрепление | Проверенный материал | Применение в Фарлуме |
|---|---|---|
| brj496/UHkRPG `1fcb499`, MIT | Модель эффекта в `module/helpers/effects.mjs` | Просмотрено разделение описания эффекта и его обработки. Запись Кровотечения использует существующие Item и план применения урона Фарлума. Код донора не включён. |
| Bobafett89/UnofficialHKrpg `b2d8c17`, MIT | `documents/hkrpgActors.mjs` | Сверена привязка учёта запасов и состояний к документу жука. Использованы существующие поля Фарлума. |
| Rose1Starlight/Hollow-Knight-RPG `9b96d60`, LINK_ONLY | `module/documents/actor.mjs` и копия LevelDB `packs/arcana` | Прочитан порядок связи урона с запасами и критическими состояниями. В отдельной копии LevelDB прочитано 62 записи JSON, среди них 54 записи с типом `arcana`. Данные и код не перенесены. |
| DaniilDeyron/hollow-knight-rpg `73f160f`, LINK_ONLY | `scripts/rules/status-items.js`, `scripts/rolls/pool.js` | Сверены представление состояний и отделение броска от данных. Формулы сохранены по RUS v1.8. |
| WishToon/Hollow-Knight-RPG `2416ce4`, LINK_ONLY | `npcs.zip`, `data.zip` | В первом архиве 142 элемента, включая папки и изображения. Второй архив не проходит проверку целостности и не распаковывался. Никакие файлы этих архивов не включены в кандидат. |
| D&D 5e 5.3.3, `uhk_rpg a2e1a9e` | `source/module/documents/activity/mixin.mjs` | Продолжен существующий контракт Фарлума с отдельным подтверждением расхода и последствия. Формулы и документы D&D отсутствуют в реализации. |

Нормативный источник для отложенного урона — The Unofficial Hollow Knight RPG RUS v1.8, с. 120. Исправление проверяемой записи запасов получено наблюдением в Foundry 13.347. Foundry разворачивает переданный плоский объект обновления, поэтому в вызов передаётся копия, а сверка ведётся по исходному плану.

[Закреплённая донорская библиотека](https://github.com/sergey-kznetsov/uhk_rpg/tree/6215521cb9c745f66d500439dedc90876890b6f8/references/hkrpg)

## Общая Скорость — 02.12.2026

- LazySelkie `7e67b68` MIT, `references/hkrpg/lazyselkie/module/token.js`: кастомный HUD/ресурсные полосы, нет готового учёта бюджета хода. KEEP собственного интерфейса.
- brj496 `1fcb499` MIT, `references/hkrpg/brj496/module/data/actor/templates/base-actor.mjs`: базовое поле speed, нет остатка хода. KEEP effectiveMeta и существующих ресурсов Фарлума. Код доноров не копировался; общая транзакция KEEP из action-engine, resource-plans, ground-dash. RUS v1.8 с. 8, 116–118, Foundry 13 preMoveToken / TokenDocument.move: https://foundryvtt.com/api/v13/functions/hookEvents.preMoveToken.html.

## Обычный ОУ — 02.12.2026

brj496 `1fcb499` MIT, `references/hkrpg/brj496/module/helpers/effects.mjs` — повторно проверено разделение управления эффектами и их отображения; этот UI не содержит нужной транзакции начала хода. KEEP собственного `delayed-damage.js`, `bleeding-action.js`, `damage-transaction.js`, `resource-plans.js` и `action-engine.js`. Сторонний код и данные не перенесены. Нормативный источник RUS v1.8 с. 106–107, 120.

## Вехи и подготовка — 02.12.2026

brj496 `1fcb499` MIT: `references/hkrpg/brj496/module/data/actor/character.mjs`, `module/data/item/proficiency.mjs`, `path.mjs`, `technique.mjs` — проверены модели четырёх навыков, ранга 1–3, Мастерства и подготовки. KEEP своих флагов и движка, без копирования и смены формата существующих актёров. Книга RUS v1.8 с. 28, 45–48.

## Каталог Тайн и общих Искусств — 02.12.2026

brj496/UHkRPG `1fcb4998594c4b3eb4012afffba697609e7c2625`, MIT, `references/hkrpg/brj496/module/data/item/technique.mjs` и `module/documents/item.mjs` — сверено разделение типа, сложности, подготовки, условий и броска. KEEP собственного `mystic-secret-awards`, `character-wizard-source-catalog`, `technique-kind`, `milestone-ui`; данных/кода сторонних реализаций не переносили. Источник карточек — RUS v1.8 с. 47, 49–50, 57–58, 61–70. 64 новых PARTIAL; без автоматической подмены эффектов.

## Награды за вехи — 02.12.2026

D&D 5e 5.3.3 в `uhk_rpg@6215521cb9c745f66d500439dedc90876890b6f8`, MIT: `source/module/documents/advancement/item-grant.mjs`, `item-choice.mjs`, `source/module/applications/advancement/item-choice-flow.mjs`, `advancement-manager.mjs`. ADAPT принцип выбора, источникового ID, записи added и keepId; KEEP своего журнала вех и восстановления, без переноса чужих классов/уровней. brj496 MIT `1fcb499`: `templates/actor/partials/actor-weapon-arts.hbs`, `templates/actor/tabs/actor-techniques.hbs`, `module/sheets/actor-sheet.mjs`; Bobafett89 MIT `b2d8c17`: `templates/SkillsSheets/ArtSheet.hbs`, `documents/hkrpgActors.mjs`, `documents/hkrpgItems.mjs` — сверено Prepared; готового безопасного механизма выдачи нет. Книга с. 28, 46–48. [Подробности](MILESTONE_SOURCE_GRANTS_2026-12-02.md).

## Специализированные Искусства — 02.12.2026

brj496/UHkRPG MIT `1fcb4998594c4b3eb4012afffba697609e7c2625`: `module/data/item/technique.mjs`, `module/data/item/weapon.mjs`, `templates/item/item-technique-sheet.hbs`. ADAPT раздельные класс/активация/стоимость, KEEP `attack.weaponTypes`, `shieldUsable`, исходниковый каталог/выдачу и Ячейки. Bobafett89 MIT `b2d8c178f54e0ad4f77dc255408c0454144ec117` `documents/hkrpgItems.mjs`: Prepared. Rose LINK_ONLY не копировался. Донор закреплён `6215521cb9c745f66d500439dedc90876890b6f8`. Книга с. 48–56, с. 53 визуально. [Детали](WEAPON_ARTS_CATALOG_2026-12-02.md).

## Особые Малые Продвижения и Мастерства — 02.12.2026

brj496/UHkRPG MIT `1fcb4998594c4b3eb4012afffba697609e7c2625`: `module/data/item/proficiency.mjs`, `module/data/actor/character.mjs`, `module/data/item/trait.mjs`, `module/helpers/effects.mjs` — связи naturalWeaponId/parentTraitId, mastery как отдельное состояние, load. ADAPT принцип, KEEP существующие журналы и effect/derived слой. Готового маршрута выдачи/лимитов не найдено; свой код. Донор `6215521cb9c745f66d500439dedc90876890b6f8`. Книга с. 11, 13, 26, 45–47, 91–93. [Отчёт](SPECIAL_MINOR_MASTERIES_2026-12-02.md).

## Фокусировка Искусства и Отдых — 02.12.2026

brj496/UHkRPG MIT `1fcb4998594c4b3eb4012afffba697609e7c2625`: `module/data/item/technique.mjs`, `module/sheets/actor-sheet.mjs`, `module/documents/item.mjs` — prepared, activation/costType, Ячейки. ADAPT разделение подготовленности и активации; KEEP собственной общей soulFocus, прерывания в ресурсных/защитных планах, turn scope, слотов, Item validator. Донор закреплён `6215521cb9c745f66d500439dedc90876890b6f8`. Книга с.48,121–122. [Отчёт](ART_FOCUS_REST_2026-12-02.md).

## Действия Лагеря и обучение — 02.12.2026

brj496/UHkRPG MIT `1fcb4998594c4b3eb4012afffba697609e7c2625`: `module/data/actor/character.mjs`, `module/data/item/technique.mjs`, `module/sheets/actor-sheet.mjs`. KEEP собственного планировщика Отдыха, canonical loader, staged grants, общей блокировки и readback; отдельный источник и ID выдачи по ранее исследованной архитектуре D&D Advancement. Готового маршрута накопительного лагерного обучения в рассмотренных модулях нет. Донор закреплён `6215521cb9c745f66d500439dedc90876890b6f8`. Книга с.46–47,57–58,122–123. [Отчёт](CAMP_LEARNING_2026-12-02.md).

## Стартовые сочетания — 02.12.2026

brj496/UHkRPG `1fcb4998594c4b3eb4012afffba697609e7c2625`, MIT, закрепление `6215521cb9c745f66d500439dedc90876890b6f8`: прочитаны `references/hkrpg/brj496/module/data/actor/character.mjs` и `module/data/item/weapon.mjs`. KEEP моделей и расчёта эффектов Фарлума; код и данные донора не копировались. Правила из RUS v1.8 и дополнения о стартовой экипировке.

## Оплата Искусств и Передышка — 02.12.2026

brj496/UHkRPG `1fcb4998594c4b3eb4012afffba697609e7c2625`, MIT, закрепление `6215521cb9c745f66d500439dedc90876890b6f8`: повторно прочитаны `references/hkrpg/brj496/module/data/item/technique.mjs` и `module/documents/item.mjs`. Раздельные activation/costType/prepared и обычная отправка броска; готовой подтверждённой транзакции конкретного Искусства нет. KEEP существующего учёта Фокусировки, planResourceDebit, общей блокировки, обычной атаки и readback; сторонний код не копировался. Правила из RUS v1.8, с.48–56,117,121.

## Семейство Усилений — 02.12.2026

Закрепление библиотеки `6215521cb9c745f66d500439dedc90876890b6f8`. Rose LINK_ONLY `9b96d600ccb1010a94ea1b5c5019ad5d305c9792`: `module/documents/item.mjs`, `module/documents/actor.mjs`, `module/rolls/rolls.mjs` — атаки, заклинания, защита, производные показатели, Впитывание. Daniil LINK_ONLY `73f160fd7f40dd6e4d3b393ba60303b3e659fe24`: `scripts/data/effects-catalog.js`, `scripts/rules/charm-tracker.js` — каталог эффектов и требования ячеек амулетов. brj496 MIT `1fcb4998594c4b3eb4012afffba697609e7c2625`: `references/hkrpg/brj496/module/helpers/effects.mjs` — категории временных и пассивных эффектов. Bobafett MIT `b2d8c178f54e0ad4f77dc255408c0454144ec117`: `references/hkrpg/bobafett89/documents/hkrpgEffects.mjs` — модель эффектов. В прочитанных файлах не найден полный исполнитель жизненного цикла 19 Усилений. KEEP штатных атак, проверок, ресурсных планов, журнала Искусств и блокировки; ADAPT принцип временного состояния; новый общий исполнитель только для отсутствующей части. Чужой код не копировался; это не утверждение о полном аудите всех доноров. RUS v1.8, с.48–56,116–117. [Отчёт](ART_AUGMENT_FAMILY_2026-12-02.md).

## Семейство Реакций — 02.12.2026

Закрепление `6215521cb9c745f66d500439dedc90876890b6f8`. Повторно проверены конкретные реализации Rose LINK_ONLY `9b96d600ccb1010a94ea1b5c5019ad5d305c9792` `module/rolls/rolls.mjs` (attack/soak), Daniil LINK_ONLY `73f160fd7f40dd6e4d3b393ba60303b3e659fe24` `scripts/rolls/pool.js` (пул и проверяемые перебросы), brj496 MIT `1fcb4998594c4b3eb4012afffba697609e7c2625` `references/hkrpg/brj496/module/documents/item.mjs` (обычный бросок Item). Готового общего разрешителя Реакций в прочитанных функциях нет. KEEP ранее реализованного в Фарлуме механизма проверяемого ответа игрока, парирования, Впитывания, GM-подтверждения и атомарного списания. Новый слой — только профили/триггеры, модификаторы защиты и сохраняемое перенаправление. Чужой код не копировался; не полный аудит всех доноров. Универсальный переброс Daniil не переносился как правило HKRPG. Источник RUS v1.8, с.48–56, 96, 116–119. [Отчёт](ART_REACTION_FAMILY_2026-12-02.md).
