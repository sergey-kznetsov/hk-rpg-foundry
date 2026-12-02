# Unofficial Hollow Knight RPG — Foundry VTT System

**Новое решение владельца от 02.12.2026 — Foundry 14 и накопительный релиз.** Целевая совместимость теперь Foundry V13 и V14 (ориентир 14.371). Сохранять прежний интерфейс и документы, проверять обе генерации; не утверждать `verified:14` без фактической проверки. Оригинальный мир hn не мигрировать. Владелец отдельно разрешил один существующий контролируемый release workflow для запрошенного накопительного обновления; это не отменяет запрет рутинных Actions. См. `foundry14Release20261202` в PROJECT_DECISIONS.json и фактическую публикацию в WORK_STATE.json. Это уточнение имеет приоритет над прежними упоминаниями только Foundry 13 и запрета Actions именно для разрешённого релиза.

Фарлум — русскоязычная игровая система The Unofficial Hollow Knight RPG для Foundry VTT 13.

**Разработка и продолжение в любом чате/Work:** [START_HERE.md](docs/START_HERE.md) · [WORK_STATE.json](docs/WORK_STATE.json) · [сообщение для нового чата](docs/CHATGPT_HANDOFF.md). Текущая версия, состояние, доказательства и очередь работ хранятся в WORK_STATE.json; не в README. [Мастер-план](MASTER_PLAN.md) · [AGENTS.md](AGENTS.md) · [обязательное задание Work](docs/WORK_ACCELERATED_BUILD_2026-12-02.md) · [правила доноров](docs/DONOR_MECHANICS_STRATEGY_2026-12-02.md).

## Установка

Manifest URL: https://raw.githubusercontent.com/sergey-kznetsov/hk-rpg-foundry/main/system.json

Проверять фактическую версию и ссылку download в manifest. [Установка и игра](docs/INSTALL_AND_PLAY.md). Для кандидата использовать отдельную папку данных и отдельный мир. Не мигрировать оригинальный hn без разрешения и резервной копии. Проверенные сценарии и ограничения указаны в актуальном состоянии и связанных отчётах.

## Разработка

Единственный рабочий репозиторий: https://github.com/sergey-kznetsov/hk-rpg-foundry, main. Донор: https://github.com/sergey-kznetsov/uhk_rpg. Работать REUSE FIRST, крупными функциональными блоками; сначала функциональный кандидат, затем новый арт. Локальные проверки: `bash scripts/verify_local.sh`; отдельная реальная Foundry 13 при наличии среды. GitHub Actions не запускать для активной сборки. Не повышать версию для промежуточного отчёта. [Контентный реестр](data/content-registry.json) · [пробелы графики](docs/ASSET_GAPS.json) · [журнал](docs/IMPLEMENTATION_STATUS.md). Исторические версии сохранены в Git, не перечисляются как текущие задачи.

## Авторство и лицензия

Автор и разработчик: Sergey Kuznetsov.
Copyright © 2026 Sergey Kuznetsov. Все права защищены.

Материалы и исходный код этого репозитория распространяются на условиях proprietary-лицензии из файла [LICENSE](LICENSE). Копирование, изменение, распространение, включение в другие проекты и иное использование допускаются только с предварительного письменного разрешения правообладателя.

При любом разрешённом использовании обязательно сохранить указание автора и первоисточника:

`Based on software originally developed by Sergey Kuznetsov. Original source: https://github.com/sergey-kznetsov/hk-rpg-foundry`

Одного указания авторства недостаточно для получения разрешения на использование.
