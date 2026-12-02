// Doplněk „Mikuláš, anděl a čerti“: ilustrační skupinky chodí 5. 12. večer (pražský čas, výchozí 16:30–20:30) po ulicích
// každé části obce od domu k domu (okruhy z overlay_hook.py v site/doplnky/mikulas/trasy.json, stáhnou se jen v ten večer).
// Poloha z hodin: chůze 1 m/s, u každého domu 45 s, okruh se přes večer opakuje; všichni návštěvníci vidí totéž.
// ?mikulas=1: chodí hned (v konzoli izoMikulas()).
(() => {
  const ID = 'mikulas';
  const Izomapa = window.Izomapa;
  if (!Izomapa) return;

  const V = 1.0, STOJI = 45, POSUN = 0.37;               // m/s, s u domu, posun skupin po okruhu
  const min = (s) => { const [h, m] = String(s).split(':').map(Number); return h * 60 + (m || 0); };
  // d = pražské datum a čas {m, d, h, min}
  const aktivni = (d, od = '16:30', dok = '20:30') => d.m === 12 && d.d === 5 && d.h * 60 + d.min >= min(od) && d.h * 60 + d.min < min(dok);
  // okruh {l, s, L, d} -> + C (kumulativní délky uzavřené čáry), L, T (doba okruhu)
  const priprav = (g) => {
    const l = g.l.slice(); if (l[0][0] !== l[l.length - 1][0] || l[0][1] !== l[l.length - 1][1]) l.push(l[0]);
    const C = [0]; for (let i = 1; i < l.length; i++) C.push(C[i - 1] + Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]));
    const L = C[C.length - 1];
    return { ...g, l, C, L, T: L / V + g.s.length * STOJI };
  };
  const podel = (g, s) => {                              // [x, y, úhel] ve vzdálenosti s po okruhu
    s = ((s % g.L) + g.L) % g.L;
    let a = 0, b = g.C.length - 1;
    while (b - a > 1) { const m = (a + b) >> 1; if (g.C[m] <= s) a = m; else b = m; }
    const [p, q] = [g.l[a], g.l[b]], f = (s - g.C[a]) / ((g.C[b] - g.C[a]) || 1);
    return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, Math.atan2(q[1] - p[1], q[0] - p[0])];
  };
  // skupina gi v čase t (s); off = posun postavy po trase za Mikulášem (m, záporně)
  const poloha = (g, gi, t, off = 0) => {
    let tau = (((t + gi * POSUN * g.T) % g.T) + g.T) % g.T, s = 0, stoji = false, dvere = -1;
    for (let i = 0; i < g.s.length; i++) {
      if (tau < STOJI) { s = g.s[i]; stoji = true; dvere = i; break; }
      tau -= STOJI;
      const d = (i + 1 < g.s.length ? g.s[i + 1] : g.L) - g.s[i];
      if (tau * V < d) { s = g.s[i] + tau * V; break; }
      tau -= d / V;
    }
    const [x, y, a] = podel(g, s + off);
    return { x, y, a, stoji, dvere };
  };
  // ---- kreslení
})();
