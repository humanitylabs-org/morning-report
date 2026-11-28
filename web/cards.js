/* Cards: fenced blocks in a report that the app draws instead of printing as text.
 *   ```portfolio
 *   {"kind":"portfolio","v":1,"value":..,"cost":..,"cash":..,"positions":[{..,"history":[[unix,price],..]}]}
 *   ```
 * Built from DOM nodes only (report text never goes through innerHTML). A block that is not valid
 * JSON of a known kind falls back to plain preformatted text, so a bad block is visible, never hidden.
 * A portfolio is a total line plus one line per position: put in → worth now, a bar, and the P&L.
 * With a single position the card is just that position's line, named and linked. */
(() => {
  'use strict';
  const h = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const num = (x) => (typeof x === 'number' && isFinite(x) ? x : null);
  /* Whole dollars and whole percents (anything above zero but under 1 shows as <$1 / <1%): the card is for a glance. */
  const money = (v, sign) => {
    const a = Math.abs(v), s = a >= 0.005 && a < 1 ? '<$1' : '$' + a.toLocaleString('en-US', { maximumFractionDigits: 0 });
    return sign ? (v >= 0 ? '+' : '−') + s : (v < 0 ? '−' : '') + s;
  };
  const cents = (p) => { const c = Math.round(p * 1000) / 10; return (Number.isInteger(c) ? c : c.toFixed(1)) + '¢'; };
  const pct = (v) => { const a = Math.abs(v); return (v >= 0 ? '+' : '−') + (a >= 0.005 && a < 1 ? '<1' : a.toFixed(0)) + '%'; };
  const tone = (v) => (v > 0.00001 ? 'up' : v < -0.00001 ? 'down' : 'flat');
  const arrow = (v) => (v > 0.00001 ? '▲' : v < -0.00001 ? '▼' : '■');
  const safeUrl = (u) => { try { const x = new URL(u); return /^https:$/.test(x.protocol) ? x.href : null; } catch (e) { return null; } };

  /* Short label: the subject's surname ("Benjamin Netanyahu" -> Netanyahu), else the market title. */
  const label = (p) => { const n = String(p.name || p.market || 'Market').trim(); return p.name ? n.split(/\s+/).pop() : n; };

  /* Put in vs worth now: solid = money in (or what is left of it), dotted green = gain, hatched red = loss.
     Widths are shares of `scale` (the biggest amount on the card). When `usd` (amount -> US dollars) is known,
     the bar also joins a report-wide scale: after a render every card's bars are resized against the biggest
     dollar amount on the page, so the trades and the things for sale compare by size. */
  const shared = [];
  let pending = false;
  function rescale() {
    pending = false;
    for (let i = shared.length - 1; i >= 0; i--) if (!shared[i].base.isConnected) shared.splice(i, 1);
    const max = Math.max(...shared.map((x) => Math.max(x.a, x.b) * x.usd), 0);
    if (!(max > 0)) return;
    for (const x of shared) {
      x.base.style.width = (Math.min(x.a, x.b) * x.usd / max) * 100 + '%';
      x.diff.style.width = (Math.abs(x.b - x.a) * x.usd / max) * 100 + '%';
    }
  }
  function bar(cost, value, scale, usd) {
    const b = h('span', 'mr-pf-bar'); b.setAttribute('aria-hidden', 'true');
    const base = h('span', 'mr-pf-in'), diff = h('span', 'mr-pf-diff mr-' + tone(value - cost));
    base.style.width = (Math.min(cost, value) / scale) * 100 + '%';
    diff.style.width = (Math.abs(value - cost) / scale) * 100 + '%';
    b.append(base, diff);
    if (usd > 0) {
      shared.push({ base, diff, a: cost, b: value, usd });
      if (!pending) { pending = true; setTimeout(rescale, 0); }
    }
    return b;
  }

  /* One line: name · bar · $in → $now · ±$P&L ±%. */
  function line(name, cost, value, scale, url, cls) {
    const li = h('li', 'mr-pf' + (cls ? ' ' + cls : ''));
    const pnl = value - cost;
    const n = h(url ? 'a' : 'span', 'mr-pf-name', name);
    if (url) { n.href = url; n.target = '_blank'; n.rel = 'noopener noreferrer'; }
    li.append(n, bar(cost, value, scale, 1), h('span', 'mr-pf-amt', `${money(cost)} → ${money(value)}`),
      h('span', 'mr-pf-pl mr-' + tone(pnl), `${money(pnl, true)} ${cost ? pct((pnl / cost) * 100) : ''}`.trim()));
    li.setAttribute('aria-label', `${name}: put in ${money(cost)}, worth ${money(value)}, ${money(pnl, true)}${cost ? ', ' + pct((pnl / cost) * 100) : ''}`);
    return li;
  }

  function portfolio(d) {
    const ps = (d.positions || []).map((p) => ({ p, cost: num(p.cost) ?? 0, value: num(p.value) ?? num(p.cost) ?? 0 }));
    const cost = num(d.cost) ?? ps.reduce((s, x) => s + x.cost, 0), value = num(d.value) ?? ps.reduce((s, x) => s + x.value, 0);
    const list = h('ul', 'mr-card mr-portfolio');
    const scaleRows = Math.max(...ps.map((x) => Math.max(x.cost, x.value)), 0.01);
    /* One position: its own line (name + link) replaces the total, which would only repeat it without saying what the bet is. */
    if (ps.length === 1) { list.append(line(label(ps[0].p), cost, value, Math.max(cost, value, 0.01), safeUrl(ps[0].p.url || ''), 'mr-pf-total')); return list; }
    list.append(line('Total', cost, value, Math.max(cost, value, 0.01), '', 'mr-pf-total'));
    if (ps.length > 1) for (const x of ps) list.append(line(label(x.p), x.cost, x.value, scaleRows, safeUrl(x.p.url || '')));
    return list;
  }

  /* Selling: things the owner has listed for sale, one line each, same look as a portfolio.
   *   {"kind":"selling","v":1,"currency":"฿","usdRate":0.0296,"items":[{"name","url","price","market","state",
   *     "buyers","newBuyers","messages","newMessages","soldPrice"}]}
   * Line: name · bar · ฿asking · mkt ฿middle (each with ≈ dollars under it) · who is interested (or Deal/Sold).
   * Every bar shares one scale (the biggest price on the card) so items compare by size; asking above the market
   * middle draws hatched red, below dotted green. No total line (Miguel, 2 Nov 2026: a summed price means nothing).
   * The change since the last report leads (Miguel, 10 Nov 2026: the daily +n/±0 is what he cares about): "+2" in
   * colour when interest grew, a quiet grey "±0" when nothing changed, with the running totals small and grey under it
   * ("2 interested · 2 messages"). The change is newMessages, else newBuyers for older blocks.
   * "Buyer" is never used: nobody has bought anything. */
  function selling(d) {
    const cur = typeof d.currency === 'string' && d.currency.length <= 3 ? d.currency : '';
    const rate = num(d.usdRate) && d.usdRate > 0 ? d.usdRate : null;
    const amt = (v) => cur + Math.round(Math.abs(v)).toLocaleString('en-US');
    const usd = (v) => { const x = v * rate; return '$' + (x >= 100 ? Math.round(x / 10) * 10 : Math.round(x)).toLocaleString('en-US'); };
    const items = (d.items || []).map((it) => ({ it, price: num(it.price) ?? 0, market: num(it.market) }));
    const scale = Math.max(...items.map((x) => Math.max(x.price, x.market ?? 0)), 0.01);
    const list = h('ul', 'mr-card mr-portfolio mr-selling');
    /* -> { top, sub, tone, said } : two short lines and a spoken version for screen readers. */
    const status = (it) => {
      const sold = num(it.soldPrice);
      if (it.state === 'sold') { const t = 'Sold' + (sold ? ' ' + amt(sold) : ''); return { top: t, sub: '', tone: 'up', said: t }; }
      if (it.state === 'pending') { const t = 'Deal' + (sold ? ' ' + amt(sold) : ''); return { top: t, sub: '', tone: 'up', said: t }; }
      const b = num(it.buyers) ?? 0, m = num(it.messages), dm = num(it.newMessages) ?? num(it.newBuyers) ?? 0;
      const top = dm > 0 ? '+' + dm : '±0';
      const msgs = m != null ? `${m} message${m === 1 ? '' : 's'}` : '';
      const who = b ? `${b} interested` : 'No one yet';
      const sub = msgs ? `${who} · ${msgs}` : who;
      const said = `${dm > 0 ? dm + ' new since yesterday' : 'no change since yesterday'}, ${b ? b + ' interested' : 'no one interested yet'}${msgs ? ', ' + msgs : ''}`;
      return { top, sub, tone: dm > 0 ? 'up' : 'flat', fresh: dm > 0, said };
    };
    /* Amounts: two right-aligned columns, baht on top and (≈ dollars) right under it. */
    const money2 = (label, v) => {
      const c = h('span', 'mr-sl-col');
      c.append(h('span', 'mr-sl-main', (label ? label + ' ' : '') + amt(v)));
      if (rate) c.append(h('span', 'mr-sl-usd', '(' + usd(v) + ')'));
      return c;
    };
    const row = (name, price, market, url, st) => {
      const li = h('li', 'mr-pf');
      const n = h(url ? 'a' : 'span', 'mr-pf-name', name);
      if (url) { n.href = url; n.target = '_blank'; n.rel = 'noopener noreferrer'; }
      const b = bar(price, market ?? price, scale, rate);
      if (market) b.lastChild.className = 'mr-pf-diff mr-' + (price > market ? 'down' : price < market ? 'up' : 'flat');
      const a = h('span', 'mr-pf-amt');
      a.append(money2('', price), market ? money2('mkt', market) : h('span', 'mr-sl-col'));
      const s = h('span', 'mr-pf-pl mr-sl-st mr-' + st.tone);
      s.append(h('span', 'mr-sl-top' + (st.fresh ? ' mr-sl-new' : ''), st.top));
      if (st.sub) s.append(h('span', 'mr-sl-sub', st.sub));
      li.append(n, b, a, s);
      li.setAttribute('aria-label', `${name}: asking ${amt(price)}${rate ? ' (about ' + usd(price) + ')' : ''}${market ? ', typical ' + amt(market) : ''}, ${st.said}`);
      return li;
    };
    for (const x of items) list.append(row(String(x.it.name || 'Item'), x.price, x.market, safeUrl(x.it.url || ''), status(x.it)));
    return list;
  }

  /* Health: a few traffic-light tiles (one per metric the report sends), one plain line and a small 7-day strip.
   *   {"kind":"health","v":1,"day":"YYYY-MM-DD","label":"Yesterday","link":"/<app>/",
   *    "tiles":[{"name","value","word","tone","note"}],"line":"...",
   *    "strip":{"days":["YYYY-MM-DD",..],"rows":[{"name","tones":["green"|"yellow"|"red"|"grey"|null,..]}]}}
   * Tones are one shared scale: green good, yellow okay, red needs attention, grey no data. The last strip
   * column is the day the tiles show. `link` must be a same-origin path (/x/) or https. */
  const TONES = ['green', 'yellow', 'red', 'grey'];
  const toneOf = (t) => (TONES.includes(t) ? t : 'grey');
  const toneWord = { green: 'good', yellow: 'okay', red: 'needs attention', grey: 'no data' };
  const localPath = (u) => (typeof u === 'string' && /^\/[A-Za-z0-9._~-]/.test(u) && !/[\s\\]/.test(u) ? u : null);
  const dayName = (iso, opts) => { const t = Date.parse(String(iso) + 'T12:00:00Z'); return isFinite(t) ? new Date(t).toLocaleDateString('en-GB', { ...opts, timeZone: 'UTC' }) : ''; };
  function health(d) {
    const card = h('section', 'mr-card mr-health');
    const head = h('div', 'mr-hl-head');
    const when = [String(d.label || '').slice(0, 40), dayName(d.day, { weekday: 'short', day: 'numeric', month: 'short' })].filter(Boolean).join(' · ');
    head.append(h('span', 'mr-hl-day', when));
    const href = localPath(d.link) || safeUrl(d.link || '');
    if (href) { const a = h('a', 'mr-hl-link', 'Open Health →'); a.href = href; a.target = '_blank'; a.rel = 'noopener'; head.append(a); }
    card.append(head);
    const tiles = h('ul', 'mr-hl-tiles');
    for (const t of (Array.isArray(d.tiles) ? d.tiles : []).slice(0, 4)) {
      const tone = toneOf(t.tone), li = h('li', 'mr-hl-tile mr-t-' + tone);
      li.append(h('span', 'mr-hl-name', String(t.name || '')), h('span', 'mr-hl-num', String(t.value ?? '–')));
      const chip = h('span', 'mr-hl-chip'); chip.append(h('i', 'mr-hl-dot'), String(t.word || toneWord[tone]));
      li.append(chip);
      if (t.note) li.append(h('span', 'mr-hl-note', String(t.note)));
      li.setAttribute('aria-label', `${t.name}: ${t.value ?? 'no data'}, ${t.word || ''} (${toneWord[tone]})${t.note ? ', ' + t.note : ''}`);
      tiles.append(li);
    }
    tiles.style.setProperty('--k', Math.max(tiles.children.length, 1));
    card.append(tiles);
    if (d.line) card.append(h('p', 'mr-hl-line', String(d.line)));
    const s = d.strip && typeof d.strip === 'object' ? d.strip : null;
    const days = s && Array.isArray(s.days) ? s.days.slice(-14) : [];
    if (days.length && Array.isArray(s.rows) && s.rows.length) {
      const g = h('div', 'mr-hl-strip'); g.style.setProperty('--n', days.length);
      g.setAttribute('role', 'img');
      const desc = [];
      for (const r of s.rows.slice(0, 4)) {
        const tones = Array.isArray(r.tones) ? r.tones.slice(-days.length) : [];
        g.append(h('span', 'mr-hl-rname', String(r.name || '')));
        days.forEach((day, i) => {
          const tone = toneOf(tones[i]), q = h('i', 'mr-hl-sq mr-t-' + tone + (i === days.length - 1 ? ' mr-hl-now' : ''));
          q.title = `${r.name} ${dayName(day, { weekday: 'short', day: 'numeric', month: 'short' })}: ${toneWord[tone]}`;
          g.append(q);
        });
        desc.push(`${r.name}: ${tones.map((x) => toneWord[toneOf(x)]).join(', ')}`);
      }
      g.append(h('span', 'mr-hl-rname'));
      for (const day of days) g.append(h('span', 'mr-hl-dname', dayName(day, { weekday: 'narrow' })));
      g.setAttribute('aria-label', `Last ${days.length} days. ` + desc.join('. '));
      card.append(g);
    }
    return card;
  }

  /* Polymarket cards (bets, odds): one minimal table, same in both sections.
   * Row: name · bar · three numbers. Bar: filled = chance now; grey = what it gained in 24h, outline = what it lost.
   * Direction is a sign (+5 / −7), never a colour, so it never reads as good or bad.
   *   ```bets {"kind":"bets","v":1,"items":[{"title","url","outcome","then","now","net"}],"record":{"wins","n","implied"}|null}
   *     columns: chance now · 24h change · net size of the big bets (they always pushed the same way as the change)
   *   ```odds {"kind":"odds","v":1,"items":[{"label","url","points":[{"date","p","ch"}]}]}
   *     columns: chance by the first date · its 24h change · chance by the second date */
  const pc = (p) => (p == null ? '–' : (p > 0 && p < 0.01 ? '<1' : p > 0.99 && p < 1 ? '>99' : Math.round(p * 100)) + '%');
  const pts = (d) => { const v = Math.round(d * 100); return v > 0 ? '+' + v : v < 0 ? '−' + -v : ''; };
  const usdK = (v) => (v >= 1e6 ? '$' + (v / 1e6).toFixed(1) + 'M' : '$' + Math.round(v / 1e3) + 'k');
  const c01 = (x) => (num(x) == null ? null : Math.min(1, Math.max(0, x)));
  function pmTable(cls, heads, rows, foot) {
    const card = h('section', 'mr-card mr-pm ' + cls);
    const list = h('ul', 'mr-pm-list');
    const hd = h('li', 'mr-pm-row mr-pm-head'); hd.setAttribute('aria-hidden', 'true');
    hd.append(h('span', 'mr-pm-name'), h('span', 'mr-pm-bar mr-pm-nobar'), ...heads.map((t) => h('span', 'mr-pm-n', t)));
    list.append(hd);
    for (const r of rows) {
      const li = h('li', 'mr-pm-row');
      const url = safeUrl(r.url || '');
      const n = h(url ? 'a' : 'span', 'mr-pm-name', r.name);
      if (url) { n.href = url; n.target = '_blank'; n.rel = 'noopener noreferrer'; }
      const bar = h('span', 'mr-pm-bar'); bar.setAttribute('aria-hidden', 'true');
      const now = r.now ?? 0, was = r.was ?? now;
      const a = h('span', 'mr-pm-fill'); a.style.width = Math.min(now, was) * 100 + '%';
      const b = h('span', now >= was ? 'mr-pm-gain' : 'mr-pm-loss'); b.style.width = Math.abs(now - was) * 100 + '%';
      bar.append(a, b, h('span', 'mr-pm-mid'));
      li.append(n, bar, ...r.cells.map((t, i) => h('span', 'mr-pm-n' + (i === 0 ? ' mr-pm-main' : ''), t)));
      li.setAttribute('aria-label', r.said);
      list.append(li);
    }
    card.append(list);
    if (foot) card.append(h('p', 'mr-pm-foot', foot));
    return card;
  }
  function bets(d) {
    const rows = (Array.isArray(d.items) ? d.items : []).slice(0, 5).map((it) => {
      const then = c01(it.then) ?? 0, now = c01(it.now) ?? 0, net = Math.max(num(it.net) ?? 0, 0);
      const name = String(it.title || 'Market');
      return { name, url: it.url, now, was: then, cells: [pc(now), pts(now - then), usdK(net)],
        said: `${it.title}: ${pc(now)}, ${pts(now - then) || 'no change'} in 24 hours, ${usdK(net)} of big bets` };
    });
    const r = d.record && typeof d.record === 'object' ? d.record : null;
    const foot = r && num(r.n) ? `Past picks: ${num(r.wins) ?? 0} of ${r.n} came true (odds expected ${Math.round(num(r.implied) ?? 0)})` : '';
    return pmTable('mr-bets', ['Yes', '24h', 'Bets'], rows, foot);
  }
  function odds(d) {
    const items = (Array.isArray(d.items) ? d.items : []).slice(0, 12);
    const dates = [...new Set(items.flatMap((it) => (Array.isArray(it.points) ? it.points : []).map((p) => String(p.date || ''))))]
      .filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)).sort().slice(0, 2);
    const short = (iso) => dayName(iso, { day: 'numeric', month: 'short' });
    const rows = items.map((it) => {
      const at = {}; for (const p of Array.isArray(it.points) ? it.points : []) at[String(p.date)] = p;
      const p0 = at[dates[0]] ? c01(at[dates[0]].p) : null, p1 = dates[1] && at[dates[1]] ? c01(at[dates[1]].p) : null;
      const ch = at[dates[0]] ? num(at[dates[0]].ch) ?? 0 : 0;
      return { name: String(it.label || 'Model'), url: it.url, now: p0 ?? 0, was: p0 == null ? 0 : c01(p0 - ch),
        cells: [pc(p0), Math.abs(ch) >= 0.01 ? pts(ch) : '', dates[1] ? pc(p1) : ''], k: [p0 ?? -1, p1 ?? -1],
        said: `${it.label}: ` + dates.map((dt, i) => `${pc([p0, p1][i])} by ${short(dt)}`).join(', ') };
    }).sort((x, y) => y.k[0] - x.k[0] || y.k[1] - x.k[1]);
    return pmTable('mr-odds', [dates[0] ? short(dates[0]) : '', '24h', dates[1] ? short(dates[1]) : ''], rows, '');
  }

  /* Calendar: a compact static 3-day time grid (today first), after the Calendar app's 3 Day view: day heads, an
   * all-day row, thin hour rows (a label every 3 hours) and one tinted block per event in its calendar's colour.
   * The grid spans only the hours the events use (Miguel, 28 Nov 2026: about a third of a phone screen). The whole
   * card opens Calendar.
   *   {"kind":"calendar","v":1,"days":["YYYY-MM-DD",..],"from":7,"to":22,"min":60,"link":"/wizard-calendar/",
   *    "allDay":[{"a":0,"b":1,"row":0,"title","c":"#hex"}],
   *    "events":[{"d":0,"s":600,"e":750,"k":0,"n":1,"title","c":"#hex"}]}
   * d/a/b index into days (a..b inclusive); s/e are minutes from that day's midnight; k of n is the event's lane
   * among the events it overlaps (worked out by the generator on the drawn blocks, so the app and the PDF agree).
   * Each block is drawn at least `min` minutes tall; an event outside from..to (a 3am reminder) is clamped to the
   * grid's edge with its real time as its label. No timed events: no grid, only the heads and the all-day row. */
  const hex = (c) => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c : '#9d85ff');
  const hm = (m) => { const h = Math.floor(m / 60) % 24, mm = m % 60, h12 = h % 12 || 12; return mm ? `${h12}:${String(mm).padStart(2, '0')}` : String(h12); };
  const ap = (m) => (Math.floor(m / 60) % 24 < 12 ? 'am' : 'pm');
  const span = (s, e) => (ap(s) === ap(e) ? `${hm(s)}–${hm(e)}${ap(e)}` : `${hm(s)}${ap(s)}–${hm(e)}${ap(e)}`);
  // the drawn block [a, b) of an event: at least `min` long, inside from..to (shifted up at the bottom edge)
  const place = (s, e, lo, hi, min) => {
    let a = Math.max(Math.min(s, hi), lo), b = Math.max(Math.min(e, hi), a + min);
    if (b > hi) { a = Math.max(lo, a - (b - hi)); b = hi; }
    return [a, b];
  };
  function calendar(d) {
    const days = (Array.isArray(d.days) ? d.days : []).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(String(x))).slice(0, 7);
    const n = Math.max(days.length, 1);
    const h0 = Math.max(0, Math.min(23, Math.floor(num(d.from) ?? 7))), h1 = Math.max(h0 + 1, Math.min(24, Math.ceil(num(d.to) ?? 22)));
    const min = Math.max(15, Math.min(120, num(d.min) ?? 60));
    const href = localPath(d.link) || safeUrl(d.link || '');
    const card = h(href ? 'a' : 'section', 'mr-card mr-cal');
    if (href) { card.href = href; card.target = '_blank'; card.rel = 'noopener'; }
    card.style.setProperty('--n', n); card.style.setProperty('--hours', h1 - h0);
    const said = [];
    const head = h('div', 'mr-cal-head'); head.append(h('span', 'mr-cal-g'));
    days.forEach((iso, i) => {
      const c = h('span', 'mr-cal-day' + (i === 0 ? ' mr-cal-today' : ''));
      c.append(h('span', 'mr-cal-w', i === 0 ? 'Today' : dayName(iso, { weekday: 'short' })), h('span', 'mr-cal-n', dayName(iso, { day: 'numeric' })));
      head.append(c);
    });
    card.append(head);
    const all = (Array.isArray(d.allDay) ? d.allDay : []).slice(0, 12);
    if (all.length) {
      const row = h('div', 'mr-cal-all'); row.append(h('span', 'mr-cal-g'));
      const lanes = h('div', 'mr-cal-lanes');
      for (const x of all) {
        const a = Math.max(0, Math.min(n - 1, num(x.a) ?? 0)), b = Math.max(a, Math.min(n - 1, num(x.b) ?? a));
        const t = String(x.title || 'Event'), el = h('span', 'mr-cal-ad', t);
        el.style.setProperty('--c', hex(x.c)); el.style.gridColumn = `${a + 1} / ${b + 2}`; el.style.gridRow = String((num(x.row) ?? 0) + 1);
        el.title = t; lanes.append(el);
        said.push(`${t}, all day ${days.slice(a, b + 1).map((iso, j) => (a + j === 0 ? 'today' : dayName(iso, { weekday: 'long' }))).join(' to ')}`);
      }
      row.append(lanes); card.append(row);
    }
    const evs = (Array.isArray(d.events) ? d.events : []).slice(0, 60);
    if (!evs.length) { card.classList.add('mr-cal-flat'); }
    else {
      const body = h('div', 'mr-cal-body');
      const hrs = h('div', 'mr-cal-hrs');
      for (let x = h0 + 1; x < h1; x++) {
        if (x % 3) continue;
        const l = h('span', '', hm(x * 60) + ap(x * 60)); l.style.top = `calc(${x - h0} * var(--hr))`; hrs.append(l);
      }
      const cols = h('div', 'mr-cal-cols');
      cols.style.setProperty('--off', (3 - (h0 % 3)) % 3);
      const col = days.map((_, i) => { const c = h('div', 'mr-cal-col' + (i === 0 ? ' mr-cal-today' : '')); cols.append(c); return c; });
      for (const x of evs) {
        const i = num(x.d), s = num(x.s), e = num(x.e);
        if (i == null || !col[i] || s == null || e == null) continue;
        const [top, bot] = place(s, Math.max(e, s + 15), h0 * 60, h1 * 60, min);
        if (bot <= top) continue;
        const edge = e <= h0 * 60 || s >= h1 * 60;
        const k = Math.max(0, num(x.k) ?? 0), m = Math.max(k + 1, num(x.n) ?? 1), t = String(x.title || 'Event');
        const b = h('span', 'mr-cal-ev' + (bot - top < 120 ? ' mr-cal-tight' : '') + (edge ? ' mr-cal-edge' : ''));  // short: one line
        b.style.setProperty('--c', hex(x.c));
        b.style.top = `calc(${(top - h0 * 60) / 60} * var(--hr))`; b.style.height = `calc(${(bot - top) / 60} * var(--hr) - 1px)`;
        b.style.left = `calc(${k} * 100% / ${m} + 1px)`; b.style.width = `calc(100% / ${m} - 2px)`;
        b.append(h('b', '', t), h('span', '', span(s, e)));
        b.title = `${t} · ${span(s, e)}`;
        col[i].append(b);
        said.push(`${t}, ${i === 0 ? 'today' : dayName(days[i], { weekday: 'long' })} ${span(s, e)}`);
      }
      body.append(hrs, cols); card.append(body);
    }
    card.setAttribute('aria-label', `Calendar, ${n} days from today${href ? ', opens Calendar' : ''}. ` + (said.join('. ') || 'Nothing on the calendar.'));
    return card;
  }
  /* X posts (Watch list, behind the x-cards switch, morning-report#34): each X post drawn the way it looks on X.
   *   ```xposts {"kind":"xposts","v":1,"items":[
   *     {"type":"x","source","url","why","post":{"name","handle","avatar","url","date","text","photos":[{"url","w","h"}],
   *        "videos":[{"thumb","w","h"}],"quote":{...same fields, no nested quote}}},
   *     {"type":"text","source","url","why","text"}]}
   * One list item per entry, like the plain lines it replaces: the bold source, then for an X post a card (round
   * avatar, name, @handle · date, the whole text with its line breaks and live links, the first photo, the quoted
   * post nested inside, a small source link) and the italic Why it matters line. A text entry is today's line.
   * Images load only from same-box paths (the News app's /news/api/media/...), never from x.com or twimg.com;
   * links open only http(s). Nothing is clamped or cut. */
  const webUrl = (u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : null; } catch (e) { return null; } };
  const ext = (a, url) => { a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; };
  function richText(cls, text) {
    const p = h('p', cls), s = String(text || '');
    const re = /https?:\/\/[^\s<>"]+/g;
    let last = 0, m;
    while ((m = re.exec(s))) {
      let u = m[0].replace(/[.,;:!?)\]}'"»”’]+$/, '');
      const href = webUrl(u);
      if (!href) continue;
      if (m.index > last) p.append(s.slice(last, m.index));
      p.append(ext(h('a', '', u), href));
      last = m.index + u.length; re.lastIndex = last;
    }
    if (last < s.length) p.append(s.slice(last));
    return p;
  }
  const xDate = (iso) => {
    const t = Date.parse(String(iso || ''));
    if (!isFinite(t)) return '';
    const d = new Date(t), same = d.getFullYear() === new Date().getFullYear();
    return d.toLocaleDateString('en-GB', same ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
  };
  function xHead(p, size) {
    const head = h('div', 'mr-xp-head');
    const src = localPath(p.avatar);
    const name = String(p.name || p.handle || '').slice(0, 120);
    if (src) { const im = h('img', 'mr-xp-av'); im.src = src; im.alt = ''; im.width = size; im.height = size; im.loading = 'lazy'; im.decoding = 'async'; head.append(im); }
    else { const ph = h('span', 'mr-xp-av mr-xp-av-none', name.slice(0, 1).toUpperCase()); ph.setAttribute('aria-hidden', 'true'); head.append(ph); }
    const who = h('span', 'mr-xp-who');
    who.append(h('b', 'mr-xp-name', name));
    const meta = [p.handle ? '@' + String(p.handle).replace(/^@/, '').slice(0, 60) : '', xDate(p.date)].filter(Boolean).join(' · ');
    if (meta) who.append(h('span', 'mr-xp-meta', meta));
    head.append(who);
    return head;
  }
  function xMedia(p, url) {
    const ph = (Array.isArray(p.photos) ? p.photos : []).find((x) => x && localPath(x.url));
    const vd = ph ? null : (Array.isArray(p.videos) ? p.videos : []).find((x) => x && localPath(x.thumb));
    const m = ph || vd;
    if (!m) return null;
    const box = url ? ext(h('a', 'mr-xp-photo' + (vd ? ' mr-xp-video' : '')), url) : h('span', 'mr-xp-photo' + (vd ? ' mr-xp-video' : ''));
    const im = h('img'); im.src = localPath(ph ? ph.url : vd.thumb); im.alt = (vd ? 'Video from ' : 'Photo from ') + String(p.name || p.handle || 'the post');
    im.loading = 'lazy'; im.decoding = 'async';
    if (num(m.w) > 0 && num(m.h) > 0) { im.width = m.w; im.height = m.h; }
    box.append(im);
    return box;
  }
  function xPost(p, link, nested) {
    const url = webUrl(p.url || '') || link;
    const card = h(nested ? 'div' : 'article', nested ? 'mr-xp-quote' : 'mr-xp-post');
    card.append(xHead(p, nested ? 20 : 28));
    if (p.text) card.append(richText('mr-xp-text', p.text));
    const media = xMedia(p, url);
    if (media) card.append(media);
    if (!nested && p.quote && typeof p.quote === 'object') card.append(xPost(p.quote, null, true));
    return card;
  }
  function xposts(d) {
    const list = h('ul', 'mr-card mr-xposts');
    for (const it of (Array.isArray(d.items) ? d.items : []).slice(0, 20)) {
      if (!it || typeof it !== 'object') continue;
      const li = h('li', 'mr-xp-item'), url = webUrl(it.url || '');
      const source = String(it.source || '').slice(0, 120);
      const post = it.type === 'x' && it.post && typeof it.post === 'object' ? it.post : null;
      if (post) {
        li.classList.add('mr-xp-x');
        if (source) li.append(h('strong', 'mr-xp-src', source));
        const card = xPost(post, url, false);
        if (url) { const a = ext(h('a', 'mr-xp-link', 'source'), url); card.append(a); }
        li.append(card);
      } else {
        if (source) li.append(h('strong', '', source + ':'), ' ');
        li.append(String(it.text || ''));
        if (url) li.append(' ', ext(h('a', '', 'source'), url));
      }
      const why = String(it.why || '').trim().replace(/\.+$/, '');
      if (why && post) { const w = h('p', 'mr-xp-why'); w.append(h('em', '', 'Why it matters: ' + why + '.')); li.append(w); }
      else if (why) li.append(' ', h('em', '', 'Why it matters: ' + why + '.'));
      list.append(li);
    }
    return list;
  }
  const kinds = { portfolio, selling, health, bets, odds, calendar, xposts };
  /* Cards behind an app switch (wizard.app-switches/1, served by the box; the report response carries the owner's
   * state). Switch off, or a version this app does not know: the block renders as nothing (never the raw JSON) and the
   * text lines after it show as before. Switch on: the card is drawn and settle() hides the lines after it. */
  const gated = { xposts: 'x-cards' };
  const known = { xposts: (d) => d.v === 1 && Array.isArray(d.items) };
  let on = new Set();
  function setSwitches(map) {
    on = new Set(map && typeof map === 'object' ? Object.keys(map).filter((k) => map[k] === true) : []);
  }
  /* A Polymarket section that carries no bets/odds block (an edition written before the generator saw this app's
   * cards, morning-report#22) says so under its heading, so a missing table never looks broken. */
  const PM_WAIT = 'No table in this edition: it was written before Morning Report could draw one. The table starts with the next report.';
  function pmWait(root) {
    for (const hd of [...root.children].filter((n) => n.tagName === 'H2' && /^polymarket\b/i.test(n.textContent.trim()))) {
      let card = false;
      for (let n = hd.nextElementSibling; n && !/^H[12]$/.test(n.tagName); n = n.nextElementSibling) {
        if (n.classList.contains('mr-bets') || n.classList.contains('mr-odds')) { card = true; break; }
      }
      if (!card) hd.after(h('p', 'mr-pm-wait', PM_WAIT));
    }
  }
  /* After a render: hide the siblings after each bets/odds/xposts card, up to the next h1/h2 (the generator's text copy). */
  const TEXT_COPY = ['mr-bets', 'mr-odds', 'mr-xposts'];
  function settle(root) {
    pmWait(root);
    for (const card of [...root.children].filter((n) => TEXT_COPY.some((c) => n.classList.contains(c)))) {
      for (let n = card.nextElementSibling; n && !/^H[12]$/.test(n.tagName); n = n.nextElementSibling) {
        if (n.classList.contains('mr-card')) break;
        n.hidden = true; n.classList.add('mr-card-text');
      }
    }
    return root;
  }
  /* Returns a node for a fenced block: a card for a known `lang`, else <pre>. */
  function render(lang, text) {
    const off = () => { const n = h('div', 'mr-card-off'); n.hidden = true; return n; };
    if (gated[lang] && !on.has(gated[lang])) return off();
    if (known[lang]) {
      try { const d = JSON.parse(text); return d && typeof d === 'object' && known[lang](d) ? kinds[lang](d) : off(); } catch (e) { return off(); }
    }
    if (kinds[lang]) {
      try { const d = JSON.parse(text); if (d && typeof d === 'object') return kinds[lang](d); } catch (e) { /* fall through */ }
    }
    const pre = h('pre', 'mr-pre'); pre.append(h('code', '', text)); return pre;
  }
  window.MorningCards = { render, settle, setSwitches, kinds: Object.keys(kinds) };
})();
