// Žebříček miniher (knihovny/minihra), Cloudflare Pages Function nebo worker z hlaseni/; D1 binding DB, tabulka zebricek.
// GET ?hra=<tabulka>&poradi=asc|desc: TOP 10 (nejlepší výsledek každého jména). POST {hra, skore, jmeno, poradi}: zápis.
// Skóre počítá prohlížeč, takže žebříček je pro zábavu: server hlídá jen rozsah, délku jména, limit zápisů a sprostá slova.
// Správce smaže jméno: DELETE ?hra=…&jmeno=… s heslem (HTTP Basic, ADMIN_PASSWORD).
import { isAdmin } from './stat.js';
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const HRA = /^[a-z0-9_-]{1,40}$/;
// shortcut: krátký seznam kořenů sprostých slov (klient má plný v knihovny/profanity), při zneužití rozšířit
const SPROSTE = /(kurv|pic[aeiou]|prdel|hovn|sra[cnt]|zmrd|kokot|curak|čurák|debil|kret[eé]n|buzn|negr|fuck|shit|cunt|nigg|hitler)/i;
const bez = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[0@]/g, 'o').replace(/[1!]/g, 'i').replace(/3/g, 'e').replace(/[4]/g, 'a').replace(/[$5]/g, 's').replace(/[^a-z]/g, '');

async function top(env, hra, asc) {
  const agg = asc ? 'MIN' : 'MAX';
  return (await env.DB.prepare(`SELECT jmeno, ${agg}(skore) skore, MIN(created) den FROM zebricek WHERE hra = ? GROUP BY jmeno ORDER BY skore ${asc ? 'ASC' : 'DESC'}, den ASC LIMIT 10`)
    .bind(hra).all()).results;
}

async function dev(req, env) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode((req.headers.get('cf-connecting-ip') || 'local') + '|zebricek|' + (env.SALT || 'izo')));
  return [...new Uint8Array(b)].slice(0, 12).map((x) => x.toString(16).padStart(2, '0')).join('');
}

export async function onRequest({ request: req, env }) {
  if (!env.DB) return json({ ok: false, err: 'no db' }, 404);
  const u = new URL(req.url);
  if (req.method === 'GET') {
    const hra = u.searchParams.get('hra') || '';
    if (!HRA.test(hra)) return json({ ok: false }, 400);
    return json({ ok: true, top: await top(env, hra, u.searchParams.get('poradi') === 'asc') });
  }
  if (req.method === 'DELETE') {
    if (!isAdmin(req, env)) return new Response('Přihlášení', { status: 401, headers: { 'www-authenticate': 'Basic realm="izomapa admin", charset="UTF-8"' } });
    const r = await env.DB.prepare('DELETE FROM zebricek WHERE hra = ? AND jmeno = ?').bind(u.searchParams.get('hra') || '', u.searchParams.get('jmeno') || '').run();
    return json({ ok: true, smazano: r.meta.changes });
  }
  if (req.method !== 'POST') return json({ ok: false }, 405);
  let d; try { d = await req.json(); } catch { return json({ ok: false }, 400); }
  const hra = String(d?.hra || ''), jmeno = String(d?.jmeno || '').replace(/\s+/g, ' ').trim(), skore = +d?.skore, asc = d?.poradi === 'asc';
  if (!HRA.test(hra) || !Number.isFinite(skore) || skore < 0 || skore > 1e6) return json({ ok: false, err: 'bad input' }, 400);
  if (jmeno.length < 2 || jmeno.length > 24) return json({ ok: false, err: 'jmeno', msg: 'Jméno musí mít 2 až 24 znaků.' }, 400);
  if (SPROSTE.test(bez(jmeno))) return json({ ok: false, err: 'jmeno', msg: 'Tohle jméno do žebříčku nedáme, zkus jiné.' }, 400);
  const who = await dev(req, env);
  // limit 20 zápisů za hodinu z jednoho zařízení (IP jen jako hash); otisk se po hodině maže, déle by propojoval zápisy jednoho člověka
  const ins = await env.DB.prepare(`INSERT INTO zebricek (hra, jmeno, skore, dev) SELECT ?, ?, ?, ?
    WHERE (SELECT COUNT(*) FROM zebricek WHERE dev = ? AND created > datetime('now', '-1 hour')) < 20`).bind(hra, jmeno, skore, who, who).run();
  if (!ins.meta.changes) return json({ ok: false, err: 'limit', msg: 'Moc zápisů za hodinu, zkus to později.' }, 429);
  await env.DB.prepare("UPDATE zebricek SET dev = NULL WHERE dev IS NOT NULL AND created <= datetime('now', '-1 hour')").run();
  const lepsich = (await env.DB.prepare(`SELECT COUNT(*) n FROM (SELECT ${asc ? 'MIN' : 'MAX'}(skore) s FROM zebricek WHERE hra = ? AND jmeno != ? GROUP BY jmeno) WHERE s ${asc ? '<' : '>'} ?`)
    .bind(hra, jmeno, skore).first()).n;
  return json({ ok: true, misto: lepsich + 1, top: await top(env, hra, asc) });
}
