/* DOM-only handoff controls: imported strings are never HTML. */
(function (root) {
  'use strict';
  const WORDS = {
    en: {
      confirmedAt: 'Last confirmed on this device', confirmAgain: 'To reconfirm, check current road conditions, leave the box checked and record the review.',
      closeRoad: 'Exclude this segment from routes on this device', noSegment: 'No nearby segment matched in this pack.',
      roadCheck: 'Road cut reported. Check current conditions before confirming a closure.',
      title: 'Coordinator handoff', prepare: 'Prepare report bundle', receive: 'Choose report bundle', receipt: 'Choose receipt',
      confirm: 'Confirm import', failed: 'Could not complete the operation. Nothing is acknowledged. Check the file, event and device storage, then retry.',
      busy: 'Checking and saving…', ready: 'Prepared for handoff — not received.', imported: 'Import committed. Download the receipt to return to the sender.',
      acknowledged: 'Matching exported reports acknowledged by receipt.', disclaimer: 'Receipts are unauthenticated acknowledgements, not signatures. Files contain locations. Share only with your team.',
      recovery: 'Browser data can be cleared or evicted. Keep exported bundles and receipts on another device. Legacy SMS has no sender identity or delivery receipts.',
      draft: 'Not saved — keep this page open.', retry: 'Retry saving drafts', exportDraft: 'Export unsaved drafts', storage: 'Report storage is unavailable or a write failed.',
      new: 'New', duplicate: 'Duplicate', conflict: 'Conflict', invalid: 'Invalid', wrongEvent: 'Wrong event', withdrawals: 'Withdrawals',
      saved: 'Saved on this device', received: 'Receipt received', pending: 'Pending', corroborated: 'Corroborated', disputed: 'Disputed',
      review: 'Record review', reason: 'Review reason (optional)', assign: 'Assign this legacy report to the open event', unassigned: 'Unassigned legacy reports',
      quarantine: 'Export legacy recovery data', frozen: 'Prepared bundles (download unchanged)', receipts: 'Download issued receipts', empty: 'No saved reports for this event.',
      clock: 'Device clock may be ahead', withdrawn: 'Withdrawn', unknown: 'Sender unknown', file: 'Download file', invalidWithdrawal: 'Invalid withdrawal; import blocked',
    },
    bn: {
      confirmedAt: 'এই ডিভাইসে সর্বশেষ নিশ্চিত করা হয়েছে', confirmAgain: 'আবার নিশ্চিত করতে রাস্তার বর্তমান অবস্থা যাচাই করুন, টিক চিহ্ন রেখে পর্যালোচনা সংরক্ষণ করুন।',
      closeRoad: 'এই ডিভাইসে পথ নির্ধারণের সময় রাস্তার এই অংশ বাদ দিন', noSegment: 'এই প্যাকে কাছাকাছি রাস্তার কোনো অংশ মেলেনি।',
      roadCheck: 'রাস্তা কেটে যাওয়ার খবর আছে। বন্ধ নিশ্চিত করার আগে বর্তমান অবস্থা যাচাই করুন।',
      title: 'সমন্বয়কারীর কাছে হস্তান্তর', prepare: 'রিপোর্টের ফাইল তৈরি করুন', receive: 'রিপোর্টের ফাইল বাছুন', receipt: 'প্রাপ্তিস্বীকার বাছুন',
      confirm: 'আমদানি নিশ্চিত করুন', failed: 'কাজটি সম্পন্ন হয়নি। কোনো প্রাপ্তিস্বীকার দেওয়া হয়নি। ফাইল, ঘটনা ও স্টোরেজ পরীক্ষা করে আবার চেষ্টা করুন।',
      busy: 'পরীক্ষা ও সংরক্ষণ চলছে…', ready: 'হস্তান্তরের জন্য তৈরি — এখনও প্রাপ্তি নিশ্চিত নয়।', imported: 'আমদানি সংরক্ষিত হয়েছে। প্রেরককে ফেরত দিতে প্রাপ্তিস্বীকার নামান।',
      acknowledged: 'মিলে যাওয়া রপ্তানি করা রিপোর্টের প্রাপ্তি স্বীকার করা হয়েছে।', disclaimer: 'প্রাপ্তিস্বীকারের পরিচয় যাচাই করা হয়নি; এটি স্বাক্ষর নয়। ফাইলে অবস্থান আছে। শুধু দলের সঙ্গে ভাগ করুন।',
      recovery: 'ব্রাউজারের তথ্য মুছে যেতে পারে। অন্য ডিভাইসে রিপোর্ট ও প্রাপ্তিস্বীকার রাখুন। পুরোনো SMS-এ প্রেরকের পরিচয় বা প্রাপ্তিস্বীকার নেই।',
      draft: 'সংরক্ষিত হয়নি — পৃষ্ঠাটি খোলা রাখুন।', retry: 'আবার সংরক্ষণ করুন', exportDraft: 'অসংরক্ষিত রিপোর্ট রপ্তানি করুন', storage: 'রিপোর্ট স্টোরেজ নেই অথবা সংরক্ষণ ব্যর্থ হয়েছে।',
      new: 'নতুন', duplicate: 'পুনরাবৃত্ত', conflict: 'অমিল', invalid: 'অবৈধ', wrongEvent: 'ভিন্ন ঘটনা', withdrawals: 'প্রত্যাহার',
      saved: 'এই ডিভাইসে সংরক্ষিত', received: 'প্রাপ্তিস্বীকার এসেছে', pending: 'অপেক্ষমাণ', corroborated: 'সমর্থিত', disputed: 'বিতর্কিত',
      review: 'পর্যালোচনা রাখুন', reason: 'পর্যালোচনার কারণ (ঐচ্ছিক)', assign: 'এই পুরোনো রিপোর্ট খোলা ঘটনার সঙ্গে যুক্ত করুন', unassigned: 'ঘটনা নির্ধারিত নয় এমন পুরোনো রিপোর্ট',
      quarantine: 'পুরোনো তথ্য উদ্ধারের ফাইল নামান', frozen: 'তৈরি ফাইল (অপরিবর্তিত নামান)', receipts: 'প্রাপ্তিস্বীকার নামান', empty: 'এই ঘটনার সংরক্ষিত রিপোর্ট নেই।',
      clock: 'ডিভাইসের সময় এগিয়ে থাকতে পারে', withdrawn: 'প্রত্যাহৃত', unknown: 'প্রেরক অজানা', file: 'ফাইল নামান', invalidWithdrawal: 'অবৈধ প্রত্যাহার; আমদানি বন্ধ',
    },
  };
  const urls = new Set();
  function cleanup() { for (const url of urls) URL.revokeObjectURL(url); urls.clear(); }
  function node(tag, text, parent) { const e = document.createElement(tag); if (text) e.textContent = text; if (parent) parent.append(e); return e; }
  function download(parent, text, name, label) {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' })); urls.add(url);
    const a = node('a', label, parent); a.className = 'btn wide'; a.href = url; a.download = name;
    const fallback = node('details', '', parent); node('summary', label + ' (JSON)', fallback);
    const area = node('textarea', '', fallback); area.value = text; area.readOnly = true; area.setAttribute('aria-label', label + ' JSON');
  }
  async function render(host, ctx) {
    cleanup();
    const w = WORDS[ctx.lang] || WORDS.en, T = root.IngitoTransfer, store = ctx.store;
    node('h3', w.title, host);
    node('p', w.disclaimer, host); node('p', w.recovery, host);
    const say = node('p', '', host); say.setAttribute('role', 'status'); say.setAttribute('aria-live', 'polite');
    const output = node('div', '', host);
    const button = (label, fn, parent = host) => {
      const b = node('button', label, parent); b.type = 'button'; b.className = 'btn wide';
      b.onclick = async () => {
        b.disabled = true; say.textContent = w.busy;
        try { await fn(); } catch (e) { say.textContent = w.failed; }
        finally { b.disabled = false; }
      }; return b;
    };
    if (ctx.error) node('p', w.storage, host).setAttribute('role', 'alert');
    if (ctx.drafts.size) {
      node('p', w.draft, host).setAttribute('role', 'alert');
      button(w.retry, async () => { for (const r of [...ctx.drafts.values()]) await ctx.retry(r); await ctx.refresh(); });
      button(w.exportDraft, async () => { download(output, JSON.stringify([...ctx.drafts.values()], null, 2), 'ingito-unsaved-drafts.json', w.exportDraft); say.textContent = w.draft; });
    }
    if (!store) return;
    try {
      const [reports, bundles, receipts, reviews, metadata, quarantine] = await Promise.all(['reports', 'bundles', 'receipts', 'reviews', 'metadata', 'legacyQuarantine'].map(s => store.all(s)));
      if (!host.isConnected) return;
      const mine = reports.filter(r => r.event_key === ctx.event);
      button(w.prepare, async () => {
        const bundle = await store.prepare(ctx.event);
        download(output, bundle.text, 'ingito-' + bundle.body.bundle_id + '.json', w.file);
        say.textContent = w.ready;
      }).disabled = !mine.length;
      function choose(label, action) {
        const lab = node('label', label, host), input = node('input', '', lab);
        input.type = 'file'; input.accept = '.json,application/json';
        input.onchange = async () => {
          say.textContent = w.busy;
          try {
            const file = input.files[0]; if (!file) return;
            if (file.size > T.MAX_BYTES) throw Error('Too large');
            await action(await file.text());
          } catch { say.textContent = w.failed; }
          finally { input.value = ''; }
        };
      }
      choose(w.receive, async text => {
        const b = await T.validateBundle(text), rows = await T.preview(b, await store.all('reports'), ctx.event);
        output.replaceChildren();
        for (const status of ['new', 'duplicate', 'conflict', 'invalid', 'wrongEvent']) node('p', w[status] + ': ' + rows.filter(r => r.status === status).length, output);
        node('p', w.withdrawals + ': ' + b.withdrawals.length, output);
        const detail = node('ul', '', output);
        rows.forEach(row => node('li', String(row.report?.id || '?') + ' — ' + w[row.status], detail));
        const invalid = b.withdrawals.some(x => T.validateWithdrawal(x));
        if (invalid) node('p', w.invalidWithdrawal, output);
        const confirm = button(w.confirm, async () => {
          const receipt = await store.importBundle(b, ctx.event);
          confirm.remove();
          download(output, T.canonical(receipt), 'ingito-receipt-' + receipt.receipt_id + '.json', w.receipts);
          say.textContent = w.imported;
          // Refresh map state without destroying the receipt download or its focus.
          await ctx.refresh(false);
        }, output);
        confirm.disabled = invalid || b.event_key !== ctx.event;
        say.textContent = '';
      });
      choose(w.receipt, async text => { await store.applyReceipt(T.validateReceipt(text)); say.textContent = w.acknowledged; });
      node('h4', w.frozen, host);
      for (const b of bundles.filter(b => b.direction === 'out' && b.body.event_key === ctx.event)) download(host, b.text, 'ingito-' + b.id + '.json', b.id);
      for (const r of receipts.filter(r => r.direction === 'issued')) download(host, T.canonical(r.body), 'ingito-receipt-' + r.id + '.json', w.receipts + ' ' + r.id);
      if (!mine.length) node('p', w.empty, host);
      const requests = new Set(metadata.filter(x => x.id.startsWith('withdrawal-request:') || x.id.startsWith('withdrawal:')).map(x => x.value.report_id));
      const withdrawn = new Set(metadata.filter(x => x.id.startsWith('local-withdrawal:')).map(x => x.value.report_id));
      for (const r of mine) {
        const box = node('fieldset', '', host); node('legend', r.id, box);
        const digest = await T.hash(r);
        if (!host.isConnected) return;
        const received = receipts.some(x => x.direction === 'received' && [...x.body.accepted, ...x.body.duplicates].some(a => a.report_id === r.id && a.payload_sha256 === digest));
        node('p', withdrawn.has(r.id) ? w.withdrawn : received ? w.received : w.saved, box);
        if (requests.has(r.id)) node('p', ctx.lang === 'bn' ? 'প্রত্যাহারের অনুরোধ যাচাই করা হয়নি। মূল পর্যবেক্ষণ পর্যালোচনা করুন।' : 'Unverified withdrawal request. Review the original observation.', box);
        if (T.clockSuspect(r)) node('p', w.clock, box);
        const label = node('label', w.review, box), select = node('select', '', label);
        ['pending', 'corroborated', 'disputed'].forEach(s => { const option = node('option', w[s], select); option.value = s; });
        const history = reviews.filter(v => v.report_id === r.id).sort((a, b) => a.at.localeCompare(b.at));
        select.value = history.at(-1)?.status || 'pending';
        let closure, segment, confirmation;
        function showConfirmation(at) {
          if (!confirmation) return;
          confirmation.hidden = !at;
          if (!at) return;
          confirmation.textContent = w.confirmedAt + ': ';
          const time = node('time', new Date(at).toLocaleString(ctx.lang, { timeZoneName: 'short' }), confirmation);
          time.dateTime = at;
          confirmation.append('. ' + w.confirmAgain);
        }
        if (r.type === 'road_cut' && !withdrawn.has(r.id)) {
          node('p', w.roadCheck + ' ' + r.at + ' · ' + r.lat + ', ' + r.lon, box);
          segment = ctx.segmentKey?.(r);
          if (segment) {
            const lab = node('label', w.closeRoad + ' (' + segment + ')', box);
            closure = node('input', '', lab);
            closure.type = 'checkbox';
            const saved = metadata.find(m => m.id === 'road-closure:' + r.id && m.value === segment);
            closure.checked = Boolean(saved);
            if (saved) select.value = 'corroborated';
            confirmation = node('p', '', box);
            showConfirmation(saved && (saved.at || history.filter(v => v.segment === segment).at(-1)?.at));
            const sync = () => {
              closure.disabled = select.value !== 'corroborated';
              if (closure.disabled) closure.checked = false;
            };
            select.onchange = sync;
            sync();
          } else node('p', w.noSegment, box);
        }
        const reasonLabel = node('label', w.reason, box), reason = node('input', '', reasonLabel); reason.maxLength = 1000;
        button(w.review, async () => {
          const chosen = closure?.checked ? segment : null;
          const at = await store.review(r.id, select.value, reason.value, chosen);
          showConfirmation(chosen && at);
          await ctx.refresh(false);
          say.textContent = w.saved;
        }, box);
      }
      const unassigned = reports.filter(r => r.event_key === null);
      if (unassigned.length) node('h4', w.unassigned, host);
      for (const r of unassigned) {
        const box = node('div', '', host);
        node('p', `${r.id}: ${r.at} · ${r.lat}, ${r.lon} · ${r.pack_id || w.unknown}`, box);
        button(w.assign, async () => { await store.assign(r.id, ctx.event); await ctx.refresh(); }, box);
      }
      if (quarantine.length || metadata.some(x => x.id === 'legacy-v1' && x.raw)) button(w.quarantine, async () => {
        download(output, JSON.stringify({ quarantine, original: metadata.find(x => x.id === 'legacy-v1')?.raw }, null, 2), 'ingito-legacy-recovery.json', w.quarantine); say.textContent = w.recovery;
      });
    } catch { say.textContent = w.failed; }
  }
  root.addEventListener?.('pagehide', cleanup);
  root.IngitoReportUI = { render, cleanup };
})(globalThis);
