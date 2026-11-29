# Lesson rail separators
Base eb14613d3 + scoped 2-style patch in RightPanelLessons. Actual component, mocked transport, headless Chromium/WebKit; no production writes. All four platform UA boundaries and both themes.
Expected: no overflow neither border visible; overflow start bottom only; middle both; end top only. Resize from overflow to fit hides both. Course shrink from many to one hides both; expanding content restores bottom. Header/footer/scroller rectangles must remain identical through scroll, since transparent 1px reserves geometry. Existing fade masks and add/module/test controls remain intact.
QA evidence and final source SHA recorded with commit/report. Authenticated server and physical devices not tested. No save/handlers changed.
