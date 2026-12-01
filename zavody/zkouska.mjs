// Ruční zkouška serveru proti `npx wrangler dev -c zavody/wrangler.jsonc --port 8799` (v POVOLENE_ORIGINY musí být http://localhost:8000):
// node zavody/zkouska.mjs  → dva klienti se vidí, cizí origin, skok, konec, pozdní příchozí, limit zpráv, 21. hráč. Trvá ~20 s.
import assert from 'assert';
const U = process.env.ZAVODY_URL || 'ws://127.0.0.1:8799/api/hraci', O = 'http://localhost:8000';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function klient(origin = O) {
  return new Promise((res, rej) => {
    const ws = new WebSocket(U, { headers: { Origin: origin } }), q = [];
    ws.onmessage = (e) => q.push(JSON.parse(e.data));
    ws.onopen = () => res({ ws, q, send: (m) => ws.send(JSON.stringify(m)), cekej: async (f, ms = 3000) => { const t = Date.now(); while (Date.now() - t < ms) { const i = q.findIndex(f); if (i >= 0) return q.splice(i, 1)[0]; await sleep(20); } throw new Error('nedošlo: ' + f); } });
    ws.onerror = (e) => rej(e);
  });
}
// cizí origin: odmítnuto už při upgrade
await assert.rejects(klient('https://zla.cz')); console.log('cizí origin odmítnut OK');
const zly = await fetch(U.replace(/^ws/, 'http'), { headers: { Origin: 'https://zla.cz' } }); assert.strictEqual(zly.status, 403); console.log('cizí origin 403 OK');
const bez = await fetch(U.replace(/^ws/, 'http'), { headers: { Origin: O } });
assert.strictEqual(bez.status, 426); console.log('bez upgrade 426 OK');

const A = await klient(), B = await klient();
A.send({ t: 'hello', nick: 'Alena' }); B.send({ t: 'hello', nick: 'kurva' });
const va = await A.cekej((m) => m.t === 'vitej'), vb = await B.cekej((m) => m.t === 'vitej');
assert.strictEqual(va.nick, 'Alena'); assert.match(vb.nick, /^Hráč \d+$/); console.log('vitej + filtr přezdívky OK', vb.nick);
A.send({ t: 'stav', hra: 'ledni_jachta', x: 10, y: 20, smer: 1, v: 5, extra: { h: 1, o: 0.5 } });
const sb = await B.cekej((m) => m.t === 'stav');
assert.strictEqual(sb.nick, 'Alena'); assert.strictEqual(sb.x, 10); assert.deepStrictEqual(sb.extra, { h: 1, o: 0.5 }); console.log('B vidí A OK');
B.send({ t: 'stav', hra: 'ledni_jachta', x: 0, y: 0, smer: 0, v: 3 });
const sa = await A.cekej((m) => m.t === 'stav'); assert.strictEqual(sa.nick, vb.nick); console.log('A vidí B OK');
await sleep(1100);
A.send({ t: 'stav', hra: 'ledni_jachta', x: 5000, y: 20, smer: 1, v: 5 });          // nemožný skok: zahozen
await sleep(300); assert(!B.q.some((m) => m.t === 'stav')); console.log('skok zahozen OK');
await sleep(1000);
A.send({ t: 'konec' }); const od = await B.cekej((m) => m.t === 'odchod'); assert.strictEqual(od.id, va.id); console.log('konec → odchod OK');
await sleep(1000);
A.send({ t: 'stav', hra: 'ledni_jachta', x: 5000, y: 20, smer: 1, v: 5 });           // po konci nový start kdekoli
assert.strictEqual((await B.cekej((m) => m.t === 'stav')).x, 5000); console.log('start po konci OK');

// pozdní příchozí po 13 s ticha (objekt mezitím mohl usnout) dostane snímek obou hráčů
await sleep(13000);
A.send({ t: 'stav', hra: 'ledni_jachta', x: 5001, y: 20, smer: 1, v: 5 });           // obnoví stáří stavu A (< 30 s)
await sleep(300);
const C = await klient(); C.send({ t: 'hello' });
const vc = await C.cekej((m) => m.t === 'vitej');
assert.strictEqual(vc.hraci.length, 2, JSON.stringify(vc.hraci)); console.log('pozdní příchozí vidí 2 hráče OK');

// limit zpráv: 20 zpráv naráz, projde nejvýš dávka
const D = await klient(); for (let i = 0; i < 20; i++) D.send({ t: 'stav', hra: 'ledni_jachta', x: 100 + i, y: 0, smer: 0, v: 1 });
await sleep(500); const n = C.q.filter((m) => m.t === 'stav' && m.x >= 100 && m.x < 200).length;
assert(n >= 1 && n <= 5, `prošlo ${n}`); console.log('limit zpráv OK', n);

// plno: 20 hráčů (A, B, D + 17), 21. dostane limit plno
const dalsi = [];
for (let i = 0; i < 17; i++) { const k = await klient(); k.send({ t: 'stav', hra: 'ledni_jachta', x: i, y: 1, smer: 0, v: 1 }); dalsi.push(k); }
await sleep(500);
const Z = await klient(); Z.send({ t: 'stav', hra: 'ledni_jachta', x: 0, y: 0, smer: 0, v: 1 });
const lz = await Z.cekej((m) => m.t === 'limit'); assert.strictEqual(lz.duvod, 'plno'); console.log('21. hráč: plno OK');

A.ws.close(); const oa = await C.cekej((m) => m.t === 'odchod' && m.id === va.id); console.log('zavření → odchod OK');
for (const k of [B, C, D, Z, ...dalsi]) k.ws.close();
console.log('VŠE OK');
process.exit(0);
