'use strict';
const el = (id) => document.getElementById(id);
const hosted = document.documentElement.classList.contains('wz-hosted');
let reports = [], current = null;

function say(text, kind = '') {
  const s = el('status');
  s.classList.toggle('wz-sr', !kind);
  s.classList.toggle('note', kind === 'note');
  s.textContent = text;
}
async function getJSON(path) {
  const r = await fetch(path, { cache: 'no-store' });
  let body = {};
  try { body = await r.json(); } catch (e) {}
  if (!r.ok) throw new Error(body.error || 'Could not load reports. Try again.');
  return body;
}
const longDate = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const shortDate = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', ...(d.slice(0, 4) !== String(new Date().getFullYear()) ? { year: 'numeric' } : {}), timeZone: 'UTC' });
/* The briefing day runs 5am to 5am local time: at 2am the morning's report is still "Today". */
const isoLocal = (t) => { const x = new Date(t); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
const briefingDay = (offset = 0) => { const t = new Date(Date.now() - 5 * 3600 * 1000); t.setDate(t.getDate() - offset); return isoLocal(t); };
const dayMonth = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' });
function dayLabel(d) {
  if (d === briefingDay(0)) return 'Today · ' + dayMonth(d);
  if (d === briefingDay(1)) return 'Yesterday · ' + dayMonth(d);
  return shortDate(d);
}

function fillPicker() {
  const pick = el('pick');
  pick.replaceChildren();
  for (const r of reports.filter((x) => x.markdown)) {
    const o = document.createElement('option');
    o.value = r.date; o.textContent = dayLabel(r.date);
    pick.append(o);
  }
  const n = reports.filter((x) => x.markdown).length;
  el('count').textContent = n ? `${n} edition${n === 1 ? '' : 's'}` : '';
}

const reply = window.MorningReply.bind({ paper: el('paper'), button: el('reply'), say });
let editionRequest = 0;
async function show(date) {
  const request = ++editionRequest;
  reply.clear();
  try {
    const data = await getJSON('api/reports/' + (date || 'latest'));
    if (request !== editionRequest) return;
    current = data;
    const paper = el('paper');
    paper.replaceChildren(window.MorningMarkdown.render(data.markdown));
    // Overnight lines carry the same Chats · Badge · Morning report · Off picker as Settings › Notifications.
    window.MorningRoutes?.decorate(paper);
    reply.clear(data.date);
    document.querySelector('.mr-scroll').scrollTop = 0;
    el('pick').value = data.date;
    el('older').disabled = !data.older;
    el('newer').disabled = !data.newer;
    const pdf = el('pdf');
    pdf.hidden = !data.pdf;
    if (data.pdf) pdf.href = 'api/reports/' + data.date + '.pdf';
    document.title = 'Morning Report · ' + shortDate(data.date);
    say(longDate(data.date));
    readButtons();
  } catch (error) { if (request === editionRequest) say(error.message, 'error'); }
}

/* When the owner last chose an edition by hand. A new morning's edition takes over the window (refresh below)
 * unless they picked one in the last few minutes, so a long-lived window never sticks on an old edition. */
let pickedAt = 0, behind = false;
const picked = (date) => { pickedAt = Date.now(); behind = false; return show(date); };
el('pick').addEventListener('change', (e) => picked(e.target.value));
/* The day switcher lives in the app, at the top, in every window and skin. (0.4-0.9 moved it into the window's
 * title bar whenever the shell offered one; there it read as part of the title and the owner lost it.) Clear any
 * title-bar tools an earlier version left on this window. */
const clearTitlebar = () => { try { Promise.resolve(window.WizardApp?.titlebar?.set?.([])).catch(() => {}); } catch (e) {} };
el('older').addEventListener('click', () => current?.older && picked(current.older));
el('newer').addEventListener('click', () => current?.newer && picked(current.newer));
document.addEventListener('keydown', (e) => {
  if (e.target.closest('select, input, textarea')) return;
  // Do not turn keyboard text selection (including Shift+arrows) into edition navigation.
  if (e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || !window.getSelection()?.isCollapsed) return;
  if (e.key === 'ArrowLeft' && current?.older) picked(current.older);
  if (e.key === 'ArrowRight' && current?.newer) picked(current.newer);
});

/* A link to one edition (wizard-os#2017): #date=<day>, from the agent's tools. Dropped once read, so a reload opens the
 * newest edition again. Counts as picked by hand, so a new morning does not take it away at once. */
function linkedDay() {
  const m = /^#date=(\d{4}-\d{2}-\d{2})$/.exec(location.hash);
  if (!m) return null;
  try { history.replaceState(history.state, '', location.pathname + location.search); } catch (e) {}
  pickedAt = Date.now(); behind = false;
  return m[1];
}
// Read here, before the Back guard below adds a history entry that would keep it. Until the first list is in, load() opens
// the day; after that the newest show() wins.
let linked = linkedDay(), loaded = false;
addEventListener('hashchange', () => { const day = linkedDay(); if (day && loaded) show(day); else if (day) linked = day; });

async function load() {
  try {
    const data = await getJSON('api/reports');
    reports = data.reports || [];
    fillPicker();
    const any = reports.some((r) => r.markdown);
    el('empty').hidden = any;
    el('paper').hidden = !any;
    document.querySelector('.mr-day').hidden = !any;
    const wanted = linked || new URLSearchParams(location.search).get('date');
    linked = null; loaded = true;
    if (any) await show(wanted && /^\d{4}-\d{2}-\d{2}$/.test(wanted) ? wanted : (current?.date || null));
  } catch (error) { say(error.message, 'error'); }
}

/* Back contract (Wizard OS): no nested views, so the shell takes the step. Never push history in a frame. */
window.__wizardCloseOverlay = () => false;
if (!hosted) {
  let warnAt = 0;
  history.pushState({ wzGuard: 1 }, '', location.href);
  addEventListener('popstate', () => {
    if (/^#date=/.test(location.hash)) return;  // a link to an edition, not a Back press
    if (Date.now() - warnAt < 2000) { history.back(); return; }
    warnAt = Date.now();
    say('Press back again to exit', 'note');
    history.pushState({ wzGuard: 1 }, '', location.href);
  });
}

/* Unread badge: editions newer than the newest one you marked as read. The shell shows the count on this
 * app's dock/bar mark (WizardApp.badge). Opening or reading a report never marks it read (Miguel, 4 Nov 2026:
 * like every other notification, it stays until he taps Mark as read, at the top or the end of the report).
 * "Seen" (the newest edition date marked read) lives on the server, so the badge, the Wizard OS inbox
 * (api/inbox, whose own action is the same Mark as read) and every device agree. The old per-device value is
 * only a migration hint. */
const SEEN = 'morning-report.seen';
const localSeen = () => { try { return localStorage.getItem(SEEN) || ''; } catch (e) { return ''; } };
let serverSeen = null, seenKnown = false, marking = null;
const seen = () => serverSeen || '';
function badge() {
  if (!seenKnown) return;
  const eds = reports.filter((r) => r.markdown);
  const s = seen(), n = s ? eds.filter((r) => r.date > s).length : Math.min(eds.length, 1);
  try { window.WizardApp?.badge?.set(n); } catch (e) {}
}
async function postSeen(date) {
  const r = await fetch('api/inbox/act', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: 'edition:' + date, action: 'done' }) });
  if (!r.ok) throw new Error('seen');
  if (date > seen()) serverSeen = date;
}
async function loadSeen() {
  try {
    const d = await getJSON('api/seen');
    serverSeen = typeof d.seen === 'string' ? d.seen : '';
    seenKnown = true;
    if (!serverSeen) {
      // No read state on the server yet: start from the newest edition (or this device's newer local value),
      // so an old report never shows up as a stale unread item.
      const eds = reports.filter((r) => r.markdown);
      const local = localSeen();
      const seed = local && eds.some((r) => r.date === local) ? local : eds[0]?.date;
      if (seed) await postSeen(seed).catch(() => {});
    }
  } catch (e) {}
  badge();
}
const unread = () => !!(seenKnown && current?.date && current.date > seen());
function readButtons() {
  const show = unread();
  for (const id of ['read-top', 'read-end']) { const b = el(id); b.hidden = !show; b.disabled = marking !== null; }
}
async function markRead() {
  if (!unread() || marking) return;
  const date = marking = current.date;
  readButtons();
  try {
    await postSeen(date);
    badge();
    marking = null; readButtons();
    // Finishing action leaves the screen (Wizard OS rule): back to where the owner came from.
    let left = false;
    try { left = window.WizardApp?.nav?.back?.() === true; } catch (e) {}
    if (!left) say('Marked as read', 'note');
  } catch (e) {
    marking = null; readButtons();
    say('Could not mark it as read. Try again.', 'error');
  }
}
el('read-top').addEventListener('click', markRead);
el('read-end').addEventListener('click', markRead);

let labelledDay = briefingDay(0);
const PICK_HOLD = 10 * 60 * 1000;
let refreshing = null;
/* Follow new editions (issue #27): when a newer edition arrives, or the briefing day rolls over, show the newest
 * one, whichever edition the window was on, unless the owner picked one by hand in the last ten minutes. */
async function refreshNow() {
  const rolled = labelledDay !== briefingDay(0);
  if (rolled) { labelledDay = briefingDay(0); fillPicker(); if (current) el('pick').value = current.date; }
  try {
    const newest = reports.find((r) => r.markdown)?.date;
    const d = await getJSON('api/reports');
    const top = (d.reports || []).find((r) => r.markdown)?.date;
    const arrived = !!top && top !== newest;
    if (arrived) { reports = d.reports; fillPicker(); if (current) el('pick').value = current.date; }
    if (arrived || rolled) behind = true;
    if (!top || current?.date === top) behind = false;
    else if (behind && Date.now() - pickedAt > PICK_HOLD) { behind = false; await show(top); }
  } catch (e) {}
  await loadSeen(); readButtons();
}
const refresh = () => (refreshing ||= refreshNow().finally(() => { refreshing = null; }));

load().then(() => { clearTitlebar(); setTimeout(clearTitlebar, 3000); }).then(loadSeen).then(readButtons);
// A new edition arrives each morning: check every few minutes while open, and whenever it comes back into view.
// A window kept inside the shell may never see visibilitychange, so also check on focus, pageshow, and when the
// window comes back into view (the shell reuses an open window for the morning notification without reloading).
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
addEventListener('focus', () => refresh());
addEventListener('pageshow', (e) => { if (e.persisted) refresh(); });
if ('IntersectionObserver' in window) {
  let inView = true;
  new IntersectionObserver((entries) => {
    const now = entries.some((x) => x.isIntersecting);
    if (now && !inView) refresh();
    inView = now;
  }).observe(document.body);
}
setInterval(refresh, 5 * 60 * 1000);
