/* Real Edge/Chromium IndexedDB and two isolated devices; no fake storage. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const playwright = require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
test('two-device offline handoff, storage failures, migration, receipts and UI', { timeout: 120000 }, async () => {
  const server = spawn(process.execPath, ['serve.mjs'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT: '18767' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let browser;
  try {
    await once(server.stdout, 'data');
    browser = await playwright.chromium.launch({ headless: true, channel: process.env.BROWSER_CHANNEL || 'msedge' });
    const a = await browser.newContext(), b = await browser.newContext();
    const sender = await a.newPage(), receiver = await b.newPage();
    for (const page of [sender, receiver]) {
      await page.goto('http://localhost:18767/app/');
      await page.waitForFunction(() => typeof IngitoReportStore !== 'undefined' && typeof IngitoTransfer !== 'undefined');
    }
    await a.setOffline(true); await b.setOffline(true);
    const bundle = await sender.evaluate(async () => {
      const T = IngitoTransfer; globalThis.testStore = await IngitoReportStore.open('test-sender');
      const s = testStore;
      const old = { id: 'old', type: 'water_here', lon: 91, lat: 23, at: '2026-01-01T00:00:00.000Z', placed: 'crosshair', accuracy_m: null, pack_id: 'event' };
      await s.migrate(JSON.stringify([old, { bad: true }])); await s.migrate('[]');
      if ((await s.all('reports')).length !== 1 || (await s.all('legacyQuarantine')).length !== 1) throw Error('Migration lost or duplicated records');
      const legacy = (await s.all('reports'))[0];
      if (legacy.event_key !== null || legacy.legacy_id !== 'old') throw Error('Implicit assignment');
      await s.assign(legacy.id, 'event');
      const r = { schema: 'ingito.report/1', id: T.uuid(), event_key: 'event', device_id: await s.deviceId(), pack_id: 'event', pack_sha256: null,
        type: 'road_cut', lon: 91.4, lat: 23, at: '2026-01-01T00:00:00.000Z', accuracy_m: 12, placed: 'gps', source: '<img src=x onerror=alert(1)>', satellite: null };
      await s.save(r); globalThis.testReport = r;
      let aborted = false;
      try { await s.transaction(['reports'], 'readwrite', tx => { tx.objectStore('reports').put({ ...r, id: 'must-not-exist' }); tx.abort(); }); } catch { aborted = true; }
      if (!aborted || await s.get('reports', 'must-not-exist')) throw Error('Transaction abort was not atomic');
      const bad = await IngitoReportStore.open('test-malformed'); await bad.migrate('{broken');
      if ((await bad.all('legacyQuarantine'))[0].raw !== '{broken') throw Error('Raw legacy data lost');
      const interrupted = await IngitoReportStore.open('test-interrupted');
      const real = interrupted.transaction.bind(interrupted);
      interrupted.transaction = (names, mode, action) => real(names, mode, (tx, done, fail) => {
        action(tx, done, fail); if (mode === 'readwrite') tx.abort();
      });
      try { await interrupted.migrate(JSON.stringify([old])); } catch {}
      interrupted.transaction = real;
      if (await interrupted.get('metadata', 'legacy-v1') || (await interrupted.all('reports')).length) throw Error('Interrupted migration partially committed');
      await interrupted.migrate(JSON.stringify([old]));
      if ((await interrupted.all('reports')).length !== 1) throw Error('Migration retry failed');
      const f = await s.prepare('event');
      if ((await s.get('bundles', f.body.bundle_id)).text !== f.text) throw Error('Bundle not frozen');
      return f;
    });
    const receipt = await receiver.evaluate(async ({ body }) => {
      globalThis.testStore = await IngitoReportStore.open('test-receiver'); const s = testStore;
      const snapshot = async () => IngitoTransfer.canonical(await Promise.all(
        ['reports', 'bundles', 'receipts', 'metadata'].map(name => s.all(name))));
      const assertRejectedAtomically = async () => {
        const before = await snapshot();
        const first = body.reports[0];
        for (const reports of [[first, { ...first, lon: 90 }], [{ ...first, lon: 90 }, first], [first, first]]) {
          const bad = await IngitoTransfer.makeBundle('event', reports);
          let error;
          try { await s.importBundle(bad.body, 'event'); } catch (e) { error = e; }
          if (!error?.message.includes('Duplicate report ID')) throw Error('Repeated ID bundle accepted');
          if (await snapshot() !== before) throw Error('Rejected bundle changed storage');
        }
      };
      await assertRejectedAtomically();
      const r = await s.importBundle(body, 'event');
      if (r.accepted.length !== 2) throw Error('Import failed');
      const again = await s.importBundle(body, 'event');
      if (again.duplicates.length !== 2 || (await s.all('reports')).length !== 2) throw Error('Duplicate import');
      await assertRejectedAtomically();
      for (const receipt of [r, again]) {
        const issued = await s.get('receipts', receipt.receipt_id);
        for (const entry of [...issued.body.accepted, ...issued.body.duplicates]) {
          if (entry.payload_sha256 !== await IngitoTransfer.hash(await s.get('reports', entry.report_id))) {
            throw Error('Receipt hash differs from committed record');
          }
        }
      }
      const changed = await IngitoTransfer.makeBundle('event', [{ ...body.reports[0], lon: 90 }]);
      const conflict = await s.importBundle(changed.body, 'event');
      if (conflict.rejected[0].reason !== 'conflict') throw Error('Conflict overwritten');
      let wrong = false; try { await s.importBundle(body, 'event-prefix'); } catch { wrong = true; } if (!wrong) throw Error('Wrong event accepted');
      const before = IngitoTransfer.canonical(await s.all('reports'));
      await s.review(body.reports[0].id, 'disputed', 'Needs checking');
      if (IngitoTransfer.canonical(await s.all('reports')) !== before) throw Error('Review mutated report');
      return r;
    }, bundle);
    const withdrawal = await sender.evaluate(async receipt => {
      const s = testStore;
      let rejected = false;
      try { await s.applyReceipt({ ...receipt, bundle_id: 'unknown' }); } catch { rejected = true; } if (!rejected) throw Error('Unknown receipt accepted');
      rejected = false; try { await s.applyReceipt({ ...receipt, accepted: receipt.accepted.map(x => ({ ...x, payload_sha256: '0'.repeat(64) })) }); } catch { rejected = true; } if (!rejected) throw Error('Wrong hash accepted');
      await s.applyReceipt(receipt);
      if (!(await s.all('receipts')).some(x => x.direction === 'received')) throw Error('Receipt not saved');
      await s.remove(testReport.id);
      if (!await s.get('reports', testReport.id)) throw Error('Transferred original deleted');
      const result = await s.prepare('event');
      if (result.body.withdrawals.length !== 1) throw Error('Withdrawal missing');
      return result;
    }, receipt);
    await receiver.evaluate(async bundle => {
      await testStore.importBundle(bundle.body, 'event');
      await testStore.importBundle(bundle.body, 'event');
      testStore.db.close();
      globalThis.testStore = await IngitoReportStore.open('test-receiver');
      const requests = (await testStore.all('metadata')).filter(x => x.id.startsWith('withdrawal-request:'));
      if (requests.length !== 1) throw Error('Expected one persistent request');
      const original = bundle.body.reports.find(r => r.id === requests[0].value.report_id);
      if (IngitoTransfer.canonical(await testStore.get('reports', original.id)) !== IngitoTransfer.canonical(original)) throw Error('Original changed');
      await testStore.put('metadata', { id: 'withdrawal:' + original.id, value: requests[0].value });
      if ((await testStore.prepare('event')).body.withdrawals.length) throw Error('External or legacy withdrawal forwarded');
    }, withdrawal);
    // Exercise UI with real store, untrusted provenance, localised labels and download fallback.
    await receiver.evaluate(async () => {
      document.body.replaceChildren(); const host = document.createElement('section'); document.body.append(host);
      await IngitoReportUI.render(host, { lang: 'en', store: testStore, event: 'event', drafts: new Map(), error: false, refresh: async () => {} });
    });
    assert.equal(await receiver.getByRole('button', { name: 'Prepare report bundle', exact: true }).count(), 1);
    assert.equal(await receiver.locator('input[type=file]').count(), 2);
    assert.equal(await receiver.getByText('Unverified withdrawal request. Review the original observation.', { exact: true }).count(), 1);
    assert.equal(await receiver.getByText('Withdrawn', { exact: true }).count(), 0);
    assert.equal(await receiver.locator('img').count(), 0);
    await receiver.locator('input[type=file]').first().setInputFiles({ name: 'bundle.json', mimeType: 'application/json', buffer: Buffer.from(bundle.text) });
    await receiver.getByRole('button', { name: 'Confirm import', exact: true }).waitFor();
    assert.equal(await receiver.getByText('Duplicate: 2', { exact: true }).count(), 1);
    await receiver.getByRole('button', { name: 'Confirm import', exact: true }).click();
    await receiver.getByText('Import committed. Download the receipt to return to the sender.', { exact: true }).waitFor();
    await receiver.getByRole('button', { name: 'Prepare report bundle', exact: true }).click();
    await receiver.getByText('Prepared for handoff — not received.', { exact: true }).waitFor();
    await receiver.evaluate(async () => {
      document.body.replaceChildren(); const host = document.createElement('section'); document.body.append(host);
      await IngitoReportUI.render(host, { lang: 'bn', store: testStore, event: 'event', drafts: new Map(), error: false, refresh: async () => {} });
    });
    assert.equal(await receiver.getByRole('button', { name: 'রিপোর্টের ফাইল তৈরি করুন', exact: true }).count(), 1);
    // Actual application capture and offline reload.
    await a.setOffline(false);
    const app = await a.newPage(); await app.goto('http://localhost:18767/app/');
    await app.waitForFunction(() => typeof state !== 'undefined' && reportStore !== null);
    await app.evaluate(async () => {
      const text = await (await fetch('../packs/feni-2024-08-21.pack.json')).text();
      openPack(text, { key: 'device' }); await cachePack(text);
      // Interior and wet control from the same source polygon in the August 2024 Feni pack.
      const initialView = state.view;
      const initialFlood = state.layers.flood;
      for (const [lon, lat, wet] of [[91.4616499, 23.12834, false], [91.46370, 23.12816, true]]) {
        state.view = viewAt(lon, lat, 600);
        const pixel = flood => {
          state.layers.flood = flood;
          draw();
          return ctx.getImageData(canvas.width >> 1, canvas.height >> 1, 1, 1).data.join(',');
        };
        if ((pixel(false) !== pixel(true)) !== wet) throw Error('Feni flood shading mismatch at ' + lon);
        await addReport('water_here');
        const saved = await reportStore.get('reports', state.lastId);
        if (saved.satellite.radar_saw_water !== wet) throw Error('Feni capture mismatch at ' + lon);
        await undoLast();
      }
      state.view = initialView;
      state.layers.flood = initialFlood;
      await addReport('water_here');
      if (!state.reports.length || !state.note.args.stored) throw Error('Capture not durable');
      openPanel('reports'); exportReports();
      const exportValue = JSON.parse(document.querySelector('#export-out textarea').value);
      if (exportValue.features[0].properties.observation !== 'water_here') throw Error('GeoJSON regression');
      const before = state.reports.length;
      await readTexts('INGITO1 R 23.10060,91.47520 20261011T1804Z G12');
      await readTexts('INGITO1 R 23.10060,91.47520 20261011T1804Z G12');
      if (state.reports.length !== before + 1 || state.reports.find(r => r.via === 'sms').satellite !== null) throw Error('SMS regression');
      await addReport('road_cut'); const undoId = state.lastId; await undoLast();
      if (state.reports.some(r => r.id === undoId)) throw Error('Undo regression');
      // Simulate an old installation that retained ownership after undo.
      const T = IngitoTransfer;
      await reportStore.put('metadata', { id: 'owned:' + undoId, value: true });
      const remote = { ...state.reports[0], id: undoId, device_id: T.uuid() };
      const request = { schema: 'ingito.withdrawal/1', id: T.uuid(), report_id: remote.id,
        report_sha256: await T.hash(remote), event_key: remote.event_key,
        device_id: remote.device_id, at: new Date().toISOString() };
      const incoming = await T.makeBundle(remote.event_key, [remote], [request]);
      await reportStore.importBundle(incoming.body, remote.event_key);
      await reportStore.save(remote); // An identical retry must not confer ownership.
      await reloadReports();
      if (reportOwned.has(remote.id)) throw Error('Imported report inherited ownership');
      if (!state.reports.some(r => r.id === remote.id)) throw Error('Request hid the observation');
      await reportStore.review(remote.id, 'disputed', 'Verify with sender');
      try {
        await reportStore.remove(remote.id);
        throw Error('Coordinator withdrew an imported report');
      } catch (error) {
        if (!error.message.includes('originating device')) throw error;
      }
      if ((await reportStore.prepare(remote.event_key)).body.withdrawals.length) throw Error('Request forwarded');
      const [west, south, east, north] = state.pack.coverage.bbox;
      state.fix = { lon: (west + east) / 2, lat: (south + north) / 2, accuracy: 15, timestamp: Date.now() };
      if (!gpsHere()) throw Error('Fresh in-pack GPS ignored');
      state.fix.timestamp -= 61000;
      const crosshair = unproject(canvas.width / 2, canvas.height / 2);
      await addReport('road_cut');
      const staleCapture = await reportStore.get('reports', state.lastId);
      if (staleCapture.placed !== 'crosshair' || staleCapture.accuracy_m !== null ||
          staleCapture.lon !== Number(crosshair[0].toFixed(6)) || staleCapture.lat !== Number(crosshair[1].toFixed(6))) {
        throw Error('Expired GPS used for capture');
      }
      state.fix = null;
      const originalPack = state.pack;
      state.pack = { ...state.pack, pack_id: state.pack.pack_id + '-unrelated' }; splitReports();
      if (state.reports.length) throw Error('Prefix matching regression');
      state.pack = originalPack; splitReports();
    });
    // The index fingerprint describes these bytes correctly, but the candidate map is invalid.
    await app.evaluate(async () => {
      const previous = await cachedPack(), id = state.pack.pack_id;
      const damaged = JSON.stringify({ ...JSON.parse(previous), coverage: { bbox: [91, 23, 90, 22] } });
      const url = new URL('invalid-update.pack.json', location.href).href;
      await keepCopy(url, previous);
      const download = downloadText;
      try {
        downloadText = async () => damaged;
        const button = document.createElement('button'), out = document.createElement('p');
        Object.assign(button.dataset, { pack: url, id, code: await fingerprintOf(damaged) });
        await getPack(button, out);
        if (button.disabled || !out.textContent.includes('coverage') || state.packText !== previous ||
            await cachedPack() !== previous || await storedCopy(url) !== previous) throw Error('Bad update replaced usable pack');
      } finally { downloadText = download; }
    });
    // One imported observation on the first of two segments. Drive the real review controls.
    const roadId = await app.evaluate(async () => {
      const nodes = [[91.4, 23], [91.401, 23], [91.402, 23]];
      const shelter = { lon: nodes[2][0], lat: 23, kind: 'school', name: 'Test shelter' };
      state.network = roadNetwork({ context: { roads: [{ coords: nodes }], shelters: [shelter] } });
      const r = { ...state.reports[0], id: IngitoTransfer.uuid(), device_id: IngitoTransfer.uuid(),
        type: 'road_cut', lon: 91.4005, lat: 23 };
      const bundle = await IngitoTransfer.makeBundle(r.event_key, [r]);
      await reportStore.importBundle(bundle.body, r.event_key);
      await reloadReports();
      state.route = findRoute(nodes[0]);
      if (!state.route.needsFieldCheck || findRoute(nodes[1]).needsFieldCheck) throw Error('Warning not scoped to affected route');
      updateReadout();
      openPanel('reports');
      return r.id;
    });
    const box = app.getByRole('group', { name: roadId, exact: true });
    const closure = box.getByRole('checkbox', { name: /Exclude this segment/ });
    const review = box.getByRole('button', { name: 'Record review' });
    const originalRoad = await app.evaluate(id => reportStore.get('reports', id), roadId);
    assert.ok(await closure.isDisabled());
    assert.match(await app.locator('#r-shelter').innerText(), /Check conditions before travel/);
    await box.getByRole('combobox').selectOption('corroborated');
    await review.click();
    await app.waitForFunction(id => reportStore.all('reviews').then(rows => rows.some(r => r.report_id === id)), roadId);
    assert.ok(await app.evaluate(() => state.route.needsFieldCheck && state.route.path.length === 3));
    await closure.check();
    await review.click();
    await app.waitForFunction(() => state.route.none === 'cut');
    await a.setOffline(true);
    await app.evaluate(() => openPanel('reports'));
    const stamp = box.locator('time');
    await stamp.waitFor();
    const firstConfirmation = await stamp.getAttribute('datetime');
    assert.ok(Number.isFinite(Date.parse(firstConfirmation)));
    await review.click();
    await app.waitForFunction(({ id, first }) => {
      const field = [...document.querySelectorAll('fieldset')].find(f => f.querySelector('legend')?.textContent === id);
      return Date.parse(field?.querySelector('time')?.dateTime) > Date.parse(first);
    }, { id: roadId, first: firstConfirmation });
    const savedConfirmation = await stamp.getAttribute('datetime');
    await app.evaluate(() => openPanel('reports'));
    assert.equal(await stamp.getAttribute('datetime'), savedConfirmation);
    assert.ok(await app.evaluate(() => {
      const { closed } = reportedRoadLinks(state.network);
      return closed.size === 2 && closed.has(state.network.links[0][0]) &&
        closed.has(state.network.links[1].find(link => link.to === 0)) && Boolean(findRoute(state.network.nodes[1]).path);
    }));
    await box.getByRole('combobox').selectOption('disputed');
    assert.ok(await closure.isDisabled());
    await review.click();
    await app.waitForFunction(() => state.route.needsFieldCheck && state.route.path.length === 3);
    assert.equal(await stamp.isVisible(), false);
    assert.deepEqual(await app.evaluate(id => reportStore.get('reports', id), roadId), originalRoad);
    await app.waitForFunction(() => navigator.serviceWorker.controller !== null);
    // A broken newer embedded build must also fall back to the last usable pack on offline boot.
    await app.addInitScript(() => { globalThis.INGITO_PACK_TEXT = JSON.stringify({
      pack_id: 'feni-2024-08-21', built_at: '2099-01-01', format: 'ingito.pack/1'
    }); });
    await app.reload();
    await app.waitForFunction(() => state.pack && state.reports.length > 0);
    assert.ok(await app.evaluate(async () => state.pack.pack_id === 'feni-2024-08-21' && state.packText === await cachedPack()));
    const result = await app.evaluate(async () => {
      const count = state.reports.length; await undoLast();
      const original = reportStore.save; reportStore.save = async () => { throw Error('simulated storage denial'); };
      await addReport('road_cut'); reportStore.save = original;
      if (state.note.args.stored || reportDrafts.size !== 1) throw Error('Failed save falsely acknowledged');
      openPanel('reports'); return count;
    });
    assert.ok(result > 0);
    await app.getByRole('button', { name: 'Retry saving drafts', exact: true }).click();
    await app.waitForFunction(() => reportDrafts.size === 0);
    await app.setViewportSize({ width: 360, height: 740 });
    await app.evaluate(() => { state.lang = 'bn'; applyLang(); openPanel('reports'); });
    await app.getByRole('button', { name: 'রিপোর্টের ফাইল তৈরি করুন', exact: true }).waitFor();
    assert.ok(await app.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  } finally { if (browser) await browser.close(); server.kill(); }
});
