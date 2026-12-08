'use strict';
/* Probation Tracker — everything is stored in this browser (localStorage). Nothing is sent anywhere. */

const KEY = 'probationTracker.v1';
const LISTS = ['plans', 'events', 'charges', 'payments', 'conditions', 'hours', 'log'];
const blank = () => ({ version: 1, profile: {}, plans: [], events: [], charges: [], payments: [], conditions: [], hours: [], log: [] });

function normalize(d) {
  const o = Object.assign(blank(), d && typeof d === 'object' ? d : {});
  LISTS.forEach(k => { if (!Array.isArray(o[k])) o[k] = []; o[k].forEach(x => { if (!x.id) x.id = uid(); }); });
  if (!o.profile || typeof o.profile !== 'object') o.profile = {};
  return o;
}
function load() {
  try { const raw = localStorage.getItem(KEY); return normalize(raw ? JSON.parse(raw) : {}); }
  catch (e) { return blank(); }
}
function persist() { localStorage.setItem(KEY, JSON.stringify(S)); render(); }

/* ---------------- helpers ---------------- */
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => { const n = parseFloat(v); return isFinite(n) ? n : 0; };
const money = n => (n < 0 ? '-' : '') + '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pad = n => String(n).padStart(2, '0');
const toStr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseD = s => { if (!s) return null; const [y, m, d] = String(s).split('-').map(Number); return (y && m && d) ? new Date(y, m - 1, d) : null; };
const today = () => { const t = new Date(); return new Date(t.getFullYear(), t.getMonth(), t.getDate()); };
const todayStr = () => toStr(today());
const daysUntil = s => { const d = parseD(s); return d ? Math.round((d - today()) / 86400000) : null; };
const fmtDate = s => { const d = parseD(s); return d ? d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : ''; };
const fmtShort = s => { const d = parseD(s); return d ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : ''; };
const fmtTime = t => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return `${(h % 12) || 12}:${pad(m || 0)} ${h >= 12 ? 'PM' : 'AM'}`; };
const relDays = n => n === 0 ? 'today' : n === 1 ? 'tomorrow' : n === -1 ? 'yesterday' : n > 0 ? `in ${n} days` : `${-n} days ago`;
const byDate = (a, b) => (a.date || '').localeCompare(b.date || '') || (a.time || '').localeCompare(b.time || '');

let S = load();

/* ---------------- options ---------------- */
const EVENT_TYPES = {
  court: 'Court date', po: 'Probation officer visit', assess: 'Assessment / screening',
  test: 'Drug / alcohol test', class: 'Class / program', interlock: 'Interlock service', other: 'Other'
};
const STATUS = { upcoming: 'Upcoming', attended: 'Done / attended', missed: 'Missed', rescheduled: 'Rescheduled', cancelled: 'Cancelled' };
const CATEGORIES = ['Supervision fee', 'Court costs', 'Fine', 'Crime Stoppers fee', 'Restitution', 'Class / program fee',
  'Drug testing fee', 'Interlock / monitoring', 'DPS / license fee', 'Attorney fee', 'Other'];
const COND_KINDS = { task: 'One-time task (do it once)', hours: 'Hours to complete (like community service)', count: 'Number of times (like meetings)', rule: 'Ongoing rule (always follow)' };

/* ---------------- form schemas ---------------- */
const SCHEMAS = {
  events: {
    name: 'court date / appointment',
    defaults: () => ({ type: 'po', status: 'upcoming', date: todayStr() }),
    fields: () => [
      { k: 'type', label: 'Type', type: 'select', options: EVENT_TYPES },
      { k: 'title', label: 'What is it?', type: 'text', placeholder: 'e.g. Monthly report with officer', required: true },
      { k: 'date', label: 'Date', type: 'date', required: true },
      { k: 'time', label: 'Time', type: 'time' },
      { k: 'location', label: 'Where (or "Phone / virtual")', type: 'text' },
      { k: 'with', label: 'With who', type: 'text', placeholder: 'Officer, judge, provider…' },
      { k: 'status', label: 'Status', type: 'select', options: STATUS },
      { k: 'bring', label: 'Things to bring', type: 'textarea', rows: 3 },
      { k: 'notes', label: 'Notes', type: 'textarea', rows: 3 }
    ]
  },
  charges: {
    name: 'charge / cost owed',
    defaults: () => ({ date: todayStr(), category: CATEGORIES[0] }),
    fields: () => [
      { k: 'category', label: 'Type of cost', type: 'select', options: CATEGORIES },
      { k: 'description', label: 'Description', type: 'text', placeholder: 'e.g. 14 months × $60' },
      { k: 'amount', label: 'Amount owed ($)', type: 'number', step: '0.01', required: true },
      { k: 'date', label: 'Date ordered / added', type: 'date' },
      { k: 'dueDate', label: 'Due date (if one-time)', type: 'date', hint: 'Leave blank for costs paid monthly — add a payment plan for those.' },
      { k: 'payTo', label: 'Pay to', type: 'text', placeholder: 'e.g. CSCD, Court Clerk' },
      { k: 'notes', label: 'Notes', type: 'textarea', rows: 2 }
    ]
  },
  payments: {
    name: 'payment',
    defaults: () => ({ date: todayStr(), category: CATEGORIES[0] }),
    fields: () => [
      { k: 'date', label: 'Date paid', type: 'date', required: true },
      { k: 'amount', label: 'Amount paid ($)', type: 'number', step: '0.01', required: true },
      { k: 'category', label: 'What it paid for', type: 'select', options: CATEGORIES },
      { k: 'paidTo', label: 'Paid to', type: 'text' },
      { k: 'method', label: 'How', type: 'text', placeholder: 'Online, money order, card…' },
      { k: 'confirmation', label: 'Receipt / confirmation #', type: 'text' },
      { k: 'notes', label: 'Notes', type: 'textarea', rows: 2 }
    ]
  },
  plans: {
    name: 'monthly payment plan',
    defaults: () => ({ category: CATEGORIES[0], dueDay: 15, startDate: todayStr() }),
    fields: () => [
      { k: 'name', label: 'Name', type: 'text', placeholder: 'e.g. Monthly supervision fee', required: true },
      { k: 'category', label: 'Type of cost', type: 'select', options: CATEGORIES, hint: 'Payments with this same type count toward this plan.' },
      { k: 'amount', label: 'Amount each month ($)', type: 'number', step: '0.01', required: true },
      { k: 'dueDay', label: 'Due on day of month', type: 'number', min: 1, max: 31, required: true },
      { k: 'startDate', label: 'First payment due', type: 'date', required: true },
      { k: 'payHow', label: 'Where / how to pay', type: 'text' },
      { k: 'notes', label: 'Notes', type: 'textarea', rows: 2 }
    ]
  },
  conditions: {
    name: 'condition',
    defaults: () => ({ kind: 'task' }),
    fields: () => [
      { k: 'title', label: 'Condition', type: 'text', required: true },
      { k: 'kind', label: 'Kind', type: 'select', options: COND_KINDS },
      { k: 'required', label: 'How many hours / times are required?', type: 'number', step: '0.25', hint: 'Only for "hours" or "number of times".' },
      { k: 'done', label: 'Times done so far', type: 'number', hint: 'Only for "number of times". Hours come from the hours log.' },
      { k: 'dueDate', label: 'Deadline', type: 'date' },
      { k: 'completed', label: 'Completed', type: 'checkbox' },
      { k: 'number', label: 'Condition # on court order', type: 'text' },
      { k: 'notes', label: 'Notes / details', type: 'textarea', rows: 3 }
    ]
  },
  hours: {
    name: 'community service hours',
    defaults: () => ({ date: todayStr(), conditionId: (S.conditions.find(c => c.kind === 'hours') || {}).id || '' }),
    fields: () => [
      { k: 'date', label: 'Date', type: 'date', required: true },
      { k: 'hours', label: 'Hours', type: 'number', step: '0.25', required: true },
      { k: 'conditionId', label: 'Counts toward', type: 'select', options: Object.fromEntries([['', '(none)'], ...S.conditions.filter(c => c.kind === 'hours').map(c => [c.id, c.title])]) },
      { k: 'place', label: 'Where', type: 'text' },
      { k: 'supervisor', label: 'Supervisor / contact', type: 'text' },
      { k: 'verified', label: 'Signed off / verified', type: 'checkbox' },
      { k: 'notes', label: 'Notes', type: 'textarea', rows: 2 }
    ]
  },
  log: {
    name: 'note',
    defaults: () => ({ date: todayStr() }),
    fields: () => [
      { k: 'date', label: 'Date', type: 'date', required: true },
      { k: 'text', label: 'What happened / what was said', type: 'textarea', rows: 7, required: true }
    ]
  },
  profile: {
    name: 'case info',
    fields: () => [
      { k: 'name', label: 'Your name', type: 'text' },
      { k: 'caseNumber', label: 'Case / cause number', type: 'text' },
      { k: 'cid', label: 'CID / client ID', type: 'text' },
      { k: 'offense', label: 'Offense', type: 'text' },
      { k: 'court', label: 'Court', type: 'text' },
      { k: 'judge', label: 'Judge', type: 'text' },
      { k: 'startDate', label: 'Probation start date', type: 'date' },
      { k: 'endDate', label: 'Probation end date', type: 'date' },
      { k: 'length', label: 'Length of probation', type: 'text', placeholder: 'e.g. 14 months' },
      { k: 'officerName', label: 'Probation officer', type: 'text' },
      { k: 'officerPhone', label: 'Officer / office phone', type: 'tel' },
      { k: 'officerEmail', label: 'Officer email', type: 'email' },
      { k: 'officeAddress', label: 'Probation office address', type: 'text' },
      { k: 'attorneyName', label: 'Attorney', type: 'text' },
      { k: 'attorneyPhone', label: 'Attorney phone', type: 'tel' },
      { k: 'paySite', label: 'Where to pay fees', type: 'text' },
      { k: 'payId', label: 'Payment ID / PID', type: 'text' },
      { k: 'license', label: "Driver's license status", type: 'text' },
      { k: 'notes', label: 'Other notes', type: 'textarea', rows: 5 }
    ]
  }
};

/* ---------------- dialog form ---------------- */
const dlg = document.getElementById('dialog');
let onSave = null;

function optionsHTML(opts, val) {
  const pairs = Array.isArray(opts) ? opts.map(o => [o, o]) : Object.entries(opts);
  if (val && !pairs.some(([v]) => v === val)) pairs.push([val, val]);
  return pairs.map(([v, l]) => `<option value="${esc(v)}"${v === val ? ' selected' : ''}>${esc(l)}</option>`).join('');
}
function fieldHTML(f, val) {
  const id = 'f_' + f.k;
  const hint = f.hint ? `<div class="hint">${esc(f.hint)}</div>` : '';
  const req = f.required ? ' required' : '';
  if (f.type === 'checkbox') return `<div class="field check"><label><input type="checkbox" id="${id}" name="${f.k}"${val ? ' checked' : ''}> ${esc(f.label)}</label>${hint}</div>`;
  let input;
  if (f.type === 'select') input = `<select id="${id}" name="${f.k}">${optionsHTML(f.options, val ?? '')}</select>`;
  else if (f.type === 'textarea') input = `<textarea id="${id}" name="${f.k}" rows="${f.rows || 4}"${req}>${esc(val)}</textarea>`;
  else input = `<input id="${id}" name="${f.k}" type="${f.type}" value="${esc(val)}"${f.step ? ` step="${f.step}"` : ''}${f.min != null ? ` min="${f.min}"` : ''}${f.max != null ? ` max="${f.max}"` : ''}${f.placeholder ? ` placeholder="${esc(f.placeholder)}"` : ''}${f.type === 'number' ? ' inputmode="decimal"' : ''}${req}>`;
  return `<div class="field"><label for="${id}">${esc(f.label)}${f.required ? ' *' : ''}</label>${input}${hint}</div>`;
}
function openForm(title, fields, values, save) {
  document.getElementById('dialog-title').textContent = title;
  document.getElementById('dialog-fields').innerHTML = fields.map(f => fieldHTML(f, values[f.k])).join('');
  dlg.dataset.fields = JSON.stringify(fields.map(f => [f.k, f.type]));
  onSave = save;
  dlg.showModal();
  const first = dlg.querySelector('input:not([type=checkbox]), select, textarea');
  if (first) first.focus();
}
document.getElementById('dialog-form').addEventListener('submit', e => {
  e.preventDefault();
  const form = e.target;
  if (!form.reportValidity()) return;
  const vals = {};
  JSON.parse(dlg.dataset.fields).forEach(([k, type]) => {
    const el = form.elements[k];
    vals[k] = type === 'checkbox' ? el.checked : el.value.trim();
  });
  dlg.close();
  if (onSave) onSave(vals);
  persist();
});
document.getElementById('dialog-cancel').addEventListener('click', () => dlg.close());

function editItem(coll, id, extra) {
  const sc = SCHEMAS[coll];
  const item = id ? S[coll].find(x => x.id === id) : null;
  openForm((item ? 'Edit ' : 'Add ') + sc.name, sc.fields(), item || Object.assign(sc.defaults ? sc.defaults() : {}, extra || {}), v => {
    if (item) Object.assign(item, v); else S[coll].push(Object.assign({ id: uid() }, v));
  });
}
function deleteItem(coll, id) {
  if (!confirm('Delete this? This cannot be undone.')) return;
  S[coll] = S[coll].filter(x => x.id !== id);
  if (coll === 'conditions') S.hours.forEach(h => { if (h.conditionId === id) h.conditionId = ''; });
  persist();
}

/* ---------------- calculations ---------------- */
function moneySummary() {
  const cats = {};
  const cat = name => (cats[name] ||= { charged: 0, paid: 0, charges: [] });
  S.charges.forEach(c => { const k = cat(c.category || 'Other'); k.charged += num(c.amount); k.charges.push(c); });
  S.payments.forEach(p => { cat(p.category || 'Other').paid += num(p.amount); });
  const remaining = {};
  Object.values(cats).forEach(k => {
    let pool = k.paid;
    k.charges.slice().sort((a, b) => (a.dueDate || a.date || '').localeCompare(b.dueDate || b.date || '')).forEach(c => {
      const applied = Math.min(pool, num(c.amount)); pool -= applied; remaining[c.id] = num(c.amount) - applied;
    });
  });
  const charged = S.charges.reduce((s, c) => s + num(c.amount), 0);
  const paid = S.payments.reduce((s, p) => s + num(p.amount), 0);
  return { cats, remaining, charged, paid, balance: charged - paid };
}
function dueOn(y, m, day) {
  const first = new Date(y, m, 1);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return new Date(first.getFullYear(), first.getMonth(), Math.min(day, last));
}
function planInfo(p, cats) {
  const amt = num(p.amount), day = parseInt(p.dueDay, 10), start = parseD(p.startDate);
  if (!amt || !day || !start) return null;
  const t = today();
  let y = start.getFullYear(), m = start.getMonth(), d = dueOn(y, m, day);
  if (d < start) { m++; d = dueOn(y, m, day); }
  let count = 0;
  while (d < t) { count++; m++; d = dueOn(y, m, day); }
  const k = cats[p.category] || { charged: 0, paid: 0 };
  let expected = count * amt;
  if (k.charged > 0) expected = Math.min(expected, k.charged);
  const behind = Math.max(0, expected - k.paid);
  const ahead = Math.max(0, k.paid - expected);
  const left = k.charged > 0 ? Math.max(0, k.charged - k.paid) : null;
  const paidOff = left === 0;
  let nextAmount = Math.max(0, amt + behind - ahead);
  if (left != null) nextAmount = Math.min(nextAmount, left);
  return { nextDue: toStr(d), nextAmount, behind, ahead, paidOff, left, monthsDue: count, expected, paid: k.paid };
}
function hoursFor(cid) { return S.hours.filter(h => h.conditionId === cid).reduce((s, h) => s + num(h.hours), 0); }
function condProgress(c) {
  if (c.kind === 'rule') return null;
  if (c.kind === 'hours') { const req = num(c.required), done = hoursFor(c.id); return { done, req, complete: c.completed || (req > 0 && done >= req), unit: 'hours' }; }
  if (c.kind === 'count') { const req = num(c.required), done = num(c.done); return { done, req, complete: c.completed || (req > 0 && done >= req), unit: 'times' }; }
  return { done: c.completed ? 1 : 0, req: 1, complete: !!c.completed, unit: '' };
}
function probation() {
  const s = parseD(S.profile.startDate), e = parseD(S.profile.endDate);
  if (!e) return null;
  const left = daysUntil(S.profile.endDate);
  let pct = null;
  if (s && e > s) pct = Math.max(0, Math.min(100, ((today() - s) / (e - s)) * 100));
  return { left, pct };
}

function buildAlerts() {
  const out = [];
  const add = (level, tag, html) => out.push({ level, tag, html });
  const ms = moneySummary();

  S.events.forEach(e => {
    const d = daysUntil(e.date);
    if (d == null) return;
    const label = `<strong>${esc(e.title || EVENT_TYPES[e.type])}</strong> — ${fmtDate(e.date)}${e.time ? ' at ' + fmtTime(e.time) : ''}${e.location ? ', ' + esc(e.location) : ''}`;
    if (e.status === 'upcoming' && d < 0) add('warn', 'Update:', `Did this happen? ${label}. <a href="#court">Mark it done or missed</a>.`);
    else if (e.status === 'missed' && d >= -30) add('bad', 'Missed:', `${label}. Contact your officer or the court right away.`);
    else if (e.status === 'upcoming' && d <= 7) add(d <= 1 ? 'warn' : 'info', relDays(d)[0].toUpperCase() + relDays(d).slice(1) + ':', label + (e.bring ? `<br><span class="muted">Bring: ${esc(e.bring)}</span>` : ''));
  });

  S.plans.forEach(p => {
    const i = planInfo(p, ms.cats);
    if (!i || i.paidOff) return;
    if (i.behind > 0) add('bad', 'Behind:', `<strong>${esc(p.name)}</strong> is behind by <strong>${money(i.behind)}</strong>. Next payment ${fmtShort(i.nextDue)} should be ${money(i.nextAmount)}.`);
    else {
      const d = daysUntil(i.nextDue);
      if (d <= 7 && i.nextAmount > 0) add(d <= 2 ? 'warn' : 'info', 'Payment:', `<strong>${esc(p.name)}</strong> — ${money(i.nextAmount)} due ${relDays(d)} (${fmtShort(i.nextDue)})${p.payHow ? ' · ' + esc(p.payHow) : ''}`);
    }
  });

  S.charges.forEach(c => {
    if (!c.dueDate || (ms.remaining[c.id] || 0) <= 0.004) return;
    const d = daysUntil(c.dueDate);
    const label = `<strong>${esc(c.description || c.category)}</strong> — ${money(ms.remaining[c.id])} left, due ${fmtShort(c.dueDate)}`;
    if (d < 0) add('bad', 'Overdue:', label);
    else if (d <= 14) add('warn', 'Due soon:', label + ` (${relDays(d)})`);
  });

  S.conditions.forEach(c => {
    const pr = condProgress(c);
    if (!pr || pr.complete || !c.dueDate) return;
    const d = daysUntil(c.dueDate);
    const prog = pr.unit ? ` (${pr.done} of ${pr.req} ${pr.unit})` : '';
    if (d < 0) add('bad', 'Past deadline:', `<strong>${esc(c.title)}</strong>${prog} was due ${fmtShort(c.dueDate)}.`);
    else if (d <= 30) add('warn', 'Deadline:', `<strong>${esc(c.title)}</strong>${prog} — due ${relDays(d)} (${fmtShort(c.dueDate)}).`);
  });

  const rank = { bad: 0, warn: 1, info: 2 };
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}

/* ---------------- rendering pieces ---------------- */
const btn = (act, label, attrs = '', cls = '') => `<button type="button" class="btn small ${cls}" data-act="${act}" ${attrs}>${label}</button>`;
const empty = t => `<p class="empty">${t}</p>`;
const progressBar = (pct, good) => `<div class="progress${good ? ' good' : ''}"><span style="width:${Math.max(0, Math.min(100, pct)).toFixed(1)}%"></span></div>`;

function eventItem(e) {
  const d = daysUntil(e.date);
  const cls = e.status === 'missed' ? 'missed' : (e.status === 'upcoming' && d != null && d >= 0 && d <= 2) ? 'soon' : '';
  const statusBadge = e.status === 'attended' ? '<span class="badge good">Done</span>'
    : e.status === 'missed' ? '<span class="badge bad">Missed</span>'
      : e.status === 'upcoming' && d < 0 ? '<span class="badge warn">Needs update</span>'
        : e.status !== 'upcoming' ? `<span class="badge">${esc(STATUS[e.status] || e.status)}</span>` : '';
  return `<div class="item ${cls}">
    <div class="when"><div class="day">${esc(fmtShort(e.date))}</div><div>${esc(fmtTime(e.time))}</div><div class="muted">${d != null ? esc(relDays(d)) : ''}</div></div>
    <div class="body">
      <div><span class="badge ${esc(e.type)}">${esc(EVENT_TYPES[e.type] || 'Other')}</span>${statusBadge}</div>
      <div class="title">${esc(e.title)}</div>
      ${e.with ? `<div>With: ${esc(e.with)}</div>` : ''}
      ${e.location ? `<div>Where: ${esc(e.location)}</div>` : ''}
      ${e.bring ? `<div class="warn">Bring: ${esc(e.bring)}</div>` : ''}
      ${e.notes ? `<div class="muted">${esc(e.notes)}</div>` : ''}
    </div>
    <div class="actions">
      ${e.status === 'upcoming' ? btn('attended', 'Mark done', `data-id="${e.id}"`) : ''}
      ${btn('edit', 'Edit', `data-coll="events" data-id="${e.id}"`)}
      ${btn('del', 'Delete', `data-coll="events" data-id="${e.id}"`, 'danger')}
    </div>
  </div>`;
}

/* ---------------- pages ---------------- */
function pageHome() {
  const alerts = buildAlerts();
  const p = S.profile;
  const pb = probation();
  const ms = moneySummary();
  const upcoming = S.events.filter(e => e.status === 'upcoming' && daysUntil(e.date) >= 0).sort(byDate);
  const nextCourt = upcoming.find(e => e.type === 'court');
  const nextAppt = upcoming.find(e => e.type !== 'court');
  const plans = S.plans.map(pl => ({ pl, i: planInfo(pl, ms.cats) })).filter(x => x.i && !x.i.paidOff).sort((a, b) => a.i.nextDue.localeCompare(b.i.nextDue));
  const conds = S.conditions.map(c => ({ c, pr: condProgress(c) })).filter(x => x.pr);
  const doneCount = conds.filter(x => x.pr.complete).length;
  const hourConds = conds.filter(x => x.c.kind === 'hours');
  const isEmpty = !p.name && !S.events.length && !S.charges.length && !S.conditions.length;

  return `
  ${isEmpty ? `<div class="card"><h2>Welcome</h2>
    <p>This tracker keeps your probation dates, payments and conditions in one place. Everything stays on this device.</p>
    <p><strong>Start here:</strong> fill in <a href="#case">Case Info</a>, add your <a href="#court">appointments</a>, your <a href="#money">costs and payment plan</a>, and your <a href="#conditions">conditions</a>. If you have a backup file, load it on the <a href="#backup">Backup</a> page.</p></div>` : ''}

  <div class="card">
    <h2>What needs attention</h2>
    ${alerts.length ? `<ul class="alerts">${alerts.map(a => `<li class="${a.level}"><strong class="tag">${esc(a.tag)}</strong> ${a.html}</li>`).join('')}</ul>`
      : `<ul class="alerts"><li class="good"><strong class="tag">All caught up.</strong> Nothing due in the next week.</li></ul>`}
  </div>

  <div class="grid">
    <div class="card">
      <div class="label">Probation</div>
      ${pb ? `<div class="big">${pb.left > 0 ? pb.left + ' days left' : 'Ends ' + relDays(pb.left)}</div>
        ${pb.pct != null ? progressBar(pb.pct) + `<div class="muted">${pb.pct.toFixed(0)}% done · ends ${fmtShort(p.endDate)}</div>` : `<div class="muted">Ends ${fmtShort(p.endDate)}</div>`}`
      : `<p class="muted">Add your start and end dates in <a href="#case">Case Info</a>.</p>`}
    </div>

    <div class="card">
      <div class="label">Next court date</div>
      ${nextCourt ? `<div class="big">${fmtShort(nextCourt.date)}</div><div>${esc(fmtTime(nextCourt.time))} · ${esc(relDays(daysUntil(nextCourt.date)))}</div><div>${esc(nextCourt.title)}</div><div class="muted">${esc(nextCourt.location || '')}</div>`
      : `<p class="muted">No court dates coming up.</p>`}
    </div>

    <div class="card">
      <div class="label">Next appointment</div>
      ${nextAppt ? `<div class="big">${fmtShort(nextAppt.date)}</div><div>${esc(fmtTime(nextAppt.time))} · ${esc(relDays(daysUntil(nextAppt.date)))}</div><div><strong>${esc(nextAppt.title)}</strong></div><div class="muted">${esc(nextAppt.location || '')}</div>`
      : `<p class="muted">No appointments coming up. <a href="#court">Add one</a>.</p>`}
    </div>

    <div class="card">
      <div class="label">Money</div>
      <div class="big ${ms.balance > 0 ? '' : 'good'}">${money(ms.balance)}</div>
      <div class="muted">left to pay in total</div>
      ${plans.length ? `<p style="margin:.5rem 0 0">Next: <strong>${money(plans[0].i.nextAmount)}</strong> due ${fmtShort(plans[0].i.nextDue)} (${esc(plans[0].pl.name)})
        ${plans[0].i.behind > 0 ? `<br><span class="bad">Behind ${money(plans[0].i.behind)}</span>` : `<br><span class="good">On track</span>`}</p>` : ''}
    </div>

    <div class="card">
      <div class="label">Conditions</div>
      ${conds.length ? `<div class="big">${doneCount} of ${conds.length}</div><div class="muted">tasks complete</div>${progressBar(conds.length ? doneCount / conds.length * 100 : 0, true)}
        ${hourConds.map(x => `<div>${esc(x.c.title)}: <strong>${x.pr.done} / ${x.pr.req} hrs</strong></div>`).join('')}`
      : `<p class="muted">Add your conditions on the <a href="#conditions">Conditions</a> page.</p>`}
    </div>

    <div class="card">
      <div class="label">Contacts</div>
      ${p.officerName || p.officerPhone ? `<div><strong>${esc(p.officerName || 'Probation office')}</strong></div>
        ${p.officerPhone ? `<div><a href="tel:${esc(p.officerPhone.replace(/[^\d+]/g, ''))}">${esc(p.officerPhone)}</a></div>` : ''}
        ${p.officeAddress ? `<div class="muted">${esc(p.officeAddress)}</div>` : ''}` : ''}
      ${p.attorneyName ? `<div style="margin-top:.5rem"><strong>${esc(p.attorneyName)}</strong> (attorney)${p.attorneyPhone ? ` · <a href="tel:${esc(p.attorneyPhone.replace(/[^\d+]/g, ''))}">${esc(p.attorneyPhone)}</a>` : ''}</div>` : ''}
      ${!p.officerName && !p.officerPhone && !p.attorneyName ? `<p class="muted">Add contacts in <a href="#case">Case Info</a>.</p>` : ''}
    </div>
  </div>`;
}

function pageCourt() {
  const t = todayStr();
  const up = S.events.filter(e => e.date >= t || e.status === 'upcoming').sort(byDate);
  const past = S.events.filter(e => !up.includes(e)).sort(byDate).reverse();
  return `
  <div class="section-head"><h2>Court dates &amp; appointments</h2>
    <div class="row-buttons" style="margin:0">
      <button class="btn primary" data-act="add" data-coll="events">+ Add</button>
      <button class="btn" data-act="ics">Add to my phone calendar</button>
      <button class="btn" data-act="print">Print</button>
    </div></div>
  <p class="muted">"Add to my phone calendar" downloads a calendar file with your upcoming appointments and payment due dates, with reminders.</p>
  <div class="section"><h3>Coming up</h3>${up.length ? up.map(eventItem).join('') : empty('Nothing scheduled.')}</div>
  <div class="section"><h3>Past</h3>${past.length ? past.map(eventItem).join('') : empty('No past appointments yet.')}</div>`;
}

function pageMoney() {
  const ms = moneySummary();
  const catRows = Object.entries(ms.cats).sort((a, b) => b[1].charged - a[1].charged);
  const charges = S.charges.slice().sort((a, b) => (a.dueDate || a.date || '').localeCompare(b.dueDate || b.date || ''));
  const pays = S.payments.slice().sort(byDate).reverse();
  return `
  <div class="section-head"><h2>Payments &amp; costs</h2>
    <div class="row-buttons" style="margin:0">
      <button class="btn primary" data-act="add" data-coll="payments">+ Log a payment</button>
      <button class="btn" data-act="add" data-coll="charges">+ Add a cost</button>
      <button class="btn" data-act="print">Print</button>
    </div></div>

  <div class="grid section">
    <div class="card"><div class="label">Total owed</div><div class="big">${money(ms.charged)}</div></div>
    <div class="card"><div class="label">Total paid</div><div class="big good">${money(ms.paid)}</div></div>
    <div class="card"><div class="label">Left to pay</div><div class="big ${ms.balance > 0 ? 'warn' : 'good'}">${money(ms.balance)}</div></div>
  </div>

  <div class="section">
    <div class="section-head"><h3>Monthly payment plans</h3>${btn('add', '+ Add plan', 'data-coll="plans"')}</div>
    ${S.plans.length ? S.plans.map(p => {
      const i = planInfo(p, ms.cats);
      if (!i) return `<div class="card"><strong>${esc(p.name)}</strong> — missing amount, day or start date. ${btn('edit', 'Edit', `data-coll="plans" data-id="${p.id}"`)}</div>`;
      const pct = i.left != null && ms.cats[p.category] ? (ms.cats[p.category].paid / ms.cats[p.category].charged) * 100 : null;
      return `<div class="card">
        <div class="section-head"><h3>${esc(p.name)}</h3><div class="actions">${btn('edit', 'Edit', `data-coll="plans" data-id="${p.id}"`)} ${btn('del', 'Delete', `data-coll="plans" data-id="${p.id}"`, 'danger')}</div></div>
        <p style="margin:.2rem 0">${money(num(p.amount))} every month on day ${esc(p.dueDay)} · started ${fmtShort(p.startDate)}</p>
        ${i.paidOff ? `<p class="good big">Paid off</p>` : `
          <p class="big ${i.behind > 0 ? 'bad' : 'good'}">${i.behind > 0 ? 'Behind ' + money(i.behind) : i.ahead > 0 ? 'Ahead ' + money(i.ahead) : 'On track'}</p>
          <p>Next payment: <strong>${money(i.nextAmount)}</strong> on <strong>${fmtDate(i.nextDue)}</strong> (${relDays(daysUntil(i.nextDue))})</p>`}
        ${pct != null ? progressBar(pct, true) + `<div class="muted">${money(i.paid)} paid · ${money(i.left)} left</div>` : `<div class="muted">Tip: add the total as a cost with type "${esc(p.category)}" to see what's left.</div>`}
        ${p.payHow ? `<div class="muted">Pay: ${esc(p.payHow)}</div>` : ''}
        ${p.notes ? `<div class="muted">${esc(p.notes)}</div>` : ''}
      </div>`;
    }).join('') : empty('No payment plans. Add one for monthly fees so you always know what is due.')}
  </div>

  <div class="section card">
    <h3>Balance by type</h3>
    ${catRows.length ? `<div class="table-wrap"><table>
      <thead><tr><th>Type</th><th class="num">Owed</th><th class="num">Paid</th><th class="num">Left</th></tr></thead>
      <tbody>${catRows.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="num">${money(v.charged)}</td><td class="num">${money(v.paid)}</td><td class="num ${v.charged - v.paid > 0 ? 'warn' : 'good'}">${money(v.charged - v.paid)}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td>Total</td><td class="num">${money(ms.charged)}</td><td class="num">${money(ms.paid)}</td><td class="num">${money(ms.balance)}</td></tr></tfoot>
    </table></div>` : empty('Nothing yet.')}
  </div>

  <div class="section card">
    <h3>Costs owed</h3>
    ${charges.length ? `<div class="table-wrap"><table>
      <thead><tr><th>Type</th><th>Description</th><th>Due</th><th class="num">Amount</th><th class="num">Left</th><th></th></tr></thead>
      <tbody>${charges.map(c => {
        const left = ms.remaining[c.id] || 0;
        return `<tr><td>${esc(c.category)}</td><td>${esc(c.description)}${c.payTo ? `<div class="muted">Pay to: ${esc(c.payTo)}</div>` : ''}${c.notes ? `<div class="muted">${esc(c.notes)}</div>` : ''}</td>
        <td>${c.dueDate ? esc(fmtShort(c.dueDate)) : '<span class="muted">—</span>'}</td>
        <td class="num">${money(num(c.amount))}</td><td class="num ${left > 0.004 ? 'warn' : 'good'}">${left > 0.004 ? money(left) : 'Paid'}</td>
        <td class="actions">${btn('edit', 'Edit', `data-coll="charges" data-id="${c.id}"`)} ${btn('del', 'Delete', `data-coll="charges" data-id="${c.id}"`, 'danger')}</td></tr>`;
      }).join('')}</tbody></table></div>` : empty('No costs added.')}
  </div>

  <div class="section card">
    <h3>Payments made</h3>
    ${pays.length ? `<div class="table-wrap"><table>
      <thead><tr><th>Date</th><th>For</th><th>Details</th><th class="num">Amount</th><th></th></tr></thead>
      <tbody>${pays.map(p => `<tr><td>${esc(fmtShort(p.date))}</td><td>${esc(p.category)}</td>
        <td>${[p.paidTo, p.method, p.confirmation ? 'Receipt #' + p.confirmation : ''].filter(Boolean).map(esc).join(' · ')}${p.notes ? `<div class="muted">${esc(p.notes)}</div>` : ''}</td>
        <td class="num good">${money(num(p.amount))}</td>
        <td class="actions">${btn('edit', 'Edit', `data-coll="payments" data-id="${p.id}"`)} ${btn('del', 'Delete', `data-coll="payments" data-id="${p.id}"`, 'danger')}</td></tr>`).join('')}</tbody>
    </table></div>` : empty('No payments logged yet. Log every payment and keep the receipt number.')}
  </div>`;
}

function pageConditions() {
  const tasks = S.conditions.filter(c => c.kind !== 'rule');
  const rules = S.conditions.filter(c => c.kind === 'rule');
  const open = tasks.filter(c => !condProgress(c).complete).sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'));
  const done = tasks.filter(c => condProgress(c).complete);
  const hours = S.hours.slice().sort(byDate).reverse();
  const condCard = c => {
    const pr = condProgress(c);
    const d = c.dueDate ? daysUntil(c.dueDate) : null;
    const dueCls = pr.complete ? '' : d != null && d < 0 ? 'bad' : d != null && d <= 30 ? 'warn' : '';
    return `<div class="item ${pr.complete ? '' : dueCls === 'bad' ? 'missed' : dueCls === 'warn' ? 'soon' : ''}">
      <div class="body">
        <div class="title">${pr.complete ? '<span class="good">✔</span> ' : ''}${esc(c.title)}${c.number ? ` <span class="muted">(#${esc(c.number)})</span>` : ''}</div>
        ${pr.unit ? `<div><strong>${pr.done} of ${pr.req} ${pr.unit}</strong></div>${progressBar(pr.req ? pr.done / pr.req * 100 : 0, true)}` : ''}
        ${c.dueDate ? `<div class="${dueCls}">Deadline: ${esc(fmtDate(c.dueDate))}${!pr.complete ? ' (' + esc(relDays(d)) + ')' : ''}</div>` : ''}
        ${c.notes ? `<div class="muted">${esc(c.notes)}</div>` : ''}
      </div>
      <div class="actions">
        ${c.kind === 'task' ? btn('toggle', pr.complete ? 'Undo' : 'Mark done', `data-id="${c.id}"`) : ''}
        ${c.kind === 'count' ? btn('plus', '+1', `data-id="${c.id}"`) : ''}
        ${c.kind === 'hours' ? btn('add', '+ Log hours', `data-coll="hours" data-cond="${c.id}"`) : ''}
        ${btn('edit', 'Edit', `data-coll="conditions" data-id="${c.id}"`)}
        ${btn('del', 'Delete', `data-coll="conditions" data-id="${c.id}"`, 'danger')}
      </div></div>`;
  };
  return `
  <div class="section-head"><h2>Conditions</h2>
    <div class="row-buttons" style="margin:0"><button class="btn primary" data-act="add" data-coll="conditions">+ Add condition</button><button class="btn" data-act="print">Print</button></div></div>

  <div class="section"><h3>To do</h3>${open.length ? open.map(condCard).join('') : empty('Nothing left to do. Nice work!')}</div>

  <div class="section card">
    <div class="section-head"><h3>Community service hours log</h3>${btn('add', '+ Log hours', 'data-coll="hours"')}</div>
    ${hours.length ? `<div class="table-wrap"><table>
      <thead><tr><th>Date</th><th class="num">Hours</th><th>Where</th><th>Signed off</th><th></th></tr></thead>
      <tbody>${hours.map(h => `<tr><td>${esc(fmtShort(h.date))}</td><td class="num">${num(h.hours)}</td>
        <td>${esc(h.place)}${h.supervisor ? `<div class="muted">${esc(h.supervisor)}</div>` : ''}${h.notes ? `<div class="muted">${esc(h.notes)}</div>` : ''}</td>
        <td>${h.verified ? '<span class="badge good">Yes</span>' : '<span class="badge warn">Not yet</span>'}</td>
        <td class="actions">${btn('edit', 'Edit', `data-coll="hours" data-id="${h.id}"`)} ${btn('del', 'Delete', `data-coll="hours" data-id="${h.id}"`, 'danger')}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td>Total</td><td class="num">${S.hours.reduce((s, h) => s + num(h.hours), 0)}</td><td colspan="3"></td></tr></tfoot>
    </table></div>` : empty('No hours logged yet. Get a signature for every shift.')}
  </div>

  <div class="section card"><h3>Rules to always follow</h3>
    ${rules.length ? `<ul class="alerts">${rules.map(c => `<li><strong>${esc(c.title)}</strong>${c.number ? ` <span class="muted">(#${esc(c.number)})</span>` : ''}${c.notes ? `<div class="muted">${esc(c.notes)}</div>` : ''}
      <div class="actions" style="margin-top:.3rem">${btn('edit', 'Edit', `data-coll="conditions" data-id="${c.id}"`)} ${btn('del', 'Delete', `data-coll="conditions" data-id="${c.id}"`, 'danger')}</div></li>`).join('')}</ul>`
      : empty('Add ongoing rules (like "no alcohol") as conditions with kind "Ongoing rule".')}
  </div>

  <div class="section"><h3>Completed</h3>${done.length ? done.map(condCard).join('') : empty('Nothing completed yet.')}</div>`;
}

function pageCase() {
  const p = S.profile;
  const rows = SCHEMAS.profile.fields().filter(f => p[f.k]).map(f => {
    let v = esc(p[f.k]);
    if (f.type === 'date') v = esc(fmtDate(p[f.k]));
    if (f.type === 'tel') v = `<a href="tel:${esc(String(p[f.k]).replace(/[^\d+]/g, ''))}">${v}</a>`;
    if (f.type === 'email') v = `<a href="mailto:${v}">${v}</a>`;
    if (f.k === 'notes') v = v.replace(/\n/g, '<br>');
    return `<dt>${esc(f.label)}</dt><dd>${v}</dd>`;
  }).join('');
  return `
  <div class="section-head"><h2>Case info</h2>
    <div class="row-buttons" style="margin:0"><button class="btn primary" data-act="profile">Edit case info</button><button class="btn" data-act="print">Print</button></div></div>
  <div class="card">${rows ? `<dl class="info">${rows}</dl>` : empty('No case info yet. Tap "Edit case info" to add your case number, officer and dates.')}</div>`;
}

function pageNotes() {
  const list = S.log.slice().sort(byDate).reverse();
  return `
  <div class="section-head"><h2>Notes &amp; contact log</h2><button class="btn primary" data-act="add" data-coll="log">+ Add note</button></div>
  <p class="muted">Write down every call, visit or instruction from your officer, the court or a program: who, what they said, and when. It protects you if there is ever a question later.</p>
  ${list.length ? list.map(n => `<div class="item"><div class="when"><div class="day">${esc(fmtShort(n.date))}</div></div>
    <div class="body">${esc(n.text).replace(/\n/g, '<br>')}</div>
    <div class="actions">${btn('edit', 'Edit', `data-coll="log" data-id="${n.id}"`)} ${btn('del', 'Delete', `data-coll="log" data-id="${n.id}"`, 'danger')}</div></div>`).join('')
    : empty('No notes yet.')}`;
}

function pageBackup() {
  return `
  <h2>Backup &amp; privacy</h2>
  <div class="card">
    <h3>Where is my information?</h3>
    <p>Only on this device, inside this web browser. It is <strong>not</strong> uploaded anywhere. If you clear your browser data, switch phones, or use a different browser, it will not be there — so save a backup now and then.</p>
  </div>
  <div class="card">
    <h3>Save a backup</h3>
    <p>Downloads a file with everything you entered. Keep it somewhere safe (like your email or cloud drive).</p>
    <button class="btn primary" data-act="export">Download backup file</button>
  </div>
  <div class="card">
    <h3>Load a backup</h3>
    <p>Choose a backup file to load it. <strong>This replaces</strong> what is on this device now.</p>
    <input type="file" id="import-file" accept=".json,application/json">
  </div>
  <div class="card">
    <h3>Erase everything</h3>
    <p>Removes all your information from this device.</p>
    <button class="btn danger" data-act="wipe">Erase all data</button>
  </div>`;
}

/* ---------------- calendar export ---------------- */
function icsEscape(s) { return String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1'); }
function icsDate(s, t) { return s.replace(/-/g, '') + (t ? 'T' + t.replace(':', '') + '00' : ''); }
function exportICS() {
  const t = todayStr();
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Probation Tracker//EN', 'CALSCALE:GREGORIAN'];
  const addEv = (id, date, time, summary, location, desc) => {
    lines.push('BEGIN:VEVENT', `UID:${id}@probation-tracker`, `DTSTAMP:${stamp}`);
    if (time) {
      const [h, m] = time.split(':').map(Number);
      const end = `${pad((h + 1) % 24)}:${pad(m)}`;
      lines.push(`DTSTART:${icsDate(date, time)}`, `DTEND:${icsDate(h === 23 ? toStr(new Date(parseD(date).getTime() + 86400000)) : date, end)}`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${icsDate(date)}`, `DTEND;VALUE=DATE:${icsDate(toStr(new Date(parseD(date).getFullYear(), parseD(date).getMonth(), parseD(date).getDate() + 1)))}`);
    }
    lines.push(`SUMMARY:${icsEscape(summary)}`);
    if (location) lines.push(`LOCATION:${icsEscape(location)}`);
    if (desc) lines.push(`DESCRIPTION:${icsEscape(desc)}`);
    lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEscape(summary)}`, 'TRIGGER:-P1D', 'END:VALARM');
    if (time) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEscape(summary)}`, 'TRIGGER:-PT2H', 'END:VALARM');
    lines.push('END:VEVENT');
  };
  let count = 0;
  S.events.filter(e => e.status === 'upcoming' && e.date >= t).forEach(e => {
    addEv(e.id, e.date, e.time, `${e.title || EVENT_TYPES[e.type]}`, e.location, [e.with && 'With: ' + e.with, e.bring && 'Bring: ' + e.bring, e.notes].filter(Boolean).join('\n')); count++;
  });
  const ms = moneySummary();
  S.plans.forEach(p => {
    const i = planInfo(p, ms.cats);
    if (!i || i.paidOff) return;
    let d = parseD(i.nextDue);
    const months = i.left != null ? Math.ceil(i.left / num(p.amount)) : 12;
    for (let n = 0; n < Math.min(months, 24); n++) {
      const due = toStr(dueOn(d.getFullYear(), d.getMonth() + n, parseInt(p.dueDay, 10)));
      addEv(`${p.id}-${due}`, due, '', `Pay ${p.name} (${money(num(p.amount))})`, '', p.payHow || ''); count++;
    }
  });
  S.charges.forEach(c => {
    if (c.dueDate && c.dueDate >= t && (ms.remaining[c.id] || 0) > 0.004) { addEv(c.id, c.dueDate, '', `Pay ${c.description || c.category} (${money(ms.remaining[c.id])})`, '', c.payTo || ''); count++; }
  });
  lines.push('END:VCALENDAR');
  if (!count) { alert('Nothing upcoming to add yet.'); return; }
  download('probation-calendar.ics', lines.join('\r\n'), 'text/calendar');
}

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/* ---------------- events / routing ---------------- */
const PAGES = { home: pageHome, court: pageCourt, money: pageMoney, conditions: pageConditions, case: pageCase, notes: pageNotes, backup: pageBackup };
const app = document.getElementById('app');

function render() {
  const tab = (location.hash || '#home').slice(1);
  const page = PAGES[tab] ? tab : 'home';
  app.innerHTML = PAGES[page]();
  document.querySelectorAll('#nav a').forEach(a => {
    const on = a.dataset.tab === page;
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  const file = document.getElementById('import-file');
  if (file) file.addEventListener('change', importFile);
}

function importFile(e) {
  const f = e.target.files[0];
  if (!f) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      const data = JSON.parse(r.result);
      if (!data || typeof data !== 'object' || !('profile' in data || 'events' in data || 'charges' in data)) throw new Error('not a backup');
      if (!confirm('Replace everything on this device with this backup?')) { e.target.value = ''; return; }
      S = normalize(data);
      persist();
      alert('Backup loaded.');
      location.hash = '#home';
    } catch (err) { alert('That file could not be read as a Probation Tracker backup.'); e.target.value = ''; }
  };
  r.readAsText(f);
}

app.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const { act, coll, id } = b.dataset;
  switch (act) {
    case 'add': editItem(coll, null, b.dataset.cond ? { conditionId: b.dataset.cond } : null); break;
    case 'edit': editItem(coll, id); break;
    case 'del': deleteItem(coll, id); break;
    case 'attended': { const ev = S.events.find(x => x.id === id); if (ev) { ev.status = 'attended'; persist(); } break; }
    case 'toggle': { const c = S.conditions.find(x => x.id === id); if (c) { c.completed = !c.completed; persist(); } break; }
    case 'plus': { const c = S.conditions.find(x => x.id === id); if (c) { c.done = String(num(c.done) + 1); persist(); } break; }
    case 'profile': openForm('Edit case info', SCHEMAS.profile.fields(), S.profile, v => { S.profile = Object.assign(S.profile, v); }); break;
    case 'ics': exportICS(); break;
    case 'print': window.print(); break;
    case 'export': download(`probation-backup-${todayStr()}.json`, JSON.stringify(S, null, 2), 'application/json'); break;
    case 'wipe':
      if (confirm('Erase ALL your information from this device? Save a backup first if you might need it.') && confirm('Are you sure? This cannot be undone.')) {
        S = blank(); persist(); location.hash = '#home';
      }
      break;
  }
});

window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });
window.addEventListener('storage', ev => { if (ev.key === KEY) { S = load(); render(); } });
render();
