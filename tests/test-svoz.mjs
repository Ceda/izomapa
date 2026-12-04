import assert from 'node:assert/strict';
import fs from 'node:fs';
// výběr dne svozu odpadu (mesto.json "svoz") z web/js (slepí web/sestav.py)
const js=fs.readdirSync('web/js').filter(f=>f.endsWith('.js')).sort().map(f=>fs.readFileSync('web/js/'+f,'utf8')).join('');
const src=js.match(/function svozDen\(z, d, wd\) \{[\s\S]*?\n  \}/)?.[0];assert.ok(src);
const svozDen=Function(src+' return svozDen;')();
const wdOf=(d)=>(new Date(Date.UTC(Math.floor(d/1e4),Math.floor(d/100)%100-1,d%100)).getUTCDay()+6)%7;
const jede=(z,d)=>svozDen(z,d,wdOf(d));
// každé 2 týdny v úterý od 6. 1. 2026 (kalendář Doks): i přes rok s 53 týdny ISO
const kom={dny:[2],tydny:2,zacatek:'2026-01-06'};
for(const d of [20260106,20260120,20260707,20261222,20270105,20270119])assert.ok(jede(kom,d),d);
for(const d of [20260113,20260114,20261229,20270112])assert.ok(!jede(kom,d),d);
// každé 4 týdny (papír): 27. 1., 21. 4., 29. 12. 2026 ano, 6. 1. ne
const pap={dny:[2],tydny:4,zacatek:'2026-01-27'};
for(const d of [20260127,20260421,20261229,20270126])assert.ok(jede(pap,d),d);
for(const d of [20260106,20260203,20260210,20261222])assert.ok(!jede(pap,d),d);
// sezóna (bio v pátek březen–listopad)
const bio={dny:[5],tydny:2,zacatek:'2026-03-13',mesice:[3,4,5,6,7,8,9,10,11]};
for(const d of [20260313,20260327,20260703,20261120])assert.ok(jede(bio,d),d);
for(const d of [20260227,20261204,20260320])assert.ok(!jede(bio,d),d);
// sudý / lichý týden ISO, každý týden
assert.ok(jede({dny:[1],tydny:'sudy'},20260706));assert.ok(!jede({dny:[1],tydny:'lichy'},20260706));   // 6. 7. 2026 = 28. týden
assert.ok(jede({dny:[4],tydny:'lichy'},20261231));assert.ok(jede({dny:[1],tydny:'lichy'},20270104));   // 53. a 1. týden
assert.ok(jede({dny:[1]},20261130));assert.ok(!jede({dny:[1]},20261201));
console.log('OK: svoz odpadu každý / sudý / lichý / po 2 a 4 týdnech přes konec roku, sezóna');

// popelnice před domy: venku celý den svozu a (se skutečným časem) večer před ním; řídí je stejný rozpis jako popeláře
{
  const fs = await import('node:fs'), js = fs.readFileSync(new URL('../web/js/70-animace.js', import.meta.url), 'utf8');
  const telo = js.match(/function svozUpdate\(\) \{[\s\S]*?\n  \}\n/)[0], ymd = js.match(/const ymd = [^\n]*;/)[0];
  const beh = (n, real) => Function('SVOZ', 'SVOZ_CASTI', 'SVOZ_SET', 'SVOZ_FORCE', 'SVOZ_COL', 'svozDen', 'pragueNow', 'state', '$', 'cars',
    `let svozAkt, svozVenku, svozPo, svozEp = 0, svozKlic = ''; const SVOZ_VUZ = []; ${ymd} ${telo} svozUpdate(); return [Object.fromEntries(svozAkt), Object.fromEntries(svozVenku)];`)(
    [{ casti: ['A'], odpad: 'smesny', dny: [2], tydny: 2, zacatek: '2026-01-06' }, { casti: ['B'], odpad: 'plast', dny: [1], tydny: 'kazdy' }],
    ['A', 'B'], new Set([0, 1]), null, { smesny: 'x', plast: 'y' }, svozDen, () => n, { night: 0 }, () => ({ checked: real }), []);
  const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m}: ${JSON.stringify(a)}`); };
  eq(beh({ d: 20261208, wd: 1, s: 9 * 3600 }, true), [{ 0: 'smesny' }, { 0: 'smesny' }], 'úterý dopoledne: jede svoz a popelnice jsou venku');
  eq(beh({ d: 20261208, wd: 1, s: 15 * 3600 }, true), [{}, { 0: 'smesny' }], 'úterý odpoledne: svoz skončil, popelnice ještě stojí');
  eq(beh({ d: 20261207, wd: 0, s: 19 * 3600 }, true)[1], { 1: 'plast', 0: 'smesny' }, 'pondělí večer: zítřejší svoz už je venku');
  eq(beh({ d: 20261207, wd: 0, s: 15 * 3600 }, true)[1], { 1: 'plast' }, 'pondělí odpoledne: zítřejší ještě ne');
  eq(beh({ d: 20261207, wd: 0, s: 19 * 3600 }, false)[1], { 1: 'plast' }, 'bez skutečného času jen zvolený den');
  eq(beh({ d: 20261209, wd: 2, s: 9 * 3600 }, true), [{}, {}], 'středa: nic');
  eq(beh({ d: 20261231, wd: 3, s: 20 * 3600 }, true), [{}, {}], 'přes Nový rok bez chyby');
}
