/* IndexedDB writes resolve only after commit. Hashing occurs outside transactions. */
(function (root) {
  'use strict';
  const T = root.IngitoTransfer;
  const STORES = ['reports', 'bundles', 'receipts', 'reviews', 'metadata', 'legacyQuarantine'];
  function open(name = 'ingito-preview-field-reports') {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => STORES.forEach(s => request.result.createObjectStore(s, { keyPath: 'id' }));
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('Database upgrade blocked; close other Ingito tabs'));
      request.onsuccess = () => { request.result.onversionchange = () => request.result.close(); resolve(new Store(request.result)); };
    });
  }
  class Store {
    constructor(db) { this.db = db; }
    transaction(names, mode, action) {
      return new Promise((resolve, reject) => {
        const tx = this.db.transaction(names, mode);
        let result, failure;
        tx.oncomplete = () => resolve(result);
        tx.onabort = () => reject(failure || tx.error || new Error('Storage transaction aborted'));
        tx.onerror = () => {};
        try { action(tx, value => { result = value; }, error => { failure = error; tx.abort(); }); }
        catch (error) { failure = error; tx.abort(); }
      });
    }
    all(name) { return this.transaction([name], 'readonly', (tx, done) => { tx.objectStore(name).getAll().onsuccess = e => done(e.target.result); }); }
    get(name, id) { return this.transaction([name], 'readonly', (tx, done) => { tx.objectStore(name).get(id).onsuccess = e => done(e.target.result); }); }
    put(name, record) { return this.transaction([name], 'readwrite', tx => tx.objectStore(name).put(record)); }
    async deviceId() {
      const candidate = T.uuid();
      return this.transaction(['metadata'], 'readwrite', (tx, done) => {
        const store = tx.objectStore('metadata');
        store.get('device').onsuccess = e => { const id = e.target.result?.value || candidate; store.put({ id: 'device', value: id }); done(id); };
      });
    }
    async migrate(raw) {
      if (await this.get('metadata', 'legacy-v1')) return;
      const reports = [], quarantine = [];
      let parsed;
      try { parsed = raw === null ? [] : JSON.parse(raw); if (!Array.isArray(parsed)) throw Error('Legacy value is not an array'); }
      catch (e) { quarantine.push({ id: 'legacy-raw', raw, reason: e.message }); parsed = []; }
      for (let i = 0; i < parsed.length; i++) {
        const old = parsed[i];
        // Overflowing JSON exponents must reach quarantine, not stop migration.
        const id = 'legacy-' + await T.sha256(JSON.stringify({ index: i, raw: old }));
        const report = old && typeof old === 'object' ? { ...old, schema: 'ingito.report/1', id, legacy_id: old.id ?? null,
          event_key: null, pack_id: old.pack_id || null, pack_sha256: null, device_id: 'legacy-unknown',
          source: old.source || 'legacy field observation', accuracy_m: old.accuracy_m ?? null, satellite: old.satellite ?? null } : null;
        const reason = T.validateReport(report, true);
        if (reason) quarantine.push({ id, raw: old, reason }); else reports.push(report);
      }
      await this.transaction(['reports', 'metadata', 'legacyQuarantine'], 'readwrite', tx => {
        const meta = tx.objectStore('metadata');
        meta.get('legacy-v1').onsuccess = e => {
          if (e.target.result) return;
          reports.forEach(r => { tx.objectStore('reports').add(r); meta.put({ id: 'owned:' + r.id, value: true }); });
          quarantine.forEach(r => tx.objectStore('legacyQuarantine').put(r));
          meta.put({ id: 'legacy-v1', raw, migrated_at: new Date().toISOString() });
        };
      });
    }
    async save(report) {
      const error = T.validateReport(report); if (error) throw Error(error);
      return this.transaction(['reports', 'metadata'], 'readwrite', (tx, done, fail) => {
        const s = tx.objectStore('reports');
        s.get(report.id).onsuccess = e => {
          if (e.target.result && T.canonical(e.target.result) !== T.canonical(report)) return fail(Error('Report ID conflict'));
          if (e.target.result) return;
          s.add(report);
          tx.objectStore('metadata').put({ id: 'owned:' + report.id, value: true });
        };
      });
    }
    async assign(id, event_key) {
      return this.transaction(['reports', 'metadata'], 'readwrite', (tx, done, fail) => {
        tx.objectStore('reports').get(id).onsuccess = e => {
          const r = e.target.result;
          if (!r || r.event_key !== null) return fail(Error('Only unassigned legacy reports may be assigned'));
          tx.objectStore('metadata').put({ id: 'assignment:' + id, original: r, event_key });
          tx.objectStore('reports').put({ ...r, event_key });
        };
      });
    }
    async prepare(event_key) {
      const reports = (await this.all('reports')).filter(r => r.event_key === event_key);
      const withdrawals = (await this.all('metadata')).filter(r => r.id.startsWith('local-withdrawal:') && r.value.event_key === event_key).map(r => r.value);
      const bundle = await T.makeBundle(event_key, reports, withdrawals);
      await this.transaction(['reports', 'bundles'], 'readwrite', (tx, done, fail) => {
        tx.objectStore('reports').getAll().onsuccess = e => {
          const current = e.target.result.filter(r => r.event_key === event_key);
          if (T.canonical(current) !== T.canonical(reports)) return fail(Error('Reports changed; prepare again'));
          tx.objectStore('bundles').add({ id: bundle.body.bundle_id, direction: 'out', text: bundle.text, body: bundle.body });
        };
      });
      return bundle;
    }
    async remove(id) {
      const r = await this.get('reports', id); if (!r) return;
      const withdrawal = { schema: 'ingito.withdrawal/1', id: T.uuid(), report_id: id, report_sha256: await T.hash(r), event_key: r.event_key,
        device_id: r.device_id, at: new Date().toISOString() };
      return this.transaction(['reports', 'bundles', 'metadata'], 'readwrite', (tx, done, fail) => {
        const metadata = tx.objectStore('metadata');
        const owned = metadata.get('owned:' + id);
        const current = tx.objectStore('reports').get(id);
        tx.objectStore('bundles').getAll().onsuccess = e => {
          if (!current.result) return;
          if (!owned.result?.value) return fail(Error('Only the originating device can withdraw a report; record a review instead'));
          if (T.canonical(current.result) !== T.canonical(r)) return fail(Error('Report changed; review again'));
          const transferred = e.target.result.some(b => b.body?.reports.some(x => x.id === id));
          metadata.delete('road-closure:' + id);
          if (transferred) metadata.put({ id: 'local-withdrawal:' + id, value: withdrawal });
          else {
            tx.objectStore('reports').delete(id);
            metadata.delete('owned:' + id);
          }
        };
      });
    }
    async importBundle(bundle, event_key) {
      bundle = await T.validateBundle(T.canonical(bundle));
      if (bundle.event_key !== event_key) throw Error('Wrong event');
      // A repeated ID could replace the hash of the record selected for insertion.
      // Reject the entire envelope before hashing or opening a write transaction.
      const reportIds = new Set();
      for (const r of bundle.reports) {
        if (typeof r?.id !== 'string') continue;
        if (reportIds.has(r.id)) throw Error('Duplicate report ID');
        reportIds.add(r.id);
      }
      // Preview is repeated inside the write transaction to prevent stale-preview races.
      const hashes = new Map();
      for (const r of bundle.reports) if (!T.validateReport(r)) hashes.set(r.id, await T.hash(r));
      const receipt = { schema: 'ingito.receipt/1', receipt_id: T.uuid(), bundle_id: bundle.bundle_id,
        received_at: new Date().toISOString(), accepted: [], duplicates: [], rejected: [] };
      await this.transaction(['reports', 'bundles', 'receipts', 'metadata'], 'readwrite', (tx, done, fail) => {
        const records = tx.objectStore('reports');
        tx.objectStore('bundles').get(bundle.bundle_id).onsuccess = e => {
          if (e.target.result && T.canonical(e.target.result.body) !== T.canonical(bundle)) return fail(Error('Bundle ID conflict'));
          const seen = new Set();
          for (const r of bundle.reports) {
            const reason = T.validateReport(r) || (bundle.event_key !== event_key || r.event_key !== event_key ? 'wrongEvent' : null) || (seen.has(r.id) ? 'Repeated ID' : null);
            seen.add(r?.id);
            if (reason) { receipt.rejected.push({ report_id: String(r?.id || 'invalid'), reason }); continue; }
            records.get(r.id).onsuccess = ev => {
              const old = ev.target.result, entry = { report_id: r.id, payload_sha256: hashes.get(r.id) };
              if (!old) {
                // Older versions left ownership behind after undo.
                tx.objectStore('metadata').delete('owned:' + r.id);
                records.add(r);
                receipt.accepted.push(entry);
              }
              else if (T.canonical(old) === T.canonical(r)) receipt.duplicates.push(entry);
              else receipt.rejected.push({ report_id: r.id, reason: 'conflict' });
            };
          }
          // Queue finalization after report requests (their callbacks may enqueue inserts).
          records.getAll().onsuccess = ev => {
            const known = new Map([...ev.target.result, ...bundle.reports.filter(r => !T.validateReport(r) && r.event_key === event_key)].map(r => [r.id, r]));
            const requestIds = new Set();
            for (const w of bundle.withdrawals) {
              if (requestIds.has(w?.id)) return fail(Error('Repeated withdrawal request ID'));
              requestIds.add(w?.id);
              if (T.validateWithdrawal(w) || w.event_key !== event_key || bundle.event_key !== event_key) return fail(Error('Invalid or wrong-event withdrawal'));
              const report = known.get(w.report_id);
              if (!report || report.device_id !== w.device_id || hashes.get(w.report_id) !== w.report_sha256 || receipt.rejected.some(x => x.report_id === w.report_id)) return fail(Error('Withdrawal does not match original report'));
              const meta = tx.objectStore('metadata');
              const id = 'withdrawal-request:' + w.id;
              meta.get(id).onsuccess = event => {
                const previous = event.target.result;
                if (previous && T.canonical(previous.value) !== T.canonical(w)) return fail(Error('Withdrawal request ID conflict'));
                if (!previous) meta.put({ id, value: w });
              };
            }
            if (!e.target.result) tx.objectStore('bundles').add({ id: bundle.bundle_id, direction: 'in', body: bundle });
            tx.objectStore('receipts').put({ id: receipt.receipt_id, direction: 'issued', body: receipt });
          };
        };
      });
      return receipt;
    }
    async applyReceipt(receipt) {
      receipt = T.validateReceipt(T.canonical(receipt));
      const saved = await this.get('bundles', receipt.bundle_id);
      if (!saved || saved.direction !== 'out') throw Error('Unknown exported bundle');
      const hashes = new Map(await Promise.all(saved.body.reports.map(async r => [r.id, await T.hash(r)])));
      for (const e of [...receipt.accepted, ...receipt.duplicates]) if (hashes.get(e.report_id) !== e.payload_sha256) throw Error('Receipt does not match exported report');
      for (const e of receipt.rejected) if (!hashes.has(e.report_id)) throw Error('Unknown rejected report');
      await this.transaction(['receipts'], 'readwrite', (tx, done, fail) => {
        const s = tx.objectStore('receipts');
        s.get(receipt.receipt_id).onsuccess = e => {
          if (e.target.result && T.canonical(e.target.result.body) !== T.canonical(receipt)) return fail(Error('Receipt ID conflict'));
          s.put({ id: receipt.receipt_id, direction: 'received', body: receipt });
        };
      });
    }
    async review(report_id, status, reason = '', segment = null) {
      if (!['pending', 'corroborated', 'disputed'].includes(status) || typeof reason !== 'string' || reason.length > 1000) throw Error('Invalid review');
      return this.transaction(['reports', 'reviews', 'metadata'], 'readwrite', (tx, done, fail) => {
        const metadata = tx.objectStore('metadata');
        const withdrawn = metadata.get('local-withdrawal:' + report_id);
        tx.objectStore('reports').get(report_id).onsuccess = e => {
          const report = e.target.result;
          if (!report) return fail(Error('Unknown report'));
          if (segment !== null && (report.type !== 'road_cut' || status !== 'corroborated' || withdrawn.result ||
            typeof segment !== 'string' || !segment.length)) return fail(Error('Invalid road closure'));
          const at = new Date().toISOString();
          tx.objectStore('reviews').add({ id: T.uuid(), report_id, status, reason, segment, at });
          const id = 'road-closure:' + report_id;
          if (segment === null) metadata.delete(id);
          else metadata.put({ id, value: segment, at });
          done(at);
        };
      });
    }
  }
  root.IngitoReportStore = { open, Store, STORES };
  if (typeof module !== 'undefined') module.exports = root.IngitoReportStore;
})(globalThis);
