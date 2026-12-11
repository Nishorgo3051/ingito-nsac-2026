/* Pure, versioned file contracts. No network or storage side effects. */
(function (root) {
  'use strict';
  const MAX_BYTES = 5 * 1024 * 1024, MAX_REPORTS = 5000;
  const fail = (message) => { throw new Error(message); };
  function canonical(value) {
    if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value);
    if (typeof value === 'number') return Number.isFinite(value) ? JSON.stringify(value) : fail('Nonfinite number');
    if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
    if (value && Object.getPrototypeOf(value) === Object.prototype) {
      return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
    }
    return fail('Not a JSON value');
  }
  async function sha256(text) {
    const digest = await root.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
  }
  const hash = value => sha256(canonical(value));
  const uuid = () => {
    if (root.crypto.randomUUID) return root.crypto.randomUUID();
    const b = root.crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    const s = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
    return `${s.slice(0,8)}-${s.slice(8,12)}-${s.slice(12,16)}-${s.slice(16,20)}-${s.slice(20)}`;
  };
  const str = (v, max = 512) => typeof v === 'string' && v.length > 0 && v.length <= max;
  const hex = v => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
  function date(v) {
    if (typeof v !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(v)) return false;
    const n = Date.parse(v);
    return Number.isFinite(n) && new Date(n).toISOString() === (v.length === 20 ? v.replace('Z', '.000Z') : v);
  }
  function validateReport(r, allowUnassigned = false) {
    if (!r || r.schema !== 'ingito.report/1' || !str(r.id) || !str(r.device_id)) return 'Invalid report identity';
    if (!(str(r.event_key) || (allowUnassigned && r.event_key === null))) return 'Unassigned event';
    if (!(r.pack_id === null || str(r.pack_id)) || !(r.pack_sha256 === null || hex(r.pack_sha256))) return 'Invalid pack provenance';
    if (!['water_here', 'road_cut'].includes(r.type) || !date(r.at)) return 'Invalid observation';
    if (!Number.isFinite(r.lon) || Math.abs(r.lon) > 180 || !Number.isFinite(r.lat) || Math.abs(r.lat) > 90) return 'Invalid coordinates';
    if (!['gps', 'crosshair'].includes(r.placed) || !(r.accuracy_m === null || (Number.isFinite(r.accuracy_m) && r.accuracy_m >= 0))) return 'Invalid position accuracy';
    if (!str(r.source, 4096)) return 'Missing provenance';
    for (const key of ['area', 'hazard', 'via']) if (r[key] !== undefined && (typeof r[key] !== 'string' || r[key].length > 4096)) return 'Invalid report text';
    if (r.satellite !== null && r.satellite !== undefined && (typeof r.satellite !== 'object' || Array.isArray(r.satellite))) return 'Invalid satellite provenance';
    try { if (canonical(r).length > 32000) return 'Report too large'; } catch { return 'Invalid JSON values'; }
    return null;
  }
  function validateWithdrawal(w) {
    return w && w.schema === 'ingito.withdrawal/1' && str(w.id) && str(w.report_id) && hex(w.report_sha256) &&
      str(w.event_key) && str(w.device_id) && date(w.at) ? null : 'Invalid withdrawal';
  }
  function bounded(text) {
    if (typeof text !== 'string' || new TextEncoder().encode(text).length > MAX_BYTES) fail('Transfer exceeds 5 MiB');
    return JSON.parse(text);
  }
  async function makeBundle(event_key, reports, withdrawals = []) {
    const body = { schema: 'ingito.bundle/1', bundle_id: uuid(), event_key, created_at: new Date().toISOString(), reports, withdrawals };
    body.payload_sha256 = await hash(body);
    const text = canonical(body);
    await validateBundle(text);
    return { body, text };
  }
  async function validateBundle(text) {
    const b = bounded(text);
    if (!b || b.schema !== 'ingito.bundle/1' || !str(b.bundle_id) || !str(b.event_key) || !date(b.created_at) ||
        !Array.isArray(b.reports) || !Array.isArray(b.withdrawals) || b.reports.length + b.withdrawals.length > MAX_REPORTS || !hex(b.payload_sha256)) fail('Invalid bundle envelope');
    const { payload_sha256, ...body } = b;
    if (await hash(body) !== payload_sha256) fail('Bundle checksum mismatch');
    return b;
  }
  async function preview(b, existing, event_key) {
    const known = new Map(existing.map(r => [r.id, r]));
    const rows = [], seen = new Set();
    for (const report of b.reports) {
      const error = validateReport(report);
      let status = error ? 'invalid' : (b.event_key !== event_key || report.event_key !== event_key) ? 'wrongEvent' : 'new';
      const digest = error ? null : await hash(report);
      if (status === 'new' && known.has(report.id)) status = await hash(known.get(report.id)) === digest ? 'duplicate' : 'conflict';
      if (seen.has(report?.id)) status = 'invalid';
      seen.add(report?.id);
      rows.push({ report, status, hash: digest, reason: error || status });
    }
    return rows;
  }
  function validateReceipt(text) {
    const r = bounded(text);
    if (!r || r.schema !== 'ingito.receipt/1' || !str(r.receipt_id) || !str(r.bundle_id) || !date(r.received_at) ||
        !Array.isArray(r.accepted) || !Array.isArray(r.duplicates) || !Array.isArray(r.rejected) ||
        r.accepted.length + r.duplicates.length + r.rejected.length > MAX_REPORTS) fail('Invalid receipt');
    const ids = new Set();
    for (const entry of [...r.accepted, ...r.duplicates]) {
      if (!str(entry.report_id) || !hex(entry.payload_sha256) || ids.has(entry.report_id)) fail('Invalid receipt entry');
      ids.add(entry.report_id);
    }
    for (const entry of r.rejected) {
      if (!str(entry.report_id) || !str(entry.reason, 1000)) fail('Invalid rejection');
    }
    return r;
  }
  const api = { MAX_BYTES, MAX_REPORTS, canonical, sha256, hash, uuid, date, validateReport, validateWithdrawal,
    makeBundle, validateBundle, preview, validateReceipt, clockSuspect: r => Date.parse(r.at) > Date.now() + 600000,
    eventKey: pack => pack.subset_of?.pack_id || pack.pack_id };
  root.IngitoTransfer = api;
  if (typeof module !== 'undefined') module.exports = api;
})(globalThis);
