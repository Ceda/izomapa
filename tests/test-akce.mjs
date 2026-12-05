// Kulturní akce: parser iCal (nastroje/akce.mjs) a živý prostředník functions/api/akce.js. node tests/test-akce.mjs
import assert from 'node:assert/strict';
import { parseIcs } from '../nastroje/akce.mjs';

const ICS = 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nDTSTART:20261206T150000Z\r\nDTEND:20261206T170000Z\r\nSUMMARY:Já\\, Rocky\r\n'
  + 'DESCRIPTION:Varhany a zpěv\\, sk\r\n ladby.\\nPořádá: X\\nhttps://a.cz\r\nLOCATION:Zámek\\, Valdštejnská 183\r\n'
  + 'URL:https://a.cz/x\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nDTSTART;VALUE=DATE:20261101\r\nDTEND;VALUE=DATE:20261220\r\n'
  + 'SUMMARY:Výstava\r\nURL:javascript:alert(1)\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nDTSTART:20260701T100000Z\r\nSUMMARY:Léto\r\nEND:VEVENT\r\n'
  + 'BEGIN:VEVENT\r\nDTSTART:20260702T100000Z\r\nSUMMARY:Zrušeno\r\nSTATUS:CANCELLED\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n';
const A = parseIcs(ICS);
assert.deepEqual(A.map((a) => a.nazev), ['Léto', 'Výstava', 'Já, Rocky']);
assert.equal(A[0].od, '2026-07-01T12:00');                                  // letní čas UTC+2
assert.deepEqual(A[1], { nazev: 'Výstava', od: '2026-11-01', do: '2026-12-19', cely_den: true });   // bez javascript: odkazu, do včetně
assert.equal(A[2].od, '2026-12-06T16:00'); assert.equal(A[2].do, '2026-12-06T18:00');              // zimní čas UTC+1
assert.equal(A[2].misto, 'Zámek, Valdštejnská 183'); assert.equal(A[2].popis, 'Varhany a zpěv, skladby.'); assert.equal(A[2].url, 'https://a.cz/x');

// prostředník: adresa kalendáře jen ze zdroj.json téže mapy, cache, výpadek
const store = new Map(); let dotazu = 0, vypadek = false;
globalThis.caches = { default: { match: async (q) => store.get(q.url)?.clone(), put: async (q, v) => { store.set(q.url, v); } } };
globalThis.fetch = async (u) => {
  u = String(u);
  if (u === 'https://mapa.cz/doplnky/akce/zdroj.json') return new Response(JSON.stringify({ ics: 'https://kultura.cz/k.ics' }));
  if (u === 'https://kultura.cz/k.ics') { dotazu++; return vypadek ? new Response('', { status: 503 }) : new Response(ICS); }
  return new Response('', { status: 404 });
};
const { onRequest } = await import('../functions/api/akce.js');
const req = (q = '') => ({ request: new Request(`https://mapa.cz/api/akce${q}`) });
let r = await onRequest(req('?ics=https://zly.cz/x.ics'));                  // parametr dotazu se ignoruje
let d = await r.json();
assert.equal(r.status, 200); assert.equal(d.akce.length, 3); assert.equal(dotazu, 1);
await onRequest(req()); assert.equal(dotazu, 1, 'druhý dotaz z cache');
store.clear(); vypadek = true;
d = await (await onRequest(req())).json();
assert.deepEqual(d.akce, []); assert.equal(d.chyba, 'zdroj');
globalThis.fetch = async () => new Response('', { status: 404 });           // mapa bez doplňku
assert.equal((await onRequest({ request: new Request('https://jina.cz/api/akce') })).status, 404);
console.log('akce OK');
