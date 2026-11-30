// Cloudflare Pages Function: kvalita koupací vody u pláží v mapě (MZd koupaci-vody.cz + v Libereckém kraji KHS), parser
// a párování v nastroje/koupani.mjs (tentýž kód zapéká data i pro jiný hosting). Prohlížeč na KHS přímo nedosáhne (bez CORS).
// Dotaz: lamin, lamax, lomin, lomax (výřez mapy, posílá ho doplněk koupani). Odpověď {stazeno, mista: [...], chyba_khs?},
// tvar jako assets/doplnky/koupani.json. Odběry jsou zhruba týdenní, proto cache 3 h pro všechny návštěvníky;
// když KHS nejde, vrátí data MZd a cachuje je jen 15 min; když nejde MZd, prázdný seznam s chyba (cachovaný 5 min, ať každý
// návštěvník nečeká na timeout) a prohlížeč vezme data z buildu.
import { nacti, mzdUrl, KHS_SEZNAM } from '../../nastroje/koupani.mjs';

const TTL = 3 * 3600;

// stránka KHS je pro všechny výřezy stejná: cachuje se zvlášť pod svou URL, jen úspěšná odpověď
async function sCache(url, opts) {
  if (url !== KHS_SEZNAM) return fetch(url, opts);
  const cache = caches.default, key = new Request(url);
  const hit = await cache.match(key);
  if (hit) return hit;
  const r = await fetch(url, opts);
  if (r.ok) await cache.put(key, new Response(await r.clone().text(), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': `public, max-age=${TTL}` } }));
  return r;
}

export async function onRequest({ request }) {
  const q = new URL(request.url).searchParams;
  // zaokrouhlit ven na 0,01°: klíč cache nejde obejít drobnou změnou čísla (50.5500001), dotazů na zdroje je nejvýš pár na mapu
  const [la0, la1, lo0, lo1] = ['lamin', 'lamax', 'lomin', 'lomax'].map((k, i) => { const v = Number.parseFloat(q.get(k)) * 100; return (i % 2 ? Math.ceil(v) : Math.floor(v)) / 100; });
  const J = (body, st, ttl) => new Response(body, { status: st, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': `public, max-age=${ttl}` } });
  // jen výřez velikosti mapy v Česku, ať to není otevřený prostředník na celou republiku
  if (![la0, la1, lo0, lo1].every(Number.isFinite) || la1 <= la0 || lo1 <= lo0 || la1 - la0 > 0.5 || lo1 - lo0 > 0.8 || la0 < 48.4 || la1 > 51.2 || lo0 < 12 || lo1 > 19)
    return J('{"mista":[]}', 400, 60);
  const bbox = [la0, la1, lo0, lo1];
  const key = new Request(mzdUrl(bbox));   // klíč jako u pluhy.js a flights.js: URL zdroje (výřez je v ní)
  const cache = caches.default;
  let r = await cache.match(key);
  if (!r) {
    const d = await nacti(bbox, { timeout: 5000, fetchFn: sCache });   // MZd a pak KHS: nejvýš 2 × 5 s, pod 12 s prohlížeče, ať se i výpadek uloží
    r = d ? J(JSON.stringify(d), 200, d.chyba_khs ? 900 : TTL) : J('{"mista":[],"chyba":"mzd"}', 200, 300);
    await cache.put(key, r.clone());
  }
  return r;
}
