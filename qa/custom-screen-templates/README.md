# Свои шаблоны экранов

Из корня рабочей копии:

- `node qa/custom-screen-templates/check-model.mjs` — постоянные ID, разметка, удаление, таблица, независимость копий и темы.
- `node node_modules/.bin/vite --config qa/custom-screen-templates/vite.config.ts` — только fixture-стенд, не production env.
- `node qa/custom-screen-templates/check-browser.cjs` — реальный Supabase client, локальная фиктивная сессия и перехваченный HTTP; Chrome path можно задать через CHROME_PATH.
- `PGLITE_MODULE=<module URL> node qa/custom-screen-templates/check-sql.mjs` — миграция и RLS в изолированном PostgreSQL/PGlite. Зависимость для этого прогона отдельно установлена в `/tmp/iskra-screen-template-qa`; не нужна приложению.

Границы: это не authenticated production E2E. 29.11.2026 миграция применена в проекте Искры `igsdwvwiqnozgwczzycx` под фактической версией `20261129091620`; локальный файл назван ровно по ней. Подтверждены RLS/ACL, автоматическая restrictive MFA-политика, регистрация в `iskra_history.protected_tables` и оба ALWAYS-триггера. Адресные schema/data/history metadata сохранены и сверены на независимом VPS (manifest `8b3140e568a612f98ee4b76c48ddf609f3f24334cd36c59809bac505f73a6abf`). Это адресный снимок новой таблицы, а не исправление двух таймаутов общего бэкапа. В существующих заданиях данные не меняются.

Формат image.kind=recon сохранён. `image.simple` — необязательные данные визуального редактора, recon — готовое представление для прежних клиентов. Геометрия и проверка нажатия совпадают; тематическая окраска меняет только SVG paint-атрибуты.

Шаблоны — приватные неизменяемые снимки без UPDATE/DELETE. Повтор сохранения после потерянного ответа использует прежний UUID. В задание копируется только экран, правильное место выбирается заново. Библиотека показывает последние 100 снимков.

Видеозапись в этом Mac-прогоне использует системный ffmpeg: временная ссылка `/tmp/iskra-template-browser/ffmpeg-1013/ffmpeg-mac` → `/opt/homebrew/bin/ffmpeg`, запуск с `PLAYWRIGHT_BROWSERS_PATH=/tmp/iskra-template-browser`. Глобальный кэш Playwright не менялся. На машине с установленным ffmpeg Playwright эта настройка не нужна.

`node qa/custom-screen-templates/check-auth-scope.cjs` проверяет A/B при открытой библиотеке: поздний read/save не переносится в другой аккаунт. Нужен тот же fixture-стенд.
