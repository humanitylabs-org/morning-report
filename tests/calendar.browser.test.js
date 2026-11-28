'use strict';
// cards.js `calendar` block: 3-day grid, all-day row, block geometry, colours, link safety and the <pre> fallback,
// in a real Chromium page. node tests/calendar.browser.test.js   (PLAYWRIGHT_MODULE / CHROMIUM_PATH as in reply.browser.test.js)
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const web = path.join(__dirname, '..', 'web');
const src = fs.readFileSync(path.join(web, 'cards.js'), 'utf8');
const css = fs.readFileSync(path.join(web, 'styles.css'), 'utf8');
const block = {
  kind: 'calendar', v: 1, days: ['2026-01-03', '2026-01-04', '2026-01-05'], from: 7, to: 23, min: 60, link: '/some-calendar/',
  allDay: [{ a: 0, b: 1, row: 0, title: 'Trip', c: '#59c7dc' }, { a: 2, b: 2, row: 0, title: 'Holiday', c: '#60d5a0' }],
  events: [
    { d: 0, s: 600, e: 750, k: 0, n: 1, title: 'Long one', c: '#9d85ff' },
    { d: 2, s: 390, e: 840, k: 0, n: 2, title: 'Office', c: '#59c7dc' },
    { d: 2, s: 780, e: 810, k: 1, n: 2, title: 'Sprints', c: '#9d85ff' },
    { d: 1, s: 1350, e: 1380, k: 0, n: 1, title: 'Wind down', c: 'red;background:url(x)' },
    { d: 1, s: 180, e: 240, k: 0, n: 1, title: 'Pay rent', c: '#9d85ff' },
    { d: 9, s: 600, e: 660, k: 0, n: 1, title: 'No such day', c: '#9d85ff' },
  ],
};
(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
  try {
    const page = await browser.newPage({ viewport: { width: 420, height: 900 } });
    await page.setContent(`<!doctype html><style>${css}</style><div class="mr-paper" id="out"></div>`);
    await page.addScriptTag({ content: src });
    const r = await page.evaluate((b) => {
      const put = (lang, text) => { const n = window.MorningCards.render(lang, text); document.getElementById('out').append(n); return n; };
      const card = put('calendar', JSON.stringify(b));
      const box = (el) => { const x = el.getBoundingClientRect(); return [Math.round(x.left), Math.round(x.top), Math.round(x.width), Math.round(x.height)]; };
      const cols = [...card.querySelectorAll('.mr-cal-col')];
      const evs = [...card.querySelectorAll('.mr-cal-ev')];
      const evil = ['javascript:void(0)', '//evil.example/', 'http://plain.example/'].map((link) => put('calendar', JSON.stringify({ ...b, link })).tagName);
      return {
        tag: card.tagName, href: card.getAttribute('href'), cls: card.className,
        heads: [...card.querySelectorAll('.mr-cal-day')].map((x) => x.textContent),
        todayCol: cols.map((c) => c.classList.contains('mr-cal-today')),
        hours: [...card.querySelectorAll('.mr-cal-hrs span')].map((x) => x.textContent),
        ad: [...card.querySelectorAll('.mr-cal-ad')].map((x) => [x.textContent, x.style.gridColumn]),
        evs: evs.map((x) => [cols.indexOf(x.parentElement), x.querySelector('b').textContent, x.querySelector('span').textContent, x.style.getPropertyValue('--c')]),
        boxes: evs.map(box), colBox: cols.map(box),
        label: card.getAttribute('aria-label'),
        edge: evs.map((x) => x.classList.contains('mr-cal-edge')), cardH: box(card)[3],
        evil, bad: put('calendar', '{nope').tagName, empty: put('calendar', '{}').className,
        flat: (() => { const c = put('calendar', JSON.stringify({ ...b, events: [] })); return [c.querySelector('.mr-cal-body'), box(c)[3]]; })(),
        kinds: window.MorningCards.kinds,
      };
    }, block);
    assert.equal(r.tag, 'A');
    assert.equal(r.href, '/some-calendar/');
    assert.equal(r.cls, 'mr-card mr-cal');
    assert.deepEqual(r.heads, ['Today3', 'Sun4', 'Mon5']);
    assert.deepEqual(r.todayCol, [true, false, false]);
    assert.deepEqual(r.hours, ['9am', '12pm', '3pm', '6pm', '9pm'], 'thin rows, a label every three hours');
    assert.deepEqual(r.ad, [['Trip', '1 / 3'], ['Holiday', '3 / 4']]);
    assert.deepEqual(r.evs, [[0, 'Long one', '10am–12:30pm', '#9d85ff'], [1, 'Wind down', '10:30–11pm', '#9d85ff'],
      [1, 'Pay rent', '3–4am', '#9d85ff'], [2, 'Office', '6:30am–2pm', '#59c7dc'], [2, 'Sprints', '1–1:30pm', '#9d85ff']],
      'bad colour falls back, unknown day dropped');
    const [long, wind, rent, office, sprints] = r.boxes, hr = 11;
    assert.deepEqual(r.edge, [false, false, true, false, false], 'only the 3am reminder is an edge marker');
    assert.ok(Math.abs(rent[1] - r.colBox[1][1]) <= 1 && Math.abs(rent[3] - hr) <= 2, '3am reminder pinned to the top edge, an hour tall');
    assert.ok(Math.abs(wind[3] - hr) <= 2 && Math.abs(wind[1] + wind[3] - (r.colBox[1][1] + r.colBox[1][3])) <= 2, 'short event drawn an hour tall, inside the grid');
    assert.ok(r.cardH <= 250, `compact: the card is at most ~250px on a phone (${r.cardH})`);
    assert.equal(r.flat[0], null, 'no timed events: no grid');
    assert.ok(Math.abs(long[3] - 2.5 * hr) <= 2, `10:00-12:30 is 2.5 hours tall (${long[3]})`);
    assert.ok(Math.abs(long[1] - r.colBox[0][1] - 3 * hr) <= 1, '10:00 sits three hours below a 7am top');
    assert.ok(office[2] < r.colBox[2][2] / 2 + 1 && sprints[0] >= office[0] + office[2], 'overlapping events sit side by side');
    assert.match(r.label, /Long one, today 10am–12:30pm/);
    assert.match(r.label, /Trip, all day today to Sunday/);
    assert.deepEqual(r.evil, ['SECTION', 'SECTION', 'SECTION'], 'unsafe links: no anchor');
    assert.equal(r.bad, 'PRE');
    assert.equal(r.empty, 'mr-card mr-cal mr-cal-flat');
    assert.ok(r.kinds.includes('calendar'));
    console.log('calendar.browser.test: ok');
  } finally {
    await browser.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
