// Minihra „Řídit vláček“: jízdní řád z dat vláčku, podélná jízda se setrvačností, zastavení na zastávce, projetí,
// body za dochvilnost, zpoždění a další kolo na konečné
import fs from 'fs'; import assert from 'assert';
const src = fs.readFileSync('doplnky/rizeni_vlacku/rizeni_vlacku.js', 'utf8');
const { jizdniRad, krok, zastavky, zpozdeni, bodyZa, zpTxt, hodiny, cestujici } = new Function(src.slice(src.indexOf('// ---- logika'), src.indexOf('// ---- hra')) + 'return { jizdniRad, krok, zastavky, zpozdeni, bodyZa, zpTxt, hodiny, cestujici };')();

// jízdní řád: okruh A(0)–B(1000)–C(2000)–A(4000) jako z hooku vlacek (test_vlacek.py), na B a C stojí
const okruh = [[0, 0], [1, 1000], [2, 2000], [0, 4000]];
const kf = [[0, 0], [210, 1000], [240, 1000], [450, 2000], [1800, 2000], [2400, 4000]];
const rad = jizdniRad(okruh, kf, 1);
assert.deepStrictEqual(rad.map((z) => [z.i, z.s, z.prij, z.odj]), [[0, 0, 0, 0], [1, 1000, 210, 240], [2, 2000, 450, 1800], [0, 4000, 2400, 2400]]);
assert.equal(jizdniRad(okruh, kf, 1.01)[1].s, 1010, 'měřítko délky');
assert.equal(jizdniRad([[0, 0], [1, 999]], kf, 1), null, 'zastávka mimo kf');

// jízda: rozjezd pomalý, nejvýš vmax, bez plynu pomalu dojíždí, brzda zastaví, necouvá
const vmax = 25 / 3.6, nova = (o) => ({ s: 0, v: 0, t: 0, i: 1, faze: 'jede', cek: 0, body: 0, kolo: 1, ...o });
const jed = (st, k, t) => { for (let i = 0; i < t * 20; i++) krok(st, k, 0.05, vmax); return st; };
let st = jed(nova(), { up: true }, 2); assert(st.v > 0.9 && st.v < 1.1, `rozjezd ${st.v}`);
jed(st, { up: true }, 60); assert(Math.abs(st.v - vmax) < 1e-9, 'vmax');
const v0 = st.v; jed(st, {}, 2); assert(st.v < v0 && st.v > v0 - 0.3, 'dojíždění');
jed(st, { down: true }, 10); assert.equal(st.v, 0, 'brzda'); const s0 = st.s; jed(st, { down: true }, 2); assert.equal(st.s, s0, 'couvá');
assert(Math.abs(st.t - 76) < 1e-6, `hodiny hry ${st.t}`);
st = jed(nova({ faze: 'stoji' }), { up: true }, 3); assert.equal(st.v, 0, 'při stání se rozjel');

// zastávka: zastavení do 6 m od ní = příjezd, body za dochvilnost, stání, odjezd k další
st = nova({ s: 995, t: 230 });
let e = zastavky(st, rad, 0.05, 30);
assert(e.typ === 'prijezd' && e.b === 10 && e.zp === 20 && st.faze === 'stoji' && st.body === 10, `příjezd ${JSON.stringify(e)}`);
assert(Math.abs(zpozdeni(st, rad) - 20) < 1e-9, 'zpoždění při stání proti odjezdu');   // 230 + 30 - 240
for (let i = 0; i < 599; i++) assert.equal(zastavky(st, rad, 0.05, 30), null, 'odjel dřív');
e = zastavky(st, rad, 0.05, 30); assert(e.typ === 'odjezd' && st.i === 2 && st.faze === 'jede', 'odjezd');
// daleko od zastávky nebo ještě jede = nic
assert.equal(zastavky(nova({ s: 990 }), rad, 0.05, 30), null, '10 m před zastávkou');
assert.equal(zastavky(nova({ s: 1000, v: 2 }), rad, 0.05, 30), null, 'za jízdy');
// projetí: o víc než 6 m za zastávkou bez zastavení = minus a míří na další
st = nova({ s: 1007, v: 5 }); e = zastavky(st, rad, 0.05, 30);
assert(e.typ === 'projel' && e.b === -5 && st.body === -5 && st.i === 2, 'projetí');
// konečná: po stání další kolo od začátku okruhu, hodiny od prvního odjezdu
st = nova({ s: 3998, t: 2500, i: 3 }); e = zastavky(st, rad, 0.05, 30);
assert(e.typ === 'prijezd' && e.zp === 100 && e.b === 9, `konečná ${JSON.stringify(e)}`);
for (let i = 0; i < 601 && !(e = zastavky(st, rad, 0.05, 30)); i++);
assert(e.typ === 'odjezd' && st.i === 1 && st.kolo === 2 && st.s === -2 && st.t === 0, `další kolo ${JSON.stringify(st)}`);

// body: ±1 min plno, pak o bod za každých 30 s, nejméně 1
assert.deepStrictEqual([0, -60, 60, 90, -150, 600].map(bodyZa), [10, 10, 10, 9, 7, 1]);
// zpoždění na trase: lineárně mezi odjezdem (240 s) a příjezdem (450 s)
assert.equal(zpozdeni(nova({ s: 1500, t: 345, i: 2 }), rad), 0, 'včas v půli');
assert.equal(zpozdeni(nova({ s: 1500, t: 300, i: 2 }), rad), -45, 'náskok');
assert.deepStrictEqual([zpTxt(10), zpTxt(-29), zpTxt(65), zpTxt(-125)], ['včas', 'včas', 'zpoždění +1:05', 'náskok 2:05']);
assert.deepStrictEqual([hodiny(36000), hodiny(36000 + 359), hodiny(86400 + 60)], ['10:00', '10:05', '0:01']);
// cestující: na konečné vystoupí všichni, nikdy víc než míst
assert.deepStrictEqual(cestujici(7, 0.5, 0.99, 12, true), { vys: 7, nas: 8 });
for (const [r1, r2] of [[0, 0.99], [0.99, 0], [0.5, 0.5]]) { const c = cestujici(10, r1, r2, 12, false); assert(c.vys <= 10 && 10 - c.vys + c.nas <= 12 && c.nas >= 0, JSON.stringify(c)); }
console.log('rizeni_vlacku OK');
