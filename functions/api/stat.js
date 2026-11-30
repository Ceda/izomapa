// Anonymní souhrnná statistika mapy ("statistika": true v mesto.json), Cloudflare Pages Function nebo worker z hlaseni/.
// POST /api/stat: součty jedné návštěvy (bez ID, bez IP) → jeden řádek v D1 (binding DB, tabulka stat z hlaseni/migrations).
// GET /api/stat?dni=30: součty za období, jen se správcovským heslem (HTTP Basic, secret ADMIN_PASSWORD).
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const TYPY = { a: 30, b: 30, s: 30, f: 30, g: 60, n: 30, h: 30, r: 30, c: 30, d: 30, v: 120, k: 120 };

export function isAdmin(req, env) {
  if (!env.ADMIN_PASSWORD) return false;
  const h = req.headers.get('authorization') || '';
  if (!h.startsWith('Basic ')) return false;
  let dec = ''; try { dec = atob(h.slice(6)); } catch { return false; }
  const pass = dec.slice(dec.indexOf(':') + 1);
  if (pass.length !== env.ADMIN_PASSWORD.length) return false;   // porovnání v konstantním čase
  let d = 0; for (let i = 0; i < pass.length; i++) d |= pass.charCodeAt(i) ^ env.ADMIN_PASSWORD.charCodeAt(i);
  return d === 0;
}

// jen známé typy, nejvýš N klíčů do 80 znaků a celá čísla −1…3600 (víc nikdo za návštěvu nenasbírá); jinak null
export function cisti(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
  const out = {};
  for (const [t, o] of Object.entries(d)) {
    if (!TYPY[t] || !o || typeof o !== 'object' || Array.isArray(o)) return null;
    const e = Object.entries(o);
    if (e.length > TYPY[t]) return null;
    for (const [k, n] of e) if (k.length > 80 || !Number.isInteger(n) || n < -1 || n > 3600) return null;
    out[t] = o;
  }
  return Object.keys(out).length ? out : null;
}

export async function onRequest({ request: req, env }) {
  if (!env.DB) return json({ ok: false, err: 'no db' }, 404);
  if (req.method === 'POST') {
    const txt = await req.text();
    if (txt.length > 16000) return json({ ok: false }, 413);
    let d; try { d = cisti(JSON.parse(txt)); } catch { d = null; }
    if (!d) return json({ ok: false }, 400);
    await env.DB.prepare('INSERT INTO stat (day, data) VALUES (?, ?)').bind(new Date().toISOString().slice(0, 10), JSON.stringify(d)).run();
    return json({ ok: true });
  }
  if (!isAdmin(req, env)) return new Response('Přihlášení do statistiky', { status: 401, headers: { 'www-authenticate': 'Basic realm="izomapa admin", charset="UTF-8"' } });
  const dni = Math.max(0, +new URL(req.url).searchParams.get('dni') || 0);
  const od = dni ? new Date(Date.now() - dni * 864e5).toISOString().slice(0, 10) : '0000';
  // shortcut: sčítá řádky v JS (každý řádek = jedna odeslaná dávka), při statisících řádků za období přejít na denní souhrny
  const rows = (await env.DB.prepare('SELECT data FROM stat WHERE day >= ?').bind(od).all()).results;
  const sum = {};
  let navstev = 0;
  for (const r of rows) {
    const d = JSON.parse(r.data);
    for (const [t, o] of Object.entries(d)) { const s = sum[t] || (sum[t] = {}); for (const [k, n] of Object.entries(o)) s[k] = (s[k] || 0) + n; }
    for (const n of Object.values(d.n || {})) navstev += n;      // zařízení se posílá jen v první dávce návštěvy
  }
  return json({ navstev, sum });
}
