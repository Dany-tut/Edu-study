# Temporary roster top-up · 2026-11-30

Direct user request: expand the existing Settings test set enough for vertical journal scrolling. Target30pupils ×4testgroups=120; keep the original24pupils and all their changes. New synthetic rows receive existing enrolment/attendance/homework generation, never accounts/contacts/billing/AI/notifications.

Base3b51e8ffe. Remote read-only baseline:4×6, one dataset; generator prosrc md5a376090a6dc7ba6b43c7c584781774f8, matching repository weekly version. Migration033244 later than local/remote015619 at planning time. Recheck remote version/hash before builder apply; mismatch FAIL CLOSED.

BEFORE QA: isolated PostgreSQL/PGlite synthetic schema, actual current generator/root guard/public admin wrapper plus additive migration. Expect manual6→30, retry no duplicates, existing marks/reviews/IDs and unrelated control rows unchanged;generated homework audience30; count>30 never deletes. Non-admin/noMFA/noowner fail; cron doesn't add students or broaden its existing lesson-only permission. Wrong hash/anchor fails. This is not actual Supabase RLS/HTTP/native UI proof.

Production boundary: ONLY sole builder applies reviewedDDL. Capture independent dataset snapshot/fingerprints first. Do not call functions with forged auth claims or bypass root guards. Populate through existing authenticated admin/MFA Settings→Test data→Refresh. Afterwards read counts and verify real table scroll at top/middle/bottom. No remote data or DDL modified by the source preparation.

## Local results

PASS isolated actual generator/guard/wrapper bodies plus the migration:24→120 synthetic pupils,4×30;120synthetic enrolments,2400progress rows,1440attendance rows in the reduced fixture. Retry adds no duplicate pupils/enrolments/progress/marks. Original24pupils, IDs, manually changed review/grade, groups/courses/lessons remain byte-equal. Independent NON-test roots and homework (same administrator owner) remain unchanged. Generated homework audience=30; a pre-existing31-person cohort remains31, never truncated. Cron does not add pupils. Missing owner/non-admin/noMFA reject; private generatorACL/owner/search_path/security metadata unchanged. Repeated/mismatched source-DDL fails closed. Evidence: qa/test-data/vertical-roster.mjs; external /Users/dany/.codex/iskra-qa/test-data-vertical-scroll-20261130/postgres-results.json.

Targeted AdminTestData TS dependency graph:0diagnostics. check:ui PASS. No UI geometry changed, only the explanatory30-pupil text and correct count label; original wider UI matrix not rerun or claimed. Initial added real-canary SQL assertion had a JS quote typo, corrected before the final passing run. PGlite auth functions are mocked; this is NOT actual Supabase RLS/history/notifications/HTTP or physical-device acceptance.

## Sole-builder handoff

1. Fresh main and remote migration/hash recheck, copy this task's files only; discard stale local stamp.
2. Before any population, independently snapshot/fingerprint the fenced existing testset and relevant control data; verify snapshot hashes. Exact dataset identified read-only as f62109f6-d15d-4f1b-a3cd-1035800a070e; remote at planning time had4groups×6. Do not write by dataset-name guessing.
3. Review/apply only033244 through normal migration handling. It changes a guarded function definition and does NOT populate rows. No auth claims impersonation, trigger disablement, timeout changes, new grants or arbitrarySQL inserts.
4. With the actual administrator's MFA session, existing Settings test-data Refresh action performs the top-up. Existing web version can already call this unchanged RPC; population does not depend on a new web build. Include the small explanatory-text update in the next shared web batch.
5. Readback30pergroup, newenrolments/marks/workstates, old fingerprints/real controls. Check actual selected [Тест]Корейский journal on both tabs, vertical scroll start/middle/end and sticky header/firstcolumn. Atomic failure/timeout must leave all prior rows intact; don't call an unconfirmed request 'done'.

Production status: NOT APPLIED / NOT POPULATED by this executor. No native browser touched. Send exact frozenSHA to operator; sole builder owns apply and authorized UI step.

## Production verification

Supabase applied the reviewed source as `20261130034117`. The authenticated administrator refreshed the existing test set through the normal UI on 1.0.4070. The data changed from 24 to 120 pupils, 30 per group, with 120 enrolments, 2,600 progress rows and 1,560 attendance marks. All 84 previously generated homework rows remain. Audit history shows the transaction updated only the homework audience and its timestamp, and recalculated synthetic student lesson balances and timestamps. Existing attendance and progress rows received no updates or deletes in this transaction. The refresh also advanced four generated schedule entries and the test refresh task.

Chrome on the production site, test Korean course, 30 visible rows. Attendance scrolled from 0 to 902 and 1,389 px. Works returned from 1,389 to 487 and 0 px. The pinned header stayed at 269 px. This is desktop acceptance on the existing release.
