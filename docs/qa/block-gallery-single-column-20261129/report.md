# Галерея блоков: центрированное модальное окно, одна карточка в строке

Область: ПК галерея «Добавить блок». Основа — production 1.0.4035, `92e013bc3c17cfc35ba41aabaf7617072abde2d6`; готовый отдельный hover delay 500→300 ms принят коммитом `a22437f3889437bc9250e99e2365cb55dc072fb6` (QA commit) и включён в эту пачку. Мобильное legacy-меню не менялось.

Frozen runtime SHA-256: `BlockInsertMenu.tsx` `e5841499ca944b4bf9a2a4a7d6f83c71940d3d8c09f3d992f04cac9428b9f97f`; `blockInsertMenu.css` `bc631d2d6d7db2c99ee8790b4a6f4d833fa7e9c6307bb79a6417121e5d8d6951`; `KonspektRichEditor.tsx` `037ed587e1a605bcd444dd05d60b46e470d6799fa4d94258ec5d57283e8b8a06`.

Изменения: окно всегда центрируется относительно viewport, затемнение/размытие фона, одна колонка на всех ширинах, `aria-modal`, цикл Tab/Shift+Tab внутри диалога. Поиск, категории, выбор шаблона, Esc/наружное нажатие и прокрутка с фейдами сохранены. Hover-порог триггера inline-plus — 300 ms; удержание touch остаётся 1200 ms.

## Приёмка fixture

- Actual gallery component: Chromium и WebKit × light/dark; 1440×900, 1280×720, 1024×700, 720×450, 600×450, 390×700. Во всех 24 сочетаниях проверены центральные координаты, поле `aria-modal`, один столбец, полный поиск/категории/стрелочная клавиатурная навигация, центрированный неизменный frame во время фильтров, scroll fades start/middle/end, Esc и чистая консоль.
- В обоих браузерах карточки preview/text выбирают ровно исходный `BLOCK_TEMPLATES` payload один раз; Enter выбирает первый отфильтрованный элемент; наружный pointer и кнопка закрытия отменяют выбор.
- Tab/Shift+Tab wrap между первой и последней кнопкой диалога.
- Actual editor fixture (Chromium и WebKit × light/dark): inline hover → Escape → курсор неподвижен 650 ms и меню остаётся закрытым; затем уход курсора и новый hover снова открывает меню; уход курсора во время открытого окна и Escape тоже не блокируют первый новый hover.
- Точная временная матрица hover 299/300 ms, pointerleave/blur/destroy cancellation, touch/pen no-hover и touch hold 1200 ms — отдельный QA receipt в `docs/qa/hover-300-20261129/report.md`, исходный компонентный хэш проверен до слияния. Текущий общий выпуск повторно проверяется после сборки.
- `npm run check:ui` PASS; `npx tsc --noEmit` PASS.

## Ограничения

Это fixture-приёмка реального компонента, не полный авторизованный UI с production backend и не физическая приёмка iPhone/iPad/Android. Полная локальная сборка, production deployment и сверка четырёх release manifests ещё не выполнены.
