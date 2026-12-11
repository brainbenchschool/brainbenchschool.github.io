'use strict';
/* Brainbench admin: student records and fees, saved in the school's Google Sheet through its Apps Script web app. */
(() => {
  // Records are kept in this browser on the office computer. To share them between devices instead,
  // put the school's Google Apps Script web app link here (see apps-script.txt).
  const API_URL = '';

  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const CLASSES = ['Nursery', 'LKG', 'UKG', 'Class I', 'Class II', 'Class III', 'Class IV', 'Class V', 'Class VI', 'Class VII', 'Class VIII', 'Class IX', 'Class X'];
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const money = n => '₹' + (Math.round((+n || 0) * 100) / 100).toLocaleString('en-IN');
  const pad = n => String(n).padStart(2, '0');
  const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const fmtDate = s => { if (!s) return ''; const [y, m, d] = s.split('-'); return `${+d} ${MONTHS[+m - 1].slice(0, 3)} ${y}`; };
  const monthName = ym => `${MONTHS[+ym.slice(5) - 1]} ${ym.slice(0, 4)}`;
  const monthShort = ym => MONTHS[+ym.slice(5) - 1].slice(0, 3);
  const addMonths = (ym, k) => { let y = +ym.slice(0, 4), m = +ym.slice(5) + k; y += Math.floor((m - 1) / 12); m = ((m - 1) % 12 + 12) % 12 + 1; return `${y}-${pad(m)}`; };
  const classRank = c => { const i = CLASSES.indexOf(c); return i < 0 ? 99 : i; };
  const classLabel = s => s.cls ? s.cls + (s.section ? ' ' + s.section : '') : '';

  const api = () => API_URL;
  let token = sessionStorage.getItem('bb-admin-token') || '';
  let D = { students: [], fees: [], settings: { start: 6, months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], classFees: {}, from: '' }, sheetUrl: '', today: '', user: '', backupAt: '' };
  let feeIdx = new Map(), loadedAt = 0;

  const show = id => ['v-loading', 'v-login', 'v-app'].forEach(v => { $('#' + v).hidden = v !== id; });
  const toastEl = $('#toast');
  let toastT;
  const toast = (m, bad) => { toastEl.textContent = m; toastEl.classList.toggle('bad', !!bad); toastEl.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('on'), bad ? 5000 : 2600); };
  const say = (el, m, good) => { el.textContent = m || ''; el.hidden = !m; el.classList.toggle('good', !!good); };
  async function busy(btn, text, fn) {
    const old = btn.innerHTML; btn.disabled = true; btn.textContent = text;
    try { return await fn(); } finally { btn.disabled = false; btn.innerHTML = old; }
  }

  /* ---------- records kept on this computer (IndexedDB) ---------- */
  const idb = (() => {
    let opened;
    const open = () => opened || (opened = new Promise((res, rej) => {
      const r = indexedDB.open('bb-admin', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    }));
    const tx = (mode, fn) => open().then(db => new Promise((res, rej) => {
      const t = db.transaction('kv', mode), q = fn(t.objectStore('kv'));
      t.oncomplete = () => res(q.result); t.onerror = t.onabort = () => rej(t.error);
    }));
    return { get: k => tx('readonly', st => st.get(k)), set: (k, v) => tx('readwrite', st => st.put(v, k)) };
  })();
  const blankDb = () => ({ v: 1, students: [], fees: [], settings: {}, auth: null, backupAt: '' });
  const readDb = async () => Object.assign(blankDb(), (await idb.get('db')) || {});
  const writeDb = async db => {
    try { await idb.set('db', db); } catch (e) { throw new Error("Couldn't save on this computer. The browser's storage may be full or blocked."); }
  };
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  const rnd = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2, '0')).join('');
  const sha = async t => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t))), b => b.toString(16).padStart(2, '0')).join('');
  const pwHash = async (pw, salt) => { let h = salt + '|' + pw; for (let i = 0; i < 300; i++) h = await sha(h + salt); return h; };
  const nowStamp = () => { const d = new Date(); return `${localToday()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const userErr = m => { const e = new Error(m); e.user = true; return e; };
  const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim().slice(0, max);
  const line = (v, max) => clean(v, max).replace(/\n/g, ' ');
  const isDate = t => /^\d{4}-\d{2}-\d{2}$/.test(t) && !isNaN(new Date(t + 'T00:00:00Z')) && new Date(t + 'T00:00:00Z').toISOString().slice(0, 10) === t;
  const amount = (v, label, blankOk) => {
    if ((v === '' || v == null) && blankOk) return '';
    const n = Number(v === '' || v == null ? 0 : v);
    if (isNaN(n) || n < 0 || n > 10000000) throw userErr('Please check the ' + label + '.');
    return Math.round(n * 100) / 100;
  };
  const settingsOf = t => ({
    start: t.start >= 1 && t.start <= 12 ? t.start : 6,
    months: Array.isArray(t.months) && t.months.length ? t.months : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    classFees: t.classFees && typeof t.classFees === 'object' ? t.classFees : {},
    from: /^\d{4}-\d{2}$/.test(t.from || '') ? t.from : ''
  });
  const viewOf = db => ({ students: db.students, fees: db.fees, settings: settingsOf(db.settings || {}), sheetUrl: '', today: localToday(), backupAt: db.backupAt || '' });

  async function localCall(action, d) {
    const db = await readDb();
    if (action === 'status') return { ok: true, hasPassword: !!db.auth };
    if (action === 'setPassword') {
      if (db.auth && sessionStorage.getItem('bb-admin-token') !== 'local' && !d.reset) throw userErr('Please sign in first.');
      if (String(d.pass || '').length < 4) throw userErr('The password needs at least 4 characters.');
      const salt = rnd(16); db.auth = { s: salt, h: await pwHash(String(d.pass), salt) };
      await writeDb(db); sessionStorage.setItem('bb-admin-token', 'local');
      return Object.assign({ ok: true, token: 'local' }, viewOf(db));
    }
    if (action === 'login') {
      if (!db.auth || await pwHash(String(d.pass || ''), db.auth.s) !== db.auth.h) throw userErr('Wrong password.');
      sessionStorage.setItem('bb-admin-token', 'local');
      return Object.assign({ ok: true, token: 'local' }, viewOf(db));
    }
    if (sessionStorage.getItem('bb-admin-token') !== 'local') return { ok: false, auth: false, error: 'Please sign in again.' };
    if (action === 'logout') return { ok: true };
    if (action === 'load') return Object.assign({ ok: true }, viewOf(db));
    if (action === 'saveStudent') {
      const t = d.student || {}, o = {
        admNo: line(t.admNo, 40), name: line(t.name, 120), cls: line(t.cls, 40), section: line(t.section, 20),
        parent: line(t.parent, 120), phone: line(t.phone, 40), address: clean(t.address, 400), notes: clean(t.notes, 1500)
      };
      if (!o.name) throw userErr("Please enter the student's name.");
      ['dob', 'joined', 'left'].forEach(k => { o[k] = line(t[k], 10); if (o[k] && !isDate(o[k])) throw userErr('Please check the dates.'); });
      if (o.joined && o.left && o.left < o.joined) throw userErr('The leaving date is before the joining date.');
      o.fee = amount(t.fee, 'monthly fee', true); o.updated = nowStamp();
      const i = t.id ? db.students.findIndex(x => x.id === t.id) : -1;
      if (t.id && i < 0) throw userErr('This student was not found. Please reload the page.');
      o.id = i >= 0 ? db.students[i].id : 'S' + rnd(5).toUpperCase();
      if (o.admNo) {
        const dup = db.students.find(x => x.id !== o.id && x.admNo && x.admNo.toLowerCase() === o.admNo.toLowerCase());
        if (dup) throw userErr('Admission no ' + o.admNo + ' is already used by ' + dup.name + '.');
      }
      if (i >= 0) db.students[i] = o; else db.students.push(o);
      await writeDb(db); return { ok: true, student: o };
    }
    if (action === 'deleteStudent') {
      db.students = db.students.filter(x => x.id !== d.id); db.fees = db.fees.filter(x => x.studentId !== d.id);
      await writeDb(db); return { ok: true };
    }
    if (action === 'saveFee') {
      const t = d.fee || {}, o = { studentId: line(t.studentId, 40), month: line(t.month, 7) };
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(o.month)) throw userErr('Please check the fee month.');
      if (!db.students.some(x => x.id === o.studentId)) throw userErr('This student was not found. Please reload the page.');
      o.due = amount(t.due, 'amount due'); o.paid = amount(t.paid, 'amount paid');
      o.paidOn = line(t.paidOn, 10); if (o.paidOn && !isDate(o.paidOn)) throw userErr('Please check the payment date.');
      o.mode = line(t.mode, 30); o.receipt = line(t.receipt, 40); o.note = line(t.note, 300); o.updated = nowStamp();
      db.fees = db.fees.filter(x => !(x.studentId === o.studentId && x.month === o.month)); db.fees.push(o);
      await writeDb(db); return { ok: true, fee: o };
    }
    if (action === 'deleteFee') {
      db.fees = db.fees.filter(x => !(x.studentId === d.studentId && x.month === d.month));
      await writeDb(db); return { ok: true };
    }
    if (action === 'saveSettings') {
      const t = d.settings || {}, start = Number(t.start);
      if (!(start >= 1 && start <= 12 && start % 1 === 0)) throw userErr('Please choose the month the school year starts.');
      const months = (Array.isArray(t.months) ? t.months : []).map(Number).filter((m, i, a) => m >= 1 && m <= 12 && m % 1 === 0 && a.indexOf(m) === i).sort((a, b) => a - b);
      if (!months.length) throw userErr('Choose at least one month when fees are charged.');
      const classFees = {};
      Object.keys(t.classFees || {}).slice(0, 40).forEach(k => { const v = t.classFees[k]; if (v !== '' && v != null) classFees[line(k, 40)] = amount(v, 'fee for ' + line(k, 40)); });
      db.settings = { start, months, classFees, from: /^\d{4}-(0[1-9]|1[0-2])$/.test(String(t.from || '')) ? String(t.from) : '' };
      await writeDb(db); return { ok: true, settings: settingsOf(db.settings) };
    }
    if (action === 'backupDone') { db.backupAt = nowStamp(); await writeDb(db); return { ok: true, backupAt: db.backupAt }; }
    if (action === 'restore') {
      const b = d.backup || {};
      if (!Array.isArray(b.students) || !Array.isArray(b.fees)) throw userErr("This file isn't a Brainbench records backup.");
      db.students = b.students.filter(x => x && x.id && x.name); db.fees = b.fees.filter(x => x && x.studentId && /^\d{4}-\d{2}$/.test(x.month || ''));
      db.settings = settingsOf(b.settings || {});
      await writeDb(db); return Object.assign({ ok: true }, viewOf(db));
    }
    throw userErr('Unknown request.');
  }

  /* ---------- talking to the Google Sheet ---------- */
  async function call(action, data, url) {
    let res;
    if (!url && !api()) {
      try { res = await localCall(action, data || {}); }
      catch (e) { throw e.user ? e : new Error(e && e.message && /storage|save/i.test(e.message) ? e.message : "Couldn't open the records in this browser. Please use Chrome or Edge, and not a private window."); }
    } else try {
      const r = await fetch(url || api(), { method: 'POST', body: JSON.stringify(Object.assign({ action, token }, data || {})), redirect: 'follow', cache: 'no-store' });
      res = JSON.parse(await r.text());
    } catch (e) {
      throw new Error("Couldn't reach the school's Google Sheet. Check the internet connection and try again.");
    }
    if (res.auth === false) { endSession(res.error); const e = new Error(res.error); e.handled = true; throw e; }
    if (!res.ok) throw new Error(res.error || 'Something went wrong. Please try again.');
    return res;
  }
  function setData(res) {
    D.students = res.students || []; D.fees = res.fees || []; D.settings = Object.assign(D.settings, res.settings || {});
    D.sheetUrl = res.sheetUrl || ''; D.today = res.today || ''; if (res.user) D.user = res.user; D.backupAt = res.backupAt || '';
    indexFees(); loadedAt = Date.now(); renderAll();
  }
  const indexFees = () => { feeIdx = new Map(D.fees.map(f => [f.studentId + '|' + f.month, f])); };
  async function reload(quiet) {
    const b = $('#refresh'); b.classList.add('spin');
    try { setData(await call('load')); if (!quiet) toast('Up to date'); }
    catch (e) { if (!e.handled) toast(e.message, true); }
    finally { b.classList.remove('spin'); }
  }

  /* ---------- fee rules ---------- */
  const today = () => D.today || localToday();
  const curMonth = () => today().slice(0, 7);
  const S = () => D.settings;
  const ayOf = ym => +ym.slice(5) >= S().start ? +ym.slice(0, 4) : +ym.slice(0, 4) - 1;
  const ayMonths = y => Array.from({ length: 12 }, (_, i) => addMonths(`${y}-${pad(S().start)}`, i));
  const ayLabel = y => S().start === 1 ? String(y) : `${y}–${String(y + 1).slice(2)}`;
  const trackFrom = () => /^\d{4}-\d{2}$/.test(S().from || '') ? S().from : `${ayOf(curMonth())}-${pad(S().start)}`;
  const isFeeMonth = ym => S().months.includes(+ym.slice(5));
  const enrolled = (s, ym) => (!s.joined || s.joined.slice(0, 7) <= ym) && (!s.left || s.left.slice(0, 7) >= ym);
  const isActive = s => !s.left || s.left >= today();
  const classFee = c => { const v = S().classFees[c]; return v === undefined || v === '' ? '' : +v; };

  function monthState(s, ym) {
    const f = feeIdx.get(s.id + '|' + ym);
    if (!f) {
      if (!enrolled(s, ym)) return { st: 'na' };
      if (!isFeeMonth(ym)) return { st: 'off' };
      if (ym < trackFrom()) return { st: 'old' };
    }
    const due = f ? +f.due || 0 : +s.fee || 0, paid = f ? +f.paid || 0 : 0, past = ym <= curMonth();
    if (f && due === 0) return { st: 'waived', due, paid, f };
    if (f && paid >= due) return { st: 'paid', due, paid, f };
    if (!f && !due) return { st: 'nofee', due, paid };
    if (paid > 0) return { st: 'part', due, paid, f, left: due - paid, past };
    return { st: past ? 'due' : 'up', due, paid, f, left: due, past };
  }
  // everything owed up to this month, from when fee tracking starts (or the joining month)
  function dues(s) {
    let ym = trackFrom(); const end = s.left && s.left.slice(0, 7) < curMonth() ? s.left.slice(0, 7) : curMonth();
    if (s.joined && s.joined.slice(0, 7) > ym) ym = s.joined.slice(0, 7);
    const out = { n: 0, amt: 0, list: [] };
    for (let k = 0; ym <= end && k < 240; ym = addMonths(ym, 1), k++) {
      const m = monthState(s, ym);
      if (m.st === 'due' || m.st === 'part') { out.n++; out.amt += m.left; out.list.push(ym); }
    }
    return out;
  }
  const STATE_LABEL = { paid: 'Paid', part: 'Part paid', due: 'Not paid', up: 'Upcoming', waived: 'No fee (waived)', nofee: 'No fee set', na: 'Not enrolled', off: 'No fee this month', old: 'Not tracked' };

  /* ---------- students list ---------- */
  function fillClassSelect(sel, first) {
    const extra = [...new Set(D.students.map(s => s.cls).filter(c => c && !CLASSES.includes(c)))].sort();
    const cur = sel.value;
    sel.innerHTML = (first ? `<option value="">${esc(first)}</option>` : '') + CLASSES.concat(extra).map(c => `<option>${esc(c)}</option>`).join('');
    sel.value = cur;
  }
  const sorted = list => list.slice().sort((a, b) => classRank(a.cls) - classRank(b.cls) || (a.cls || '').localeCompare(b.cls || '') || (a.section || '').localeCompare(b.section || '') || a.name.localeCompare(b.name));

  function filteredStudents() {
    const q = $('#q').value.trim().toLowerCase(), c = $('#fClass').value, st = $('#fStatus').value, onlyDues = $('#fDues').checked;
    return sorted(D.students).filter(s => {
      if (c && s.cls !== c) return false;
      if (st === 'active' && !isActive(s)) return false;
      if (st === 'left' && isActive(s)) return false;
      if (q && ![s.name, s.admNo, s.parent, s.phone].some(v => String(v || '').toLowerCase().includes(q))) return false;
      if (onlyDues && !dues(s).n) return false;
      return true;
    });
  }

  function renderStudents() {
    const cm = curMonth(), active = D.students.filter(isActive);
    let pend = 0, fams = 0;
    D.students.forEach(s => { const d = dues(s); pend += d.amt; if (d.n) fams++; });
    const coll = D.fees.reduce((t, f) => t + (((f.paidOn || '').slice(0, 7) || f.month) === cm ? +f.paid || 0 : 0), 0);
    $('#stats').innerHTML = `
      <div class="stat"><span>Studying now</span><b>${active.length}</b><small>${D.students.length - active.length} left school</small></div>
      <div class="stat ok"><span>Collected in ${esc(MONTHS[+cm.slice(5) - 1])}</span><b>${money(coll)}</b><small>by payment date</small></div>
      <div class="stat bad"><span>Fees pending</span><b>${money(pend)}</b><small>up to ${esc(monthName(cm))}</small></div>
      <div class="stat"><span>Students with fees pending</span><b>${fams}</b><small>since ${esc(monthName(trackFrom()))}</small></div>`;
    const days = D.backupAt ? Math.floor((new Date(localToday()) - new Date(D.backupAt.slice(0, 10))) / 864e5) : null;
    $('#backupBanner').hidden = !!api() || !D.students.length || (days !== null && days < 7);
    $('#backupBannerText').textContent = `Records are saved on this computer only. ${days === null ? 'No backup has been downloaded yet.' : `The last backup was ${days} days ago.`} Download one and keep it safe.`;
    $('#ayNote').textContent = `School year ${ayLabel(ayOf(cm))} · fees counted from ${monthName(trackFrom())}`;
    const list = filteredStudents(), tb = $('#stTable tbody');
    tb.innerHTML = list.map(s => {
      const d = dues(s);
      return `<tr data-id="${esc(s.id)}" tabindex="0">
        <td><span class="nm">${esc(s.name)}</span>${isActive(s) ? '' : '<span class="left-tag">Left</span>'}<span class="sub">${s.admNo ? esc('Adm ' + s.admNo) : ''}<span class="m-only">${s.admNo ? ' · ' : ''}${esc(classLabel(s))}</span></span></td>
        <td class="hide-m">${esc(classLabel(s))}</td>
        <td class="hide-m">${esc(s.parent)}<span class="sub">${esc(s.phone)}</span></td>
        <td class="hide-m">${esc(fmtDate(s.joined))}</td>
        <td class="hide-m">${esc(fmtDate(s.left))}</td>
        <td class="num">${d.n ? `<span class="chip s-due">${d.n} ${d.n === 1 ? 'month' : 'months'} · ${money(d.amt)}</span>` : (+s.fee || D.fees.some(f => f.studentId === s.id) ? '<span class="chip s-paid">Up to date</span>' : '<span class="chip s-nofee">No fee set</span>')}</td>
      </tr>`;
    }).join('');
    const empty = $('#stEmpty');
    empty.hidden = list.length > 0;
    empty.innerHTML = D.students.length ? '<strong>No students match</strong>Try a different search or filter.' : '<strong>No students yet</strong>Click “Add student” to add the first one.';
    $('#stTable').hidden = !list.length;
  }

  /* ---------- fees by month ---------- */
  function renderFeesTab() {
    const ym = $('#fMonth').value || curMonth(), c = $('#fmClass').value, want = $('#fmStatus').value;
    const rows = sorted(D.students).map(s => ({ s, m: monthState(s, ym) })).filter(r => !['na', 'off', 'old'].includes(r.m.st) && (!c || r.s.cls === c));
    let exp = 0, got = 0, left = 0, paidN = 0;
    rows.forEach(({ m }) => { exp += m.due || 0; got += m.paid || 0; if (m.left) left += m.left; if (m.st === 'paid' || m.st === 'waived') paidN++; });
    $('#fStats').innerHTML = `
      <div class="stat"><span>Fees for ${esc(monthName(ym))}</span><b>${money(exp)}</b><small>${rows.length} students</small></div>
      <div class="stat ok"><span>Paid</span><b>${money(got)}</b><small>${paidN} of ${rows.length} students</small></div>
      <div class="stat bad"><span>Not paid yet</span><b>${money(left)}</b><small>${rows.length - paidN} students</small></div>
      <div class="stat"><span>Collected</span><b>${exp ? Math.round(got / exp * 100) : 0}%</b><small>of the month's fees</small></div>`;
    const shown = rows.filter(({ m }) => want === 'all' || (want === 'paid' ? (m.st === 'paid' || m.st === 'waived') : !(m.st === 'paid' || m.st === 'waived' || m.st === 'nofee')));
    $('#fmTable tbody').innerHTML = shown.map(({ s, m }) => {
      const label = m.st === 'paid' ? `Paid${m.f.paidOn ? ' ' + fmtDate(m.f.paidOn) : ''}` : m.st === 'part' ? `Paid ${money(m.paid)} of ${money(m.due)}` : STATE_LABEL[m.st];
      return `<tr data-id="${esc(s.id)}" tabindex="0">
        <td><span class="nm">${esc(s.name)}</span>${isActive(s) ? '' : '<span class="left-tag">Left</span>'}<span class="sub"><span class="m-only">${esc(classLabel(s))}</span></span></td>
        <td class="hide-m">${esc(classLabel(s))}</td>
        <td class="num">${m.due ? money(m.due) : '—'}</td>
        <td><span class="chip s-${m.st}">${esc(label)}</span></td>
        <td class="hide-m num"><button class="btn btn-g btn-sm" type="button" tabindex="-1">${m.f ? 'Edit' : 'Record payment'}</button></td>
      </tr>`;
    }).join('');
    const empty = $('#fmEmpty');
    empty.hidden = shown.length > 0;
    empty.innerHTML = rows.length ? '<strong>Nobody here</strong>Everyone in this list is in the other group.' : `<strong>No fees for ${esc(monthName(ym))}</strong>No students were studying that month, or fees aren't charged in it.`;
    $('#fmTable').hidden = !shown.length;
  }

  /* ---------- settings ---------- */
  function renderSettings() {
    $('#setStart').innerHTML = MONTHS.map((m, i) => `<option value="${i + 1}">${m}</option>`).join('');
    $('#setStart').value = S().start;
    $('#setMonths').innerHTML = MONTHS.map((m, i) => `<label><input type="checkbox" name="months" value="${i + 1}"${S().months.includes(i + 1) ? ' checked' : ''}> ${m.slice(0, 3)}</label>`).join('');
    $('#setFrom').value = trackFrom();
    $('#setFees').innerHTML = CLASSES.map(c => `<label><span>${esc(c)}</span><input class="in" type="number" min="0" step="1" inputmode="numeric" data-cls="${esc(c)}" value="${esc(classFee(c))}" placeholder="₹"></label>`).join('');
    const a = $('#sheetLink'); a.href = D.sheetUrl || '#'; a.hidden = !D.sheetUrl;
    $('#sheetCard').hidden = !api(); $('#localCard').hidden = !!api();
    $('#backupNote').textContent = D.backupAt ? 'Last backup downloaded: ' + fmtDate(D.backupAt.slice(0, 10)) + ' at ' + D.backupAt.slice(11) : 'No backup has been downloaded yet.';
  }

  function renderAll() {
    $('#who').textContent = D.user ? 'Signed in as ' + D.user : '';
    fillClassSelect($('#fClass'), 'All classes'); fillClassSelect($('#fmClass'), 'All classes');
    if (!$('#fMonth').value) $('#fMonth').value = curMonth();
    renderStudents(); renderFeesTab(); renderSettings();
    if ($('#dStudent').open && cur.s) { const s = D.students.find(x => x.id === cur.s.id); if (s) { cur.s = s; renderStudentFees(); } }
  }

  /* ---------- student dialog ---------- */
  const cur = { s: null, ay: 0 };
  const dS = $('#dStudent'), stForm = $('#stForm');
  function openStudent(s) {
    cur.s = s || null; cur.ay = ayOf(curMonth());
    say($('#stMsg'), '');
    fillClassSelect($('#stCls'), 'Choose a class');
    stForm.reset();
    const f = stForm.elements;
    ['name', 'admNo', 'cls', 'section', 'joined', 'left', 'fee', 'dob', 'parent', 'phone', 'address', 'notes'].forEach(k => { f[k].value = s ? (s[k] == null ? '' : s[k]) : ''; });
    if (!s) f.joined.value = today();
    fillStudentHead();
    $('#stDelete').hidden = !s;
    $('#stFees').hidden = !s; $('#stDetailsHead').hidden = !s;
    if (s) renderStudentFees(); else $('#stRemind').hidden = true;
    if (!dS.open) dS.showModal();
    if (!s) f.name.focus();
  }
  function fillStudentHead() {
    const s = cur.s;
    $('#stTitle').textContent = s ? s.name : 'New student';
    $('#stSub').textContent = s ? [classLabel(s), s.admNo ? 'Admission no ' + s.admNo : '', isActive(s) ? '' : 'Left on ' + fmtDate(s.left)].filter(Boolean).join(' · ') : 'Fill in the details and save.';
  }
  function renderStudentFees() {
    const s = cur.s, months = ayMonths(cur.ay);
    $('#ayLabel').textContent = ayLabel(cur.ay);
    let paid = 0, pend = 0;
    $('#months').innerHTML = months.map(ym => {
      const m = monthState(s, ym);
      paid += m.paid || 0; if ((m.st === 'due' || m.st === 'part') && m.past) pend += m.left;
      const line = m.st === 'paid' ? money(m.paid) : m.st === 'part' ? `${money(m.paid)} of ${money(m.due)}` : (m.st === 'due' || m.st === 'up') ? money(m.due) : '';
      const can = !['na', 'off', 'old'].includes(m.st) || m.f;
      return `<button type="button" class="mo s-${m.st}" data-m="${ym}"${can ? '' : ' disabled'} title="${esc(monthName(ym) + ': ' + STATE_LABEL[m.st])}"><b>${monthShort(ym)} ${ym.slice(2, 4)}</b><span>${esc(STATE_LABEL[m.st])}</span><small>${esc(line)}</small></button>`;
    }).join('');
    const all = dues(s);
    $('#fsum').innerHTML = `<span>Paid in ${esc(ayLabel(cur.ay))}: <b>${money(paid)}</b></span><span class="${pend ? 'bad' : ''}">Pending in ${esc(ayLabel(cur.ay))}: <b>${money(pend)}</b></span>${all.amt !== pend ? `<span class="${all.amt ? 'bad' : ''}">Pending in total: <b>${money(all.amt)}</b></span>` : ''}`;
    const r = $('#stRemind'), phone = waPhone(s.phone);
    r.hidden = !(all.n && phone);
    if (!r.hidden) {
      const ms = all.list.map(monthName), list = ms.length > 1 ? ms.slice(0, -1).join(', ') + ' and ' + ms[ms.length - 1] : ms[0];
      const text = `Dear Parent, this is a reminder from Brainbench High School. The school fee for ${s.name}${s.cls ? ' (' + classLabel(s) + ')' : ''} is pending for ${list}: ${money(all.amt)} in total. Please ignore this message if you have already paid. Thank you.`;
      r.href = `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
    }
  }
  function waPhone(p) {
    let d = String(p || '').replace(/\D/g, '');
    if (d.length === 11 && d[0] === '0') d = d.slice(1);
    if (d.length === 10) d = '91' + d;
    return d.length >= 11 && d.length <= 13 ? d : '';
  }
  $('#stCls').addEventListener('change', e => {
    const fee = stForm.elements.fee, v = classFee(e.target.value), prev = classFee(e.target.dataset.prev || '');
    if (v !== '' && (fee.value === '' || +fee.value === prev)) fee.value = v;
    e.target.dataset.prev = e.target.value;
  });
  $('#stCls').addEventListener('focus', e => { e.target.dataset.prev = e.target.value; });
  $('#ayPrev').addEventListener('click', () => { cur.ay--; renderStudentFees(); });
  $('#ayNext').addEventListener('click', () => { cur.ay++; renderStudentFees(); });
  $('#months').addEventListener('click', e => { const b = e.target.closest('.mo'); if (b && !b.disabled) openFee(cur.s, b.dataset.m); });

  stForm.addEventListener('submit', async e => {
    e.preventDefault();
    const f = stForm.elements, v = k => f[k].value.trim();
    const bad = [];
    f.name.classList.toggle('bad', !v('name')); if (!v('name')) bad.push("Please enter the student's name.");
    if (v('joined') && v('left') && v('left') < v('joined')) bad.push('The leaving date is before the joining date.');
    if (bad.length) { say($('#stMsg'), bad[0]); return; }
    const student = { id: cur.s ? cur.s.id : '' };
    ['name', 'admNo', 'cls', 'section', 'joined', 'left', 'fee', 'dob', 'parent', 'phone', 'address', 'notes'].forEach(k => { student[k] = v(k); });
    try {
      const res = await busy($('#stSave'), 'Saving…', () => call('saveStudent', { student }));
      const i = D.students.findIndex(x => x.id === res.student.id);
      if (i >= 0) D.students[i] = res.student; else D.students.push(res.student);
      if (cur.s && cur.s.name !== res.student.name) D.fees.forEach(x => { if (x.studentId === res.student.id) x.name = res.student.name; });
      const isNew = !cur.s;
      cur.s = res.student; say($('#stMsg'), '');
      renderAll(); fillStudentHead();
      $('#stDelete').hidden = false; $('#stFees').hidden = false; $('#stDetailsHead').hidden = false; renderStudentFees();
      toast(isNew ? 'Student added. You can record fees below.' : 'Saved');
    } catch (err) { if (!err.handled) say($('#stMsg'), err.message); }
  });
  $('#stDelete').addEventListener('click', async () => {
    const s = cur.s; if (!s) return;
    if (!confirm(`Delete ${s.name} and all of their fee records? This can't be undone.\n\nIf the student has left, set a leaving date instead.`)) return;
    try {
      await busy($('#stDelete'), 'Deleting…', () => call('deleteStudent', { id: s.id }));
      D.students = D.students.filter(x => x.id !== s.id); D.fees = D.fees.filter(x => x.studentId !== s.id); indexFees();
      dS.close(); cur.s = null; renderAll(); toast(s.name + ' was deleted');
    } catch (err) { if (!err.handled) say($('#stMsg'), err.message); }
  });

  /* ---------- fee dialog ---------- */
  const dF = $('#dFee'), feeForm = $('#feeForm'), fc = { s: null, ym: '' };
  function openFee(s, ym) {
    fc.s = s; fc.ym = ym;
    const m = monthState(s, ym), f = m.f, el = feeForm.elements;
    say($('#feeMsg'), '');
    $('#feeTitle').textContent = monthName(ym);
    $('#feeSub').textContent = [s.name, classLabel(s)].filter(Boolean).join(' · ');
    const due = f ? f.due : (+s.fee || classFee(s.cls) || '');
    el.due.value = due === '' ? '' : due;
    el.paid.value = f ? f.paid : (due === '' ? '' : due);
    el.paidOn.value = f ? f.paidOn : today();
    el.mode.value = f && f.mode ? f.mode : (localStorage.getItem('bb-admin-mode') || 'Cash');
    if (!el.mode.value) el.mode.value = 'Other';
    el.receipt.value = f ? f.receipt : ''; el.note.value = f ? f.note : '';
    $('#feeClear').hidden = !f;
    $('#feeSave').textContent = f ? 'Save changes' : 'Save payment';
    $('#feeHint').textContent = f ? `Now: ${STATE_LABEL[m.st]}${f.updated ? ' · last changed ' + f.updated : ''}` : 'Not paid yet. Change the amount for a part payment, or set the amount paid to 0 to record a different fee without a payment.';
    dF.showModal();
    el.paid.focus();
  }
  feeForm.addEventListener('submit', async e => {
    e.preventDefault();
    const el = feeForm.elements, due = el.due.value.trim(), paid = el.paid.value.trim() || '0';
    if (due === '' || isNaN(+due) || +due < 0) { say($('#feeMsg'), "Please enter the month's fee."); return; }
    if (isNaN(+paid) || +paid < 0) { say($('#feeMsg'), 'Please check the amount paid.'); return; }
    if (+paid > 0 && !el.paidOn.value) { say($('#feeMsg'), 'Please enter the date it was paid.'); return; }
    const fee = { studentId: fc.s.id, month: fc.ym, due: +due, paid: +paid, paidOn: +paid > 0 ? el.paidOn.value : '', mode: +paid > 0 ? el.mode.value : '', receipt: el.receipt.value.trim(), note: el.note.value.trim() };
    try {
      const res = await busy($('#feeSave'), 'Saving…', () => call('saveFee', { fee }));
      D.fees = D.fees.filter(x => !(x.studentId === fc.s.id && x.month === fc.ym)); D.fees.push(res.fee); indexFees();
      if (fee.mode) localStorage.setItem('bb-admin-mode', fee.mode);
      dF.close(); renderAll(); toast(`${monthName(fc.ym)} saved for ${fc.s.name}`);
    } catch (err) { if (!err.handled) say($('#feeMsg'), err.message); }
  });
  $('#feeClear').addEventListener('click', async () => {
    if (!confirm(`Remove the ${monthName(fc.ym)} payment record for ${fc.s.name}? The month will show as not paid.`)) return;
    try {
      await busy($('#feeClear'), 'Removing…', () => call('deleteFee', { studentId: fc.s.id, month: fc.ym }));
      D.fees = D.fees.filter(x => !(x.studentId === fc.s.id && x.month === fc.ym)); indexFees();
      dF.close(); renderAll(); toast(`${monthName(fc.ym)} marked not paid`);
    } catch (err) { if (!err.handled) say($('#feeMsg'), err.message); }
  });

  $$('[data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));

  /* ---------- lists: clicks, filters, export ---------- */
  const rowOpen = (sel, fn) => {
    const tb = $(sel + ' tbody');
    tb.addEventListener('click', e => { const tr = e.target.closest('tr[data-id]'); if (tr) fn(D.students.find(s => s.id === tr.dataset.id)); });
    tb.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('tr[data-id]')) fn(D.students.find(s => s.id === e.target.dataset.id)); });
  };
  rowOpen('#stTable', s => s && openStudent(s));
  rowOpen('#fmTable', s => s && openFee(s, $('#fMonth').value || curMonth()));
  ['#q', '#fClass', '#fStatus', '#fDues'].forEach(id => $(id).addEventListener('input', renderStudents));
  ['#fMonth', '#fmClass', '#fmStatus'].forEach(id => $(id).addEventListener('input', renderFeesTab));
  $('#addStudent').addEventListener('click', () => openStudent(null));

  $('#exportCsv').addEventListener('click', () => {
    const cell = v => { let s = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const head = ['Admission no', 'Student name', 'Class', 'Section', 'Parent / guardian', 'Phone', 'Joining date', 'Leaving date', 'Monthly fee', 'Months pending', 'Amount pending', 'Pending months'];
    const rows = filteredStudents().map(s => { const d = dues(s); return [s.admNo, s.name, s.cls, s.section, s.parent, s.phone, s.joined, s.left, s.fee, d.n, d.amt, d.list.map(monthName).join('; ')]; });
    const csv = '﻿' + [head].concat(rows).map(r => r.map(cell).join(',')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `brainbench-students-${today()}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  });

  /* ---------- tabs ---------- */
  $$('.tabs button').forEach(b => b.addEventListener('click', () => {
    $$('.tabs button').forEach(x => x.setAttribute('aria-selected', String(x === b)));
    ['students', 'fees', 'settings'].forEach(t => { $('#t-' + t).hidden = t !== b.dataset.tab; });
    if (b.dataset.tab === 'settings') renderSettings();
    scrollTo(0, 0);
  }));

  $('#setForm').addEventListener('submit', async e => {
    e.preventDefault();
    const settings = {
      start: +$('#setStart').value,
      months: $$('#setMonths input:checked').map(i => +i.value),
      from: $('#setFrom').value,
      classFees: Object.fromEntries($$('#setFees input').map(i => [i.dataset.cls, i.value.trim()]))
    };
    if (!settings.months.length) { toast('Tick at least one month when fees are charged.', true); return; }
    try {
      const res = await busy(e.submitter || $('#setForm button[type=submit]'), 'Saving…', () => call('saveSettings', { settings }));
      D.settings = Object.assign(D.settings, res.settings); renderAll(); toast('Settings saved');
    } catch (err) { if (!err.handled) toast(err.message, true); }
  });

  /* ---------- sign in, sign out, setup ---------- */
  function endSession(msg, good) {
    token = ''; sessionStorage.removeItem('bb-admin-token');
    $$('dialog[open]').forEach(d => d.close());
    D.students = []; D.fees = []; indexFees();
    loginMode(api() ? 'remote' : 'login', msg, good);
  }
  let mode = 'login'; // remote | login | create
  function loginMode(m, msg, good) {
    mode = m;
    $('#lgUser').hidden = m !== 'remote'; $('#lgConfirm').hidden = m !== 'create'; $('#lgForgot').hidden = m !== 'login';
    $('#lgTitle').textContent = m === 'create' ? 'Create the admin password' : 'Admin sign in';
    $('#lgSub').textContent = m === 'create' ? 'Records are saved on this computer only. Choose a password that opens this page.' : m === 'login' ? 'Enter the admin password to open student records and fees.' : 'Student records and fees, for school staff only.';
    $('#lgPassLabel').textContent = m === 'create' ? 'New password' : 'Password';
    $('#lgBtn').textContent = m === 'create' ? 'Create password' : 'Sign in';
    $('#loginForm').elements.pass.autocomplete = m === 'create' ? 'new-password' : 'current-password';
    $('#loginForm').reset(); say($('#loginMsg'), msg || '', good);
    show('v-login'); $('#loginForm').elements.pass.focus();
  }
  $('#loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target.elements, user = f.user.value.trim(), pass = f.pass.value;
    if (mode === 'remote' && !user) { say($('#loginMsg'), 'Please enter your username.'); return; }
    if (!pass) { say($('#loginMsg'), 'Please enter the password.'); return; }
    if (mode === 'create' && pass !== f.pass2.value) { say($('#loginMsg'), "The two passwords don't match. Please type them again."); return; }
    say($('#loginMsg'), '');
    try {
      const res = await busy($('#lgBtn'), mode === 'create' ? 'Saving…' : 'Signing in…', () => call(mode === 'create' ? 'setPassword' : 'login', { user, pass, reset: mode === 'create' }));
      token = res.token; sessionStorage.setItem('bb-admin-token', token);
      f.pass.value = ''; f.pass2.value = '';
      setData(res); show('v-app');
      if (mode === 'create') toast('Password saved. Remember it: you need it to open this page.');
    } catch (err) { say($('#loginMsg'), err.message); f.pass.select(); }
  });
  $('#lgForgot').addEventListener('click', () => {
    if (confirm('Set a new admin password? The student records stay as they are.')) loginMode('create');
  });
  $('.showpw').addEventListener('click', e => {
    const i = $('#loginForm').elements.pass, on = i.type === 'password';
    i.type = on ? 'text' : 'password'; e.target.textContent = on ? 'Hide' : 'Show'; e.target.setAttribute('aria-label', on ? 'Hide password' : 'Show password');
  });
  $('#signout').addEventListener('click', async () => {
    try { await call('logout'); } catch (e) { /* signing out locally is enough */ }
    endSession('You have signed out.', true);
  });
  $('#refresh').addEventListener('click', () => reload());
  document.addEventListener('visibilitychange', () => { if (!document.hidden && token && Date.now() - loadedAt > 180000) reload(true); });

  /* ---------- backups (records kept on this computer) ---------- */
  const download = (text, name, type) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
  async function backup() {
    const text = JSON.stringify({ app: 'brainbench-admin', saved: new Date().toISOString(), students: D.students, fees: D.fees, settings: D.settings }, null, 1);
    download(text, `brainbench-records-${localToday()}.json`, 'application/json');
    try { const r = await call('backupDone'); D.backupAt = r.backupAt; renderStudents(); renderSettings(); } catch (e) { /* the file was still downloaded */ }
  }
  $('#dlBackup').addEventListener('click', backup);
  $('#bannerBackup').addEventListener('click', backup);
  $('#rsBackup').addEventListener('click', () => $('#rsFile').click());
  $('#rsFile').addEventListener('change', async e => {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    let b;
    try { b = JSON.parse(await file.text()); } catch (err) { toast("This file isn't a Brainbench records backup.", true); return; }
    if (!b || !Array.isArray(b.students) || !Array.isArray(b.fees)) { toast("This file isn't a Brainbench records backup.", true); return; }
    const when = b.saved ? new Date(b.saved).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'an unknown date';
    if (!confirm(`Replace the records on this computer with the backup from ${when}?\n\nThe backup has ${b.students.length} students and ${b.fees.length} fee records. The records on this computer now (${D.students.length} students) will be replaced.`)) return;
    try { setData(await call('restore', { backup: b })); toast('Backup restored'); } catch (err) { if (!err.handled) toast(err.message, true); }
  });
  $('#dlFees').addEventListener('click', () => {
    const cell = v => { let t = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
    const byId = new Map(D.students.map(x => [x.id, x]));
    const rows = D.fees.slice().sort((a, b) => a.month.localeCompare(b.month)).map(f => { const st = byId.get(f.studentId) || {}; return [st.admNo, st.name, classLabel(st), monthName(f.month), f.due, f.paid, Math.max(0, (+f.due || 0) - (+f.paid || 0)), f.paidOn, f.mode, f.receipt, f.note]; });
    const head = ['Admission no', 'Student name', 'Class', 'Fee month', 'Fee', 'Paid', 'Balance', 'Paid on', 'Paid by', 'Receipt no', 'Note'];
    download('﻿' + [head].concat(rows).map(r => r.map(cell).join(',')).join('\r\n'), `brainbench-fees-${localToday()}.csv`, 'text/csv;charset=utf-8');
  });
  $('#pwForm').addEventListener('submit', async e => {
    e.preventDefault();
    const i = e.target.elements.pass;
    try { await busy(e.target.querySelector('button'), 'Saving…', () => call('setPassword', { pass: i.value })); i.value = ''; toast('Password changed'); }
    catch (err) { if (!err.handled) toast(err.message, true); }
  });

  /* ---------- start ---------- */
  const start = () => call('load').then(res => { setData(res); show('v-app'); }).catch(err => { if (!err.handled) endSession(err.message); });
  if (api()) { if (token) start(); else loginMode('remote'); }
  else localCall('status').then(st => { if (!st.hasPassword) loginMode('create'); else if (token === 'local') start(); else loginMode('login'); })
    .catch(() => { loginMode('login', "This browser can't keep records. Please open this page in Chrome or Edge, and not in a private window."); });
})();
