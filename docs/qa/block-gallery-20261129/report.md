# Результат

Согласованный первый вариант «Карточки в ряд» реализован в четырёх runtime-файлах. Превью/подписи находятся в каждой карточке до наведения. Отдельного правого preview нет. Клик по миниатюре и подписи активирует одну кнопку; внутренние copy/reveal-контролы student renderer инертны и не создают вложенных кнопок. Оригинальные BLOCK_TEMPLATES и codec не меняются.

ПК: галерея 740×660 максимум, viewport margin12; три/две/одна колонки, фиксированная рамка. Поиск/категории/стрелки по сетке/Home/End/Enter/Escape/наружный pointer/close проверены. Один общий interval4с, три существующих примера для каждого из17 типов, cleanup при закрытии. Один реальный model preview одновременно, размеры адаптированы для карточки. Семантика сохранности/вставки/undo остаётся в исходном RichEditor.

Покрытие:

- Actual Menu: 14 сценариев WebKit +14 Chromium (Chrome headless), включая12 размеров/тем в каждом; оба варианта клика для17 исходных шаблонов, точная ссылка на template и payload, никакого onPick при просмотре.
- Две raw RAF-трассы motion-light/dark.json: рамка не меняет x/y/width/height при поиске0/1/много, быстрых категориях и цикле. В широкой матрице та же проверка выполняется assertions до PNG. Фейды start/mid/end и отсутствие маски на шапке проверены.
- Cycle3 сценария: light/dark/dark-reduced-motion,51 пример на каждый, один timer/cleanup0, геометрия/cycle0→1→2→0, реальные WebGL2 куб/молекула/тетраэдр без fallback.
- Actual RichEditor:5 core сценариев — open/close без writes, сохранность текста/медиа при вставке и exactUndo, quick actions/первый ввод, форматирование выделения, исходный media action/index.
- iPhone390/320, iPad820×1180/1180×820 (maxTouchPoints5), Android412 ×две темы: legacy меню по существующему platform gate, новая галерея не появляется, просмотр ничего не пишет. Это проверка границы изменения, не полная приёмка мобильного дизайна/viewport/физических устройств.
- Round-trip:412 конспектов,6606 блоков (4978 exact/1628 semantic),15 текстовых templates,0 bad; codec исходный.
- npm run check:ui PASS; scoped TSX syntax PASS; git diff --check src PASS.

React review: стабильные keys template.id; original object payload; чистый renderer с управляемым index; один очищаемый timer; ResizeObserver очищается; preview aria-hidden/inert; единственная кнопка выбора на карточку; доступный полный label+hint; нет эффектов записи/серверных запросов; без лишнего memo для17 элементов.

Смежная задача editor-hint-20261129 (01a22743) владеет только RichEditor/CSS: плюс, click/hold1.2s, передача локального origin, WAAPI clipPath360ms/reducedmotion. Финальная фиксация владельцев: анимация ТОЛЬКО там; в этом Menu origin-анимации нет. Anchor props остаётся {left,top}; дополнительные поля в переменной родителя структурно совместимы и игнорируются. Совместное открытие анимированной галереи необходимо проверить сборщику после интеграции двух срезов; этот fixture его не подменяет.

NOT TESTED: полный authenticated server UI/save/API, физические устройства/GPU, сборка/публикация. Общие types/release/build и публикация — единственный сборщик, Стратег1. Дополнительные функции из docs/product/block-editor-next-ideas-20261129.md — только предложения, не внедрены.
