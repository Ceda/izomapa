// Plachetnice doplňku lode a vítr: mrtvý úhel proti větru, plachta na závětrné straně, povolení podle kurzu.
import fs from 'fs'; import assert from 'assert';
const src = fs.readFileSync('doplnky/lode/lode.js', 'utf8');
const { sailOk, sailSide, sailTrim } = new Function(src.slice(src.indexOf('  // plachetnice a vítr'), src.indexOf('  // modely lodí')) + 'return { sailOk, sailSide, sailTrim };')();
const rad = (c) => (90 - c) * Math.PI / 180;                 // kurz ve stupních od severu -> úhel lodi h (od východu proti směru hodinek)
const dir = (c) => [Math.cos(rad(c)), Math.sin(rad(c))];
const WD = [0, -1];                                          // vítr od severu (fouká na jih)
for (const c of [0, 20, 40, 320, 340]) assert(!sailOk(...dir(c), WD), `kurz ${c}° je v mrtvém úhlu`);
for (const c of [50, 90, 130, 230, 270, 310]) assert(sailOk(...dir(c), WD), `kurz ${c}° jde`);
for (const c of [160, 180, 200]) assert(!sailOk(...dir(c), WD), `kurz ${c}° přímo po větru ne`);
// povolené kurzy se v průměru nesunou po větru (jinak by se plachetnice sjely u závětrného břehu)
let sum = 0, n = 0;
for (let c = 0; c < 360; c += 1) { const d = dir(c); if (sailOk(...d, [0.6, 0.8])) { sum += d[0] * 0.6 + d[1] * 0.8; n++; } }
assert(n > 150 && Math.abs(sum / n) < 0.01, `průměrný posun po větru ${sum / n}`);
assert(sailOk(0, 0, WD));                                    // nulový úsek nevadí
// +t v modelu lodi je levobok; kurz na východ: závětří (jih) je pravobok -> 'L' (-t), kurz na západ: jih je levobok -> 'R' (+t)
assert.equal(sailSide(rad(90), WD), 'L');
assert.equal(sailSide(rad(270), WD), 'R');
assert.deepEqual([0, 60, 120, 180].map((c) => sailTrim(rad(c), WD)), [0, 0, 1, 1]);   // proti větru přitažená, po větru povolená
console.log('plachetnice OK');
