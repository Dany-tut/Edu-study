# Telegram: кастомные списки · 11.12.2026

Запрос: заменить два системных меню со скриншотов Дани. База59e1b66b1b3543ded79a08792507148aff074228 + локальный patch. Область: только выбор группы и материала, общие компоненты не меняются. Данные synthetic A/B, transport fixture, настоящих отправок/production-записей нет.

| Проверка | Ожидается | Итог |
|---|---|---|
| Закрытые поля | Плавающий label, Loop, FadeText, доступное имя | PASS |
| Открытие | Настоящий DOM listbox; в форме нет `<select>` | PASS, DOM assertion |
| Выбор группы/материала | Выбирается именно соответствующий ID; список закрывается | PASS |
| Escape | Закрывает список, оставляет форму | PASS |
| Arrow/Home/End/Enter | Навигация/выбор с сохранением фокуса combobox | PASS для ArrowDown/End/Enter; Home/ArrowUp/typeahead code-reviewed |
| Back через overlay stack | Закрывает только меню, оставляет форму | PASS; физический Android Back не проверен |
| Tab / клик в другое поле | Закрытие меню, фокус остаётся в форме | PASS |
| Длинные названия | До2 строк с фейдом, галочка отдельно, ширина ограничена viewport | PASS + визуальный осмотр |
| Много вариантов |43 строки; начало/середина/конец прокрутки, End/Enter выбирает последний ID | PASS |
| Цвета/состояния | Общие dropdownSurface/dropdownRow; selected/hover/check; контраст фокусной подписи ≥4.5 | PASS измеренных состояний |
| ПК / iPhone / iPad / Android | Светлая и тёмная темы |10 комбинаций PASS в Chromium |
| Старый сценарий отправки | Предпросмотр/send/ошибки/late A→B/черновик не ломаются |14 комбинаций PASS |

Реализация: select-only combobox c aria-expanded/controls/activedescendant и listbox/option. Фокус остаётся на триггере; меню использует общие dropdownSurface, dropdownRow, ScrollFade, FadeText и ограничитель viewport. На телефоне/iPad строки48px, ПК44px. Нативные select и вызов native glassMenu не используются. Список зарегистрирован в общем overlay stack; Escape и Back сначала закрывают меню.

Артефакты: `/tmp/iskra-telegram-custom-select-20261211/` (оба открытых меню, длинный список, results.json); регрессия `/tmp/iskra-telegram-custom-select-regression-20261211/`.
Ввод: мышь на ПК, синтезированные touch taps в Chromium для мобильных размеров, клавиатурные события. Это не физический Telegram/Safari/Android/WebKit и не screen-reader приёмка.
Команды: `QA_BROWSER_CHANNEL=chrome node scripts/checkTelegramCustomSelect.mjs`; `checkTelegramConversationBrowser.mjs`; `npm run check:ui`; `tsc --noEmit --incremental --tsBuildInfoFile /tmp/telegram-design-final.tsbuildinfo`.

Backend/миграции/публикация не затронуты. Общая приёмка ограничена браузерным fixture; устройства/native/VoiceOver NOT TESTED.

Проверяемые исходники:

```text
src/components/teacher/TeacherTelegramGroupChat.tsx  c3ef6b1fe576b479b488cafba93952b0962d971e3cd9a71dd7562e32f05fd957
src/components/teacher/teacherTelegramConnection.css  a148ea4824b42ccd370ba80fdc1e615d3c57919ab9fc5ba431e58000cf3bf17f
scripts/checkTelegramCustomSelect.mjs  8a03540da11f1e81e300db0394e3b2f08c42089440f99fa2955c169efd83fbbd
scripts/telegramCustomSelectFixture.mjs  da181a95efe0423ac848f83d87640fa155f8a1c302dda084304f2e3cb6d728aa
scripts/checkTelegramConversationBrowser.mjs  d73663d59348e894c91638837a0e051e907324b20cfd7d1103b8a6cf4c1caa0c
```
