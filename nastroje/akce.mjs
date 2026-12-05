// Kulturní akce z veřejného kalendáře iCal (doplněk akce): jeden parser pro živého prostředníka functions/api/akce.js
// i pro zapečení do buildu (nastroje/akce_stahni.mjs -> assets/doplnky/akce.json).
// Výstup: [{nazev, od, do?, cely_den?, misto?, popis?, url?}], časy pražské 'RRRR-MM-DDTHH:MM', celodenní 'RRRR-MM-DD'
// s "do" včetně posledního dne. Texty jsou cizí data: oříznuté, odkaz jen https (prohlížeč je dává do textContent).

const PRAHA = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Prague', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
const iso = (d) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
const orez = (s, n) => (s.length <= n ? s : s.slice(0, n - 1).trimEnd() + '…');
const text = (s) => s.replace(/\\[nN]/g, '\n').replace(/\\([,;\\])/g, '$1').trim();

function cas(hodnota, params) {
  if (/VALUE=DATE(?!-)/i.test(params) || /^\d{8}$/.test(hodnota)) return [iso(hodnota), true];
  const m = hodnota.match(/^(\d{8})T(\d{2})(\d{2})/);
  if (!m) return [null, false];
  // UTC (Z) převést na pražský čas; bez Z je to místní čas (kalendáře měst v Česku jiné pásmo nemají)
  if (hodnota.endsWith('Z')) return [PRAHA.format(new Date(`${iso(m[1])}T${m[2]}:${m[3]}:00Z`)).replace(' ', 'T'), false];
  return [`${iso(m[1])}T${m[2]}:${m[3]}`, false];
}

export function parseIcs(ics) {
  const out = [];
  for (const [, blok] of String(ics).replace(/\r?\n[ \t]/g, '').matchAll(/BEGIN:VEVENT\r?\n([\s\S]*?)END:VEVENT/g)) {
    const p = {};
    for (const r of blok.split(/\r?\n/)) {
      const m = r.match(/^([A-Z-]+)((?:;[^:]*)?):(.*)$/);
      if (m && !(m[1] in p)) p[m[1]] = [m[2], m[3]];
    }
    if (!p.SUMMARY || !p.DTSTART || /^CANCELLED$/i.test(p.STATUS?.[1] || '')) continue;
    const [od, cely] = cas(p.DTSTART[1], p.DTSTART[0]);
    if (!od) continue;
    const a = { nazev: orez(text(p.SUMMARY[1]), 90), od };
    if (p.DTEND) {
      let [d] = cas(p.DTEND[1], p.DTEND[0]);
      if (d && cely) { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() - 1); d = t.toISOString().slice(0, 10); }   // DTEND celodenní akce je den po konci
      if (d && d > od) a.do = d;
    }
    if (cely) a.cely_den = true;
    if (p.LOCATION) a.misto = orez(text(p.LOCATION[1]), 90);
    const popis = p.DESCRIPTION && text(p.DESCRIPTION[1]).split('\n').find((r) => r.trim() && !/^(http|Pořádá:)/.test(r));
    if (popis) a.popis = orez(popis.trim(), 220);
    if (/^https:\/\/\S+$/.test(p.URL?.[1]?.trim() || '')) a.url = p.URL[1].trim();
    if (a.nazev) out.push(a);
  }
  return out.sort((a, b) => (a.od < b.od ? -1 : a.od > b.od ? 1 : 0));
}

// stáhne a rozparsuje kalendář; null = výpadek nebo prázdný kalendář (volající nechá starší data)
export async function nacti(url, { timeout = 8000, fetchFn = fetch } = {}) {
  if (!/^https:\/\//.test(url || '')) return null;
  try {
    const r = await fetchFn(url, { headers: { 'user-agent': 'izomapa-akce/1.0' }, signal: AbortSignal.timeout(timeout) });
    if (!r.ok) return null;
    const akce = parseIcs(await r.text());
    return akce.length ? { stazeno: PRAHA.format(new Date()).replace(' ', 'T'), akce } : null;
  } catch { return null; }
}
