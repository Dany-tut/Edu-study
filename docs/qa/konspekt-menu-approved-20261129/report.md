# Конспект и + Блок: согласованная ПК-реализация

Основание: Дани согласовал макет в этом чате29.11.2026, Figma665:679. База187b7f6d53ba78ad34a82e27e652abdf9e783360 (4001). Реальные KonspektRichEditor/BlockInsertMenu, headless WebKit; изолированные service/data, без production network. Матрица/ожидаемые результаты до запуска: ../journal-blocks-approved-20261129/scenario.md. Source.patch — снимок только исходников этого коммита.

Сделано: приглашение пустого конспекта, быстрые Абзац/Шаги/Формула/Картинка/Ещё; отдельный поповер поиска с группами Текст/Структура/Excel/Медиа, Loop-иконками и превью; клавиатура и Escape с возвратом фокуса; подсказка форматирования спрятана заInfo. Сериализация и формат хранения не менялись. Placeholder рисует только текстовый узел, без двойной подсказки контейнера. Media/cancel не открывает пустое текстовое поле и не пишет данных. Ввод сразу после быстрого Абзаца получает фокус в layout-effect, без потери первого символа.

Результат: result.json —6реальных UI-сценариевPASS на финальномкоде. Непустые paragraphs/questions/formulas/figure/model при open/menu/close не вызывают onTheory; insert сохраняет каждый прежний абзац; undo возвращает точную исходную строку. Проверены bold/italic/highlight/link иmediaaction с точныминдексом. roundtrip.json:412уроков,6606блоков (4978 exact/1628semantic),15шаблонов,0расхождений. Схемаfigure/model проверяется с fixture-рендером; реальные3Dактивы/загрузкафайла на сервер не проверены.

Матрица: PC1440×900,1280×720,1024×700,720×450×DPR2 как эмуляция200%zoom,light/dark:boundsменю/клавиатураPASS. iPhone390/320,iPad820/1180,Android412вдвухтемах:новыйPCинтерфейснепоявился,старый редактор/листсохранён. ПервоначальнаяэмуляцияiPadlandscapeдавалаmaxTouchPoints1иопределяласькакPC;повторсреальнымдляiPadзначением5 —PASS. ЭтоэмуляцияUA/viewport,нефизическиеустройства. Артефактыmatrix.json иmenu-*.png.

Проверки: scopedesbuildsyntaxPASS; полныйtsc иcheck:ui всейпачкиPASS передфинальнымlayout-effectfocusfix. ПовторполногоgateназамороженномSHAпринадлежитединственномусборщику. check:i18nFAILbaseline:285→284старыхпропусков,0новых,дублей0; подробностиi18n-delta.json. Массовыепереводынеправились.

Для воспроизведения: Vite с qa/journal-blocks-approved/vite.config.ts; QA_MATCH='existing|insert a block|empty state|menu search|formatting|3D' node qa/journal-blocks-approved/check.cjs; esbuild qa/journal-blocks-approved/roundtrip.mjs --bundle --platform=node --format=esm иnodeвывода.

Ограничения: нетserverE2E,productionwrite,physicaldeviceQA; полныйпокадровыйmotionпротоколещёпроверяетсявотдельнойпачке. РазрешёнтолькомакетPC;переноснадругиеверсииотдельнонесогласован.
