{
const E = Engine, KEY = 'darts.v1';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const uid = k => k + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const d1 = n => n.toFixed(1).replace('.', ',');

// ---------- Zustand ----------
const S = {
  items: {},      // Spieler (k:'p') und Spiele (k:'m'); gelöschte bleiben als {del:1} für den Abgleich
  dirty: {},      // noch nicht abgeglichene ids
  g: null,        // laufendes Spiel
  sel: [],        // gewählte Spieler
  setup: {},      // zuletzt benutzte Spieleinstellungen
  set: { input: 'sum', ask: true, voice: false },
};
// nur für die Anzeige
const U = { view: 'home', arg: null, typed: '', mod: 'S', sheet: null, filter: 'all', who: null, days: 0 };
let storeOk = true;

function load(raw) {
  try {
    const d = raw || JSON.parse(localStorage.getItem(KEY) || '{}');
    for (const k of Object.keys(S)) if (d[k] != null) S[k] = k === 'set' ? { ...S.set, ...d[k] } : d[k];
  } catch { storeOk = false; }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); storeOk = true; }
  catch { if (storeOk) toast('Speicher voll oder gesperrt. Bitte Daten sichern.'); storeOk = false; }
}
function put(it) { it.u = Date.now(); S.items[it.id] = it; S.dirty[it.id] = 1; save(); push(); }
const drop = id => put({ id, k: S.items[id]?.k, del: 1 });
const all = k => Object.values(S.items).filter(x => x.k === k && !x.del);
const players = () => all('p').sort((a, b) => a.name.localeCompare(b.name));
const matches = () => all('m').sort((a, b) => b.end - a.end);

// ---------- Abgleich (nur wenn die App als claude.ai-Seite läuft) ----------
let cloud = null, pushing = false;
async function sync() {
  try {
    if (!cloud) {
      if (!window.claude?.use) return;
      const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]);
      const id = db && user && await user.id();
      if (!id) return;
      cloud = { db, path: 'data/users/' + id };
    }
    const q = await cloud.db.collection(cloud.path).get();
    const seen = new Set();
    let changed = false;
    q.docs.forEach(s => {
      let it; try { it = JSON.parse(s.data().j); } catch { return; }
      if (!it?.id || !sane(it)) return;
      seen.add(it.id);
      const mine = S.items[it.id];
      if (!mine || mine.u < it.u) { S.items[it.id] = it; delete S.dirty[it.id]; changed = true; }
    });
    if (!q.metadata?.fromCache) for (const id in S.items) if (!seen.has(id)) S.dirty[id] = 1;
    if (changed) { cache.clear(); save(); if (['home', 'history', 'stats'].includes(U.view) && !U.sheet) render(); }
    push();
  } catch (e) { console.warn('Abgleich nicht möglich', e); }
}
async function push() {
  if (!cloud || pushing) return;
  pushing = true;
  try {
    for (let id; (id = Object.keys(S.dirty)[0]);) {
      const it = S.items[id];
      if (it) await cloud.db.doc(cloud.path + '/' + id).set({ j: JSON.stringify(it), u: it.u });
      if (S.items[id] === it) delete S.dirty[id];
    }
    save();
  } catch (e) { console.warn('Später erneut', e); }
  pushing = false;
}

// Fremde Daten (Import, Abgleich) nur übernehmen, wenn sie sich berechnen lassen
function sane(it) {
  if (it.del) return true;
  if (it.k === 'p') return typeof it.name === 'string';
  try { E.run(it); return it.k === 'm' && Array.isArray(it.p) && it.p.length > 0 && Number.isFinite(it.end); } catch { return false; }
}
const cache = new Map();
const calc = m => { const k = m.id + m.u; if (!cache.has(k)) cache.set(k, E.run(m)); return cache.get(k); };

// ---------- Spielarten ----------
const nums = (...a) => a.map(n => [n, String(n)]);
const CFG = {
  x01: { name: 'X01', def: { start: 501, legs: 2, sets: 1, out: 'double', in: 'straight' }, f: [
    ['start', 'Startpunkte', nums(101, 170, 301, 501, 701, 1001)],
    ['legs', o => (o.sets > 1 ? 'Gewonnene Legs pro Satz' : 'Gewonnene Legs zum Sieg'), nums(1, 2, 3, 4, 5, 7)],
    ['sets', 'Gewonnene Sätze zum Sieg', nums(1, 2, 3, 5)],
    ['out', 'Beenden mit', [['double', 'Doppel'], ['master', 'Doppel oder Triple'], ['straight', 'Beliebig']]],
    ['in', 'Beginnen mit', [['straight', 'Beliebig'], ['double', 'Doppel']]]] },
  cricket: { name: 'Cricket', def: { mode: 'std', legs: 1 }, f: [
    ['mode', 'Variante', [['std', 'Standard'], ['cut', 'Cut Throat']]],
    ['legs', 'Gewonnene Legs zum Sieg', nums(1, 2, 3, 5)]] },
  atc: { def: { field: 'A' }, f: [['field', 'Was zählt als Treffer?', [['A', 'Ganzes Segment'], ['D', 'Nur Doppel'], ['T', 'Nur Triple']]]] },
  bob: { def: {}, f: [] },
  shanghai: { def: { rounds: 7 }, f: [['rounds', 'Runden', nums(7, 10, 20)]] },
  score: { def: { visits: 10 }, f: [['visits', 'Aufnahmen', nums(5, 10, 20, 33)]] },
  check: { def: { range: '41-100', n: 10 }, f: [
    ['range', 'Rest zwischen', [['2-40', '2 und 40'], ['41-100', '41 und 100'], ['101-170', '101 und 170'], ['2-170', '2 und 170']]],
    ['n', 'Aufgaben', nums(5, 10, 20)]] },
  c121: { def: { tries: 10 }, f: [['tries', 'Versuche', nums(5, 10, 20)]] },
  target: { def: { field: 'T20', darts: 60 }, f: [['field', 'Zielfeld', null], ['darts', 'Darts', nums(30, 60, 99)]] },
};
const FIELDS = [...['T', 'D', 'S'].flatMap(r => Array.from({ length: 20 }, (_, i) => r + (20 - i))), 'DB', 'SB'];
const isDrill = t => !!E.DRILLS[t];
const gName = g => (g.t === 'x01' ? String(g.o.start) : g.t === 'cricket' ? (g.o.mode === 'cut' ? 'Cut Throat Cricket' : 'Cricket') : E.DRILLS[g.t].name);
const opts = t => ({ ...CFG[t].def, ...S.setup[t] });

// ---------- Dartscheibe ----------
function board(focus) {
  const P = (r, a) => { a *= Math.PI / 180; return (r * Math.sin(a)).toFixed(2) + ' ' + (-r * Math.cos(a)).toFixed(2); };
  const ring = (r1, r2, i) => { const a = i * 18 - 9, b = a + 18; return `M${P(r1, a)}A${r1} ${r1} 0 0 1 ${P(r1, b)}L${P(r2, b)}A${r2} ${r2} 0 0 0 ${P(r2, a)}Z`; };
  const [fn, fr] = focus || [];
  let h = '<circle r="225" fill="#111"/>';
  E.RING.forEach((n, i) => {
    const e = i % 2, on = r => focus && fn === n && (fr === 'A' || fr === r);
    const seg = (r1, r2, c, r) => `<path d="${ring(r1, r2, i)}" fill="${on(r) ? '#ffd23c' : c}" ${focus && !on(r) ? 'opacity=".45"' : ''} stroke="#a9a9a0" stroke-width=".8"/>`;
    const base = e ? '#f0dfb8' : '#1b1a18', hot = e ? '#16784f' : '#d0302a';
    h += seg(107, 162, base, 'S') + seg(15.9, 99, base, 'S') + seg(162, 170, hot, 'D') + seg(99, 107, hot, 'T');
    const [x, y] = P(195, i * 18).split(' ');
    h += `<text x="${x}" y="${y}" fill="${focus && fn === n ? '#ffd23c' : '#eee'}" font-size="30" text-anchor="middle" dominant-baseline="central" font-family="Barlow Condensed,Arial Narrow,Arial" font-weight="600">${n}</text>`;
  });
  const b = r => focus && fn === 25 && (fr === 'A' || fr === r);
  h += `<circle r="15.9" fill="${b('S') ? '#ffd23c' : '#16784f'}" stroke="#a9a9a0"/><circle r="6.35" fill="${b('D') ? '#ffd23c' : '#d0302a'}" stroke="#a9a9a0"/>`;
  return `<svg viewBox="-226 -226 452 452" aria-hidden="true">${h}</svg>`;
}

// ---------- Bausteine ----------
const btn = (a, html, cls = '', x = '') => `<button type="button" data-a="${esc(a)}" class="${cls}" ${x}>${html}</button>`;
const key = (a, html, cls = '', span = 0, x = '') => btn(a, html, 'key ' + cls, (span ? `style="grid-column:span ${span}" ` : '') + x);
const seg = (name, list, cur) => `<div class="seg">${list.map(([v, l]) => btn(name + ':' + v, esc(l), '', `aria-pressed="${v === cur}"`)).join('')}</div>`;
const date = t => new Date(t).toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric' });
const time = t => new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
const NAV = [['home', 'Spielen'], ['history', 'Verlauf'], ['stats', 'Statistik'], ['more', 'Mehr']];
const page = (v, h) => `<main>${h}</main><nav>${NAV.map(([k, l]) => btn('go:' + k, l, '', k === v ? 'aria-current="page"' : '')).join('')}</nav>`;
const topbar = (title, back, right = '<span class="ic"></span>') => `<div class="top">${btn(back, 'Zurück', 'ic')}<b>${esc(title)}</b>${right}</div>`;

// ---------- Ansichten ----------
const V = {
  home() {
    const g = S.g && !S.g.end ? S.g : null;
    return page('home', `<div class="hero">${board()}<h1>Darts Scorer</h1></div>
      ${g ? btn('resume', `<span>Weiterspielen</span><small>${esc(gName(g))}, ${esc(g.p.map(p => p.name).join(' gegen '))}</small>`, 'big red') : ''}
      <div class="stack">${btn('setup:x01', '<span>501 und mehr</span><small>301, 701, Sätze, Legs</small>', 'big')}
      ${btn('setup:cricket', '<span>Cricket</span><small>Standard, Cut Throat</small>', 'big')}</div>
      <section><h2>Training</h2><div class="list">${Object.entries(E.DRILLS).map(([k, d]) => {
        const b = bestOf(k);
        return btn('setup:' + k, `<span><b>${esc(d.name)}</b><small>${esc(d.info)}</small></span>${b == null ? '' : `<strong>${b}</strong>`}`);
      }).join('')}</div><p class="mut" style="margin-top:10px">Zahlen rechts: deine Bestwerte.</p></section>`);
  },

  setup() {
    const t = U.arg, o = opts(t), drill = isDrill(t), ps = players();
    S.sel = S.sel.filter(id => /^bot[1-8]$/.test(id) || ps.some(p => p.id === id));
    const sel = drill ? S.sel.filter(id => !id.startsWith('bot')).slice(0, 1) : S.sel;
    const bot = S.sel.find(id => id.startsWith('bot'));
    const pBtn = (id, name) => btn('sel:' + id, (!drill && sel.includes(id) ? `<i>${sel.indexOf(id) + 1}</i>` : '') + esc(name), '', `aria-pressed="${sel.includes(id)}"`);
    return `${topbar(drill ? E.DRILLS[t].name : CFG[t].name, 'go:home')}<main>
      ${drill ? `<p>${esc(E.DRILLS[t].info)}</p>` : ''}
      <fieldset><legend>${drill ? 'Wer trainiert?' : 'Spieler in Wurfreihenfolge'}</legend>
        ${ps.length ? `<div class="seg" style="margin-bottom:8px">${ps.map(p => pBtn(p.id, p.name)).join('')}</div>` : ''}
        <form class="row" data-f="addp"><input id="newp" maxlength="20" autocomplete="off" placeholder="${ps.length ? 'Neuer Spieler' : 'Dein Name'}" aria-label="Name des Spielers"><button class="key l" style="flex:0 0 120px;font-size:20px">Hinzufügen</button></form></fieldset>
      ${drill ? '' : `<fieldset><legend>Computergegner (Durchschnitt pro Aufnahme)</legend><div class="seg">${E.BOTS.map((b, i) => pBtn('bot' + (i + 1), 'ca. ' + b.avg)).join('')}</div></fieldset>
        ${sel.length > 1 ? btn('shuffle', 'Reihenfolge auslosen', 'big dim mid') : ''}`}
      ${CFG[t].f.map(([k, l, list]) => `<fieldset><legend>${typeof l === 'function' ? l(o) : l}</legend>${list ? seg('opt:' + k, list, o[k])
        : `<select id="field" data-c="opt:${k}" aria-label="${l}">${FIELDS.map(c => `<option value="${c}" ${c === o[k] ? 'selected' : ''}>${E.longName(c)}</option>`).join('')}</select>`}</fieldset>`).join('')}
      ${t === 'x01' ? `<fieldset><legend>Eingabe</legend>${seg('inp', [['sum', 'Summe pro Aufnahme'], ['dart', 'Jeder Dart einzeln']], S.set.input)}</fieldset>` : ''}
      ${btn('start', sel.length && !(bot && sel.length === 1) ? 'Los geht’s' : bot ? 'Noch einen Spieler wählen' : 'Spieler wählen', 'big red mid', sel.length && !(bot && sel.length === 1) ? '' : 'disabled')}</main>`;
  },

  game() {
    const g = S.g, st = E.run(g);
    const head = topbar(gTitle(g), 'go:home', btn('quit', 'Beenden', 'ic'));
    if (g.t === 'x01') return head + x01View(g, st);
    if (g.t === 'cricket') return head + cricketView(g, st);
    return head + drillView(g, st);
  },

  result() {
    const g = S.g, st = calc(g);
    const w = st.winner >= 0 ? g.p[st.winner].name : null;
    const best = isDrill(g.t) && !g.ab && matches().every(m => m.id === g.id || m.t !== g.t || m.p[0].id !== g.p[0].id || m.ab || pk(m) !== pk(g) || better(g.t, st.score, calc(m).score));
    return `<main><h1>${w && g.p.length > 1 ? esc(w) + ' gewinnt' : isDrill(g.t) ? esc(E.DRILLS[g.t].name) : g.ab ? 'Spiel beendet' : 'Geschafft'}</h1>
      ${best ? '<h2>Neuer Bestwert</h2>' : ''}${summary(g, st)}
      <div class="stack">${btn('again', g.p.length > 1 ? 'Revanche' : 'Nochmal', 'big red mid')}${btn('go:home', 'Zur Startseite', 'big mid')}
      ${g.ab ? '' : btn('undo', 'Letzte Eingabe korrigieren', 'big dim mid')}</div></main>`;
  },

  history() {
    const list = matches().filter(m => U.filter === 'all' || (U.filter === 'train' ? isDrill(m.t) : m.t === U.filter));
    return page('history', `<h1>Verlauf</h1>${seg('filter', [['all', 'Alle'], ['x01', 'X01'], ['cricket', 'Cricket'], ['train', 'Training']], U.filter)}
      ${list.length ? `<div class="list">${list.slice(0, U.more || 50).map(m => {
        const st = calc(m), r = isDrill(m.t) ? st.score : st.p.length > 1 ? st.p.map(p => (m.o.sets > 1 ? p.sets : m.t === 'x01' ? p.legsWon : p.legs)).join(':') : m.t === 'x01' ? d1(avg(st.p[0])) : '';
        return btn('detail:' + m.id, `<span><b>${esc(gName(m))}${m.ab ? ' (abgebrochen)' : ''}</b><small>${esc(m.p.map(p => p.name).join(', '))} · ${date(m.end)}</small></span><strong>${r}</strong>`);
      }).join('')}</div>${list.length > (U.more || 50) ? btn('older', 'Ältere anzeigen', 'big dim mid') : ''}`
        : '<p>Hier erscheinen deine Spiele, sobald du eins beendet hast.</p>' + btn('setup:x01', '501 starten', 'big mid')}`);
  },

  detail() {
    const m = S.items[U.arg];
    if (!m || m.del) { U.view = 'history'; return V.history(); }
    const st = calc(m);
    return `${topbar(gTitle(m), 'go:history')}<main><p class="mut">${date(m.end)}, ${time(m.start)} bis ${time(m.end)}${m.ab ? ', abgebrochen' : ''}</p>
      ${summary(m, st)}${btn('del:' + m.id, 'Spiel löschen', 'big dim mid')}</main>`;
  },

  stats() {
    const ps = players();
    if (!ps.length) return page('stats', `<h1>Statistik</h1><p>Lege einen Spieler an und spiele los. Danach siehst du hier Average, Checkoutquote und Trainingswerte.</p>${btn('setup:x01', '501 starten', 'big mid')}`);
    if (!ps.some(p => p.id === U.who)) U.who = (ps.find(p => S.sel.includes(p.id)) || ps[0]).id;
    const a = agg(U.who, U.days);
    const visits = [['180', a.c180], ['140+', a.c140], ['100+', a.c100], ['60+', a.c60]], mx = Math.max(1, ...visits.map(v => v[1]));
    return page('stats', `<h1>Statistik</h1>
      ${ps.length > 1 ? seg('who', ps.map(p => [p.id, p.name]), U.who) : ''}${seg('days', [[0, 'Gesamt'], [30, '30 Tage'], [7, '7 Tage']], U.days)}
      ${a.x.length ? `<div class="kpi"><div class="w"><b>${d1(avg(a))}</b>Average in ${a.x.length} X01-${a.x.length === 1 ? 'Spiel' : 'Spielen'}</div>
        ${[['First 9', a.f9d ? d1(a.f9p / a.f9d * 3) : '–'], ['Doppelquote', a.att ? Math.round(a.attHit / a.att * 100) + ' %' : '–'], ['Siege', a.duels ? a.wins + ' / ' + a.duels : '–'],
          ['Höchstes Finish', a.hiFin || '–'], ['Bestes Leg (501)', a.best ? a.best + ' Darts' : '–'], ['Beste Aufnahme', a.hi || '–']].map(([l, v]) => `<div><b>${v}</b>${l}</div>`).join('')}</div>
        ${a.x.length > 1 ? `<section><h2>Average pro Spiel</h2><p id="tip">Die letzten ${Math.min(40, a.x.length)} Spiele. Tippe auf die Linie für Details.</p><svg id="ch" role="img" aria-label="Verlauf des Averages, Werte stehen im Verlauf bei den Spielen"></svg></section>` : ''}
        <section class="stack"><h2>Hohe Aufnahmen</h2>${visits.map(([l, n]) => `<div class="hb"><span>${l}</span><i style="width:${n / mx * 100}%"></i><em>${n}</em></div>`).join('')}</section>`
        : '<p>Noch keine X01-Spiele in diesem Zeitraum.</p>'}
      ${a.cd ? `<section class="kpi"><div class="w"><h2 style="color:var(--cream)">Cricket</h2></div><div><b>${(a.cm / a.cd * 3).toFixed(2).replace('.', ',')}</b>Marks pro Runde</div><div><b>${a.cn}</b>Spiele</div><div><b>${a.cw}</b>Siege</div></section>` : ''}
      ${a.tr.length ? `<section><h2>Training</h2><div class="scroll"><table class="st"><thead><tr><th style="text-align:left">Übung</th><th>Bester</th><th>Letzter</th><th>Mal</th></tr></thead><tbody>${a.tr.map(r => `<tr><th>${esc(r.name)}</th><td>${r.best}</td><td>${r.last}</td><td>${r.n}</td></tr>`).join('')}</tbody></table></div></section>` : ''}`);
  },

  more() {
    const s = S.set, yn = [[true, 'An'], [false, 'Aus']], ps = players();
    return page('more', `<h1>Mehr</h1>
      <section><h2>Spieler</h2><div class="list">${ps.map(p => `<div><span>${esc(p.name)}</span>${btn('ren:' + p.id, 'Umbenennen', 'ic')}${btn('delp:' + p.id, 'Löschen', 'ic')}</div>`).join('') || '<div>Noch niemand angelegt.</div>'}</div>
        <form class="row" data-f="addp" style="margin-top:12px"><input id="newp" maxlength="20" autocomplete="off" placeholder="Neuer Spieler" aria-label="Name des Spielers"><button class="key l" style="flex:0 0 120px;font-size:20px">Hinzufügen</button></form></section>
      <fieldset><legend>Punkte ansagen</legend>${seg('voice', yn, s.voice)}</fieldset>
      <fieldset><legend>Bei Summeneingabe nach Darts auf Doppel fragen</legend>${seg('ask', yn, s.ask)}<p class="mut" style="margin-top:8px">Nötig für deine Doppelquote.</p></fieldset>
      <section class="stack"><h2>Daten sichern</h2><p class="mut">${cloud ? 'Beendete Spiele werden in deinem Claude-Konto gespeichert.' : 'Alle Daten liegen nur auf diesem Gerät. Sichere sie ab und zu.'}</p>
        ${btn('export', 'Sicherung erstellen', 'big mid')}${btn('import', 'Sicherung einspielen', 'big dim mid')}</section>`);
  },
};

function gTitle(g) {
  if (isDrill(g.t)) return E.DRILLS[g.t].name;
  const legs = g.o.legs + (g.o.legs > 1 ? ' Legs' : ' Leg');
  return gName(g) + ', auf ' + (g.o.sets > 1 ? g.o.sets + ' Sätze zu ' + legs : legs);
}
const avg = p => (p.darts ? p.pts / p.darts * 3 : 0);

function x01View(g, st) {
  const cur = g.cur, me = st.p[st.turn], bot = g.p[st.turn].bot;
  const r = E.evalDarts(me.rest, me.open, g.o, cur);
  const dart = S.set.input === 'dart' || cur.length;
  const way = r.open && E.route(r.left, 3 - cur.length, g.o.out);
  const many = g.p.length > 2;
  const cards = g.p.map((p, i) => {
    const q = st.p[i], on = i === st.turn;
    return `<div class="pl ${on ? 'on' : ''}"><header><span>${esc(p.name)}</span><span>${g.o.sets > 1 ? 'S ' + q.sets + '  ' : ''}L ${q.legs}${st.starter === i ? ' •' : ''}</span></header>
      <div class="rest">${on ? r.left : q.rest}</div><footer><span>Ø ${d1(avg(q))}</span><span>Darts ${q.legD}</span>${q.last != null ? `<span>Zuletzt ${q.last}</span>` : ''}</footer></div>`;
  }).join('');
  const hint = way ? way.map(c => `<b>${E.label(c)}</b>`).join('') : !r.open ? 'Doppel zum Start' : '';
  const slots = dart ? [0, 1, 2].map(i => `<span class="slot ${cur[i] ? 'f' : ''}">${cur[i] ? E.label(cur[i]) : '&nbsp;'}</span>`).join('') : '';
  return `<div class="game"><div class="ps ${many ? 'many' : g.p.length === 2 ? 'two' : ''}">${cards}</div>
    <div class="hint">${slots}${hint}</div>${bot ? `<div class="typed e">${esc(g.p[st.turn].name)} wirft</div>` : ''}${dart ? dartPad(bot) : (bot ? '' : typedView()) + sumPad(bot, true)}</div>`;
}
const typedView = () => `<div class="typed ${U.typed ? '' : 'e'}">${U.typed || 'Punkte der Aufnahme'}</div>`;
function sumPad(off, x) {
  const d = off ? 'disabled' : '', quick = [26, 41, 45, 60, 81, 85, 100, 140];
  return `<div class="pad k12">${quick.map(n => key('sum:' + n, n, 's', 3, d)).join('')}
    ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => key('dig:' + n, n, '', 4, d)).join('')}
    ${key('back', 'Löschen', 's', 4, d)}${key('dig:0', 0, '', 4, d)}${key('ok', 'OK', 'l', 4, d)}
    ${key('undo', 'Rückgängig', 's', x ? 3 : 12)}${x ? key('bust', 'Bust', 's', 3, d) + key('left', 'Als Rest', 's', 3, d) + key('inp:dart', 'Einzeln', 's', 3, d) : ''}</div>`;
}
function dartPad(off) {
  const d = off ? 'disabled' : '', m = U.mod;
  return `<div class="pad k5">${Array.from({ length: 20 }, (_, i) => key('dart:' + (i + 1), (m === 'S' ? '' : m) + (i + 1), '', 0, d)).join('')}
    ${key('mod:D', 'Doppel', 's', 0, d + ` aria-pressed="${m === 'D'}"`)}${key('mod:T', 'Triple', 's', 0, d + ` aria-pressed="${m === 'T'}"`)}
    ${key('dart:25', m === 'D' ? 'Bull' : 25, 's', 0, m === 'T' ? 'disabled' : d)}${key('dart:0', 'Daneben', 's', 0, d)}${key('undo', 'Korrektur', 'r s')}
    ${S.g.cur.length ? '' : key('inp:sum', 'Lieber die Summe eingeben', 's', 5, d)}</div>`;
}

const mark = n => (n ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" role="img" aria-label="${n} Treffer"><path d="M5 19 19 5${n > 1 ? 'M5 5 19 19' : ''}"/>${n > 2 ? '<circle cx="12" cy="12" r="10" stroke-width="2.4"/>' : ''}</svg>` : '');
function cricketView(g, st) {
  const t = st.turn, bot = g.p[t].bot, on = i => (i === t ? 'on' : ''), d = bot || st.legWin || g.cur.length > 2 ? 'disabled' : '';
  return `<div class="game"><div class="cw"><table class="cr"><thead><tr><th></th>${g.p.map((p, i) => `<th class="${on(i)}">${esc(p.name)}${g.o.legs > 1 ? ' (' + st.p[i].legs + ')' : ''}</th>`).join('')}</tr></thead><tbody>
    <tr><th>Punkte</th>${st.p.map((q, i) => `<td class="pts ${on(i)}">${q.pts}</td>`).join('')}</tr>
    ${E.CRICKET.map(n => `<tr><th class="n">${n === 25 ? 'Bull' : n}</th>${st.p.map((q, i) => `<td class="${on(i)}" style="height:34px">${mark(q.m[n])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <div class="hint">${bot ? esc(g.p[t].name) + ' wirft' : [0, 1, 2].map(i => `<span class="slot ${g.cur[i] ? 'f' : ''}">${g.cur[i] ? E.label(g.cur[i]) : '&nbsp;'}</span>`).join('')}</div>
    <div class="pad k7" style="max-height:340px;min-height:230px">${['S', 'D', 'T'].flatMap(m => E.CRICKET.map(n => key('cd:' + (n === 25 ? m + 'B' : m + n), n === 25 ? (m === 'S' ? '25' : m === 'D' ? 'Bull' : '') : (m === 'S' ? '' : m) + n, m === 'S' ? '' : 's', 0, m === 'T' && n === 25 ? 'disabled' : d))).join('')}
    ${key('undo', 'Korrektur', 'r s', 2)}${key('cd:M', 'Daneben', 's', 2, d)}${key('cdone', st.legWin ? 'Leg gewonnen' : 'Weiter', 'l s', 3, bot ? 'disabled' : '')}</div></div>`;
}

function drillView(g, st) {
  const D = E.DRILLS[g.t], pads = {
    hit: key('ev:0', 'Daneben') + key('ev:1', 'Treffer', 'l'),
    count: [0, 1, 2, 3].map(n => key('ev:' + n, n === 1 ? '1 Treffer' : n + ' Treffer', n ? 'l' : '')).join(''),
    sdt: key('ev:0', 'Daneben') + key('ev:1', 'Single', 'l') + key('ev:2', 'Doppel', 'l') + key('ev:3', 'Triple', 'l'),
    check: key('ev:0', 'Nicht geschafft') + key('ev:1', 'Ausgemacht', 'l'),
  };
  return `<div class="bar"><i style="width:${st.step / st.steps * 100}%"></i></div><div class="game"><div class="drill ${D.pad === 'sum' ? '' : 'tall'}">${board(st.focus)}<div><h1>${esc(st.target)}</h1>
    <div class="sc">${st.score}</div><p class="mut">${esc(D.unit)}</p>${st.facts.map(([l, v]) => `<p class="mut">${l}: ${v}</p>`).join('')}${st.inVisit != null ? `<p class="mut">Dart ${st.inVisit + 1} von 3</p>` : ''}</div></div>
    ${st.route !== undefined ? `<div class="hint">${(st.route || []).map(c => `<b>${E.label(c)}</b>`).join('')}</div>` : ''}
    ${D.pad === 'sum' ? typedView() + sumPad(false, false) : `<div class="pad k2">${pads[D.pad]}${key('undo', 'Rückgängig', 's', 2)}</div>`}</div>`;
}

function summary(g, st) {
  if (isDrill(g.t)) return `<div class="kpi"><div class="w"><b>${st.score}</b>${esc(E.DRILLS[g.t].unit)}, ${esc(g.p[0].name)}</div>${st.facts.map(([l, v]) => `<div><b style="font-size:26px">${v}</b>${l}</div>`).join('')}</div>`;
  const x = g.t === 'x01', P = st.p;
  const rows = x ? [...(g.o.sets > 1 ? [['Sätze', p => p.sets]] : []), ['Legs gewonnen', p => p.legsWon], ['Average', p => d1(avg(p))], ['First 9', p => (p.f9d ? d1(p.f9p / p.f9d * 3) : '–')],
    ...(g.o.out === 'double' ? [['Doppelquote', p => (p.att ? `${Math.round(p.attHit / p.att * 100)} % (${p.attHit}/${p.att})` : '–')]] : []),
    ['Höchstes Finish', p => p.hiFin || '–'], ['Bestes Leg', p => (p.best ? p.best + ' Darts' : '–')], ['Beste Aufnahme', p => p.hi], ['180', p => p.c180], ['140+', p => p.c140], ['100+', p => p.c100], ['60+', p => p.c60]]
    : [['Legs', p => p.legs], ['Marks pro Runde', p => (p.darts ? (p.marks / p.darts * 3).toFixed(2).replace('.', ',') : '–')], ['Darts', p => p.darts]];
  const names = g.p.map(p => `<th>${esc(p.name)}</th>`).join('');
  let legs = '';
  if (x) legs = [...st.legsDone, ...(st.leg.v.length && !st.over ? [st.leg] : [])].map((l, k) => {
    const R = Math.ceil(l.v.length / g.p.length), cell = v => (v ? `<td>${v.b ? 'Bust' : v.s}${v.d ? ` <small class="mut">${v.d.map(E.label).join(' ')}</small>` : ''}</td><td class="mut">${v.rest}</td>` : '<td></td><td></td>');
    return `<details><summary>Leg ${k + 1}: ${l.w != null ? esc(g.p[l.w].name) + ', ' + l.darts + ' Darts' : 'nicht beendet'}</summary><div class="scroll"><table class="st v"><thead><tr>${g.p.map(p => `<th>${esc(p.name)}</th><th class="mut">Rest</th>`).join('')}</tr></thead><tbody>
      ${Array.from({ length: R }, (_, r) => '<tr>' + g.p.map((_, i) => cell(l.v.filter(v => v.i === i)[r])).join('') + '</tr>').join('')}</tbody></table></div></details>`;
  }).join('');
  return `<div class="scroll"><table class="st"><thead><tr><th></th>${names}</tr></thead><tbody>${rows.map(([l, f]) => `<tr><th>${l}</th>${P.map(p => `<td>${f(p)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${legs ? `<section>${legs}</section>` : ''}`;
}

// ---------- Statistik ----------
const better = (t, a, b) => (E.DRILLS[t].lower ? a < b : a > b);
// Nur gleiche Einstellungen sind vergleichbar
const pk = m => { const o = { ...m.o }; delete o.tasks; return m.t + JSON.stringify(Object.keys(o).sort().map(k => o[k])); };
function bestOf(t) {
  const who = S.sel.find(id => !id.startsWith('bot')) || players()[0]?.id;
  let g = { t, o: opts(t) }, b = null;
  for (const m of matches()) if (m.t === t && !m.ab && m.p[0].id === who && pk(m) === pk(g)) { const s = calc(m).score; if (b == null || better(t, s, b)) b = s; }
  return b;
}
function agg(pid, days) {
  const a = { x: [], pts: 0, darts: 0, f9p: 0, f9d: 0, att: 0, attHit: 0, c180: 0, c140: 0, c100: 0, c60: 0, hiFin: 0, hi: 0, best: 0, duels: 0, wins: 0, cd: 0, cm: 0, cn: 0, cw: 0, tr: [] };
  const since = days ? Date.now() - days * 864e5 : 0, tr = {};
  for (const m of matches()) {
    const i = m.p.findIndex(p => p.id === pid);
    if (i < 0 || m.end < since) continue;
    const st = calc(m);
    if (isDrill(m.t)) {
      if (m.ab) continue;
      const k = pk(m), f = CFG[m.t].f.map(([n, , l]) => (l ? l.find(q => q[0] === m.o[n])?.[1] : E.longName(m.o[n]))).filter(Boolean).join(', ');
      const r = tr[k] ||= { name: E.DRILLS[m.t].name + (f ? ' (' + f + ')' : ''), best: st.score, last: st.score, n: 0 };
      r.n++; if (better(m.t, st.score, r.best)) r.best = st.score;
      continue;
    }
    const p = st.p[i];
    if (m.t === 'cricket') { a.cd += p.darts; a.cm += p.marks; a.cn++; if (st.winner === i && m.p.length > 1) a.cw++; continue; }
    if (!p.darts) continue;
    a.x.push({ v: avg(p), t: m.end, n: gName(m) });
    for (const k of ['pts', 'darts', 'f9p', 'f9d', 'att', 'attHit', 'c180', 'c140', 'c100', 'c60']) a[k] += p[k];
    a.hiFin = Math.max(a.hiFin, p.hiFin); a.hi = Math.max(a.hi, p.hi);
    if (m.o.start === 501 && p.best && (!a.best || p.best < a.best)) a.best = p.best;
    if (m.p.length > 1 && !m.ab) { a.duels++; if (st.winner === i) a.wins++; }
  }
  a.tr = Object.values(tr);
  return a;
}
function chart() {
  const svg = $('#ch'); if (!svg) return;
  const pts = agg(U.who, U.days).x.slice(0, 40).reverse(), W = svg.clientWidth, H = 190, L = 34, R = 34, T = 14, B = 24;
  const vs = pts.map(p => p.v), lo = Math.floor((Math.min(...vs) - 3) / 10) * 10, hi = Math.ceil((Math.max(...vs) + 3) / 10) * 10;
  const X = i => L + i / (pts.length - 1) * (W - L - R), Y = v => T + (hi - v) / (hi - lo) * (H - T - B);
  const step = Math.max(10, Math.ceil((hi - lo) / 40) * 10);
  let h = '';
  for (let v = Math.max(0, lo); v <= hi; v += step) h += `<path d="M${L} ${Y(v)}H${W - R}" stroke="#2c6250"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`;
  h += `<path d="M${pts.map((p, i) => X(i).toFixed(1) + ' ' + Y(p.v).toFixed(1)).join('L')}" fill="none" stroke="#f5ead2" stroke-width="2" stroke-linejoin="round"/>
    <text x="${L}" y="${H - 4}">${date(pts[0].t)}</text><text x="${W - R}" y="${H - 4}" text-anchor="end">${W > 300 ? date(pts.at(-1).t) : ''}</text>
    <path id="cx" stroke="#b9cdbf"/><circle id="cd" r="5" fill="#f5ead2" stroke="#0d4032" stroke-width="2"/>`;
  svg.innerHTML = h;
  const show = i => { $('#cd').setAttribute('cx', X(i)); $('#cd').setAttribute('cy', Y(pts[i].v)); };
  show(pts.length - 1);
  svg.onpointermove = svg.onpointerdown = e => {
    const i = Math.max(0, Math.min(pts.length - 1, Math.round((e.clientX - svg.getBoundingClientRect().left - L) / (W - L - R) * (pts.length - 1))));
    show(i); $('#cx').setAttribute('d', `M${X(i)} ${T}V${H - B}`);
    $('#tip').textContent = `${d1(pts[i].v)} im ${pts[i].n} am ${date(pts[i].t)}`;
  };
}

// ---------- Spielablauf ----------
let botTimer, wake;
function render() {
  clearTimeout(botTimer);
  if (['game', 'result'].includes(U.view) && !S.g) U.view = 'home';
  const same = render.last === U.view + U.arg, y = same ? $('main')?.scrollTop : 0;
  render.last = U.view + U.arg;
  $('#app').innerHTML = V[U.view]() + (U.sheet ? `<div class="veil"><div class="sheet" role="dialog" aria-modal="true">${U.sheet.html}</div></div>` : '');
  if (y && $('main')) $('main').scrollTop = y;
  if (U.view === 'stats') chart();
  if (U.view === 'game') {
    $('.ps .on')?.scrollIntoView({ block: 'nearest' });
    if (!U.sheet && !isDrill(S.g.t)) {
      const g = S.g, st = E.run(g);
      if (!st.over && g.p[st.turn].bot) botTimer = setTimeout(() => commit(E.botVisit(g)), 1100);
    }
  }
  awake(U.view === 'game');
}
async function awake(on) {
  try {
    if (on && !wake && document.visibilityState === 'visible') { wake = 'p'; wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); }
    else if (!on && wake?.release) wake.release();
  } catch { wake = 'off'; }
}
let toastT;
function toast(t) { $('#toast').textContent = t; clearTimeout(toastT); toastT = setTimeout(() => { $('#toast').textContent = ''; }, 2200); }
function say(t) {
  if (!S.set.voice) return;
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = 'de-DE'; speechSynthesis.speak(u); } catch { /* keine Sprachausgabe */ }
}
const sheet = html => { U.sheet = { html }; render(); };
const closeSheet = () => { U.sheet = null; };

function archive(g, ab) {
  g.end = Date.now(); if (ab) g.ab = 1;
  const { cur, ...m } = g;
  put({ ...m, k: 'm' }); S.g = { ...S.items[g.id], cur: [] }; save();
}
function commit(e) {
  const g = S.g, before = E.run({ ...g, cur: [] });
  g.ev.push(e); g.cur = []; U.typed = ''; U.mod = 'S'; closeSheet();
  const st = E.run(g);
  if (!isDrill(g.t)) {
    const name = g.p[before.turn].name;
    if (st.over) say('Spiel gewonnen, ' + name);
    else if (st.legsDone.length > before.legsDone.length) { const l = st.legsDone.at(-1); toast(`Leg für ${name}${l.darts ? ', ' + l.darts + ' Darts' : ''}`); say('Leg für ' + name); }
    else if (g.t === 'x01') {
      const q = st.p[st.turn]; say((e.b ? 'Überworfen' : e.s) + (q.rest <= 170 && E.route(q.rest, 3, g.o.out) ? `. ${g.p[st.turn].name}, ${q.rest} Rest` : ''));
      if (e.b) toast('Überworfen'); else if (g.p[before.turn].bot) toast(`${name}: ${e.s}`); else if (e.s === 180) toast('180!');
    }
  }
  if (st.over) { archive(g); U.view = 'result'; }
  save(); render();
}
function undo() {
  const g = S.g;
  if (g.end) { drop(g.id); delete g.end; U.view = 'game'; }
  U.typed = ''; U.mod = 'S';
  if (g.cur.length) g.cur.pop();
  else if (isDrill(g.t)) g.ev.pop();
  else while (g.ev.length) {
    const e = g.ev.pop();
    if (g.p[E.run(g).turn].bot) continue;     // Würfe des Computers mit zurücknehmen
    if (e.d) g.cur = e.d.slice(0, -1);
    break;
  }
  save(); render();
}
function enterSum(s) {
  const g = S.g;
  if (g.t !== 'x01') {
    if (!E.validScore(s)) return toast(s + ' ist mit drei Darts nicht möglich');
    if (g.t === 'c121') { const r = E.run(g).rest; if (s === r && E.minDarts(r, 'double') > 3) return toast(r + ' kann man nicht ausmachen'); }
    return commit(s);
  }
  const me = E.run(g).p[E.run(g).turn], c = E.checkSum(me.rest, g.o, s), dbl = g.o.out === 'double';
  if (c.err) { U.typed = ''; render(); return toast(c.err); }
  if (c.win) {
    U.fin = { s, min: c.minN, n: c.minN, a: 1, dbl: dbl && S.set.ask };
    if (c.minN === 3 && dbl) return commit({ s, n: 3, a: 1 });
    return finSheet();
  }
  const e = c.bust ? { s: 0, n: 3, b: 1 } : { s, n: 3 };
  const m = dbl && S.set.ask && me.open ? E.maxAttempts(me.rest, s, c.bust) : 0;
  if (!m) { if (dbl && S.set.ask) e.a = 0; return commit(e); }
  U.ev = e;
  sheet(`<h2>${c.bust ? 'Überworfen. ' : ''}Wie viele Darts gingen auf ein Doppel?</h2><div class="seg">${Array.from({ length: m + 1 }, (_, i) => btn('att:' + i, i)).join('')}</div>${btn('close', 'Eingabe ändern', 'big dim mid')}`);
}
function finSheet() {
  const f = U.fin, maxA = f.n - f.min + 1; f.a = Math.min(f.a, maxA);
  const r = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => [a + i, String(a + i)]);
  sheet(`<h2>${f.s} ausgemacht</h2>${f.min < 3 ? `<fieldset><legend>Mit wie vielen Darts?</legend>${seg('fn', r(f.min, 3), f.n)}</fieldset>` : ''}
    ${f.dbl && maxA > 1 ? `<fieldset><legend>Davon auf ein Doppel</legend>${seg('fa', r(1, maxA), f.a)}</fieldset>` : ''}${btn('fin', 'Leg beenden', 'big red mid')}${btn('close', 'Eingabe ändern', 'big dim mid')}`);
}
function newGame(t, o, p) {
  if (S.g && !S.g.end && S.g.ev.length) { archive(S.g, true); toast('Offenes Spiel als abgebrochen gespeichert'); }
  o = { ...o };
  if (t === 'check') o.tasks = E.makeTasks(...o.range.split('-').map(Number), o.n);
  S.g = { id: uid('m'), t, o, p, ev: [], cur: [], start: Date.now() };
  U.view = 'game'; U.typed = ''; U.mod = 'S'; save(); render();
}

// ---------- Aktionen ----------
const A = {
  go(v) { U.view = v; U.arg = null; U.more = 50; render(); },
  resume() { U.view = 'game'; render(); },
  setup(t) { U.view = 'setup'; U.arg = t; if (!S.sel.length && players()[0]) S.sel = [players()[0].id]; render(); },
  sel(id) {
    if (isDrill(U.arg)) S.sel = [id, ...S.sel.filter(x => x !== id)];
    else if (S.sel.includes(id)) S.sel = S.sel.filter(x => x !== id);
    else if (S.sel.length >= 6) return toast('Höchstens sechs Spieler');
    else S.sel.push(id);
    save(); render();
  },
  shuffle() { for (let i = S.sel.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [S.sel[i], S.sel[j]] = [S.sel[j], S.sel[i]]; } save(); render(); toast('Es beginnt ' + pInfo(S.sel[0]).name); },
  opt(k, v) { const l = CFG[U.arg].f.find(f => f[0] === k)[2]; S.setup[U.arg] = { ...opts(U.arg), [k]: l ? l.find(x => String(x[0]) === v)[0] : v }; save(); render(); },
  inp(v) { S.set.input = v; U.typed = ''; save(); render(); },
  start() { const t = U.arg, ids = isDrill(t) ? S.sel.filter(i => !i.startsWith('bot')).slice(0, 1) : S.sel; if (ids.length) newGame(t, opts(t), ids.map(pInfo)); },
  again() { const g = S.g; newGame(g.t, g.o, g.p.length > 1 ? [...g.p.slice(1), g.p[0]] : g.p); },
  undo,
  quit() {
    if (!S.g.ev.length) { S.g = null; save(); return A.go('home'); }
    sheet(`<h2>Spiel beenden?</h2>${btn('close', 'Weiterspielen', 'big mid')}${btn('qsave', 'Beenden und speichern', 'big dim mid')}${btn('qdrop', 'Verwerfen', 'big dim mid')}`);
  },
  qsave() { closeSheet(); archive(S.g, true); U.view = 'result'; render(); },
  qdrop() { closeSheet(); S.g = null; save(); A.go('home'); },
  close() { closeSheet(); render(); },
  dig(n) { if (U.typed.length < 3) U.typed = String(+(U.typed + n)); render(); },
  back() { U.typed = U.typed.slice(0, -1); render(); },
  ok() { if (U.typed === '') return toast('Erst Punkte eingeben, 0 geht auch'); enterSum(+U.typed); },
  sum(n) { enterSum(+n); },
  left() {
    const st = E.run(S.g), s = st.p[st.turn].rest - +U.typed;
    if (U.typed === '') return toast('Erst den Rest eintippen');
    if (s < 0) return toast('Der Rest ist zu hoch');
    enterSum(s);
  },
  bust() {
    const g = S.g, st = E.run(g), me = st.p[st.turn];
    if (me.rest > 180) return toast('Hier kann man sich nicht überwerfen');
    U.typed = ''; const m = g.o.out === 'double' && S.set.ask ? E.maxAttempts(me.rest, 0, true) : 0, e = { s: 0, n: 3, b: 1 };
    if (!m) return commit(e);
    U.ev = e; sheet(`<h2>Überworfen. Wie viele Darts gingen auf ein Doppel?</h2><div class="seg">${Array.from({ length: m + 1 }, (_, i) => btn('att:' + i, i)).join('')}</div>${btn('close', 'Eingabe ändern', 'big dim mid')}`);
  },
  att(n) { commit({ ...U.ev, a: +n }); },
  fn(n) { U.fin.n = +n; finSheet(); }, fa(n) { U.fin.a = +n; finSheet(); },
  fin() { const f = U.fin, e = { s: f.s, n: f.n }; if (f.dbl) e.a = f.a; commit(e); },
  mod(m) { U.mod = U.mod === m ? 'S' : m; render(); },
  dart(n) {
    const g = S.g, st = E.run(g), me = st.p[st.turn];
    g.cur.push(n === '0' ? 'M' : U.mod + (n === '25' ? 'B' : n)); U.mod = 'S';
    if (E.evalDarts(me.rest, me.open, g.o, g.cur).done) return commit(E.dartEvent(me.rest, me.open, g.o, g.cur));
    save(); render();
  },
  cd(c) { S.g.cur.push(c); if (S.g.cur.length === 3) return commit({ d: S.g.cur }); save(); render(); },
  cdone() { const g = S.g, d = [...g.cur]; if (!E.run(g).legWin) while (d.length < 3) d.push('M'); commit({ d }); },
  ev(n) { commit(+n); },
  filter(v) { U.filter = v; U.more = 50; render(); }, older() { U.more = (U.more || 50) + 50; render(); },
  detail(id) { U.view = 'detail'; U.arg = id; render(); },
  del(id) { sheet(`<h2>Dieses Spiel endgültig löschen?</h2>${btn('delok:' + id, 'Löschen', 'big red mid')}${btn('close', 'Behalten', 'big mid')}`); },
  delok(id) { closeSheet(); drop(id); if (S.g?.id === id) S.g = null; A.go('history'); },
  who(v) { U.who = v; render(); }, days(v) { U.days = +v; render(); },
  voice(v) { S.set.voice = v === 'true'; save(); render(); say('Ansage ist an'); },
  ask(v) { S.set.ask = v === 'true'; save(); render(); },
  ren(id) { sheet(`<h2>Umbenennen</h2><form class="stack" data-f="ren:${id}"><input id="rn" maxlength="20" value="${esc(S.items[id].name)}" aria-label="Name"><button class="big mid">Speichern</button></form>${btn('close', 'Abbrechen', 'big dim mid')}`); $('#rn').focus(); },
  delp(id) { sheet(`<h2>${esc(S.items[id].name)} löschen?</h2><p>Gespielte Spiele bleiben im Verlauf.</p>${btn('delpok:' + id, 'Löschen', 'big red mid')}${btn('close', 'Behalten', 'big mid')}`); },
  delpok(id) { closeSheet(); drop(id); S.sel = S.sel.filter(x => x !== id); save(); render(); },
  export() {
    const own = self === top;
    sheet(`<h2>Sicherung</h2><p>Kopiere den Text und bewahre ihn auf, zum Beispiel in einer Notiz.</p><textarea id="ex" readonly aria-label="Sicherungstext"></textarea>${btn('copy', 'Kopieren', 'big red mid')}${own ? btn('dl', 'Als Datei speichern', 'big mid') : ''}${btn('close', 'Schließen', 'big dim mid')}`);
    $('#ex').value = JSON.stringify({ darts: 1, items: Object.values(S.items).filter(i => !i.del) });
  },
  async copy() { const t = $('#ex'); try { await navigator.clipboard.writeText(t.value); toast('Kopiert'); } catch { t.select(); toast('Bitte markierten Text selbst kopieren'); } },
  dl() { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([$('#ex').value], { type: 'application/json' })); a.download = 'darts-sicherung.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); },
  import() { sheet(`<h2>Sicherung einspielen</h2><p>Füge den Text ein oder wähle eine Datei. Vorhandene Spiele bleiben erhalten.</p><textarea id="im" aria-label="Sicherungstext"></textarea><input type="file" id="imf" accept=".json,application/json,text/plain" aria-label="Sicherungsdatei">${btn('imok', 'Einspielen', 'big red mid')}${btn('close', 'Abbrechen', 'big dim mid')}`); },
  async imok() {
    try {
      const f = $('#imf').files[0], d = JSON.parse(f ? await f.text() : $('#im').value);
      let n = 0;
      for (const it of d.items) if (/^[mp][a-z0-9]+$/.test(it?.id) && sane(it) && (!S.items[it.id] || S.items[it.id].del)) { it.u = Date.now(); S.items[it.id] = it; S.dirty[it.id] = 1; n++; }
      save(); push(); closeSheet(); render(); toast(n + ' Einträge übernommen');
    } catch { toast('Das ist keine gültige Sicherung'); }
  },
};
const pInfo = id => (id.startsWith('bot') ? { id, name: 'Computer ' + E.BOTS[id[3] - 1].avg, bot: +id[3] } : { id, name: S.items[id].name });
const act = s => { const [a, ...r] = s.split(':'); A[a](...r); };

document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && !b.disabled) act(b.dataset.a); });
document.addEventListener('change', e => { if (e.target.dataset.c) act(e.target.dataset.c + ':' + e.target.value); });
document.addEventListener('submit', e => {
  e.preventDefault();
  const [f, id] = (e.target.dataset.f || '').split(':');
  const name = e.target.querySelector('input').value.trim();
  if (!name) return toast('Bitte einen Namen eingeben');
  if (players().some(p => p.id !== id && p.name.toLowerCase() === name.toLowerCase())) return toast('Den Namen gibt es schon');
  if (f === 'ren') { put({ ...S.items[id], name }); closeSheet(); }
  else { const p = { id: uid('p'), k: 'p', name }; put(p); if (U.view === 'setup') { if (isDrill(U.arg)) S.sel.unshift(p.id); else if (S.sel.length < 6) S.sel.push(p.id); save(); } }
  render();
});
document.addEventListener('keydown', e => {
  if (U.sheet) { if (e.key === 'Escape') A.close(); return; }
  if (U.view !== 'game' || !$('[data-a=ok]:not(:disabled)')) return;
  if (/^\d$/.test(e.key)) A.dig(e.key); else if (e.key === 'Backspace') A.back(); else if (e.key === 'Enter') { e.preventDefault(); A.ok(); }
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { if (wake !== 'off') awake(U.view === 'game'); sync(); } });
let rw = innerWidth;
addEventListener('resize', () => { if (innerWidth !== rw) { rw = innerWidth; if (U.view === 'stats') chart(); } });

function boot(d) {
  load(d?.S); if (d?.U) Object.assign(U, d.U);
  else if (S.g && !S.g.end) U.view = 'game';
  render(); sync();
  try { navigator.storage?.persist?.(); } catch { /* egal */ }
  if (self === top && 'serviceWorker' in navigator && !window.claude) navigator.serviceWorker.register('sw.js').catch(() => {});
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ S, U: { ...U, sheet: null } }));
if (hot?.ready) hot.ready(boot); else boot(hot?.data);
}
