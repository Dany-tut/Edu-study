# Focus / nearest deadline / today boundary · 2026-11-30

Direct user screenshot a9c8f064: persistent header focus frame + two purple nearest columns read as duplicate Today lines. Operator released files; base fe45fa6e261e1a8f10a7f1c2a23c367c0c668c5e /4071.

BEFORE QA: pure nearestWorkColumn chooses one earliest valid deadline (display-order tie); same index drives hint and jump. Work headers have no text mask, as already released. Remove full-column nearest tint/top border. Today is still a single calendar boundary; explicit Today date clarifies gaps (29Nov→1Dec:Today30Nov is between them, not a1Dec lesson label). No assignment/date/student/RPC/save data edits.

Pointer focus: actual document pointerdown marks only mounted Matrix host; programmatic focus does not steal/blur/change data. Keyboard input outside/inside resets modality so Tab/ShiftTab/arrows retain visible focus. Initial native :focus-visible fallback remains. One listener pair per matrix; removed on unmount. Shared global focus CSS not edited.

Expected: same-deadline lesson+homework → only one nearest hint and jump target;0/1/many/invalid dates; one Today boundary with/without exact date. Pointer-click header and subsequent restore have0outline; keyboard Tab into matrix/outside thenback hasvisible outline; touch tap hasno persistentframe; listener cleanup. Fixture both themes + PC/iPhone/iPad/Android emulation. No real user data or native browser during code QA. Full authorized UI acceptance separate.

Pre-run scenario above; results below.

Results: `node node_modules/typescript/bin/tsc --noEmit` PASS (full source graph); `npm run check:ui` PASS; `git diff --check` PASS. Seven pure nearest-index cases PASS (including duplicate deadlines, invalid dates, leap day and no candidate), Today gap 29Nov→1Dec returns one boundary, production source uses the same index for hint and reveal and has no upcoming column attrs.

Actual `usePointerFocus` + actual journal CSS fixture: Chromium PC/Android and WebKit iPhone/iPad sizes, both themes, eight combinations PASS. Pointer/tap and programmatic restore keep outline absent; keyboard modality outside the matrix re-enables focus; unmount removes listeners and clears dataset. WebKit does not Tab through buttons with its default keyboard preference: its keyboard restoration check explicitly sends ArrowRight then focuses the target, as the production custom navigation does; this is not a claim of native device keyboard acceptance. PC/Android check real Tab entry. Screenshots under /tmp/journal-pointer-<platform>-<theme>.png and /tmp/journal-focus-<platform>-<theme>.png. Narrow fixture uses sample tokens and buttons, not the authorized full Journal or its live data. Date/nearest rendering and virtualized window jump still need full UI acceptance by builder. No production build/deploy, live browser, RPC, database writes, or native devices. Own Vite server and headless browsers close in finally.

Final compact labels: `Сегодня 30.11` explicitly names the boundary's real date; only one existing `Ближайшая` hint (tooltip `Ближайшая работа · <deadline>`). Full-height nearest tint and top stripe removed. Existing Today glass strip, scroll fades, unmasked two-line titles, selection state and keyboard controls retained.
