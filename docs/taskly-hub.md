# Канал отчётов Taskly — сторона Искры

Контракт канала — `Taskly/server/HUB.md` (репозиторий Taskly). Здесь — что сделано в Искре и как включить.

## Как устроено

- **Подключение.** Ученик или учитель в профиле нажимает «Подключить» в блоке «Отчёты в Taskly»
  (`src/components/TasklyConnect.tsx`, `src/lib/tasklyHub.ts`). Функция `taskly` выдаёт ссылку
  `https://<taskly-api>/hub/connect?src=iskra&code=<код>` (код на 15 минут, привязан к аккаунту и роли).
  Сервер Taskly возвращает код вместе с id подключения — `taskly_claim` сохраняет его в `taskly_links`.
  У аккаунта и роли одно активное подключение; повторное подключение отдаёт прежнее в `replaces`.
- **События.** То, что человеку приходит в колокольчик Искры (`notifications`), триггер
  `taskly_from_notification` кладёт в `taskly_outbox`, если подключение есть и вид события включён.
  Ошибка в триггере само уведомление не ломает.
- **Отправка.** Крон `taskly-dispatch` раз в минуту зовёт функцию `taskly`, только когда есть что слать.
  `410` от Taskly закрывает подключение. С 21:30 до 8:00 МСК события уходят с `silent: true`.
- **Отключение.** В Искре — функция сообщает серверу Taskly (`DELETE /hub/links/<id>`); не ответил — крон повторит.

## Виды событий (`type`)

| Роль | `type` | Уведомления Искры |
|---|---|---|
| Ученик | `homework` | `homework_assigned`, `hw_graded`, `hw_returned`, `test_assigned` |
| Ученик | `lessons` | `lesson_unlocked`, `lesson_moved`, `lesson_cancelled` |
| Ученик | `reminders` | `course_nudge` |
| Учитель | `works` | `hw_submitted`, `test_completed` |
| Учитель | `lessons` | `fill_journal`, `lesson_readiness` |
| Учитель | `students` | `student_joined` |
| Учитель | `payments` | `payment_due` |
| Учитель | `service` | `course_save_failure`, `course_review` |

`id` события — `n-<id уведомления>` (пробное — `test-<uuid>`); `url` ученику — тот же `?open=<урок>`, что в кнопках Telegram.

## Не входит в эту версию

- родитель (недельный отчёт) и сводка дня учителя (`day`);
- лесенка напоминаний о несданном ДЗ (`tg_notify_plan`) — у Telegram она идёт отдельной очередью;
  оценка и возврат работы приходят через колокольчик (`hw_graded`, `hw_returned`; триггер исправлен миграцией `20261217143758`);
- карточки со стадиями (`kind: card`) из второй версии контракта.

## Включение в проде

1. Применить миграцию `supabase/migrations/20261217105750_taskly_hub.sql` (только добавления).
2. Секрет функций `TASKLY_HUB_KEY` (от 32 знаков); `REMINDERS_CRON_SECRET` уже есть.
3. Выложить функцию `taskly` (`verify_jwt = false`, см. `supabase/config.toml`).
4. На Railway в `HUB_SOURCES` добавить `iskra`: `claim` = `https://igsdwvwiqnozgwczzycx.supabase.co/functions/v1/taskly`, `key` = тот же ключ.
5. Выпустить сайт из `main`.

Пока шаги 2–4 не сделаны, кнопка «Подключить» отвечает «Не удалось получить ссылку», остальной кабинет не затронут.

Проверка: `npm run check:taskly`.
