// Limit agentů na mapě: slot zabírá jen agent, který je na mapě vidět; nový start se stejným jménem ho nahradí.
import assert from 'assert'; import { execFileSync } from 'child_process';
execFileSync('node', ['zavody/sestav-hry.mjs']);
const { MAX_AGENTU, NECINNY, obsazeno, rozcestnik, cesta, html, posunNa, zacni, hraj } = await import('../zavody/agent.js');
const now = 1e9, ag = new Map();
const pridej = (id, jmeno, zive, cas = now) => ag.set(id, { id, jmeno, zive, cas });
for (let k = 0; k < 20; k++) pridej('h' + k, 'ChatGPT', null);                 // opakované starty, hra skončila nebo výběr místa
assert.deepStrictEqual(obsazeno(ag, 'ChatGPT', now), { plno: false, stare: [] }, 'neviditelná sezení slot nezabírají');
for (let k = 0; k < MAX_AGENTU; k++) pridej('v' + k, 'Bot' + k, { x: 0 });
assert.strictEqual(obsazeno(ag, 'Nový', now).plno, true, 'osm viditelných = plno');
const r = obsazeno(ag, 'Bot3', now);
assert.strictEqual(r.plno, false, 'stejné jméno svůj slot uvolní');
assert.deepStrictEqual(r.stare.map((s) => s.id), ['v3']);
pridej('v0', 'Bot0', { x: 0 }, now - NECINNY - 1);
assert.strictEqual(obsazeno(ag, 'Nový', now).plno, false, 'nečinný agent slot nezabírá');
// nástroje typu ChatGPT otevřou jen adresu, která v textu stojí doslova: start bez jména musí být hotový odkaz
const roz = rozcestnik('https://m.cz/agent/m.cz', 'Mapa', '', 0, ['najdi_postavu']);
assert(roz.split('\n').includes('  https://m.cz/agent/m.cz/najdi_postavu/start'), roz);
assert.deepStrictEqual(cesta('/agent/m.cz/najdi_postavu/start'), { mapa: 'm.cz', hra: 'najdi_postavu', start: true, jmeno: '' });
// HTML pro nástroje, které sledují jen <a href> (ChatGPT): stejný text, adresy jako odkazy, nic nespustitelného z textu hry
const h = html('NAJDI · tah 2 <b>&\n- jít na sever: https://m.cz/agent/m.cz/najdi_postavu/ab12cd34.2/jdi/s/100\n  https://m.cz/agent/m.cz/x/start/<jmeno>\n');
assert(h.includes('<a href="https://m.cz/agent/m.cz/najdi_postavu/ab12cd34.2/jdi/s/100">https://m.cz/agent/m.cz/najdi_postavu/ab12cd34.2/jdi/s/100</a>'), h);
assert(h.includes('&lt;b&gt;&amp;') && !h.includes('<b>'), 'text je escapovaný');
assert(h.includes('/x/start/&lt;jmeno&gt;') && !h.includes('href="https://m.cz/agent/m.cz/x/start/'), 'šablona s <jmeno> není odkaz');
assert(h.startsWith('<!doctype html>') && h.includes('charset="utf-8"'));
// trénink mimo sezónu: /<hra>/leto[/<jmeno>] posune hodiny hry do léta na poledne, na mapě ho uvidí jen kdo má léto
const { obdobi } = await import('../zavody/hry/_spolecne.js');
const ZIMA = Date.UTC(2026, 11, 2, 21);   // prosinec, noc
for (const [o, sez] of [['leto', 'summer'], ['jaro', 'spring'], ['podzim', 'autumn'], ['zima', 'winter']]) {
  const t = obdobi(ZIMA + posunNa(o, ZIMA)); assert(t.season === sez && t.hod === 12, `${o}: ${JSON.stringify(t)}`);
}
assert.deepStrictEqual(cesta('/agent/m.cz/penalty/leto/Bot'), { mapa: 'm.cz', hra: 'penalty', start: true, jmeno: 'Bot', obdobi: 'leto' });
assert.deepStrictEqual(cesta('/agent/m.cz/penalty/leto'), { mapa: 'm.cz', hra: 'penalty', start: true, jmeno: '', obdobi: 'leto' });
const rz = rozcestnik('https://m.cz/agent/m.cz', 'Mapa', '', ZIMA, ['penalty', 'najdi_postavu']);
assert(rz.split('\n').includes('  https://m.cz/agent/m.cz/penalty/leto'), rz);
assert(!rz.includes('najdi_postavu/leto'), 'hra, která jde i teď, trénink nepotřebuje');
const PW = { hriste: [{ p: [0, 0, 0.3, 100, 65], u: 'za městem' }] };
const SP = zacni('penalty', 'Bot', 'abcdef123456', 1, PW, ZIMA, posunNa('leto', ZIMA));
assert(!SP.posledni.konec && SP.cas === ZIMA && SP.sez === 'summer', `penalty v létě jde, čas nečinnosti je skutečný: ${SP.posledni.text}`);
assert(zacni('penalty', 'Bot', 'abcdef123456', 1, PW, ZIMA).posledni.konec, 'bez tréninku v zimní noci penalty nejdou');
console.log('limit agentů OK');
