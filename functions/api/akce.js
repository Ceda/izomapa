// Cloudflare Pages Function: živý program kulturních akcí (doplněk akce). Kalendář iCal pořadatele nemá CORS, proto ho stáhne
// a rozparsuje prostředník (nastroje/akce.mjs, tentýž parser zapéká data do buildu) a jednu odpověď cachuje 30 min pro všechny.
// Adresu kalendáře nebere z dotazu (nebyl by to otevřený prostředník), ale ze souboru doplnky/akce/zdroj.json téže mapy,
// který zapíše overlay.py. Odpověď {stazeno, akce: [...]}; při výpadku prázdné akce s chyba (cache 5 min) a prohlížeč zůstane u dat z buildu.
import { nacti } from '../../nastroje/akce.mjs';

const TTL = 1800;

export async function onRequest({ request }) {
  const J = (body, st, ttl) => new Response(body, { status: st, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': `public, max-age=${ttl}` } });
  let ics;
  try { ics = (await (await fetch(new URL('/doplnky/akce/zdroj.json', request.url))).json()).ics; } catch { /* mapa bez doplňku */ }
  if (!/^https:\/\//.test(ics || '')) return J('{"akce":[]}', 404, 300);
  const key = new Request(ics), cache = caches.default;
  let r = await cache.match(key);
  if (!r) {
    const d = await nacti(ics, { timeout: 8000 });
    r = d ? J(JSON.stringify(d), 200, TTL) : J('{"akce":[],"chyba":"zdroj"}', 200, 300);
    await cache.put(key, r.clone());
  }
  return r;
}
