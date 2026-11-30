// functions/api/stat.js: čištění vstupu, zápis a souhrn pro správce (bez sítě, falešná D1)
import assert from 'node:assert/strict';
import { cisti, onRequest } from '../functions/api/stat.js';
assert.deepEqual(cisti({ a: { zima: 2 }, d: { '0–30 s': -1, '2–10 min': 1 } }), { a: { zima: 2 }, d: { '0–30 s': -1, '2–10 min': 1 } });
for (const bad of [null, [], { x: { a: 1 } }, { a: { k: 1.5 } }, { a: { k: 9999 } }, { a: { ['k'.repeat(81)]: 1 } }, { a: Object.fromEntries([...Array(31)].map((_, i) => [i, 1])) }, {}]) assert.equal(cisti(bad), null, JSON.stringify(bad));
const rows = [];
const DB = { prepare: (q) => ({ bind: (...b) => ({ run: async () => rows.push({ day: b[0], data: b[1] }), all: async () => ({ results: rows.filter((r) => r.day >= b[0]) }) }) }) };
const env = { DB, ADMIN_PASSWORD: 'tajne' };
const post = (body) => onRequest({ request: new Request('https://x/api/stat', { method: 'POST', body }), env });
assert.equal((await post('{"n":{"mobil":1},"v":{"3_4":5}}')).status, 200);
assert.equal((await post('{"n":{"mobil":1},"v":{"3_4":2}}')).status, 200);
assert.equal((await post('nesmysl')).status, 400);
assert.equal((await onRequest({ request: new Request('https://x/api/stat?dni=30'), env })).status, 401);
const r = await onRequest({ request: new Request('https://x/api/stat?dni=30', { headers: { authorization: 'Basic ' + btoa('x:tajne') } }), env });
assert.deepEqual(await r.json(), { navstev: 2, sum: { n: { mobil: 2 }, v: { '3_4': 7 } } });
console.log('stat ok');
