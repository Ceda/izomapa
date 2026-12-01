// Doplněk „Hloučky lidí“: u míst z assets/doplnky/hlouky.json (zmrzlinárna, bufet) stojí fronta k okénku, kolem hlouček lidí
// (část se zmrzlinou v ruce, pár jich přešlapuje sem a tam) a u stojanu opřená kola. Kolik lidí, podle ročního období, dne
// v týdnu a hodiny v pražském čase po 10 min (všichni vidí totéž); v noci, v zimě a za deště skoro nikdo. Vrstva Lidé, jen zblízka.
// Kliknutí na postavu nebo kolo ukáže, že jde o ilustraci.
(() => {
  const ID = 'hlouky';
  const Izomapa = window.Izomapa;
  if (!Izomapa) return;
  let unsub = null, unsubClick = null, pop = null;

  const rnd = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const PRG = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Prague', hourCycle: 'h23', weekday: 'short', hour: '2-digit', minute: '2-digit', year: 'numeric', month: '2-digit', day: '2-digit' });
  const SEZ = { summer: [0.75, 1], spring: [0.35, 0.6], autumn: [0, 0], winter: [0, 0] };   // [všední den, víkend]
  const HOD = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0.1, 0.3, 0.55, 0.75, 0.9, 1, 1, 0.95, 0.85, 0.65, 0.4, 0.2, 0.05, 0, 0];
  const SCOOP = ['#f4e9c8', '#f2a6b8', '#6b4029', '#b9e07a', '#f6d35a', '#fbfbf4'];
  const BIKE = ['#c23a2a', '#2f6fd1', '#1d1f24', '#2aa36b', '#e8e4da', '#f2c230'];
  const layerOn = () => { const e = document.getElementById('l-people'); return !e || e.checked; };

  // podíl obsazenosti 0–1 a číslo 10min okna (seed rozestavení)
  function obsazenost(env, now) {
    const p = Object.fromEntries(PRG.formatToParts(new Date(now)).map((q) => [q.type, q.value]));
    const h = +p.hour, wd = p.weekday, vikend = wd === 'Sat' || wd === 'Sun';
    const okno = Math.floor((Date.UTC(+p.year, +p.month - 1, +p.day) / 6e5) + (h * 60 + +p.minute) / 10);
    let s = (SEZ[env.season] ?? SEZ.summer)[vikend ? 1 : 0] * HOD[h];
    if (env.rain || env.weather === 'snow') s *= 0.1;
    if (env.night > 0.5) s = 0;
    return { s: s * (0.85 + 0.3 * rnd(okno)), okno };
  }

  Izomapa.registerPlugin(ID, {
    onInit(api) {
      const D = api.getPluginData(ID);
      if (!D?.mista?.length) return;
      const test = new URLSearchParams(location.search).get('hlouky') === '1';   // ukázka: plno kdykoli
      let cache = { okno: -1, s: -1, M: [] }, drawn = [];

      // rozestavení na 10min okno: fronta od okénka směrem ke středu, ostatní v kruhu r, kola v řadě
      function rozestav(s, okno) {
        return D.mista.map((m, mi) => {
          const n = Math.round(m.lidi * s), L = [], sd = okno * 31 + mi * 977;
          const [cx, cy] = m.q, ok = m.okno;
          const nf = ok ? Math.min(n, Math.round(n * 0.35)) : 0;
          if (ok) {
            const dx = cx - ok[0], dy = cy - ok[1], d = Math.hypot(dx, dy) || 1;
            for (let k = 0; k < nf; k++) L.push({ x: ok[0] + dx / d * (1 + k * 0.8) + (rnd(sd + k) - 0.5) * 0.3, y: ok[1] + dy / d * (1 + k * 0.8), fx: -dx / d, fy: -dy / d, i: sd + k, kid: rnd(sd + k + 0.3) < 0.2, zm: false, walk: 0 });
          }
          for (let k = nf; k < n; k++) {
            const a = rnd(sd + k * 3.1) * 6.283, r = m.r * Math.sqrt(rnd(sd + k * 5.7)), fa = rnd(sd + k * 1.9) * 6.283;
            L.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, fx: Math.cos(fa), fy: Math.sin(fa), i: sd + k, kid: rnd(sd + k + 0.3) < 0.25,
              zm: m.zmrzlina && rnd(sd + k + 0.7) < 0.7, walk: rnd(sd + k + 0.9) < 0.2 ? 1.5 + 2 * rnd(sd + k) : 0, col: SCOOP[Math.floor(rnd(sd + k + 0.1) * SCOOP.length)] });
          }
          const K = [];
          if (m.kola) {
            const nk = Math.round(m.pocet_kol * Math.min(1, s * 1.2)), a = m.kola_smer * Math.PI / 180;
            for (let k = 0; k < nk; k++) K.push({ x: m.kola[0] + Math.cos(a) * k * 0.8, y: m.kola[1] + Math.sin(a) * k * 0.8, c: BIKE[Math.floor(rnd(sd + k * 2.3) * BIKE.length)], i: sd + k });
          }
          for (const o of [...L, ...K]) { o.z = api.gz(o.x, o.y); o.hidT = -1e9; }
          return { m, L, K };
        });
      }
      const skryty = (o, h, now) => { if (now - o.hidT > 2500) { o.hid = api.occluded(o.x, o.y, o.z + h); o.hidT = now; } return o.hid; };

      unsub = api.onFrame((ctx, view) => {
        drawn = [];
        if (!layerOn() || view.sx < 0.5) return;
        const env = api.getEnvironment(), now = Date.now();
        const { s, okno } = test ? { s: 1, okno: Math.floor(now / 6e5) } : obsazenost(env, now);
        if (s < 0.02) return;
        if (okno !== cache.okno || Math.abs(s - cache.s) > 0.05) cache = { okno, s, M: rozestav(s, okno) };
        const u = Math.abs(api.toImg(0, 0, 1)[1] - api.toImg(0, 0, 0)[1]) * 0.1 * view.sx, t = view.now / 1000;
        for (const { m, L, K } of cache.M) {
          const ip = api.toImg(m.q[0], m.q[1], 0);
          if (!view.vis(ip[0], ip[1], 400)) continue;   // hlouček i kola sahají daleko od středu
          for (const b of K) {                                        // opřené kolo z boku: dvě kola, rám, řídítka (body po 10 cm)
            if (skryty(b, 0.5, view.now)) continue;
            const q = api.toImg(b.x, b.y, b.z), X = view.ox + q[0] * view.sx, Y = view.oy + q[1] * view.sx;
            const R = (x0, y0, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round(X + x0 * u), Math.round(Y + y0 * u), Math.max(1, Math.round(w * u)), Math.max(1, Math.round(h * u))); };
            R(-7, -6, 6, 6, '#1d1f24'); R(1, -6, 6, 6, '#1d1f24');
            R(-6, -5, 4, 4, '#8a9a6a'); R(2, -5, 4, 4, '#8a9a6a');      // výplň loukou, ať je vidět obruč
            R(-4, -8, 8, 1, b.c); R(-4, -8, 1, 5, b.c); R(3, -9, 1, 6, b.c); R(-5, -9, 3, 1, '#2a2a2a'); R(2, -10, 3, 1, '#2a2a2a');
            drawn.push([X - 7 * u, Y - 10 * u, 14 * u, 10 * u, m]);
          }
          const P = L.map((p) => {
            const w = p.walk ? Math.sin(t / p.walk + p.i) : 0;
            return { p, x: p.x + p.fx * w * 1.2, y: p.y + p.fy * w * 1.2, mv: p.walk ? Math.cos(t / p.walk + p.i) : 0 };
          }).sort((a, b) => b.y - a.y);                               // vzadu (sever) dřív
          for (const { p, x, y, mv } of P) {
            if (skryty(p, 1, view.now)) continue;
            const dx = p.walk ? p.fx * Math.sign(mv || 1) : p.fx, dy = p.walk ? p.fy * Math.sign(mv || 1) : p.fy;
            if (!api.drawPerson(x, y, p.z, p.i, { kid: p.kid, dx, dy, frame: p.walk ? Math.floor(t * 4 + p.i) % 4 : 0 }, view)) return;
            const q = api.toImg(x, y, p.z), X = view.ox + q[0] * view.sx, Y = view.oy + q[1] * view.sx, k = p.kid ? 0.7 : 1;
            if (p.zm) {                                                 // kornout v ruce: hnědá špička, kopeček navrch
              const hx = Math.round(X + 3 * u), hy = Math.round(Y - 9 * k * u);
              ctx.fillStyle = '#c98a3e'; ctx.fillRect(hx, hy, Math.max(1, Math.round(u)), Math.max(1, Math.round(2 * u)));
              ctx.fillStyle = p.col; ctx.fillRect(hx - Math.round(0.5 * u), hy - Math.max(1, Math.round(1.5 * u)), Math.max(1, Math.round(2 * u)), Math.max(1, Math.round(1.5 * u)));
            }
            drawn.push([X - 3 * u, Y - 17 * k * u, 6 * u, 17 * k * u, m]);
          }
        }
      }, { layer: 'world' });

      const closePop = () => { if (pop) { pop.remove(); pop = null; } };
      unsubClick = api.onMapClick?.((e) => {
        closePop();
        const r = document.getElementById('osd')?.getBoundingClientRect();
        const hit = drawn.find(([x, y, w, h]) => e.screenX >= x - 3 && e.screenX <= x + w + 3 && e.screenY >= y - 3 && e.screenY <= y + h + 3);
        if (!r || !hit) return false;
        const m = hit[4];
        pop = document.createElement('div');
        pop.style.cssText = 'position:fixed;z-index:50;max-width:260px;padding:8px 10px;border-radius:6px;background:rgba(24,26,32,.92);color:#f2f2ee;font:13px/1.35 system-ui,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.4)';
        if (matchMedia('(max-width: 640px)').matches) Object.assign(pop.style, { left: '8px', right: '8px', maxWidth: 'none', bottom: 'calc(72px + env(safe-area-inset-bottom, 0px))' });
        else { pop.style.left = `${Math.min(r.left + e.screenX + 12, innerWidth - 272)}px`; pop.style.top = `${Math.max(8, r.top + e.screenY - 70)}px`; }
        const b = document.createElement('b'); b.textContent = m.nazev; pop.appendChild(b);
        const d = document.createElement('div'); d.textContent = `${m.text ? `${m.text} ` : ''}Lidé a kola jsou ilustrační, počet podle sezóny a denní doby, ne skutečná návštěvnost.`; pop.appendChild(d);
        document.body.appendChild(pop);
        return true;
      }, { priority: 3 });
    },
    onDestroy() { if (unsub) unsub(); if (unsubClick) unsubClick(); if (pop) pop.remove(); },
  });
})();
