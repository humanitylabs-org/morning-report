'use strict';
// cards.js `xposts` block (humanitylabs-org/morning-report#34, behind the x-cards switch), in a real Chromium page:
// switch off = the block is never shown and the Watch list lines show as before; switch on = X posts are drawn as
// cards (avatar, name, @handle · date, whole text with line breaks and links, photo, quoted post), text items stay
// plain lines, the text copy after the card is hidden, images only from same-box paths, no overflow at 412px.
// node tests/xposts.browser.test.js   (PLAYWRIGHT_MODULE / CHROMIUM_PATH as in reply.browser.test.js)
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const web = (f) => fs.readFileSync(path.join(__dirname, '..', 'web', f), 'utf8');
const md = fs.readFileSync(path.join(__dirname, 'fixtures-xposts', 'synthetic-2026-01-04.md'), 'utf8');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC', 'base64');

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
  try {
    const page = await browser.newPage({ viewport: { width: 412, height: 900 }, timezoneId: 'UTC' });
    const external = [];
    page.on('request', (r) => { if (/twimg\.com|x\.com/.test(r.url())) external.push(r.url()); });
    await page.route('**/*', (r) => (/\/news\/api\/media\//.test(r.request().url()) ? r.fulfill({ contentType: 'image/png', body: PNG }) : r.abort()));
    await page.setContent(`<!doctype html><style>${web('styles.css')}</style><div class="mr-paper" id="out" style="--font: system-ui, sans-serif"></div>`);
    await page.addScriptTag({ content: web('cards.js') });
    await page.addScriptTag({ content: web('markdown.js') });
    assert.ok(web('cards.js').includes('function xposts('), "the generator's gate looks for `function xposts(`");
    const draw = (switches, text) => page.evaluate(([sw, t]) => {
      window.MorningCards.setSwitches(sw);
      const out = document.getElementById('out');
      out.replaceChildren(window.MorningMarkdown.render(t));
      const vis = (n) => !n.closest('[hidden]');
      const shown = (sel) => [...out.querySelectorAll(sel)].filter(vis).map((n) => n.textContent.trim());
      return { li: shown('li'), pre: shown('pre').length, raw: shown('*').some((x) => x.includes('"kind"')),
        posts: out.querySelectorAll('.mr-xp-post').length, quotes: out.querySelectorAll('.mr-xp-quote').length };
    }, [switches, text || md]);

    // Off (and no switch state at all): exactly today's lines, the block never shows as raw JSON.
    for (const sw of [{}, { 'x-cards': false }, null]) {
      const off = await draw(sw);
      assert.equal(off.posts, 0); assert.equal(off.pre, 0); assert.equal(off.raw, false);
      assert.ok(off.li.some((t) => t.startsWith('Hermes Agent: “This is what Hermes is for.')), 'plain line shows with the switch off');
      assert.ok(off.li.some((t) => t.startsWith('Headline: Something happened.')));
    }
    // On, unknown version or broken JSON: lines as today, nothing raw.
    for (const bad of [md.replace('"v": 1', '"v": 2'), md.replace('{"kind": "xposts"', '{"kind": "xposts",,')]) {
      const r = await draw({ 'x-cards': true }, bad);
      assert.equal(r.posts, 0); assert.equal(r.raw, false); assert.equal(r.pre, 0);
      assert.ok(r.li.some((t) => t.startsWith('Hermes Agent: “This is what Hermes is for.')));
    }

    // On: three X cards, one quoted post each for the first two, the text item is today's line, the copy is hidden.
    const on = await draw({ 'x-cards': true });
    assert.equal(on.posts, 3); assert.equal(on.quotes, 2); assert.equal(on.pre, 0); assert.equal(on.raw, false);
    assert.ok(!on.li.some((t) => t.startsWith('Hermes Agent: “This is')), 'flattened copy is hidden');
    assert.ok(on.li.includes('Tim Ferriss: A new episode on sleep and morning routines. source'), 'text item looks like today');
    assert.ok(on.li.some((t) => t.startsWith('Headline: Something happened.')), 'next section untouched');

    const d = await page.evaluate(() => {
      const out = document.getElementById('out');
      const first = out.querySelector('.mr-xp-post');
      const text = first.querySelector(':scope > .mr-xp-text');
      const cs = getComputedStyle(text), card = getComputedStyle(first);
      const av = first.querySelector(':scope > .mr-xp-head .mr-xp-av').getBoundingClientRect();
      const qav = first.querySelector('.mr-xp-quote .mr-xp-av').getBoundingClientRect();
      const photo = first.querySelector(':scope > .mr-xp-photo');
      const imgs = [...out.querySelectorAll('img')].map((i) => i.getAttribute('src'));
      const links = [...out.querySelectorAll('a')].map((a) => a.getAttribute('href'));
      const items = [...out.querySelectorAll('.mr-xposts > li')];
      const over = [...out.querySelectorAll('*')].filter((n) => !n.closest('[hidden]') && n.getBoundingClientRect().right > out.getBoundingClientRect().right + 1).length;
      return {
        meta: first.querySelector('.mr-xp-meta').textContent, name: first.querySelector('.mr-xp-name').textContent,
        ws: cs.whiteSpace, clamp: cs.webkitLineClamp, hidden: text.scrollHeight - text.clientHeight, full: text.textContent,
        textLink: text.querySelector('a') && text.querySelector('a').href,
        radius: card.borderTopLeftRadius, pad: card.paddingTop, border: card.borderTopWidth, breakIn: card.breakInside,
        qpad: getComputedStyle(first.querySelector('.mr-xp-quote')).paddingTop,
        av: [Math.round(av.width), Math.round(av.height)], qav: [Math.round(qav.width), Math.round(qav.height)],
        photoHref: photo && photo.href, photoH: photo && photo.querySelector('img').getBoundingClientRect().height,
        photoFit: photo && getComputedStyle(photo.querySelector('img')).objectFit,
        imgs, links, over, why: items.map((li) => (li.querySelector('em') || {}).textContent || ''),
        src: items.map((li) => (li.querySelector('strong') || {}).textContent || ''),
        taleb: items[3].querySelector('.mr-xp-av-none') ? items[3].querySelector('.mr-xp-av-none').textContent : null,
      };
    });
    assert.equal(d.name, 'Teknium');
    assert.match(d.meta, /^@Teknium · 27 Nov( 2026)?$/);
    assert.equal(d.ws, 'pre-wrap');
    assert.equal(d.hidden, 0, 'text is never clamped');
    assert.ok(d.full.includes('This is what Hermes is for.\n\nLocal first') && d.full.endsWith('the way the poster wrote it.'), 'whole text with its line breaks');
    assert.equal(d.textLink, 'https://example.com/hermes-notes', 'link in the text is clickable, trailing word kept out');
    assert.equal(d.radius, '12px'); assert.equal(d.pad, '12px'); assert.equal(d.border, '1px'); assert.equal(d.qpad, '10px');
    assert.equal(d.breakIn, 'avoid');
    assert.deepEqual(d.av, [28, 28]); assert.deepEqual(d.qav, [20, 20]);
    assert.equal(d.photoHref, 'https://x.com/Teknium/status/1', 'photo opens the post');
    assert.ok(d.photoH <= 260 && d.photoH > 100, 'photo is capped at 260px: ' + d.photoH);
    assert.equal(d.photoFit, 'cover');
    assert.ok(d.imgs.length >= 4 && d.imgs.every((s) => s.startsWith('/news/api/media/')), 'images only from the box: ' + d.imgs);
    assert.ok(!d.links.some((h) => /^javascript:/i.test(h || '')));
    assert.equal(d.taleb, 'N', 'a bad avatar URL is dropped for a letter');
    assert.deepEqual(d.src, ['Hermes Agent', 'levelsio', 'Tim Ferriss:', 'Nassim Taleb']);
    assert.equal(d.why[0], 'Why it matters: An agent like ours, built by someone else, on the same engine.');
    assert.equal(d.why[3], 'Why it matters: Fragility talk ahead of the markets week.');
    assert.equal(d.over, 0, 'nothing sticks out at 412px');
    await page.waitForTimeout(200);
    assert.deepEqual(external, [], 'nothing loads from x.com or twimg.com');
    console.log('xposts: ok');
  } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
