# Фокус / Структура — сдача отдельного среза

Прямая авторизация: внедрить оба согласованных режима независимо и вместе. Scope — ПК-конспект в конструкторе Искры. Правый список уроков/модулей, меню/preview и новый hover-плюс не изменены.

## Поведение

- «Фокус» скрывает панели курса и оставляет конспект с настоящим статусом сохранения. Тот же EditorView остаётся смонтированным: Undo, ввод и исходный документ сохраняются. Выход восстанавливает внешнюю прокрутку; при открытии оглавления курсор остаётся в видимой области.
- «Структура» показывает H2/H3, включая одинаковые названия с разными ID. Переход раскрывает нужную ветку. Сворачивание работает из оглавления и прямо у заголовка, по одному или всем сразу; родитель скрывает вложенный текст и медиа.
- Режимы и folds — UI-состояние. Они не сериализуются и не меняют вид ученика. Выделение/переход внутрь скрытого раздела раскрывают его; UI-транзакции не занимают Undo. Закрытие оглавления не выключает фокус. Escape сначала закрывает меню, затем фокус.
- Никаких API/миграций/изменений codec, шаблонов или пользовательских данных. Поисковые/подсказочные элементы галереи остаются зависимостью f60; изменения владельца hover/preview накладываются отдельно.

## Проверено

Actual CenterLesson → TheoryEditor → RichEditor, ProseMirror plugin и реальные React node views; backend stub, внешние запросы блокированы. Оболочка fixture использует production-классы и writingFocusLayout; полный authenticated TeacherCourseEditorPage с сервером не тестировался.

- Chromium13 + WebKit13 PASS: все четыре комбинации/20 переключений, identity редактора/документа, no-write, fold-all/expand, вложенные разделы и media, jump, rename identity, selection reveal, ввод/точный Undo, empty, Escape, scroll/caret restore. 1440×900/1280×720/1024×700/720×450 × light/dark, начало/середина/конец скролла с разными фейдами, границы viewport. PNG и JSON рядом.
- edges11 PASS: reduced-motion, 133 сырых RAF-кадра переключений/folds (редактор не исчезает/не пересоздаётся, запись0), десять UA-границ iPhone390/320, iPad820/1180touch5, Android412 ×2темы. Последние проверяют отсутствие новых modes/plugin и запись0, **не** принимают старую полную мобильную раскладку/физические устройства.
- buttons PASS: inline Enter/Space, fold/unfold в оглавлении и синхронизация, close, запись0, длинное название в3строки с текстовым фейдом и полным title.
- existing editor core4 PASS: открытие старых paragraphs/questions/formulas/image/model без записи; вставка сохраняет весь источник и медиа, Undo возвращает точный источник; quickblocks/media actions; bold/italic/marker/link.
- PM logic PASS: H2/H3 внутри одного и разных блоков, ID-дубликаты, скрытые ranges/media, переименование, AllSelection раскрывает все пересекаемые folds, удаление/Undo заголовка сохраняет точный документ и соседние IDs;1000разделов.
- Scoped tsc (включая граф Page), syntax, git diff --check, npm run check:ui PASS. i18n delta: newMissing0 при333старых пропусках baseline.
- Исправлена обнаруженная гонка React/Tiptap при первом mount: modes-editor создаётся после commit, snapshot publish отложен, decorations кешируются. Финальные26 browser-сценариев без React console errors/pageerrors.

## Границы и интеграция

Это fixture acceptance, не full server/device/release acceptance. Не проверены реальное сохранение на сервер, смена урока при позднем ответе, физические клавиатуры/экранные дикторы/устройства и совместная интеграция с новым hover500/previewcanvas. Главный сборщик должен сохранить ab252618 и5735e7cf, провести общий gate и release.

База:7baf904c2 + runtime-зависимости оригинальных91147a45/f60eed65 (локально7f240feb/132b243e без устаревших version.json). Передавать только последний modes-коммит; не повторять dependency cherry-picks. Новые7 runtime-файлов перечислены с контрольными суммами в runtime-sha256.json. Локальный production build, main и deploy не запускались.

Воспроизведение: Vite с qa/lesson-writing-modes/vite.config.ts; QA_ENGINE=chromium или webkit node qa/lesson-writing-modes/check.cjs; node qa/lesson-writing-modes/{edges,buttons}.cjs; PM-check через esbuild qa/lesson-writing-modes/structure.mjs --bundle --platform=node --format=esm. Legacy-core — qa/journal-blocks-approved/check.cjs с заменой порта18771→18803 и QA_MATCH='opening existing|insert a block|empty state quick|formatting bold'.
