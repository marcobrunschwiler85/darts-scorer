// Spiellogik ohne Oberfläche. Ein Spiel ist eine Liste von Eingaben (g.ev);
// der Spielstand wird immer daraus neu berechnet. Dadurch ist Rückgängig trivial.
//
// Dart-Codes: "T20" "D16" "S5", "SB" (25), "DB" (50), "M" (daneben)
const Engine = (() => {
  const RING = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
  const CRICKET = [20, 19, 18, 17, 16, 15, 25];

  const mult = c => (c === 'M' ? 0 : c[0] === 'T' ? 3 : c[0] === 'D' ? 2 : 1);
  const num = c => (c === 'M' ? 0 : c.slice(1) === 'B' ? 25 : +c.slice(1));
  const val = c => mult(c) * num(c);
  const label = c => (c === 'M' ? '0' : c === 'SB' ? '25' : c === 'DB' ? 'Bull' : c[0] === 'S' ? c.slice(1) : c);

  const singles = [], doubles = [], trebles = [];
  for (let i = 20; i > 0; i--) { singles.push('S' + i); doubles.push('D' + i); trebles.push('T' + i); }
  singles.push('SB'); doubles.push('DB');
  const ALL = [...trebles, ...singles, ...doubles];
  const VALUES = [...new Set(ALL.map(val))];

  // ---------- Checkouts ----------
  const finishers = out => (out === 'double' ? doubles : out === 'master' ? [...doubles, ...trebles] : ALL);
  const finCache = {};
  // Mindestanzahl Darts zum Ausmachen (Infinity = nicht mit 3 Darts möglich)
  function minDarts(rest, out) {
    if (!finCache[out]) {
      const t = {};
      let layer = finishers(out).map(val);
      for (let n = 1; n <= 3; n++) {
        for (const r of layer) if (!(r in t)) t[r] = n;
        layer = layer.flatMap(r => VALUES.map(v => r + v));
        layer = [...new Set(layer)];
      }
      finCache[out] = t;
    }
    return finCache[out][rest] || Infinity;
  }

  const TABLE = {};
  `170 T20 T20 DB|167 T20 T19 DB|164 T20 T18 DB|161 T20 T17 DB|160 T20 T20 D20|158 T20 T20 D19|157 T20 T19 D20
156 T20 T20 D18|155 T20 T19 D19|154 T20 T18 D20|153 T20 T19 D18|152 T20 T20 D16|151 T20 T17 D20|150 T20 T18 D18
149 T20 T19 D16|148 T20 T20 D14|147 T20 T17 D18|146 T20 T18 D16|145 T20 T19 D14|144 T20 T20 D12|143 T20 T17 D16
142 T20 T14 D20|141 T20 T19 D12|140 T20 T20 D10|139 T20 T13 D20|138 T20 T18 D12|137 T20 T19 D10|136 T20 T20 D8
135 T20 T17 D12|134 T20 T14 D16|133 T20 T19 D8|132 T20 T16 D12|131 T20 T13 D16|130 T20 T20 D5|129 T19 T16 D12
128 T18 T14 D16|127 T20 T17 D8|126 T19 T19 D6|125 T20 T19 D4|124 T20 T16 D8|123 T19 T16 D9|122 T18 T18 D7
121 T20 T11 D14|120 T20 S20 D20|119 T19 T12 D13|118 T20 S18 D20|117 T20 S17 D20|116 T20 S16 D20|115 T20 S15 D20
114 T20 S14 D20|113 T20 S13 D20|112 T20 S12 D20|111 T20 S11 D20|110 T20 S10 D20|109 T20 S9 D20|108 T20 S16 D16
107 T19 S18 D16|106 T20 S10 D18|105 T20 S13 D16|104 T18 S18 D16|103 T19 S10 D18|102 T20 S10 D16|101 T17 S10 D20
100 T20 D20|99 T19 S10 D16|98 T20 D19|97 T19 D20|96 T20 D18|95 T19 D19|94 T18 D20|93 T19 D18|92 T20 D16|91 T17 D20
90 T20 D15|89 T19 D16|88 T20 D14|87 T17 D18|86 T18 D16|85 T15 D20|84 T20 D12|83 T17 D16|82 T14 D20|81 T19 D12
80 T20 D10|79 T19 D11|78 T18 D12|77 T19 D10|76 T20 D8|75 T17 D12|74 T14 D16|73 T19 D8|72 T16 D12|71 T13 D16
70 T18 D8|69 T19 D6|68 T20 D4|67 T17 D8|66 T10 D18|65 T19 D4|64 T16 D8|63 T13 D12|62 T10 D16|61 T15 D8`
    .split(/[|\n]/).forEach(l => { const [n, ...r] = l.trim().split(' '); TABLE[n] = r; });

  const PREF = [20, 16, 18, 12, 10, 8, 14, 4, 6, 2, 19, 17, 15, 13, 11, 9, 7, 5, 3, 1];
  const endCost = c => (c === 'DB' ? 45 : c[0] === 'D' ? PREF.indexOf(num(c)) : c[0] === 'T' ? 30 + (20 - num(c)) : 0);
  const aimCost = c => (c[0] === 'T' ? 30 + (20 - num(c)) : c[0] === 'D' ? 60 : c === 'SB' ? 25 : 0);
  const routeCache = {};
  // Vorgeschlagener Weg mit höchstens n Darts oder null
  function route(rest, n, out) {
    const k = rest + '/' + n + '/' + out;
    if (k in routeCache) return routeCache[k];
    let r = null;
    if (minDarts(rest, out) <= n) {
      if (out === 'double' && TABLE[rest] && TABLE[rest].length <= n) r = TABLE[rest];
      else {
        const need = minDarts(rest, out);
        let best = Infinity;
        const walk = (left, path, cost) => {
          const d = need - path.length;
          if (d === 1) {
            for (const c of finishers(out)) if (val(c) === left && cost + endCost(c) < best) { best = cost + endCost(c); r = [...path, c]; }
          } else for (const c of ALL) {
            if (minDarts(left - val(c), out) <= d - 1) walk(left - val(c), [...path, c], cost + aimCost(c));
          }
        };
        walk(rest, [], 0);
      }
    }
    return (routeCache[k] = r);
  }

  const IMPOSSIBLE = new Set([163, 166, 169, 172, 173, 175, 176, 178, 179]);
  const validScore = s => Number.isInteger(s) && s >= 0 && s <= 180 && !IMPOSSIBLE.has(s);

  const oneDart = r => r === 50 || (r > 1 && r <= 40 && r % 2 === 0);
  // Wie viele Darts der Aufnahme können höchstens auf ein Doppel gegangen sein?
  function maxAttempts(rest, scored, bust) {
    if (oneDart(rest)) return 3;
    const lim = bust ? 180 : scored;
    if (VALUES.some(v => v <= lim && oneDart(rest - v))) return 2;
    if (VALUES.some(v => VALUES.some(w => v + w <= lim && oneDart(rest - v - w)))) return 1;
    return 0;
  }

  // ---------- X01 ----------
  // Bewertet die einzeln eingegebenen Darts einer Aufnahme.
  function evalDarts(rest, opened, o, darts) {
    let left = rest, open = opened, att = 0, bust = false, win = false;
    darts.forEach((c, i) => {
      if (bust || win) return;
      if (!open) { if (mult(c) === 2) open = true; else return; }
      if (o.out === 'double' && oneDart(left) && (left !== 50 || num(c) === 25 || i === 2)) att++;
      left -= val(c);
      const okEnd = o.out === 'straight' || mult(c) === 2 || (o.out === 'master' && mult(c) === 3);
      if (left === 0 && okEnd) win = true;
      else if (left < (o.out === 'straight' ? 1 : 2)) bust = true;
    });
    return { left: bust ? rest : left, open: bust ? opened : open, att, bust, win, s: bust ? 0 : rest - left, done: bust || win || darts.length === 3 };
  }
  function dartEvent(rest, opened, o, darts) {
    const r = evalDarts(rest, opened, o, darts);
    const e = { s: r.s, n: r.bust ? 3 : darts.length, d: darts };
    if (r.bust) e.b = 1;
    if (o.out === 'double') e.a = r.att;
    return e;
  }

  // Prüft eine Aufnahme, die als Summe eingegeben wurde.
  function checkSum(rest, o, s) {
    if (!validScore(s)) return { err: s + ' ist mit drei Darts nicht möglich' };
    if (s === rest) {
      const m = minDarts(rest, o.out);
      if (m > 3) return { err: rest + ' kann man nicht ausmachen' };
      return { win: true, minN: m };
    }
    return { bust: s > rest || (o.out !== 'straight' && rest - s === 1) };
  }

  function x01(g) {
    const o = g.o, P = g.p.length;
    const st = {
      over: false, winner: -1, turn: 0, starter: 0, setStarter: 0, visits: [], legsDone: [],
      p: g.p.map(() => ({ rest: o.start, open: o.in !== 'double', legs: 0, sets: 0, pts: 0, darts: 0, f9p: 0, f9d: 0,
        att: 0, attHit: 0, c180: 0, c140: 0, c100: 0, c60: 0, hiFin: 0, hi: 0, best: 0, legsWon: 0, legD: 0, legP: 0, last: null })),
    };
    let leg = { starter: 0, v: [] };
    for (const e of g.ev) {
      if (st.over) break;
      const i = st.turn, p = st.p[i], before = p.rest;
      const pts = e.b ? 0 : e.s;
      if (p.legD < 9) { p.f9p += pts; p.f9d += e.n; }
      p.rest -= pts; p.pts += pts; p.darts += e.n; p.legD += e.n; p.legP += pts; p.last = e.b ? 'Bust' : pts;
      if (pts > 0) p.open = true;
      if (e.a != null) p.att += e.a;
      if (pts > p.hi) p.hi = pts;
      if (pts === 180) p.c180++; else if (pts >= 140) p.c140++; else if (pts >= 100) p.c100++; else if (pts >= 60) p.c60++;
      const won = !e.b && p.rest === 0;
      leg.v.push({ i, from: before, s: pts, b: !!e.b, d: e.d, n: e.n, rest: p.rest });
      if (!won) { st.turn = (i + 1) % P; continue; }
      if (e.a != null) p.attHit++;
      p.legs++; p.legsWon++;
      if (before > p.hiFin) p.hiFin = before;
      if (!p.best || p.legD < p.best) p.best = p.legD;
      leg.w = i; leg.darts = p.legD;
      st.legsDone.push(leg);
      let setWon = false;
      if (p.legs >= o.legs) { p.sets++; setWon = true; if (p.sets >= o.sets) { st.over = true; st.winner = i; break; } }
      if (setWon) { st.p.forEach(q => { q.legs = 0; }); st.setStarter = (st.setStarter + 1) % P; st.starter = st.setStarter; }
      else st.starter = (st.starter + 1) % P;
      st.turn = st.starter;
      st.p.forEach(q => { q.rest = o.start; q.open = o.in !== 'double'; q.legD = 0; q.legP = 0; q.last = null; });
      leg = { starter: st.starter, v: [] };
    }
    st.leg = leg;
    return st;
  }

  // ---------- Cricket ----------
  function cricketDart(st, i, c, cut) {
    const n = num(c), p = st.p[i];
    p.darts++;
    if (!CRICKET.includes(n)) return;
    let m = mult(c);
    while (m-- > 0) {
      if (p.m[n] < 3) { p.m[n]++; p.marks++; continue; }
      const openFor = st.p.filter((q, j) => j !== i && q.m[n] < 3);
      if (!openFor.length) continue;
      p.marks++;
      if (cut) openFor.forEach(q => { q.pts += n; }); else p.pts += n;
    }
  }
  const cricketWon = (st, i, cut) => CRICKET.every(n => st.p[i].m[n] >= 3) &&
    st.p.every((q, j) => j === i || (cut ? st.p[i].pts <= q.pts : st.p[i].pts >= q.pts));

  // cur = noch nicht abgeschlossene Aufnahme (wird für die Anzeige mitgerechnet)
  function cricket(g, cur = []) {
    const P = g.p.length, cut = g.o.mode === 'cut';
    const zero = () => Object.fromEntries(CRICKET.map(n => [n, 0]));
    const st = { over: false, winner: -1, turn: 0, starter: 0, legsDone: [], legWin: false,
      p: g.p.map(() => ({ m: zero(), pts: 0, legs: 0, marks: 0, darts: 0, last: null })) };
    let v = [];
    for (const e of g.ev) {
      if (st.over) break;
      const i = st.turn;
      e.d.forEach(c => cricketDart(st, i, c, cut));
      st.p[i].last = e.d; v.push({ i, d: e.d });
      if (cricketWon(st, i, cut)) {
        st.p[i].legs++; st.legsDone.push({ w: i, v, pts: st.p.map(q => q.pts) }); v = [];
        if (st.p[i].legs >= g.o.legs) { st.over = true; st.winner = i; break; }
        st.starter = (st.starter + 1) % P; st.turn = st.starter;
        st.p.forEach(q => { q.m = zero(); q.pts = 0; q.last = null; });
      } else st.turn = (i + 1) % P;
    }
    if (!st.over) {
      const i = st.turn;
      cur.forEach(c => cricketDart(st, i, c, cut));
      st.legWin = cricketWon(st, i, cut);
    }
    st.leg = { v };
    return st;
  }

  // ---------- Training (ein Spieler) ----------
  const tName = n => (n === 25 ? 'Bull' : String(n));
  const DRILLS = {
    atc: {
      name: 'Rund um die Uhr', info: 'Triff 1 bis 20 und dann Bull der Reihe nach, mit so wenigen Darts wie möglich.',
      unit: 'Darts', lower: true, pad: 'hit',
      run(g) {
        let i = 0, hits = 0;
        for (const e of g.ev) if (e) { hits++; i++; }
        const seq = g.o.field === 'T' ? 20 : 21, over = i >= seq, n = i < 20 ? i + 1 : 25;
        const pre = g.o.field === 'A' ? '' : g.o.field === 'D' ? 'Doppel ' : 'Triple ';
        return { over, target: over ? 'Fertig' : pre + tName(n), focus: [n, g.o.field], score: g.ev.length, step: i, steps: seq,
          facts: [['Treffer', hits], ['Trefferquote', pct(hits, g.ev.length)]] };
      },
    },
    bob: {
      name: "Bob's 27", info: 'Drei Darts auf jedes Doppel. Treffer bringen Punkte, drei Fehlwürfe kosten den Wert des Doppels.',
      unit: 'Punkte', pad: 'count',
      run(g) {
        let s = 27, hits = 0, i = 0;
        for (const h of g.ev) { const v = 2 * (i < 20 ? i + 1 : 25); s += h ? h * v : -v; hits += h; i++; if (s <= 0) break; }
        const over = s <= 0 || i >= 21, n = i < 20 ? i + 1 : 25;
        return { over, target: over ? (s <= 0 ? 'Ausgeschieden' : 'Fertig') : 'Doppel ' + tName(n), focus: [n, 'D'], score: s, step: i, steps: 21,
          facts: [['Treffer', hits], ['Doppelquote', pct(hits, i * 3)]] };
      },
    },
    shanghai: {
      name: 'Shanghai', info: 'Drei Darts pro Zahl, es zählt nur diese Zahl. Single, Doppel und Triple in einer Aufnahme beenden das Spiel sofort.',
      unit: 'Punkte', pad: 'sdt',
      run(g) {
        let s = 0, hits = 0, sh = false;
        g.ev.forEach((m, k) => { const n = Math.floor(k / 3) + 1; s += m * n; if (m) hits++; });
        const r = Math.floor(g.ev.length / 3);
        if (r && g.ev.length % 3 === 0) sh = new Set(g.ev.slice(-3).filter(Boolean)).size === 3;
        const over = sh || r >= g.o.rounds;
        return { over, target: over ? (sh ? 'Shanghai!' : 'Fertig') : tName(r + 1), focus: [r + 1, 'A'], score: s, step: r, steps: g.o.rounds, inVisit: g.ev.length % 3,
          facts: [['Treffer', hits], ['Trefferquote', pct(hits, g.ev.length)]] };
      },
    },
    score: {
      name: 'Punktejagd', info: 'Wirf in einer festen Zahl von Aufnahmen so viele Punkte wie möglich.',
      unit: 'Punkte', pad: 'sum',
      run(g) {
        const s = g.ev.reduce((a, b) => a + b, 0), n = g.ev.length;
        return { over: n >= g.o.visits, target: 'Aufnahme ' + Math.min(n + 1, g.o.visits), focus: [20, 'T'], score: s, step: n, steps: g.o.visits,
          facts: [['Schnitt', n ? (s / n).toFixed(1) : '–'], ['Beste Aufnahme', n ? Math.max(...g.ev) : '–'], ['100 oder mehr', g.ev.filter(x => x >= 100).length]] };
      },
    },
    check: {
      name: 'Checkout-Training', info: 'Zufällige Reste, je eine Aufnahme zum Ausmachen. Der übliche Weg wird angezeigt.',
      unit: '% geschafft', pad: 'check',
      run(g) {
        const n = g.ev.length, ok = g.ev.filter(Boolean).length, over = n >= g.o.tasks.length, rest = g.o.tasks[Math.min(n, g.o.tasks.length - 1)];
        const r = route(rest, 3, 'double');
        return { over, target: over ? 'Fertig' : 'Rest ' + rest, rest, route: r, focus: [num(r[0]), r[0][0]], score: n ? Math.round(ok / n * 100) : 0, step: n, steps: g.o.tasks.length,
          facts: [['Geschafft', ok + ' von ' + n], ['Höchstes Finish', Math.max(0, ...g.ev.map((e, i) => (e ? g.o.tasks[i] : 0))) || '–']] };
      },
    },
    c121: {
      name: '121', info: 'Neun Darts, um den Rest auszumachen. Geschafft: eins höher. Nicht geschafft: eins tiefer, aber nie unter 121.',
      unit: 'höchster Rest', pad: 'sum',
      run(g) {
        let level = 121, rest = 121, v = 0, tries = 0, ok = 0, best = 0;
        for (const s of g.ev) {
          v++;
          if (s === rest) { ok++; tries++; best = Math.max(best, level); level++; rest = level; v = 0; continue; }
          if (rest - s >= 2) rest -= s;
          if (v === 3) { tries++; level = Math.max(121, level - 1); rest = level; v = 0; }
        }
        const r = route(rest, 3, 'double');
        return { over: tries >= g.o.tries, target: 'Rest ' + rest, rest, route: r, focus: r ? [num(r[0]), r[0][0]] : [20, 'T'], score: best, step: tries, steps: g.o.tries,
          facts: [['Startwert', level], ['Aufnahme', Math.min(v + 1, 3) + ' von 3'], ['Geschafft', ok + ' von ' + tries]] };
      },
    },
    target: {
      name: 'Zielfeld', info: 'Wähle ein Feld und wirf eine feste Zahl von Darts darauf. Gezählt wird die Trefferquote.',
      unit: '% Treffer', pad: 'count',
      run(g) {
        const h = g.ev.reduce((a, b) => a + b, 0), n = g.ev.length;
        return { over: n * 3 >= g.o.darts, target: longName(g.o.field), focus: [num(g.o.field), g.o.field[0]], score: n ? Math.round(h / (n * 3) * 100) : 0, step: n, steps: g.o.darts / 3,
          facts: [['Treffer', h], ['Darts', n * 3]] };
      },
    },
  };
  const longName = c => (c === 'SB' ? 'Single Bull' : c === 'DB' ? 'Bullseye' : { S: 'Single ', D: 'Doppel ', T: 'Triple ' }[c[0]] + num(c));
  function pct(a, b) { return b ? Math.round(a / b * 100) + ' %' : '–'; }

  function makeTasks(lo, hi, n, rnd = Math.random) {
    const pool = [];
    for (let r = lo; r <= hi; r++) if (minDarts(r, 'double') <= 3) pool.push(r);
    return Array.from({ length: n }, () => pool[Math.floor(rnd() * pool.length)]);
  }

  const run = g => (g.t === 'x01' ? x01(g) : g.t === 'cricket' ? cricket(g, g.cur) : DRILLS[g.t].run(g));

  // ---------- Computergegner: echte Würfe auf die Scheibe mit Streuung in mm ----------
  const BOTS = [{ s: 26, avg: 30 }, { s: 20, avg: 40 }, { s: 15.7, avg: 50 }, { s: 13.2, avg: 60 }, { s: 11.3, avg: 70 }, { s: 9.5, avg: 80 }, { s: 7.7, avg: 90 }, { s: 6.5, avg: 100 }];
  function hitAt(x, y) {
    const r = Math.hypot(x, y);
    if (r <= 6.35) return 'DB';
    if (r <= 15.9) return 'SB';
    if (r > 170) return 'M';
    const n = RING[Math.round(((Math.atan2(x, y) * 180 / Math.PI + 360) % 360) / 18) % 20];
    return (r >= 162 ? 'D' : r >= 99 && r <= 107 ? 'T' : 'S') + n;
  }
  function throwAt(c, sigma, rnd = Math.random) {
    const n = num(c), a = RING.indexOf(n) * 18 * Math.PI / 180;
    const r = n === 25 ? 0 : c[0] === 'T' ? 103 : c[0] === 'D' ? 166 : 132;
    const m = sigma * Math.sqrt(-2 * Math.log(1 - rnd())), w = 2 * Math.PI * rnd();
    return hitAt(r * Math.sin(a) + m * Math.cos(w), r * Math.cos(a) + m * Math.sin(w));
  }
  function botVisit(g, rnd) {
    const st = run({ ...g, cur: [] }), i = st.turn, sigma = BOTS[g.p[i].bot - 1].s, d = [];
    if (g.t === 'x01') {
      const p = st.p[i];
      let r;
      do {
        r = evalDarts(p.rest, p.open, g.o, d);
        const way = route(r.left, 3 - d.length, g.o.out) || route(r.left, 3, g.o.out);
        let aim = !r.open ? 'D20' : way ? way[0] : 'T20';
        if (r.open && !way && r.left <= 60) aim = 'S' + (r.left % 2 ? 1 : 2);
        d.push(throwAt(aim, sigma, rnd));
        r = evalDarts(p.rest, p.open, g.o, d);
      } while (!r.done);
      return dartEvent(p.rest, p.open, g.o, d);
    }
    while (d.length < 3) {
      const s = cricket(g, d);
      if (s.legWin) break;
      const me = s.p[i], cut = g.o.mode === 'cut';
      const behind = s.p.some((q, j) => j !== i && (cut ? q.pts < me.pts : q.pts > me.pts));
      const scoring = CRICKET.find(n => me.m[n] >= 3 && s.p.some((q, j) => j !== i && q.m[n] < 3));
      const open = CRICKET.find(n => me.m[n] < 3);
      const n = behind && scoring ? scoring : open || scoring || 20;
      d.push(throwAt(n === 25 ? 'DB' : 'T' + n, sigma, rnd));
    }
    return { d };
  }

  return { RING, CRICKET, DRILLS, BOTS, mult, num, val, label, longName, minDarts, route, validScore, maxAttempts, evalDarts, dartEvent, checkSum, x01, cricket, run, makeTasks, throwAt, botVisit, TABLE };
})();
if (typeof module !== 'undefined') module.exports = Engine;
