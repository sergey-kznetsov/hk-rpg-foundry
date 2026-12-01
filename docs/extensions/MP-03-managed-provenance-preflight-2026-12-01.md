# MP-03 / MP-04 — Проверка неподтверждённого происхождения предметов (01.12.2026)

**RELEASED 0.4.75 / GitHub Actions SUCCESS / 546 из 546 Node-тестов / FOUNDRY_VTT_13_E2E_BLOCKED.**

Основание: действующий MP-1.0, протоколы MP-03/04 восстановления исходниковых Item и read-only preflight версий 0.4.70–0.4.74. **Это исправление проверки безопасности синхронизации, не новое игровое правило.** Нормативный MASTER_PLAN.md, графика C1–C4/G4-A и источниковые Item не меняются.

## Пробел, обнаруженный при проверке

Ранее `inspectWorldReadiness()` проверял происхождение Item преимущественно при известных `flags["hk-rpg"].sourceKey`. Его дочерние планировщики восстановления описаний и иконок ищут источниковые Item по `sourceKey`. При наличии `contentId`, `importedAt` или `sourceSynced`, но **без распознаваемого sourceKey**, оба планировщика могли молча пропустить Item. Подробный отчёт не выделял эту проблему происхождения. Автоматической привязки по имени не было и не появилось.

## Исправление

`module/content/world-readiness.js` теперь проверяет происхождение **всех библиотечных и вложенных в Actor Item** без предложений записей.

| Причина | Когда выявляется |
|---|---|
| `unknown-managed-source-key` | Заявлен sourceKey, отсутствующий в проверенном реестре источниковых Item |
| `missing-managed-source-key` | Заявлен contentId без sourceKey |
| `unanchored-managed-provenance` | Есть importedAt или sourceSynced, но нет обоих опорных идентификаторов |

Для каждой подобной карточки формируется **одна** запись `migration.blockers` со стадией `provenance` и увеличивается числовое `world.unmatchedManagedItems`. Мастер разбирает вопрос самостоятельно. Ни один Item не переназначается по имени, contentId или похожим флагам.

**Совместимость:** известный подлинный `sourceKey` и `importedAt` без contentId по-прежнему могут рассматриваться старым планом миграции и не считаются вновь обнаруженным слепым пятном. При подсчёте `provenManagedItems` теперь обязателен реальный `_id`: нельзя назвать запись готовой к безопасной обработке без её идентификатора.

Неуправляемые собственные предметы с пустыми флагами, без маркеров импорта и с пользовательскими заметками в блокеры не добавляются. Неизвестные Item не усыновляются по совпадению имени.

## Обезличенная сводка

`game.hk.previewWorldReadinessSummary()` сохраняет `format:"HKRPG_READINESS_SUMMARY_V1"`, `dryRun:true`, `writeOperations:0`, `foundryE2EVerified:false`. Новая версия **аддитивно** включает только целочисленное `world.unmatchedManagedItems` и три фиксированных ключа причин в `migration.blockerReasons`. Пользовательские sourceKey, contentId, имена, ID, описания, изображения, пути и текст конфликтов не передаются; незнакомые причины сворачиваются в `other`. Подробный отчёт предназначен для локального просмотра активным Мастером.

## Тесты и проверка

Добавлено **8** регрессионных тестов в `tests/world-readiness-provenance.test.mjs`: неизвестный sourceKey с правдоподобным contentId, вложенный Item без ключа, осиротевшие importedAt/sourceSynced, допустимый старый импорт без contentId, непомеченные пользовательские Item, отсутствие _id, обезличенная сводка и некорректные/пустые ключи. Не выполняются записи в World/Actor/Item/settings.

459 исходниковых Item, 281 утверждённая активная иконка и 15 источниковых вопросов остаются без изменений. Контролируемый [GitHub Actions #46601911840](https://github.com/sergey-kznetsov/hk-rpg-foundry/actions/runs/46601911840) завершился **SUCCESS**: **546/546** Node-тестов, **0 ошибок / 15 предупреждений** исходникового аудита, 459 Item (41 DATA_READY / 418 PARTIAL), все прежние 281 утверждённая активная иконка сохранены. Сборка `dist/hk-rpg-0.4.75.zip` проверена: **351 файл / 13 662 545 байт**; публикация в `main` — [коммит 551c3a4](https://github.com/sergey-kznetsov/hk-rpg-foundry/commit/551c3a4df5c35ac1c429f74ccb6747db1f42348f). Ни один PARTIAL не становится DONE без реальной Foundry 13 E2E.

## Следующий шаг Foundry VTT 13

На резервной копии мира активный Мастер запускает `await game.hk.previewWorldReadinessSummary()`. Если `world.unmatchedManagedItems` больше нуля, Мастер локально просматривает `await game.hk.previewWorldReadiness()` и вручную устанавливает происхождение спорных Item. Никаких `syncApprovedDescriptions({apply:true})`, `syncApprovedIcons({apply:true})` или `syncWorldContent({apply:true})` до отдельного dry-run, проверки конфликтов и резервной копии.

Реальная Foundry VTT 13 E2E остаётся **BLOCKED**.
