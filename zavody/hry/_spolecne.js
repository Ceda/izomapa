// Společné pro hry agentů: jména míst podle mapy a roční období a hodina podle pražského času (jako v prohlížeči)

// funkce (x, y ve světě, m) → „nejblíž Kino Máj (300 m)“ podle míst a částí obce z overlay.json
export function pojmenovani(ov) {
  const cam = ov.cam, X = cam.X, Y = cam.Y;
  const gz = (x, y) => {           // výška terénu jako web/js/20-souradnice.js (místa v overlay.json jsou v px i s výškou)
    const G = cam.grounds.find((q) => Math.abs(x - q.cx) <= cam.half && Math.abs(y - q.cy) <= cam.half) || cam.grounds[0];
    const g = G.g, n = g.length - 1; x -= G.cx; y -= G.cy;
    const fx = Math.min(Math.max((x + cam.half) / (2 * cam.half) * n, 0), n - 0.001), fy = Math.min(Math.max((cam.half - y) / (2 * cam.half) * n, 0), n - 0.001);
    const c = Math.floor(fx), r = Math.floor(fy), tx = fx - c, ty = fy - r;
    return g[r][c] * (1 - tx) * (1 - ty) + g[r][c + 1] * tx * (1 - ty) + g[r + 1][c] * (1 - tx) * ty + g[r + 1][c + 1] * tx * ty;
  };
  const px = (x, y) => { const h = gz(x, y); return [((x * X[0] + h * X[1] - y * X[2]) - cam.x0) / cam.mpp, (cam.y1 - (x * Y[0] + h * Y[1] - y * Y[2])) / cam.mpp]; };
  const jmena = [...(ov.places || []).map((p) => ({ n: p.name.replace(/\s*\(.*\)$/, ''), xy: p.xy })), ...(ov.districts || []).map((p) => ({ n: p.name, xy: p.xy }))];
  return (x, y, zadne = 'odlehlé místo') => {
    const p = px(x, y); let best = null, bd = 1e9;
    for (const j of jmena) { const d = Math.hypot(j.xy[0] - p[0], j.xy[1] - p[1]) * cam.mpp; if (d < bd) { bd = d; best = j; } }
    return best && bd < 1500 ? `nejblíž ${best.n}${bd < 250 ? '' : ` (${Math.round(bd / 100) * 100} m)`}` : zadne;
  };
}

// roční období a hodina podle pražského času
export function obdobi(now) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Prague', hourCycle: 'h23', hour: '2-digit', month: '2-digit' }).formatToParts(new Date(now));
  const mes = +f.find((p) => p.type === 'month').value, hod = +f.find((p) => p.type === 'hour').value;
  return { season: mes <= 2 || mes === 12 ? 'winter' : mes <= 5 ? 'spring' : mes <= 8 ? 'summer' : 'autumn', hod, mes };
}
// shortcut: den podle hodiny (7–18 h), ne podle slunce jako prohlížeč; v zimě a v létě se okraje dne o hodinu liší
export const den = (now) => { const { hod } = obdobi(now); return hod >= 7 && hod < 19; };
export const OBDOBI = { spring: 'jaro', summer: 'léto', autumn: 'podzim', winter: 'zima' };
// deterministická náhoda sezení (mulberry32 nad S.r)
export function nahoda(S) { S.r = (S.r + 0x6d2b79f5) | 0; let t = Math.imul(S.r ^ (S.r >>> 15), 1 | S.r); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
