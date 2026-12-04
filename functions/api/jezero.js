// Cloudflare Pages Function: odhad stavu hladiny jezera z počasí (voda | led | snih | nezname), model v nastroje/jezero_model.mjs.
// Dotaz: lat, lon (střed mapy). Odpověď { verze, stav, zdroj: 'odhad-pocasi' | 'vypadek' | 'malo-dat', estimatedAt: den posledního
// vstupu, od: den poslední změny, mraz, snih_cm }. Je to odhad, ne pozorování: observedAt proto v odpovědi není.
// Open-Meteo má CORS, ale model a 92 dní dat nemá počítat každý prohlížeč: jedna odpověď na 3 h pro všechny návštěvníky.
// Mapa ji čte jen s "jezero_zive": true v mesto.json; bez prostředníka (404) zůstává stav neznámý.
import { nacti, zdrojUrl } from '../../nastroje/jezero_model.mjs';

export async function onRequest({ request }) {
  const q = new URL(request.url).searchParams;
  const lat = Math.round(Number.parseFloat(q.get('lat')) * 100) / 100, lon = Math.round(Number.parseFloat(q.get('lon')) * 100) / 100;   // 0,01°: klíč cache nejde obejít drobnou změnou čísla
  const J = (o, st, ttl) => new Response(JSON.stringify(o), { status: st, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': `public, max-age=${ttl}` } });
  if (!(lat >= 48.4 && lat <= 51.2 && lon >= 12 && lon <= 19)) return J({ stav: 'nezname', zdroj: 'dotaz' }, 400, 60);     // jen Česko, ať to není otevřený prostředník
  const key = new Request(zdrojUrl(lat, lon)), cache = caches.default;
  let r = await cache.match(key);
  if (!r) {
    const o = await nacti(lat, lon);
    r = J(o, 200, o.zdroj === 'odhad-pocasi' ? 3 * 3600 : 300);          // výpadek zdroje jen na 5 minut
    await cache.put(key, r.clone());
  }
  return r;
}
