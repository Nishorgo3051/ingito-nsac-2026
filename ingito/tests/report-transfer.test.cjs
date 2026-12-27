const { test } = require('node:test');
const assert = require('node:assert/strict');
const T = require('../app/report-transfer.js');
const { Store } = require('../app/report-store.js');
const report = () => ({ schema: 'ingito.report/1', id: T.uuid(), event_key: 'event', device_id: 'device', pack_id: 'event', pack_sha256: null,
  type: 'water_here', lon: 91.4, lat: 23, at: '2026-01-01T00:00:00.000Z', accuracy_m: null, placed: 'crosshair', source: 'field observation', satellite: null });
test('canonical sorting, UTF-8 hash, array ordering and invalid values', async () => {
  assert.equal(T.canonical({ z: 1, a: { y: 2, x: 'বাংলা' } }), '{"a":{"x":"বাংলা","y":2},"z":1}');
  assert.equal(await T.hash({ a: 1, b: 2 }), await T.hash({ b: 2, a: 1 }));
  assert.notEqual(await T.hash([1, 2]), await T.hash([2, 1]));
  assert.equal(await T.sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.throws(() => T.canonical({ x: Infinity })); assert.throws(() => T.canonical({ x: undefined }));
});
test('strict dates, coordinates, event identity and clock flags', () => {
  const r = report(); assert.equal(T.validateReport(r), null);
  assert.ok(T.validateReport({ ...r, lat: 91 }));
  assert.ok(T.validateReport({ ...r, at: '2026-02-30T00:00:00.000Z' }));
  assert.ok(T.validateReport({ ...r, event_key: null }));
  assert.equal(T.validateReport({ ...r, event_key: null }, true), null);
  assert.equal(T.eventKey({ pack_id: 'root-child', subset_of: { pack_id: 'root' } }), 'root');
  assert.equal(T.eventKey({ pack_id: 'root-child' }), 'root-child');
  assert.equal(T.clockSuspect({ at: new Date(Date.now() + 700000).toISOString() }), true);
});
test('bundle integrity, preview deduplication/conflicts/wrong events and size limits', async () => {
  const r = report(), b = await T.makeBundle('event', [r]);
  assert.deepEqual(await T.validateBundle(b.text), b.body);
  assert.equal((await T.preview(b.body, [], 'event'))[0].status, 'new');
  assert.equal((await T.preview(b.body, [r], 'event'))[0].status, 'duplicate');
  assert.equal((await T.preview(b.body, [{ ...r, lon: 92 }], 'event'))[0].status, 'conflict');
  assert.equal((await T.preview(b.body, [], 'event-child'))[0].status, 'wrongEvent');
  await assert.rejects(T.validateBundle(b.text.replace('91.4', '91.5')), /checksum/);
  await assert.rejects(T.validateBundle(' '.repeat(T.MAX_BYTES + 1)), /5 MiB/);
  await assert.rejects(T.makeBundle('event', Array(5001).fill(r)), /envelope/);
});
test('receipt validation rejects malformed and duplicate acknowledgements', () => {
  const receipt = { schema: 'ingito.receipt/1', receipt_id: 'r', bundle_id: 'b', received_at: '2026-01-01T00:00:00.000Z', accepted: [{ report_id: 'id', payload_sha256: 'a'.repeat(64) }], duplicates: [], rejected: [] };
  assert.deepEqual(T.validateReceipt(JSON.stringify(receipt)), receipt);
  assert.throws(() => T.validateReceipt(JSON.stringify({ ...receipt, duplicates: receipt.accepted })));
});

test('repeated IDs are rejected before opening a write transaction', async () => {
  for (const variant of ['conflicting', 'identical', 'invalid']) {
    const first = report();
    const second = variant === 'conflicting' ? { ...first, lon: 92 }
      : variant === 'invalid' ? { ...first, lat: 100 } : { ...first };
    const bundle = await T.makeBundle('event', [report(), first, second]);
    const store = new Store(null);
    let writes = 0;
    store.transaction = async () => { writes++; throw Error('Unexpected transaction'); };
    await assert.rejects(store.importBundle(bundle.body, 'event'), /Duplicate report ID/);
    assert.equal(writes, 0, variant);
  }
});
