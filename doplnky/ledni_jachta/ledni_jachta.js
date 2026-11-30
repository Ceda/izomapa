// Doplněk „Lední jachta“: minihra na zamrzlém jezeře (zimní obdoba řízení parníku). Závod na čas: ze startu přes bóje
// v pořadí a zpátky do cíle. Rychlost podle úhlu k větru (proti větru do ~45° jachta stojí, nejrychlejší napříč až mírně
// po větru), na ledu jachta klouže a smýká se. Hraje se jen v zimě ve dne bez sněžení a deště, voda a ostatní provoz
// na ledu (bruslaři, jachty, kiteři) jsou z doplňku lode. Ilustrační hra, na led se smí jen v mrazivé zimě.
(() => {
  const ID = 'ledni_jachta';
  const Izomapa = window.Izomapa;
  if (!Izomapa) return;

  // ---- logika (tests/test-ledni_jachta.mjs)
  // WD = jednotkový vektor ve světě, kam vítr fouká (jako lode.js), h = směr jachty; NOGO stejný mrtvý úhel jako plachetnice v lode.js
  const NOGO = 0.8, PEAK = 1.75;
  // podíl největší rychlosti 0–1: proti větru 0, nejvíc napříč až mírně po větru (~100°), přímo po větru zhruba polovina
  const polara = (h, WD) => {
    const a = Math.acos(Math.max(-1, Math.min(1, -(Math.cos(h) * WD[0] + Math.sin(h) * WD[1]))));   // úhel od směru, odkud vítr fouká
    return a < NOGO ? 0 : a < PEAK ? Math.sin((a - NOGO) / (PEAK - NOGO) * Math.PI / 2) : 1 - 0.5 * (a - PEAK) / (Math.PI - PEAK);
  };
  // start a bóje: mřížka po `krok` m na vodě aspoň `mg` od břehu do `R` od bodu nejblíž těžišti vody (start a cíl), bóje
  // nejvzdálenějším výběrem (aspoň `mg` od sebe i od startu), seřazené dokola kolem startu. Bez náhody: všichni mají stejnou trať.
  const trat = (A, n, mg, R, krok) => {
    const [x0, y0, x1, y1] = A.box, P = [];
    for (let x = x0 + krok / 2; x < x1; x += krok) for (let y = y0 + krok / 2; y < y1; y += krok) if (A.inside(x, y) && A.dist(x, y) >= mg) P.push([x, y]);
    if (!P.length) return null;
    const cx = P.reduce((s, p) => s + p[0], 0) / P.length, cy = P.reduce((s, p) => s + p[1], 0) / P.length;
    const S = P.reduce((b, p) => (Math.hypot(p[0] - cx, p[1] - cy) < Math.hypot(b[0] - cx, b[1] - cy) ? p : b));
    const Q = P.filter((p) => Math.hypot(p[0] - S[0], p[1] - S[1]) <= R), B = [S];
    while (B.length <= n) {
      let best = null, bd = 0;
      for (const p of Q) { const d = Math.min(...B.map((b) => Math.hypot(p[0] - b[0], p[1] - b[1]))); if (d > bd) { bd = d; best = p; } }
      if (!best || bd < mg) break;
      B.push(best);
    }
    const boje = B.slice(1).sort((p, q) => Math.atan2(p[1] - S[1], p[0] - S[0]) - Math.atan2(q[1] - S[1], q[0] - S[0]));
    return { start: S, boje };
  };
  // ---- hra

  const fmt = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0').replace('.', ',')}`;
  const SIPKY = ['→', '↗', '↑', '↖', '←', '↙', '↓', '↘'];
  const sipka = (dx, dy) => SIPKY[((Math.round(Math.atan2(-dy, dx) / (Math.PI / 4)) % 8) + 8) % 8];   // směr na obrazovce (y dolů)
  const R_HIT = { br: 1.8, kt: 2.5, lj: 3.5 };
  const KUZEL = [[16, 0, 0], [13, 6, 1], [9, 12, 0], [5, 18, 0]];   // bóje 1,6 m široká a 2,4 m vysoká: [šířka, spodek (po 10 cm), pruh]
  const COL = [42, 163, 107];                              // jachta hráče zelená (ostatní na ledu jsou červené, modré, žluté, bílé)

  Izomapa.registerPlugin(ID, {
    onInit(api) {
      const lode = () => api.getLib('lode');               // lode registruje knihovnu až ve svém onInit
      const { toImg, gz } = api;
      const windOf = (w) => w && Number.isFinite(w.strength) && Number.isFinite(w.dx) && Number.isFinite(w.dy) ? w : null;   // převod větru jako v lode.js
      let WD = [0.7071, -0.7071], windSt = 1;
      const setWind = (w) => { if (!w) return; windSt = w.strength; const a = w.dx / 0.7071, c = -w.dy / 0.3536, e = (a + c) / 2, nn = (c - a) / 2, l = Math.hypot(e, nn); if (l > 1e-6) WD = [e / l, nn / l]; };

      let T = null, s = null;                              // trať (jednou) a stav jízdy
      const NAPOVEDA = '◀ ▶ kormidlo · ▼ brzda · mezerník přitáhne plachtu · proti větru nejede · Esc konec';
      const hra = api.getLib('minihra').create(api, {
        id: ID, ikona: '⛵', nazev: 'Lední jachta', napoveda: 'Proti větru nejede. Projeď všechny bóje. Esc konec.',
        klavesy: { left: 'kormidlo', right: 'kormidlo', down: 'brzda', action: 'přitáhnout plachtu' },
        popis: () => { const b = rekord(); return `Závod lední jachty mezi bójemi na zamrzlém jezeře.${b !== null ? ` Rekord ${fmt(b)}.` : ''}`; },
        kdy: 'Jen v zimě (zamrzlé jezero), ve dne a bez deště.',
        dostupna: () => { const e = api.getEnvironment(); return e.season === 'winter' && e.night < 0.3 && e.weather !== 'rain' && !!lode()?.voda; },
        onStart() {
          T ||= trat(lode().voda, 5, 50, 350, 25);
          if (!T) return hra.stop();
          s = { x: T.start[0], y: T.start[1], h: Math.atan2(WD[1], WD[0]) + Math.PI / 2, vx: 0, vy: 0, i: 0, t: 0, pen: 0, msg: NAPOVEDA, msgT: 5, stopa: [], pady: [], zoom: false, text: '', best: rekord() };
        },
        onStop() { s = null; },
      });
      // rekord: nejkratší čas v s (null = žádný); dřív se ukládalo 100000 − desetiny sekundy, jednou se převede
      try { const k = 'izomapa-minihra-' + ID, v = +localStorage.getItem(k); if (v > 50000) localStorage.setItem(k, String((100000 - v) / 10)); } catch {}
      const rekord = (sec) => hra.best(sec, { nizsi: true });
      window.izoJachta = () => ({ s, T, WD, windSt });   // zkoušení v konzoli: stav jízdy (s jde i měnit)
      const zprava = (m, t = 2.5) => { s.msg = m; s.msgT = t; };

      function krok(dt, now) {
        const L = lode(), V = L.voda, k = hra.keys;
        const vmax = Math.min(22, 8 + 7 * windSt) * (k.action ? 1 : 0.8);   // zhruba 2–3× rychlost větru (síla 1 ≈ 3 m/s), přitažená plachta víc
        const sp = Math.hypot(s.vx, s.vy);
        s.h += ((k.left ? 1 : 0) - (k.right ? 1 : 0)) * 1.6 * (0.4 + 0.6 * Math.min(1, sp / 5)) * dt;   // i na místě jde trochu natočit
        const cx = Math.cos(s.h), cy = Math.sin(s.h);
        let u = s.vx * cx + s.vy * cy, w = -s.vx * cy + s.vy * cx;   // rychlost podél jachty a napříč (smyk)
        const cil = vmax * polara(s.h, WD);
        u += (cil - u) * (u < cil ? 0.4 : 0.12) * dt;           // rozjezd a volné doklouzání po ledu
        if (k.down) u = Math.max(0, u - 8 * dt);               // ostruha
        w *= Math.exp(-1.8 * dt);                              // boční smyk odeznívá pomalu
        s.vx = u * cx - w * cy; s.vy = u * cy + w * cx;
        const nx = s.x + s.vx * dt, ny = s.y + s.vy * dt;
        if (!V.inside(nx, ny) || V.dist(nx, ny) < 4) {        // břeh: stop na posledním místě na ledu
          if (sp > 1) zprava('Náraz do břehu! Otoč se zpátky na led.');
          s.vx = s.vy = 0;
        } else {
          const d = Math.hypot(nx - s.x, ny - s.y); s.x = nx; s.y = ny; s.dd = (s.dd || 0) + d;
          if (s.dd > 1.2) { s.dd = 0; s.stopa.push([s.x, s.y, s.h, now]); if (s.stopa.length > 200) s.stopa.shift(); }
        }
        for (const o of L.led) {                               // srážka s bruslařem, jachtou nebo kiterem: +5 s, ten se na chvíli svalí
          if (o.skryt_do > Date.now() || Math.hypot(o.x - s.x, o.y - s.y) > (R_HIT[o.kind] ?? 2) || sp < 2) continue;
          o.skryt_do = Date.now() + 15000; s.pen += 5; s.vx *= 0.4; s.vy *= 0.4;
          s.pady.push({ kind: o.kind, x: o.x, y: o.y, h: o.h, c: o.c, oi: o.oi, t: now, do: o.skryt_do });
          zprava(o.kind === 'br' ? 'Srazil jsi bruslaře! +5 s' : 'Srážka! +5 s');
        }
        s.t += dt; s.msgT -= dt;
        const tg = s.i < T.boje.length ? T.boje[s.i] : T.start;
        if (Math.hypot(tg[0] - s.x, tg[1] - s.y) < 14) {
          if (s.i < T.boje.length) { s.i++; zprava(`Bóje ${s.i} ✓`, 1.5); } else {
            const cas = s.t + s.pen, b = s.best; s.best = rekord(cas);
            zprava(b === null || cas < b ? `Cíl ${fmt(cas)} · nový rekord!` : `Cíl ${fmt(cas)}`, 4);
            s.i = 0; s.t = 0; s.pen = 0;
          }
        }
      }

      api.onFrame((ctx, view) => {
        if (!hra.active || !s) return;
        const dt = Math.min(0.1, view.dt || 0), now = view.now, { sx, ox, oy } = view;
        setWind(windOf(view.wind));
        krok(dt, now);
        if (!s.zoom) { s.zoom = true; const [ix, iy] = toImg(s.x, s.y, gz(s.x, s.y)); api.panTo(ix, iy, api.getView().zoom * 2 / sx, false); }   // na startu přiblížit
        hra.follow(s.x + s.vx * 1.5, s.y + s.vy * 1.5);
        const scr = (x, y, z = 0) => { const p = toImg(x, y, gz(x, y) + z); return [Math.round(ox + p[0] * sx), Math.round(oy + p[1] * sx)]; };
        const u = Math.max(1, Math.abs(toImg(0, 0, 1)[1] - toImg(0, 0, 0)[1]) * 0.1 * sx);   // 10 cm v px obrazovky

        // stopa: dvě rýhy po zadních bruslích, mizí za 10 s
        const q = Math.max(1, Math.round(u * 2));
        ctx.fillStyle = '#6f8aa3';
        for (const [x, y, h, t] of s.stopa) {
          const a = 1 - (now - t) / 10000; if (a <= 0) continue;
          ctx.globalAlpha = 0.55 * a;
          for (const tt of [-2.2, 2.2]) { const [X, Y] = scr(x - Math.cos(h) * 1.1 - Math.sin(h) * tt, y - Math.sin(h) * 1.1 + Math.cos(h) * tt); ctx.fillRect(X, Y, q * 2, q); }
        }
        ctx.globalAlpha = 1;

        // start a cíl (černobílá tyč s praporkem) a bóje (oranžové kužely, další na řadě bliká a má číslo)
        const blik = Math.floor(now / 400) % 2;
        const tyc = (x, y, c1, c2, vys) => {
          const [X, Y] = scr(x, y), w = Math.max(2, Math.round(u * 3)), hh = Math.round(u * vys);
          ctx.fillStyle = '#1b1c22'; ctx.fillRect(X - w / 2 - 1, Y - hh - 1, w + 2, hh + 2);
          for (let k = 0; k < 4; k++) { ctx.fillStyle = k % 2 ? c2 : c1; ctx.fillRect(X - w / 2, Y - hh + Math.round(k * hh / 4), w, Math.ceil(hh / 4)); }
          return [X, Y - hh, w];
        };
        const [fx, fy, fw] = tyc(T.start[0], T.start[1], '#f2f0ea', '#1b1c22', 30);
        const pw = Math.round(u * 6), ph = Math.round(u * 4);
        ctx.fillStyle = '#1b1c22'; ctx.fillRect(fx + fw / 2, fy - 1, pw + 1, ph + 2);
        for (let a = 0; a < 3; a++) for (let b = 0; b < 2; b++) { ctx.fillStyle = (a + b) % 2 ? '#1b1c22' : '#f2f0ea'; ctx.fillRect(fx + fw / 2 + Math.round(a * pw / 3), fy + Math.round(b * ph / 2), Math.ceil(pw / 3), Math.ceil(ph / 2)); }
        const kruh = ([x, y]) => {                           // kruh průjezdu (14 m) kolem cíle na řadě, na ledu jako elipsa
          ctx.strokeStyle = blik ? 'rgba(255,210,58,0.9)' : 'rgba(240,122,30,0.7)'; ctx.lineWidth = Math.max(1, Math.round(u * 2)); ctx.beginPath();
          for (let k = 0; k <= 24; k++) { const [X, Y] = scr(x + Math.cos(k * Math.PI / 12) * 14, y + Math.sin(k * Math.PI / 12) * 14); k ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
          ctx.stroke();
        };
        if (s.i >= T.boje.length) kruh(T.start);
        T.boje.forEach((p, i) => {                            // bóje: oranžový kužel s bílým pruhem, projetá šedá, na řadě bliká, má číslo a kruh
          const dal = i === s.i, c = i < s.i ? ['#8d9399', '#c8ccd0'] : dal && blik ? ['#ffd23a', '#f2f0ea'] : ['#f07a1e', '#f2f0ea'];
          if (dal) kruh(p);
          const [X, Y] = scr(p[0], p[1]);
          for (const [w, y0] of KUZEL) {
            const W = Math.round(w * u), H = Math.ceil(6 * u), YY = Math.round(Y - (y0 + 6) * u);
            ctx.fillStyle = '#1b1c22'; ctx.fillRect(X - (W >> 1) - 1, YY - 1, W + 2, H + 2);
          }
          for (const [w, y0, k] of KUZEL) {
            const W = Math.round(w * u), H = Math.ceil(6 * u), YY = Math.round(Y - (y0 + 6) * u);
            ctx.fillStyle = c[k]; ctx.fillRect(X - (W >> 1), YY, W, H);
          }
          if (dal) {
            const fs = Math.max(14, Math.round(u * 12));
            ctx.font = `bold ${fs}px system-ui,sans-serif`; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = '#1b1c22'; ctx.fillStyle = '#f2f0ea';
            ctx.strokeText(String(i + 1), X, Math.round(Y - 28 * u)); ctx.fillText(String(i + 1), X, Math.round(Y - 28 * u));
          }
        });

        // sražení: bruslař a kiter leží, jachta stojí, nad nimi hvězdičky (3 s); lode je do `do` nekreslí
        s.pady = s.pady.filter((p) => p.do > Date.now());
        for (const p of s.pady) {
          if (p.kind === 'lj') { lode().drawShip(ctx, view, { kind: 'jR', c: p.c, x: p.x, y: p.y, h: p.h }); } else {
            const [X, Y] = scr(p.x, p.y), r = (w, h, dx, dy, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round(X + dx * u), Math.round(Y + dy * u), Math.ceil(w * u), Math.ceil(h * u)); };
            r(22, 7, -11, -6, '#1b1c22'); r(4, 5, -10, -5, '#e8b894'); r(10, 5, -6, -5, ['#d8352a', '#2f6fd1', '#2aa36b', '#f2c230'][(p.oi ?? 0) % 4]); r(6, 5, 4, -5, '#3a3f4a');   // leží: hlava, bunda, nohy
            if (p.kind === 'kt') r(16, 2, -8, 1, '#f2f0ea');
          }
          const age = (now - p.t) / 1000;
          if (age < 3) {
            const [X, Y] = scr(p.x, p.y);
            ctx.fillStyle = '#ffd23a';
            const q = Math.max(1, Math.round(u));
            for (let k = 0; k < 3; k++) {                    // hvězdičky dokola: křížky
              const a = age * 4 + k * 2.09, x = Math.round(X + Math.cos(a) * 9 * u), y = Math.round(Y - 8 * u + Math.sin(a) * 3 * u);
              ctx.fillRect(x - q, y - 3 * q, 2 * q, 6 * q); ctx.fillRect(x - 3 * q, y - q, 6 * q, 2 * q);
            }
          }
        }

        // jachta hráče (model a kreslení z lode.js; plachta na závětrné straně)
        const strana = Math.cos(s.h) * -WD[1] + Math.sin(s.h) * WD[0] < 0 ? 'jR' : 'jL';
        lode().drawShip(ctx, view, { kind: strana, c: COL, x: s.x, y: s.y, h: s.h });

        // panel: bóje, šipka k ní, čas (s tresty), rekord, vítr
        const tg = s.i < T.boje.length ? T.boje[s.i] : T.start, a = toImg(s.x, s.y, 0), b = toImg(tg[0], tg[1], 0);
        const vw = windOf(view.wind), best = s.best;
        const text = s.msgT > 0 ? s.msg
          : `${s.i < T.boje.length ? `Bóje ${s.i + 1}/${T.boje.length}` : 'Do cíle'} ${sipka(b[0] - a[0], b[1] - a[1])} · ${fmt(s.t + s.pen)}${s.pen ? ` (+${s.pen} s)` : ''}`
            + `${best !== null ? ` · rekord ${fmt(best)}` : ''} · vítr ${sipka(vw ? vw.dx : 1, vw ? vw.dy : 0)}`;
        if (text !== s.text) { s.text = text; hra.hud(text); }
      }, { layer: 'world', priority: -1 });
    },
  });
})();
