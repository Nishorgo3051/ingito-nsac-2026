# INGITO project brief

Updated: 2026-12-08. Maintain this brief after bounded changes; do not regenerate
the full audit for each task. Verify current code and Git status before editing.

## Product scope

Working direction: an offline briefing and field-observation tool for a local
flood-response coordinator and their reporting team. Distribute dated map packs,
capture water/road observations, exchange files, and review reports separately
from original evidence. This is a prototype, not field-validated flood guidance.
Do not claim safe routes, verified shelters, forecasts, or guaranteed delivery.

Authoritative repository: https://github.com/Nishorgo3051/ingito-nsac-2026
Offline handoff work: PR #2, branch `codex/offline-report-handoff`.

## Architecture decisions

- Python pipeline produces JSON packs; a static browser app consumes them.
- `app/app.js` integrates map, capture, SMS, GeoJSON and report UI.
- `app/report-store.js` owns IndexedDB transactions and migration;
  `app/report-transfer.js` owns schemas, canonical hashes and transfer validation.
- Reports, bundles, receipts, reviews, metadata and legacy quarantine persist in
  IndexedDB. Service-worker shell/pack caching supports offline use (`app/sw.js`).
- No backend, accounts or automatic uploads. JSON handoff is separate from GeoJSON.
- Exact event identity, immutable observations and separate reviews are required.
  Road cuts warn on matched route segments. Only an explicit local closure on a
  corroborated report excludes the matched segment in both directions. Review
  decisions stay on this device. Clear the closure or dispute the report to reopen it.
  Reports shows the last confirmation time from the device clock. Recording the
  checked closure again refreshes it. A field review interval is still undecided.
  Saved means transaction committed; exported means prepared, not received.
- Repeated report IDs within a bundle reject the whole import before writes.
  Receipt hashes must match committed observations. See `REPORT_FORMAT.md`.

## Known blockers and limits

- Withdrawal provenance is not authenticated: public device IDs and report hashes
  cannot prove the sender authorized withdrawal. Address before operational use.
- Receipts are unauthenticated acknowledgements, not signatures.
- Browser storage can be cleared or evicted; unsaved drafts are lost on page close.
  Keep transferred copies outside the originating browser.
- Pack updates must open successfully before replacing the offline copy. On
  startup, a rejected embedded update falls back to the previous usable pack.
- Stale location/data handling, geographic interpretation and route-related claims
  still need targeted validation before public flood-response use.
- Automated desktop tests do not establish Android field reliability, source-data
  accuracy, or usefulness to a real coordinator.

Incoming withdrawals and older entries of uncertain origin appear as unverified
requests alongside the observation. New bundles carry only local withdrawals.

## Relevant tests

From the repository root:

```powershell
node --test ingito/tests/report-transfer.test.cjs
node --test ingito/tests/report-handoff.test.cjs
```

Browser tests require installed Playwright Core and Edge. If needed, set
`$env:PLAYWRIGHT_MODULE` to the existing `playwright-core` directory;
`BROWSER_CHANNEL` selects another installed channel. Tests use isolated profiles
and a temporary localhost server on port 18767, not real reports.

For this fix, verify repeated IDs abort without writes, receipt hashes match stored
records, and existing offline transfer/migration/capture regressions pass. Report
test results and publication state explicitly; preserve unrelated changes.
