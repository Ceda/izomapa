import assert from 'node:assert/strict';
import fs from 'node:fs';
// stav hladiny jezera nezávislý na období (web/js/00-zaklad.js stavJezera, vrstvy v 10-vrstvy.js, knihovna minihra)
const js = fs.readdirSync('web/js').filter((f) => f.endsWith('.js')).sort().map((f) => fs.readFileSync('web/js/' + f, 'utf8')).join('');
const grab = (re) => { const m = js.match(re)?.[0]; assert.ok(m, String(re)); return m; };
const src = [grab(/const jezeroPlatne = [^\n]*;/), grab(/const stavJezera = [^\n]*;/), grab(/const jezeroLed = [^\n]*;/)].join('\n');
const { jezeroPlatne, stavJezera, jezeroLed } = Function(src + '; return { jezeroPlatne, stavJezera, jezeroLed };')();
const S = (o) => stavJezera({ season: 'winter', hra: null, sim: null, zive: null, rucni: false, ...o });

// neplatný parametr se ignoruje
for (const v of ['', 'LED', 'ice', 'nezname', 'voda ', null, undefined, 'snih;led']) assert.equal(jezeroPlatne(v), null, String(v));
for (const v of ['voda', 'tenky', 'led', 'poprasek', 'snih', 'tani']) assert.equal(jezeroPlatne(v), v);
assert.ok(/JEZERO_SIM = jezeroPlatne\(new URLSearchParams\(location\.search\)\.get\('jezero'\)\)/.test(js), '?jezero= jde přes kontrolu hodnoty a mimo hash');

// bez parametru a bez živých dat: nezname = dnešní vzhled (žádná vrstva) a dnešní chování (zamrzlé)
assert.equal(S({}), 'nezname'); assert.equal(jezeroLed('nezname', 'winter'), true);
assert.equal(S({ sim: 'bla' }), 'nezname');

// priorita: hra > simulace > živá data > nezname
assert.equal(S({ hra: 'led', sim: 'voda', zive: 'snih' }), 'led');
assert.equal(S({ sim: 'voda', zive: 'snih' }), 'voda');
assert.equal(S({ zive: 'snih' }), 'snih');
// ručně zvolený vzhled a sdílený zimní odkaz: živá data ho nepřepnou, simulace a hra ano
assert.equal(S({ zive: 'voda', rucni: true }), 'nezname');
assert.equal(S({ sim: 'voda', zive: 'led', rucni: true }), 'voda');
assert.equal(S({ hra: 'led', zive: 'voda', rucni: true }), 'led');
// po hře se vrátí simulace
assert.equal(S({ hra: null, sim: 'snih' }), 'snih');

// mimo zimu je hladina vždy voda a nic není zamrzlé (parametr ani hra to nezmění)
for (const season of ['spring', 'summer', 'autumn']) { assert.equal(S({ season, sim: 'led', hra: 'snih', zive: 'led' }), 'voda'); assert.equal(jezeroLed('led', season), false); }
assert.equal(jezeroLed('voda', 'winter'), false); assert.equal(jezeroLed('led', 'winter'), true); assert.equal(jezeroLed('snih', 'winter'), true); assert.equal(jezeroLed('poprasek', 'winter'), true);
assert.equal(jezeroLed('tenky', 'winter'), false); assert.equal(jezeroLed('tani', 'winter'), false);   // na tenkém a tajícím ledu v mapě nikdo není

// vrstvy: jen čtverec, který vrstvu má, jen v zimě, nezname žádnou; hladina pod výzdobou
const want = Function('state', 'jezero', 'xmasShow', 'l', grab(/const w = \{\};[\s\S]*?return w;/));
const L = (maji) => ({ src: (v) => maji.includes(v) });
const W = (season, stav, maji) => want({ season }, () => stav, () => true, L(maji));
assert.deepEqual(W('winter', 'voda', ['jezero_voda', 'xmas_winter']), { jezero: 'jezero_voda', xmas: 'xmas_winter' });
assert.deepEqual(Object.keys(W('winter', 'voda', ['jezero_voda', 'xmas_winter'])), ['jezero', 'xmas'], 'hladina se kreslí pod výzdobou');
assert.deepEqual(W('winter', 'snih', ['jezero_voda']), {}, 'nepřítomná vrstva');
assert.deepEqual(W('winter', 'voda', []), {}, 'čtverec mimo jezero');
assert.deepEqual(W('winter', 'nezname', ['jezero_voda', 'jezero_led', 'jezero_snih']), {}, 'výchozí pohled bez vrstvy');
assert.deepEqual(W('summer', 'voda', ['jezero_voda']), {}, 'mimo zimu bez vrstvy');

// pořadí vrstev je pevné: po výměně vrstvy hladiny (start a konec hry) zůstává výzdoba nad ní
const idx = [], world = { setItemIndex: (it) => idx.push(it), getIndexOfItem: () => 0 };
const reorder = Function('viewer', 'LAYERS', 'previewItem', grab(/const EXTRA_PORADI = [^\n]*/) + '\n' + grab(/const reorder = \(\) => \{[\s\S]*?\n  \};/) + '; return reorder;');
const vrstva = { day: 'den', extra: { xmas: { it: 'xmas' } } }; vrstva.extra.jezero = { it: 'jezero' };   // hladina přidaná až po výzdobě
reorder({ world }, [vrstva], null)(); assert.deepEqual(idx, ['den', 'jezero', 'xmas']);
// uložené prostředí vrácené doplňkem (najdi_to, průvodce) hladinu nepřipíchne: setEnvironment čte jiný klíč, než getEnvironment vrací
assert.ok(/'hraJezero' in env/.test(js) && !/'jezero' in env/.test(js));
// živý odhad: platí jen čerstvý odhad z počasí; výpadek zdroje, stará data, budoucí datum ani neplatný stav neprojdou
const cerstve = Function('jezeroPlatne', grab(/const jezeroCerstve = [^\n]*;/) + '; return jezeroCerstve;')(jezeroPlatne);
const T = Date.parse('2026-01-10T09:00:00Z');
assert.equal(cerstve({ stav: 'led', zdroj: 'odhad-pocasi', estimatedAt: '2026-01-09' }, T), 'led');
assert.equal(cerstve({ stav: 'led', zdroj: 'odhad-pocasi', estimatedAt: '2026-01-05' }, T), null, 'stará data');
assert.equal(cerstve({ stav: 'led', zdroj: 'odhad-pocasi', estimatedAt: '2026-02-01' }, T), null, 'datum z budoucnosti');
assert.equal(cerstve({ stav: 'nezname', zdroj: 'vypadek', estimatedAt: null }, T), null, 'výpadek zdroje');
assert.equal(cerstve({ stav: 'led', zdroj: 'cokoli', estimatedAt: '2026-01-09' }, T), null); assert.equal(cerstve(null, T), null);
assert.equal(cerstve({ stav: 'roztaje', zdroj: 'odhad-pocasi', estimatedAt: '2026-01-09' }, T), null);
// živý režim vyžaduje zapnuté „Podle skutečného počasí“ a nepřipíchnutý vzhled; dotaz jen s příznakem a jen v zimě
assert.ok(/const jezeroRucni = \(\) => lookPinned \|\| !\$\('realWeather'\)\.checked;/.test(js));
assert.ok(/if \(jezeroNeni \|\| state\.season !== 'winter' \|\| jezeroRucni\(\)/.test(js) && /jezeroNeni = !\{\{JEZERO_ZIVE\}\}/.test(js));
// doplňky dostanou stav z jednoho místa
assert.ok(/jezero: jezero\(\), led: jezeroLed\(jezero\(\), state\.season\)/.test(grab(/const frameView = [\s\S]*?\} : null;/)), 'view.jezero a view.led');
assert.ok(/getEnvironment: \(\) => \(\{ jezero: jezero\(\), led: /.test(js));

// knihovna minihra: hra na ledu si při otevřené vodě vynutí led jen po dobu hry a po konci ho vrátí (i po Esc: stop())
const mh = fs.readFileSync('knihovny/minihra/minihra.js', 'utf8');
const start = mh.match(/start\(\) \{[\s\S]*?\n      \},/)[0], stop = mh.match(/stop\(\) \{[\s\S]*?\n      \},/)[0];
const hraj = (o, env) => {
  const log = [], api = { getEnvironment: () => env, setEnvironment: (e) => log.push(e) }, hra = { active: false, hud() {}, hint() {} };
  const fn = (body) => Function('hra', 'o', 'api', 'current', 'menuBtn', 'panel', 'document', 'stat', 'keys', 'drz', 'tap', 'ukazSouhrn', body);
  const dom = { hidden: true }, doc = { body: { classList: { add() {}, remove() {} } } };
  fn(start.replace(/^start\(\) \{/, '').replace(/\},$/, ''))(hra, o, api, null, null, dom, doc, () => {}, {}, () => {}, { clear() {} }, () => {});
  const poStartu = log.slice();
  fn(stop.replace(/^stop\(\) \{/, '').replace(/\},$/, ''))(hra, o, api, null, null, dom, doc, () => {}, {}, () => {}, { clear() {} }, () => {});
  return [poStartu, log.slice(poStartu.length)];
};
assert.deepEqual(hraj({ nazev: 'x', led: true }, { season: 'winter', led: false }), [[{ hraJezero: 'led' }], [{ hraJezero: null }]]);
assert.deepEqual(hraj({ nazev: 'x', led: true }, { season: 'winter', led: true }), [[], []], 'zamrzlé (i sníh na ledu): hra nic nemění');
assert.deepEqual(hraj({ nazev: 'x', led: true }, { season: 'summer', led: false }), [[], []], 'mimo zimu nic');
assert.deepEqual(hraj({ nazev: 'x' }, { season: 'winter', led: false }), [[], []], 'hra mimo led nic');
for (const f of ['doplnky/bruslar/bruslar.js', 'doplnky/ledni_jachta/ledni_jachta.js', 'doplnky/rybareni/rybareni.js']) assert.ok(/\n        led: true,/.test(fs.readFileSync(f, 'utf8')), f);
// dostupnost zimních her se podle hladiny nemění
for (const f of ['doplnky/bruslar/bruslar.js', 'doplnky/ledni_jachta/ledni_jachta.js']) assert.ok(/dostupna: \(\) => \{ const e = api\.getEnvironment\(\); return e\.season === 'winter' && e\.night < 0\.3 && e\.weather !== 'rain' && !!lode\(\)\?\.voda; \}/.test(fs.readFileSync(f, 'utf8')), f);
console.log('ok');
