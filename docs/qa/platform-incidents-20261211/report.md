# Отчёт платформы 11 декабря: адресные исправления

База: 24716a341718d7cfa72d94b1bb90f0a4f773e99b (1.0.4161). Источник: приложенный пользователем отчёт 11.12.2026 21:04:36, 500 записей / 29 групп. Это выборка событий, а не 500 отдельных JS-падений. Пользовательские данные не изменялись. Production использовался только для чтения агрегатов и технического определения триггера.

## Исправлено этим патчем

1. Сохранение расписания превращало ISO `2026-11-01` в `undefined-undefined-2026-11-01`. Теперь принимаются ISO и ДД.ММ.ГГГГ, проверяется календарная дата. Некорректная дата вызывает отказ до чтения/изменения расписания, без пропуска слота или удаления прежних записей. Save/ACK/CAS протокол не меняется.
2. Закреплённые ученики: повторный SIGNED_IN того же аккаунта больше не перечитывает список; SDK-вызов вынесен из синхронного Auth callback. Загруженные данные и очередь изменений ограждены поколением аккаунта. Поздний ответ A не попадёт в B, ожидающая запись B не начнётся под C. SELECT явно ограничен teacher_id, RLS сохранён. После таймаута повторное открытие повторяет чтение вместо вечного кэширования ошибки. Это устраняет подтверждённые ошибки клиентского управления запросами, но не доказывает, что все 12 исторических таймаутов имели только эту причину.

3. Диагностика ui_blank учитывает видимые содержательные portal-dialog/alertdialog вне React root. TeacherChatMiniAppPage после загрузки групп показывает TeacherTelegramGroupChat через Modal/MobileSheet createPortal в body; прежняя проверка смотрела только root и могла сообщать пустоту при открытом диалоге. Скрытый, нулевой или пустой диалог не подавляет настоящий ui_blank. Продуктовый UI не меняется.

## Уже применённое исправление

c11d1dda47e62bed9ebe0992387f10be0f49fc8c от 11.12 19:17 Bangkok:
- StudentTelegram: убрана несовместимая со старым WebKit lookbehind-регулярка.
- tg_deeds_dirty: UPDATE ограничен `where not stopped`. Read-only проверка production pg_get_functiondef подтвердила применение. Этот триггер установлен на courses/lessons/students/homework/lesson_progress и других таблицах. Никаких DDL/repair/отключения защиты в текущей работе не выполнялось.

После 12:17 UTC 11.12 read-only агрегаты не обнаружили новых db_error/react_crash/operation_failed/ui_loading_stalled/ui_blank/bootstrap_error и HTTP-ошибок API на момент проверки. Найдены отдельные api_slow students/app_seasons. Отсутствие повторов не является полным live E2E доказательством восстановления всех операций.

## Разбор остальных групп

| Группы из отчёта | Установлено / остаток |
|---|---|
| auth/token http_error (404 записи выборки) | Реальный статус 503, версия 4092, последний 09.12 01:24 Bangkok; 404 здесь количество, не HTTP-код. За 8–11 декабря в БД 1461 такое событие; отчёт ограничен 500 записями. Новых после 09.12 не найдено. Транспорт сохраняет сессию при временном отказе; не менялся и не маскировался. |
| auth/token timeout | Исторические 30s сетевые отказы; существующий deadline/refresh shield сохранён. Воспроизведение серверного отказа в production не проводилось. |
| course full/delta + UPDATE WHERE | Причина устранена c11; применение БД проверено. Живое сохранение пользовательского курса не делалось. |
| schedule RPC + invalid date | Точная причина воспроизведена и исправлена этим патчем. |
| operation_failed render_failed + react_crash tg-join | 8 совпадающих отказов рендера на 4158 до c11. Исправление синтаксиса опубликовано; физический старый Safari не проверен. |
| operation_failed save_failed / preferences / excel / students / courses HTTP400 | Отказы до scoped trigger fix. Триггер затрагивает students/courses, но точный PostgreSQL code для каждого одиночного отказа в событии отсутствует; нельзя объявить каждую причину доказанной. Повторов после c11 нет. |
| gradebook loading (9) | loader `div · Загрузка журнала… · journal-loading`, 15–24s, версии4146/4148. Текущий загрузчик уже имеет deadline и сохранение прежней таблицы при ошибке; повторов после c11 не найдено. Полная серверная приёмка ещё нужна. |
| ui_blank teacher/chat (5) | Версия4158. Найден и воспроизведён дефект детектора: содержательный Modal/MobileSheet portal не входит в root. Исправлен этим патчем. Это не доказывает, что каждое из пяти событий было ложным: общий Suspense fallback ещё пустой во время доставки чанка; live UI требуется отдельно. |
| bootstrap_error (1) | Только entry_error без технического имени/текста причины; текущая загрузочная диагностика проходит регрессию. Причина не установлена. |
| tg-link HTTP400 (1) | Неизвестно, валидатор входа или продуктовый дефект; нет response code. Нельзя обходить проверку входа ради зелёного статуса. |
| schedule_lessons и ещё 9 api_stalled endpoint-групп | Синхронная пачка 10.12 20:35 Bangkok: schedule, telegram status/readiness, pinned, progress, desktop_people, homework, students, groups, journal_pending. Сам endpoint не доказывает отдельный дефект; production нагрузочный повтор не запускался. |
| testly-bridge transport_error (1) | Единичная сетевая ошибка 09.12. Новых не найдено; интеграция и проект Testly не изменялись. |
| rage-клики по версии / Сдать домашку / Дальше; короткий dwell | Сами счётчики не доказывают неверный результат кнопки. Без смены пользовательских ответов и сдачи работ живой тест не выполнялся; не объявлять исправленными. |

## Проверки

- `node scripts/checkPlatformIncidentFixes.mjs`: PASS — actual pinned module с изолированным Auth/REST/store: callback reentrancy, refocus/token rotation, A→B late response, B→C queued write, normal write, timeout/reopen; оба формата даты, leap year/invalid dates; прежний ID слота с посещаемостью остаётся без изменений.
- `node scripts/checkAuthDataChange.mjs`: PASS.
- `node scripts/checkDiagnosticFetch.mjs`: PASS (privacy/identity/cancellation/watchdogs).
- `node scripts/checkBootDiagnostics.mjs`: PASS.
- `node scripts/checkIncidentTelemetry.mjs`: PASS — видимый portal не создаёт ui_blank; скрытый/пустой сохраняет сигнал настоящего пустого экрана. Прежние loading/freeze/privacy проверки также PASS.
- Scoped TypeScript для courseScheduleDate: PASS; esbuild syntax Page/pinnedStudents: PASS.
- git diff --check: PASS.

Полный `tsc --noEmit --incremental` на runtime SHA 877bee13bf4d04b5841f19371c077b2618a05f47 завершился PASS (NODE_OPTIONS max-old-space-size=2048, GOMAXPROCS=2, UV_THREADPOOL_SIZE=2, build info /tmp). `check:auth-refresh` также PASS: временные отказы сохраняют сессию, настоящий отказ refresh token не маскируется. Production build/remote CI, authenticated UI и физические ПК/iPhone/iPad/Android на этом патче ещё не выполнены. Внешний вид не менялся. Не запускается параллельная тяжёлая сборка с текущим единственным сборщиком S1.
