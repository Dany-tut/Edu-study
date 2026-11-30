# Compact search and fitted preview acceptance

Base fe45fa6e2. Scope: BlockInsertMenu, BlockExamplePreview and local CSS only.
Expected: 36px search; 17 framed miniatures with complete short examples via the real renderer; no cut-off phrases, text fades or cycling. Fixed popup frame, original insertion templates and keyboard/close semantics retained. Desktop two themes plus narrow viewport checks. QA uses component fixtures, never production content writes.

| Scenario | Status |
|---|---|
| 17 preview sheets fit their frame, both themes | PASS (Chrome CUA DOM bounds, 17/17 each) |
| Search empty/focused/filled, categories, keyboard | PASS: 36px, category/search 0/1/all, ArrowDown+Enter closes picker |
| Scroll start/middle/end and fixed menu geometry | PASS: keyboard End reaches media/model; 380×420 normal, 304×420 narrow viewport; previews remain fitted |
| Typecheck and check:ui | PASS |

Evidence: /Users/dany/.codex/iskra-qa/block-picker-polish-20261130 (dark/light screenshots and geometry.json). PC browser Chrome extension via CUA, normal viewport and 320×568 override, reset afterwards. No console errors. Native mobile picker code untouched; no physical-device acceptance claimed. No production data writes.

One follow-up display-only math correction uses S = 2r → S = πr²; final 17/17 fit rechecked. Real student renderer retained; fixed-width 240px sheets scale uniformly into 108×72px frames. No template, serializer, payload or save changes. No text masks or sample timer added. Model thumbnail remains paused via the existing still flag.

Separate requested production structure screenshot captured read-only from iskra-study.ru in Edge. Enter illustration was attempted only on fixture; CUA keyboard did not establish a verified editor selection, so that capture is not accepted as proof and must not be presented as a successful Enter demo. Prior Enter implementation/tests are not modified by this patch.
