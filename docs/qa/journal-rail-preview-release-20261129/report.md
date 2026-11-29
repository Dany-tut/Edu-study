# Journal, lesson rail and block examples combined acceptance

Base: 0cd83131d (production 4007). Included reviewed slices: 04050ca03e journal, b633ce76 lesson rail, ca654883 + 4cca361b preview, 09358d2f PC timeline. Source hashes accompany this report. Upstream square inline insertion and lesson/homework widths preserved.

Root actual-component headless acceptance (artifacts outside Git at /Users/dany/.codex/iskra-qa/journal-rail-release-20261129):
- Journal: 4 behavior tests (shared draft/payload IDs/failure retry/late response/keyboard and duplicate names), 4 motion/fade combinations, 18 platform/theme regression combinations PASS.
- Rail: 8 component viewport/theme cases PASS. Exact extracted parent ce-pos hook: 4 session/local/pending/ownership scenarios PASS. These do not constitute a full page reload/authenticated server test.
- PC LessonMatrix: 6 viewport/theme cases with zero frame geometry drift, 5 timeline UI edges including 1100-column virtualization PASS. Source QA also contains 11 pure boundary cases.
- Preview: 8 viewport/theme cases plus 2 narrow inline cases PASS; all 17 items/categories/search/keyboard/Escape and zero theory writes. 51 samples × 3 theme/reduced-motion scenarios PASS; exact four-second cycle, wrap, resets and timer disposal, fixed menu/preview frames. Real student renderer and WebGL2 model contexts.
- Full TypeScript PASS. Full check:ui PASS before commit; clean release guard and production build run on frozen release commit by sole builder.

Limits: fixture acceptance, not authenticated full-app/server/physical-device acceptance. PC menu/journal enhancements retain legacy phone/tablet/Android presentation. Real production course-save banner is a separate open incident; no fix claimed here. No migration, live course/grade/event write, or data reset performed by this release.
