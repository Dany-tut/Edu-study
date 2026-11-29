# Conditional lesson rail separators

Runtime change is exactly two style properties in RightPanelLessons. The existing useOverlayScroll overflow and edge fade states drive border colour. A transparent 1px border reserves geometry when a separator is hidden; scroll layout, handlers and data are unchanged.

Actual component fixture: Chromium and WebKit × PC/iPhone/iPad/Android user agent profiles × light/dark = 16 combinations. Verified overflow start/middle/end, resize to fit, shrink to one lesson, restore to 40. Header/scroller/footer rectangles stay identical across scroll positions. Initial fixed 80ms assertion after restoring content was once premature; final fixture waits for the actual rendered overflow state instead of treating a scheduling delay as a product failure. No production writes.

npm run check:ui PASS. Page TSX transpiles in actual fixture. Full release types/build are a publisher gate, not claimed here. Physical devices and authenticated production UI NOT TESTED.

Fixture screenshot/evidence in this directory, scenario prepared before QA. Base eb14613d3; frozen source SHA is in the handoff receipt. Source and QA are separate from any transport/DB work.
