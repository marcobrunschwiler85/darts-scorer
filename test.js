// Tests der Spiellogik: node test.js
const E = require('./engine.js');
const A = require('assert');
const X = (o = {}, n = 2) => ({ t: 'x01', o: { start: 501, in: 'straight', out: 'double', legs: 1, sets: 1, ...o }, p: Array.from({ length: n }, (_, i) => ({ id: 'p' + i })), ev: [] });
const sum = a => a.reduce((x, y) => x + E.val(y), 0);

// Checkouts: Summen stimmen, letztes Feld gültig, Bogey-Zahlen fehlen
for (const [n, r] of Object.entries(E.TABLE)) { A.equal(sum(r), +n, 'Tabelle ' + n); A.equal(E.mult(r.at(-1)), 2); }
for (const out of ['double', 'master', 'straight']) for (let n = 1; n <= 180; n++) for (const d of [1, 2, 3]) {
  const r = E.route(n, d, out);
  A.equal(!!r, E.minDarts(n, out) <= d);
  if (r) { A.equal(sum(r), n); A(r.length <= d); }
}
const bogey = []; for (let n = 2; n <= 170; n++) if (E.minDarts(n, 'double') > 3) bogey.push(n);
A.deepEqual(bogey, [159, 162, 163, 165, 166, 168, 169]);
A.deepEqual(E.route(40, 3, 'double'), ['D20']);
A.deepEqual(E.route(50, 1, 'double'), ['DB']);

// 9-Darter
let g = X({}, 1);
g.ev = [{ s: 180, n: 3 }, { s: 180, n: 3 }, { s: 141, n: 3, a: 1 }];
let s = E.x01(g);
A(s.over); A.equal(s.p[0].best, 9); A.equal(s.p[0].hiFin, 141); A.equal(s.p[0].pts / s.p[0].darts * 3, 167); A.equal(s.p[0].c180, 2); A.equal(s.p[0].c140, 1);

// Bust, Double-Out, Double-In
const o = { out: 'double' };
A(E.evalDarts(32, true, o, ['S20', 'S20']).bust);
A(E.evalDarts(20, true, o, ['S20']).bust);
A(E.evalDarts(20, true, o, ['S19']).bust);
A(E.evalDarts(20, true, { out: 'straight' }, ['S19']).done === false);
let r = E.evalDarts(32, true, o, ['M', 'S16', 'D8']); A(r.win); A.equal(r.att, 3);
A(E.evalDarts(60, true, { out: 'master' }, ['T20']).win);
r = E.evalDarts(501, false, o, ['S20', 'D20', 'T20']); A.equal(r.left, 401); A(r.open);
A(E.checkSum(40, o, 39).bust); A(E.checkSum(40, o, 41).bust); A(E.checkSum(169, o, 169).err); A(E.checkSum(501, o, 179).err);
A.equal(E.checkSum(100, o, 100).minN, 2);
A.equal(E.maxAttempts(40, 0), 3); A.equal(E.maxAttempts(60, 20), 2); A.equal(E.maxAttempts(60, 5), 0); A.equal(E.maxAttempts(170, 120), 1); A.equal(E.maxAttempts(170, 60), 0);

// Anwurf wechselt je Leg, Sätze zählen, Legs werden zurückgesetzt
g = X({ start: 101, legs: 2, sets: 2 });
const win = { s: 101, n: 3, a: 1 };
g.ev = [win]; s = E.x01(g); A.equal(s.turn, 1); A.equal(s.p[0].legs, 1);
g.ev = [win, { s: 0, n: 3 }, win]; s = E.x01(g); A.equal(s.p[0].sets, 1); A.equal(s.p[0].legs, 0); A.equal(s.turn, 1); A(!s.over);

// Cricket
const C = (mode, ev, legs = 1) => ({ t: 'cricket', o: { mode, legs }, p: [{}, {}], ev: ev.map(d => ({ d })) });
s = E.cricket(C('std', [['T20', 'T20', 'S20'], ['T20', 'M', 'M'], ['T20', 'M', 'M']])); A.equal(s.p[0].pts, 80); A.equal(s.p[0].marks, 7);
s = E.cricket(C('cut', [['T20', 'S20', 'M']])); A.equal(s.p[1].pts, 20); A.equal(s.p[0].pts, 0);
s = E.cricket(C('std', [['T20', 'T19', 'T18'], ['M', 'M', 'M'], ['T17', 'T16', 'T15'], ['T20', 'S20', 'M'], ['DB', 'SB']])); A(s.over); A.equal(s.winner, 0);
s = E.cricket(C('std', [['T20', 'T19', 'T18'], ['T17', 'T17', 'M'], ['T17', 'T16', 'T15'], ['M', 'M', 'M'], ['DB', 'SB']])); A(!s.over, 'zurückliegend gewinnt nicht');

// Training
A.equal(E.DRILLS.bob.run({ ev: [0, 2] }).score, 27 - 2 + 8);
A(E.DRILLS.bob.run({ ev: Array(6).fill(0) }).over);
A.equal(E.DRILLS.bob.run({ ev: Array(21).fill(3) }).score, 1437);
A(E.DRILLS.shanghai.run({ o: { rounds: 7 }, ev: [1, 2, 3] }).over);
s = E.DRILLS.shanghai.run({ o: { rounds: 7 }, ev: [1, 1, 0, 3] }); A.equal(s.score, 8); A(!s.over);
s = E.DRILLS.c121.run({ o: { tries: 10 }, ev: [121, 0, 0, 0] }); A.equal(s.score, 121); A.equal(s.rest, 121); A.equal(s.step, 2);
A.equal(E.DRILLS.atc.run({ o: { field: 'A' }, ev: Array(21).fill(1) }).over, true);
A(E.makeTasks(101, 170, 200).every(n => E.minDarts(n, 'double') <= 3));

// Computergegner: Schnitt je Stufe, Partien enden
E.BOTS.forEach((b, i) => {
  let pts = 0, darts = 0;
  for (let k = 0; k < 250; k++) {
    const h = X({}, 1); h.p[0].bot = i + 1;
    while (!E.x01(h).over) { h.ev.push(E.botVisit(h)); A(h.ev.length < 1000); }
    const q = E.x01(h).p[0]; pts += q.pts; darts += q.darts;
  }
  console.log('Bot', i + 1, 'soll', b.avg, 'ist', (pts / darts * 3).toFixed(1));
});
for (const mode of ['std', 'cut']) for (const out of ['double', 'master', 'straight']) {
  const h = C(mode, [], 2); h.p = [{ bot: 2 }, { bot: 6 }, { bot: 4 }];
  while (!E.cricket(h).over) { h.ev.push(E.botVisit(h)); A(h.ev.length < 3000); }
  const k = X({ in: 'double', out, legs: 2, sets: 2 }); k.p = [{ bot: 1 }, { bot: 8 }];
  while (!E.x01(k).over) { k.ev.push(E.botVisit(k)); A(k.ev.length < 5000); }
}
console.log('Alle Tests bestanden');
