// Doplněk „Zvěř na kraji lesa“: ilustrační srnčí, divočáci a lišky (assets/doplnky/zver.json), nejde o skutečné pozorování.
// Stanoviště na okraji lesa u louky nebo pole připraví overlay_hook.py po čtvercích (site/doplnky/zver/<i>_<j>.json).
// Každé stanoviště je v okně 20 minut obsazené s pravděpodobností podle tmy (den ~3 %, šero ~35 %, noc ~25 %), počasí
// a úsporného režimu; zvíře vyjde z lesa na louku, pase se a na konci okna odejde zpět. Vše z hodin a čísla stanoviště,
// všichni návštěvníci vidí totéž. ?zver=1: všechna stanoviště obsazená jako za šera (v konzoli izoZver()).
(() => {
  const ID = 'zver';
  const Izomapa = window.Izomapa;
  if (!Izomapa) return;

  const rnd = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const OKNO = 1200;                                     // s
  const POCASI = { clear: 1, fog: 0.8, rain: 0.6, snow: 0.8 };
  const zima = (s) => s === 'autumn' || s === 'winter';
  // null, nebo { druh, n dospělých, mlade, z seed }; i = číslo stanoviště, okno = floor(t / OKNO)
  const obsazeni = (i, okno, o) => {
    const z = i * 7.31 + (okno % 100000) * 13.17, nt = o.test ? 0.4 : o.night;
    const p = (nt < 0.2 ? 0.03 : nt <= 0.65 ? 0.35 : 0.25) * (POCASI[o.weather] ?? 1) * (o.eco ? 0.6 : 1) * (o.hustota ?? 1);
    if (!o.test && rnd(z) >= p) return null;
    const D = o.druhy || ['srnci', 'divocaci', 'lisky'];
    const K = [['srnci', 0.6], ['lisky', nt >= 0.2 ? 0.25 : 0], ['divocaci', nt > 0.5 ? 0.4 : 0]].filter(([d, v]) => v > 0 && D.includes(d));
    if (!K.length) return null;
    let r = rnd(z + 1) * K.reduce((s, k) => s + k[1], 0), d = K[0][0];
    for (const [k, v] of K) { if (r < v) { d = k; break; } r -= v; }
    const mlada = !zima(o.season), q = rnd(z + 2), q2 = rnd(z + 3);
    if (d === 'lisky') return { druh: 'liska', n: 1, mlade: 0, z };
    if (d === 'divocaci') return q < 0.35 ? { druh: 'divocaci', n: 1, mlade: 0, z }                       // kňour
      : { druh: 'divocaci', n: 1 + Math.floor(q2 * 2), mlade: mlada && q < 0.8 ? 3 + Math.floor(rnd(z + 4) * 4) : 0, z };
    const n = zima(o.season) ? 3 + Math.floor(q * 4) : 1 + Math.floor(q * 3);
    return { druh: 'srnci', n, mlade: mlada && q2 < 0.5 ? 1 + Math.floor(rnd(z + 4) * 2) : 0, z };
  };

  const hladce = (g) => g * g * (3 - 2 * g);
  // poloha zvířete k (0..n-1 dospělí, pak mláďata u první) v čase t: [podél okraje, do louky] v m od stanoviště
  const bod = (ob, k, t) => {
    const f = t / OKNO - Math.floor(t / OKNO), m = k < ob.n ? k : 0, zk = ob.z + k * 17.3, zm = ob.z + m * 17.3;
    const liska = ob.druh === 'liska', hl = (liska ? 4 : 8 + rnd(zm + 5) * 32) + (k < ob.n ? 0 : (rnd(zk + 6) - 0.5) * 4);
    let s = (rnd(zm + 7) - 0.5) * 14 + (k < ob.n ? 0 : (rnd(zk + 8) - 0.5) * 3), ph = rnd(zk + 9) * 6.283;
    if (liska) s = -40 + 80 * hladce(Math.min(1, Math.max(0, (f - 0.15) / 0.7)));   // liška přejde po okraji
    else if (f > 0.15 && f < 0.85) s += 4 * Math.sin(t / 40 + ph);
    const v = f < 0.15 ? -12 + (hl + 12) * hladce(f / 0.15) : f > 0.85 ? hl - (hl + 12) * hladce((f - 0.85) / 0.15)
      : hl + (liska ? 0 : 2.5 * Math.sin(t / 55 + ph * 1.7));
    return [s, v, f < 0.15 || f > 0.85 || liska ? 'jde' : rnd(zk + Math.floor(t / 15)) < 0.15 ? 'bdi' : 'pase'];
  };
  // [[x, y, úhel pohybu ve světě, fáze]] pro všechna zvířata stanoviště st = [x, y, ux, uy]
  const poza = (st, ob, t) => {
    const [x, y, ux, uy] = st, W = (p) => [x + p[0] * -uy + p[1] * ux, y + p[0] * ux + p[1] * uy], out = [];
    for (let k = 0; k < ob.n + ob.mlade; k++) {
      const a = bod(ob, k, t), b = bod(ob, k, t + 2), A = W(a), B = W(b);
      out.push([A[0], A[1], Math.atan2(B[1] - A[1], B[0] - A[0]), a[2]]);
    }
    return out;
  };
  // ---- kreslení
})();
