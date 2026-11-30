// functions/api/zebricek.js nad skutečným SQLite (node:sqlite jako D1): zápis, pořadí, nejlepší výsledek jména, limity
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
let DatabaseSync; try { ({ DatabaseSync } = await import('node:sqlite')); } catch { console.log('zebricek: node:sqlite chybí, přeskočeno'); process.exit(0); }
const { onRequest } = await import('../functions/api/zebricek.js');
const db = new DatabaseSync(':memory:'); db.exec(readFileSync(new URL('../hlaseni/migrations/0003_zebricek.sql', import.meta.url), 'utf8'));
const stmt = (q, b) => { const st = db.prepare(q); return { all: async () => ({ results: st.all(...b) }), first: async () => st.get(...b), run: async () => ({ meta: { changes: Number(st.run(...b).changes) } }) }; };
const DB = { prepare: (q) => ({ ...stmt(q, []), bind: (...b) => stmt(q, b) }) };
const env = { DB, ADMIN_PASSWORD: 'tajne' };
const post = async (d, ip = '1.1.1.1') => { const r = await onRequest({ request: new Request('https://x/api/zebricek', { method: 'POST', body: JSON.stringify(d), headers: { 'cf-connecting-ip': ip } }), env }); return [r.status, await r.json()]; };
// čas: nižší je lepší
assert.equal((await post({ hra: 'jachta', jmeno: 'Ema', skore: 90, poradi: 'asc' }))[1].misto, 1);
assert.equal((await post({ hra: 'jachta', jmeno: 'Ota', skore: 80, poradi: 'asc' }))[1].misto, 1);
const [, r] = await post({ hra: 'jachta', jmeno: 'Ema', skore: 120, poradi: 'asc' });
assert.equal(r.misto, 2);                                   // horší pokus Emy: pořadí toho pokusu, za Otou
assert.deepEqual(r.top.map((x) => [x.jmeno, x.skore]), [['Ota', 80], ['Ema', 90]]);   // jméno jen jednou, nejlepším výsledkem
// body: vyšší je lepší, jiná tabulka
assert.equal((await post({ hra: 'penalty', jmeno: 'Ema', skore: 3 }))[1].misto, 1);
assert.equal((await post({ hra: 'penalty', jmeno: 'Ota', skore: 2 }))[1].misto, 2);
// vstupy
for (const bad of [{ hra: 'X Y', jmeno: 'Ema', skore: 1 }, { hra: 'a', jmeno: 'E', skore: 1 }, { hra: 'a', jmeno: 'Ema', skore: -1 }, { hra: 'a', jmeno: 'Ema', skore: 'x' }, { hra: 'a', jmeno: 'K.u.r.v.a', skore: 1 }, { hra: 'a', jmeno: 'kurv4', skore: 1 }])
  assert.equal((await post(bad))[0], 400, JSON.stringify(bad));
// limit 20 za hodinu z jedné IP
for (let i = 0; i < 20; i++) await post({ hra: 'lim', jmeno: 'Spam', skore: i }, '9.9.9.9');
assert.equal((await post({ hra: 'lim', jmeno: 'Spam', skore: 1 }, '9.9.9.9'))[0], 429);
// čtení a mazání správcem
const g = await (await onRequest({ request: new Request('https://x/api/zebricek?hra=jachta&poradi=asc'), env })).json();
assert.equal(g.top[0].jmeno, 'Ota');
assert.equal((await onRequest({ request: new Request('https://x/api/zebricek?hra=jachta&jmeno=Ota', { method: 'DELETE' }), env })).status, 401);
const del = await onRequest({ request: new Request('https://x/api/zebricek?hra=jachta&jmeno=Ota', { method: 'DELETE', headers: { authorization: 'Basic ' + btoa('x:tajne') } }), env });
assert.equal((await del.json()).smazano, 1);
console.log('zebricek ok');
