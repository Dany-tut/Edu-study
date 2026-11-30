# Wide real block previews

Base 38fd8405d. Scope: BlockInsertMenu, BlockExamplePreview, scoped CSS. No insertion payload, parser, storage or production data changes.

Expected: 480px anchored menu (420px height), 224x120 preview with actual KonspektPara/AnswerReveal/media renderer, uniformly fitted 400px reading sheet. Existing Iskra bg-3 reading-canvas token, concentric 16/12/8 menu/row/preview radii, no decorative covers. Below480px stack preview above label to retain usable width. Search remains36px.

QA plan before execution: component fixture only, desktop light/dark; search 0/1/many; categories; keyboard selection; top/middle/end scroll; all17 samples fit; narrow320px; no content writes on production. Device/E2E not covered by fixture.

Verified with Chrome CUA on local component fixture: all17 preview sheets fit their frames in light and dark; normal menu480px; search36px; search0/1/all; Text category; ArrowDown+Enter selects/closes prompt; End reaches model; close works; 320x568 light stacks preview above copy and stays within viewport. No console errors in the exercised path. Screenshots: /Users/dany/.codex/iskra-qa/block-picker-real-preview-20261130/{dark-question,dark-prompt,light-question,narrow-light}.jpg. check:ui PASS; Impeccable scoped detector no findings.

Limitations: no physical iPhone/iPad/Android or full authenticated production acceptance; native mobile insert menus untouched. Scroll middle and motion frame timing not measured. Vite fixture startup also reports missing tiptap packages for its unrelated editor entry; gallery route loads and exercises only the scoped picker. Dev server stopped, viewport override reset, temporary tab closed. No release/build/main push performed by this worker.

Scoped TypeScript check PASS using the project options plus its globals and vite/client declarations (full app typecheck/build left to sole builder).
