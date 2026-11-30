// Cloudflare Pages Function: srážky z radarů ČHMÚ (sloučená odrazivost ve výšce 2 km, PseudoCAPPI_2km, krok 5 min).
// Zdroj https://opendata.chmi.cz/meteorology/weather/radar/composite/pseudocappi2km/png/ nemá CORS a prohlížeč by z obrázku
// stejně nepřečetl pixely, proto ho stáhne a rozbalí tenhle prostředník a vrátí jen výřez kolem mapy.
// Dotaz: lamin, lamax, lomin, lomax. Odpověď: { t: "2026-11-30T07:30Z", lat0, lat1, lon0, lon1, w, h, z: [dBZ po řádcích od severu] },
// lat0/lon0 je severozápadní roh výřezu, lat1/lon1 jihovýchodní, 0 = bez srážek nebo bez dat. Odpověď se cachuje 2 min.
// Obrázek je v projekci EPSG:3857 (popis radar_popis_cz.pdf, kap. 24): celý obrázek z. d. 11,267°–20,770°, z. š. 48,047°–52,167°.
const SRC = 'https://opendata.chmi.cz/meteorology/weather/radar/composite/pseudocappi2km/png/pacz2gmaps3.z_cappi020.';
export const IMG = { lon0: 11.267, lon1: 20.770, lat0: 52.167, lat1: 48.047 };
// barevná stupnice https://opendata.chmi.cz/meteorology/weather/radar/scl/scl-dbz-mmh.png, dolní mez pásma v dBZ
export const PALETA = { '56,0,112': 4, '48,0,168': 8, '0,0,252': 12, '0,108,192': 16, '0,160,0': 20, '0,188,0': 24, '52,216,0': 28,
  '156,220,0': 32, '224,220,0': 36, '252,176,0': 40, '252,132,0': 44, '252,88,0': 48, '252,0,0': 52, '160,0,0': 56, '252,252,252': 60 };
const my = (lat) => Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360));
const myInv = (y) => (2 * Math.atan(Math.exp(y)) - Math.PI / 2) * 180 / Math.PI;

// PNG s paletou, 8 bitů, bez prokládání (jiný ČHMÚ nevydává); vrací { w, h, px: indexy, pal: [[r,g,b]] }
export async function decodePng(buf) {
  const b = new Uint8Array(buf), dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let w = 0, h = 0, pal = [];
  const idat = [];
  for (let o = 8; o + 8 <= b.length;) {
    const len = dv.getUint32(o), typ = String.fromCharCode(...b.subarray(o + 4, o + 8)), d = b.subarray(o + 8, o + 8 + len);
    if (typ === 'IHDR') {
      w = dv.getUint32(o + 8); h = dv.getUint32(o + 12);
      if (d[8] !== 8 || d[9] !== 3 || d[12] !== 0) throw new Error('nečekaný formát PNG');
    } else if (typ === 'PLTE') for (let i = 0; i + 2 < len; i += 3) pal.push([d[i], d[i + 1], d[i + 2]]);
    else if (typ === 'IDAT') idat.push(d);
    else if (typ === 'IEND') break;
    o += 12 + len;
  }
  const raw = new Uint8Array(await new Response(new Blob(idat).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  if (!w || raw.length < (w + 1) * h) throw new Error('poškozené PNG');
  const px = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {                         // zpětné filtry řádků (1 bajt na pixel)
    const f = raw[y * (w + 1)], s = y * (w + 1) + 1, r = y * w, p = r - w;
    for (let x = 0; x < w; x++) {
      const a = x ? px[r + x - 1] : 0, u = y ? px[p + x] : 0, c = x && y ? px[p + x - 1] : 0, v = raw[s + x];
      let q = v;
      if (f === 1) q = v + a; else if (f === 2) q = v + u; else if (f === 3) q = v + ((a + u) >> 1);
      else if (f === 4) { const pp = a + u - c, pa = Math.abs(pp - a), pb = Math.abs(pp - u), pc = Math.abs(pp - c); q = v + (pa <= pb && pa <= pc ? a : pb <= pc ? u : c); }
      px[r + x] = q & 255;
    }
  }
  return { w, h, px, pal };
}

// výřez obrázku pro zadaný obdélník (s okrajem jednoho pixelu), dBZ místo barev
export function vyrez({ w, h, px, pal }, la0, la1, lo0, lo1) {
  const X = (lon) => (lon - IMG.lon0) / (IMG.lon1 - IMG.lon0) * w, Y = (lat) => (my(IMG.lat0) - my(lat)) / (my(IMG.lat0) - my(IMG.lat1)) * h;
  const x0 = Math.max(0, Math.floor(X(lo0)) - 1), x1 = Math.min(w, Math.ceil(X(lo1)) + 1);
  const y0 = Math.max(0, Math.floor(Y(la1)) - 1), y1 = Math.min(h, Math.ceil(Y(la0)) + 1);
  const dbz = pal.map((c) => PALETA[c.join(',')] || 0), z = [];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) z.push(dbz[px[y * w + x]] || 0);
  const lon = (x) => IMG.lon0 + x / w * (IMG.lon1 - IMG.lon0), lat = (y) => myInv(my(IMG.lat0) - y / h * (my(IMG.lat0) - my(IMG.lat1)));
  const r6 = (v) => Math.round(v * 1e6) / 1e6;
  return { lat0: r6(lat(y0)), lat1: r6(lat(y1)), lon0: r6(lon(x0)), lon1: r6(lon(x1)), w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0), z };
}

export async function onRequest({ request }) {
  const q = new URL(request.url).searchParams;
  // zaokrouhlení na 0,01° = klíč cache: stejná mapa = stejný výřez, ať se cache nedá obejít šumem v číslech
  const [la0, la1, lo0, lo1] = ['lamin', 'lamax', 'lomin', 'lomax'].map((k) => Math.round(Number.parseFloat(q.get(k)) * 100) / 100);
  const J = (o, st = 200, ttl = 120) => new Response(JSON.stringify(o), { status: st, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': `public, max-age=${ttl}` } });
  if (![la0, la1, lo0, lo1].every(Number.isFinite) || la1 <= la0 || lo1 <= lo0 || la1 - la0 > 1 || lo1 - lo0 > 1.5
    || la0 < IMG.lat1 || la1 > IMG.lat0 || lo0 < IMG.lon0 || lo1 > IMG.lon1) return J({}, 400);
  const cache = caches.default, key = new Request(`https://radar.izomapa/vyrez?${la0},${la1},${lo0},${lo1}`);
  const hit = await cache.match(key);
  if (hit) return hit;
  // nejnovější snímek: název podle času (UTC, po 5 min); vychází chvíli po termínu, proto i o 5–15 min starší
  const t0 = Math.floor(Date.now() / 300000) * 300000;
  for (let k = 0; k < 4; k++) {
    const d = new Date(t0 - k * 300000).toISOString();   // 2026-11-30T07:30:00.000Z
    const name = `${d.slice(0, 4)}${d.slice(5, 7)}${d.slice(8, 10)}.${d.slice(11, 13)}${d.slice(14, 16)}.0.png`;
    const src = new Request(SRC + name);                // snímek se už nemění: cache podle jeho adresy, ať jiný výřez neptá ČHMÚ znovu
    let up = await cache.match(src), img;
    if (up?.headers.get('x-chybi')) continue;           // ještě nevyšel (zapamatováno na 60 s)
    try {
      if (!up) {
        const r = await fetch(SRC + name, { headers: { 'user-agent': 'izomapa-radar/1.0' }, signal: AbortSignal.timeout(3000) });
        if (r.status === 404) { await cache.put(src, new Response('', { headers: { 'x-chybi': '1', 'cache-control': 'public, max-age=60' } })); continue; }
        if (!r.ok) continue;
        const buf = await r.arrayBuffer();
        img = await decodePng(buf);                     // useknutý snímek do cache nepustit
        up = new Response(buf, { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=1200' } });
        await cache.put(src, up.clone());
      }
      img ??= await decodePng(await up.arrayBuffer());   // ~1,5 ms, většinu zabere inflate (měřeno v Node)
    } catch { continue; }
    const r = J({ t: d.slice(0, 16) + 'Z', ...vyrez(img, la0, la1, lo0, lo1) });
    await cache.put(key, r.clone());
    return r;
  }
  return J({}, 502, 60);
}
