# Команда «Мои долги»

- База 31c3cd1e49a711feba514d796547fbcbb1fa20ed; итоговый SHA в отчёте выпуска.
- Изменение: приватный /debts, кнопка уведомления, пагинация/обновление. HTML и каналы вне этой задачи.
- Риск: чужие/закрытые работы, пропущенная пересдача, показ будущего или скрытого задания.
- Данные: независимые ученики A/B и задания одинаковых заголовков; 0/1/много; ordinary/extra/rec/hard; recommendationScore=60/80/100, score=0, best attempt, pending/reviewRequired, draft.
- Инварианты: read-only; только активные связи данного chat; нет публичных/групповых ответов; статус берётся заново на каждый запрос, сообщение обновляется на месте.
- Действия: /debts → список; открытие точного ref+student; назад/вперёд; обновить после смены статуса; stale page clamped; отсутствие данных/ошибка/неподключённый ученик.
- Условия клиента: нативные Telegram-сообщения; ПК реальный Mac, iPhone/iPad/Android — не проверены физически без отдельного доказательства. Обе темы и переносы принимает renderer Telegram, своего scroll-area нет.
- Перед тестами: SQL PGlite и mock HTTP/RPC, обычные notification lifecycle regression, snapshot реального собственного чата read-only. Не создавать/не менять учебные данные ради теста.

| Проверка | Ожидание | Факт |
|---|---|---|
| Классификация | pending/passed исключены; current/returned/low включены | PASS: 37 SQL/classification/navigation cases |
| SQL scope/access | разные чаты/скрытые/закрытые/будущие исключены | PASS: PGlite + production read-only own snapshot |
| Callback | private + sender=chat; fresh snapshot, old page clamp | PASS: 7 webhook authorization cases + renderer clamp |
| Telegram E2E | реальный /debts, меню и ссылка; refresh редактирует тот же message | PARTIAL: Mac /debts дал 4 дела, refresh без дубля, URL точного ref+student в native dialog; меню проверяется после configure_bot; кабинет по ссылке не проходили заново |
| Ошибка DB/TG | понятная ошибка, не терять прежнюю карточку | PASS: DB failure preserves existing message; Telegram outage UI NOT TESTED |

Безопасность: SECURITY DEFINER — только узкое service-only чтение по chat_id из подписанного Telegram webhook. Результат не содержит ответов/фото/комментариев. Snapshot grading — только минимальные признаки проверки. Пользовательские данные не меняются.

Регрессии: 48 lifecycle SQL, 7 worker HTTP/RPC, 18 existing webhook, 23 Deno card/delivery/profile tests; tsc и check:ui PASS. Security advisors: tg_debts_list/два helper не отмечены, anon/authenticated EXECUTE закрыт. Существующие общепроектные advisories не менялись. Физические iPhone/iPad/Android, светлая тема native Telegram и кабинет после клика не проверены.

Компактная раскладка (следующая правка): кнопки работ по две в ряд, короткие «ДЗ»/«Исправить»/«Пересдать», служебные «Обновить» и «Искра» в общей нижней строке. Переходы и callback IDs сохранены; 37 SQL/renderer и 25 webhook cases PASS. Проверка нативного Mac выполняется после обновления backend; физические телефоны не заявлены.
