# Integrated structure and footer acceptance

Source: c013ddcc on fd5f1081, then current main rebase. Final commit is recorded in external release receipt. Only the eight structure runtime files plus a scoped RightPanelLessons footer style change. No transport, save, grading or authored data changes.

Actual component fixtures: Chromium and WebKit, light/dark: teacher external outline/focus, 20 toggles, same EditorView/document, no onTheory writes; student original question IDs, input/draft preservation, progress, choices, 1440/1280/1024. Additional Chromium edges: 60 questions, both rails scroll start/middle/end, reduced motion, language queue/drafts, teacher focus geometry, 10 legacy platform/theme boundary cases. Action/keyboard callbacks, long metadata/stable language-step geometry, 66 heading outline overflow also passed.

Footer: 8 Chromium/WebKit × 1440/1280 × themes cases. Outer padding remains 12px as left; PC controls height44, gaps8. Local cancel/create module, add lesson and test preserve expected state and callback targets. Mobile/iPad/Android keep existing height40, vertical gap5, horizontal gap6 via PLATFORM gate. No live courses were edited.

The transferred edge script initially selected two right-rail scroll areas after metadata gained its own ScrollFade. Corrected selector to first (number list); repeated successfully. Metadata scroll is independently tested by metadata-motion.cjs. This was a fixture selector issue, not a product change.

Evidence: docs/qa/structure-placement-20261129 updated actual-run results and PNGs; footer-result.json; external logs/screenshots under /Users/dany/.codex/iskra-qa/structure-footer-release-20261129. Source runtime matched reviewed c013 except the scoped Page footer. Incoming main i18n and all unrelated changes are preserved.

Limits: mocked transport actual-component fixture. Full authenticated production interaction, real homework submission/save and physical devices are not accepted by these results. Production verification is separately limited to exact release manifests, published assets and guest startup.
