# Inline block gallery hover300ms

Base92e013bc3 (production4035), runtime exactly one numeric delay change500→300 in emptyBlockInsert. Hold1200, cancellation, canvas/content identity and save APIs unchanged.

Before-run scenario and exact scripts/artifacts: /Users/dany/.codex/iskra-qa/hover-300-release-20261129/.
Actual Editor/Gallery fixture Chromium and WebKit ×light/dark4PASS:299msclosed,300msoneopen(callbackelapsed300); leave/blur/destroy cancels; touch/pennohover, touchhold1200 preserved; browse0writes. Samecontent/changedsubject stableDOM/observer regression and changedcontent negativecontrolPASS. Mockbackend; no productionwrites. Physicaldevices and fullauthenticatedserver not accepted. Final combined types/UI/build/deploy belong to the sole S1 builder.
