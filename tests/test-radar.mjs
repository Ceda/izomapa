import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import zlib from 'node:zlib';

// malé PNG s paletou jako od ČHMÚ (stejný rozsah obrázku, jen 68 × 46 px), řádky se všemi pěti filtry
function png(w, h, px, pal) {
  const raw = Buffer.alloc((w + 1) * h);
  for (let y = 0; y < h; y++) {
    const f = y % 5; raw[y * (w + 1)] = f;
    for (let x = 0; x < w; x++) {
      const v = px[y * w + x], a = x ? px[y * w + x - 1] : 0, u = y ? px[(y - 1) * w + x] : 0, c = x && y ? px[(y - 1) * w + x - 1] : 0;
      const pp = a + u - c, pa = Math.abs(pp - a), pb = Math.abs(pp - u), pc = Math.abs(pp - c);
      const pred = [0, a, u, (a + u) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? u : c][f];
      raw[y * (w + 1) + 1 + x] = (v - pred) & 255;
    }
  }
  const chunk = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length); b.write(t, 4, 'latin1'); d.copy(b, 8); return b; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 3;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('PLTE', Buffer.from(pal.flat())), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const W = 68, H = 46, PAL = [[0, 0, 0], [0, 0, 0], [196, 196, 196], [0, 188, 0], [252, 0, 0]];
const px = new Uint8Array(W * H).map((_, i) => (i * 7) % 5);
const { decodePng, vyrez, IMG, onRequest } = await import('../functions/api/radar.js');
const d = await decodePng(png(W, H, px, PAL));
assert.equal(d.w, W); assert.equal(d.h, H); assert.deepEqual([...d.px], [...px], 'všech pět filtrů řádků');

// Doksy (50,56 s. š., 14,65 v. d.): v obrázku 680 × 460 je to sloupec 242 a řádek 184 (ověřeno na rámečku obrázku ČHMÚ)
const big = { w: 680, h: 460, px: new Uint8Array(680 * 460), pal: PAL };
big.px[184 * 680 + 242] = 4; big.px[184 * 680 + 243] = 3;
const v = vyrez(big, 50.5, 50.62, 14.55, 14.75);
assert.equal(v.z.length, v.w * v.h);
assert.ok(v.lat0 > 50.62 && v.lat1 < 50.5 && v.lon0 < 14.55 && v.lon1 > 14.75, 'výřez pokryje obdélník');
const col = Math.floor((14.65 - v.lon0) / (v.lon1 - v.lon0) * v.w), row = Math.floor((v.lat0 - 50.56) / (v.lat0 - v.lat1) * v.h);
assert.equal(v.z[row * v.w + col], 52, 'červená = 52 dBZ na místě Doks');
assert.equal(v.z[row * v.w + col + 1], 24);
assert.equal(v.z.filter((z) => z).length, 2, 'šedá (mimo dosah) a černá (čáry, text) = 0');
assert.equal(IMG.lon0, 11.267);

// prostředník: nejnovější snímek ještě není (404), vezme o 5 min starší; cache; chybné parametry; výpadek ČHMÚ; worker
const store = new Map(); let calls = [];
globalThis.caches = { default: { match: async (k) => store.get(k.url)?.clone(), put: async (k, r) => { store.set(k.url, r); } } };
const PNG = png(680, 460, big.px, PAL);
let chybi = null;                                       // nejnovější snímek ještě nevyšel
globalThis.fetch = async (u, o) => { calls.push([String(u), o.headers['user-agent']]); chybi ??= String(u); return String(u) === chybi ? new Response('', { status: 404 }) : new Response(PNG); };
const ask = (q) => onRequest({ request: new Request('http://x/api/radar' + q) });
const Q = '?lamin=50.5&lamax=50.62&lomin=14.55&lomax=14.75';
let r = await ask(Q), j = await r.json();
assert.equal(r.status, 200);
assert.equal(calls.length, 2);
assert.match(calls[1][0], /pseudocappi2km\/png\/pacz2gmaps3\.z_cappi020\.\d{8}\.\d{4}\.0\.png$/);
assert.equal(calls[1][1], 'izomapa-radar/1.0');
const tn = calls[1][0].match(/(\d{4})(\d\d)(\d\d)\.(\d\d)(\d\d)\.0/);
assert.equal(j.t, `${tn[1]}-${tn[2]}-${tn[3]}T${tn[4]}:${tn[5]}Z`, 'čas snímku z názvu souboru (UTC)');
assert.equal(Date.parse(calls[0][0].match(/\d{8}\.\d{4}/)[0].replace(/(\d{4})(\d\d)(\d\d)\.(\d\d)(\d\d)/, '$1-$2-$3T$4:$5Z')) - Date.parse(j.t), 300000);
assert.deepEqual(j.z, v.z);
await ask(Q); assert.equal(calls.length, 2, 'druhý dotaz z cache');
await ask('?lamin=50.501&lamax=50.6201&lomin=14.5499&lomax=14.75'); assert.equal(calls.length, 2, 'šum v souřadnicích: stejný klíč cache');
r = await ask('?lamin=50.0&lamax=50.2&lomin=14.0&lomax=14.3'); assert.equal(r.status, 200);
assert.equal(calls.length, 2, 'jiný výřez: nevydaný snímek (404 na 60 s) ani o 5 min starší ČHMÚ znovu neptá');
for (const q of ['?lamin=x', '?lamin=50&lamax=52&lomin=14&lomax=15', '?lamin=50.6&lamax=50.5&lomin=14&lomax=15', '?lamin=50&lamax=50.5&lomin=21&lomax=22', '?lamin=52&lamax=52.5&lomin=14&lomax=15']) assert.equal((await ask(q)).status, 400, q);
// useknutý snímek: přeskočí ho a vezme starší, do cache ho neuloží
store.clear(); calls = []; chybi = undefined;
globalThis.fetch = async (u) => { calls.push([String(u)]); return new Response(calls.length === 1 ? PNG.subarray(0, 400) : PNG); };
r = await ask(Q); assert.equal(r.status, 200, 'useknutý snímek nezablokuje odpověď');
assert.equal(calls.length, 2); assert.ok(!store.has(calls[0][0]), 'useknutý snímek není v cache');
store.clear(); globalThis.fetch = async () => new Response('busy', { status: 503 });
r = await ask(Q); assert.equal(r.status, 502, 'výpadek ČHMÚ');
const worker = (await import('../hlaseni/worker.js')).default;
assert.equal((await worker.fetch(new Request('http://x/api/radar?lamin=x'), {})).status, 400, 'worker posílá /api/radar na prostředníka');

// skutečný snímek ČHMÚ 30. 11. 2026 7:30 UTC (5 kB): paleta dá jen pásma stupnice, slabé srážky na Šumavě,
// nejsilnější 24 dBZ na hranici s Bavorskem (12,95° v. d., 48,22° s. š.); čáry a text (černá) ani okolí (šedá) nejsou srážky
const real = await decodePng(fs.readFileSync(new URL('vzorky/pacz2gmaps3.z_cappi020.20261130.0730.0.png', import.meta.url)));
assert.equal(real.w, 680); assert.equal(real.h, 460);
const cele = vyrez(real, IMG.lat1, IMG.lat0, IMG.lon0, IMG.lon1);
assert.ok(cele.z.every((z) => z === 0 || (z % 4 === 0 && z >= 4 && z <= 24)), 'jen pásma 4–24 dBZ, žádných 60 z bílého textu');
assert.ok(cele.z.filter((z) => z >= 14).length > 1000, 'mokré buňky');
const bav = vyrez(real, 48.2, 48.25, 12.93, 12.97);
assert.equal(Math.max(...bav.z), 24, 'známá mokrá buňka');
assert.equal(Math.max(...vyrez(real, 50.5, 50.62, 14.55, 14.75).z), 0, 'nad Doksy v 7:30 nepršelo');

// klient: dBZ → hustota kapek a bilineární vzorek mřížky
const ctx = { module: {} };
vm.runInNewContext(fs.readFileSync(new URL('../doplnky/radar/radar.js', import.meta.url), 'utf8'), ctx);
const { DENS, vzorek } = ctx.module.exports;
assert.equal(DENS(12), 0); assert.ok(DENS(16) > 0 && DENS(16) < DENS(30)); assert.equal(DENS(60), 1);
const g = { w: 2, h: 1, z: [40, 0] };
assert.equal(vzorek(g, 0.5, 0.5), 40, 'střed buňky');
assert.equal(vzorek(g, 1, 0.5), 20, 'mezi buňkami');
assert.equal(vzorek(g, 5, 5), 0, 'mimo mřížku');
console.log('OK: PNG, výřez, paleta, prostředník, cache, výpadek, worker, hustota kapek');
