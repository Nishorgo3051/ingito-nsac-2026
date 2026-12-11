# Offline report handoff, version 1

Reports are human observations, never satellite measurements. This feature adds no
server, accounts or automatic upload. Use HTTPS or localhost for hashing and file
handoff. Hashes identify content; they do not authenticate a sender or receipt.

## Storage and recovery

IndexedDB database `ingito-field-reports`, version 1, has `reports`, `bundles`,
`receipts`, `reviews`, `metadata`, and `legacyQuarantine` stores (key path `id`).
Write promises resolve on transaction completion, never on individual request
success. Unsaved captures remain in memory with retry and JSON draft export.
Closing the page loses unsaved drafts. Clearing browser storage can lose saved
records too: export bundles and keep a copy on another device.

The legacy `ingito.reports.v1` localStorage value is never deleted or overwritten.
Migration stores its original text with a marker in the same transaction as all
valid reports and quarantined invalid entries. Malformed JSON is preserved whole.
IDs are `legacy-` plus the SHA-256 of JSON.stringify({index, raw}); original IDs remain
in `legacy_id`. Migration replay is idempotent. All migrated records start with
`event_key: null` and require explicit assignment from Reports. An assignment
retains the original record in metadata. Geographic proximity is not identity.

## Reports

`schema: ingito.report/1`, `id`, `event_key`, `pack_id`, `pack_sha256`, `device_id`,
`type`, `lon`, `lat`, `at`, `accuracy_m`, `placed`, `source`, `satellite`.
Optional legacy fields, including area, hazard and via, are retained.

New IDs are cryptographically random UUIDs. `event_key` is the exact root pack ID
(`subset_of.pack_id`, otherwise `pack_id`); prefix matching is forbidden.
The pack hash is SHA-256 of the exact pack text, or null if unavailable. A random
installation ID is not hardware identity. Legacy/SMS sender identity is unknown.
Types are `water_here` / `road_cut`; coordinates are finite WGS84 longitude and
latitude. Placement is `gps` / `crosshair`, accuracy a nonnegative number or null.
Dates are strict UTC timestamps. Times over ten minutes ahead of the reviewing
device are flagged without modification. Satellite metadata is the capture-time
snapshot; SMS has null satellite metadata, never fabricated receiving-pack data.

## Canonical JSON and limits

Recursive lexicographic object-key sorting; array order retained; JSON string
escaping; finite numbers only; UTF-8 without whitespace. SHA-256 uses lowercase
hex. Exclude only the envelope's own `payload_sha256` from its hash; report hashes
cover the complete immutable report. Limits: 5 MiB per imported file; 5,000 total
reports plus withdrawals per bundle; 1,000 characters per review reason. No photos.

## Bundles and receipts

Bundle: `schema: ingito.bundle/1`, `bundle_id`, `event_key`, `created_at`,
`reports`, `withdrawals`, `payload_sha256`. Prepared bytes are persisted unchanged
and can be downloaded again. Preparing/exporting means handoff prepared, not
received. Existing GeoJSON export remains separate and is not a receipt protocol.

Preview shows new, duplicate, conflicting, invalid and wrong-event report counts.
IDs within one bundle must be unique, including identical repeats. Repeated IDs
reject the whole bundle before any writes. Deduplication below applies across imports.
Confirmation rechecks identities inside the import transaction. Same ID and
canonical payload is a duplicate; different content is rejected without overwrite.
Valid entries and an issued receipt commit atomically. No receipt is downloadable
unless the transaction completes. A wrong-event envelope is rejected. Unsupported
or mismatched withdrawals abort the whole import. Invalid/conflicting reports can
be rejected individually, with reasons in the receipt.

Receipt: `schema: ingito.receipt/1`, `receipt_id`, `bundle_id`, `received_at`,
`accepted`, `duplicates`, `rejected`. Accepted/duplicate entries have `report_id`
and `payload_sha256`; rejected entries have `report_id` and `reason`. Only exact
hashes from a known outgoing bundle can be acknowledged. Receipt IDs cannot be
reused with different content. These are unauthenticated file acknowledgements,
not signatures or proof of delivery by a particular person.

## Reviews and withdrawal

Reviews append separate records: ID, report_id, status, reason, at. Status is
pending/corroborated/disputed. Review does not alter the observation or radar.

Before handoff, local undo deletes a report transactionally. After a report appears
in a prepared bundle, deletion instead retains the original and creates a
withdrawal: schema `ingito.withdrawal/1`, id, report_id, report_sha256, event_key,
device_id, at. The originating installation may withdraw; a receiving coordinator
uses review instead. Withdrawn reports disappear from active map/counts but remain
in the handoff record. Bundles carry originals alongside withdrawals so receivers
can validate hashes even if the first transfer was missed. Receipts acknowledge
report versions. A receiving device displays a matching withdrawal as an unverified
request. It keeps the report active and keeps its own reviews local. Only withdrawals
created locally enter new bundles. Older withdrawal entries lack reliable origin
information and appear as review requests. Previously exported files retain their original bytes.

## Test commands

Unit tests: `node --test ingito/tests/report-transfer.test.cjs`.
Browser tests: `node --test ingito/tests/report-handoff.test.cjs`.
Browser tests require Playwright Core and an installed Edge (default) or another
channel via `BROWSER_CHANNEL`. Set `PLAYWRIGHT_MODULE` to an installed module path
when `playwright-core` is not on the normal Node resolution path. No runtime dependency
is added to the application. Tests launch a temporary localhost server on 18767
and use isolated browser profiles; no real report data is read.

Before field use, test target Android phones: capture both report types; restart
offline; export to another phone; import twice; return the receipt; withdraw and
transfer again; check English/Bangla labels and GPS accuracy. Browser automation
does not establish field reliability or scientific flood-map accuracy.
