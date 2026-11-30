// Doplněk „Řídit parník“ (minihra, ilustrační): hráč řídí první parník z doplňku lode (assets/doplnky/lode.json) a vozí
// cestující mezi zastávkami jeho linky. Páka plynu (zpět, stop, pomalu, půl, plno) a kormidlo, loď má setrvačnost a zatáčí
// jen za jízdy. Úkol „vyzvedni N lidí na X, dovez je do Y“ s časomírou: na molu čeká hlouček, po zastavení u mola nastoupí,
// v cíli vystoupí a rozejdou se; včas víc bodů, pozdě méně. Náraz do břehu a převržené šlapadlo nebo plachetnice body ubírají,
// s cestujícími na palubě víc (lekli se). Občas se po minutě či dvou vynoří Lochneska a loď spolkne (?lochneska=1 jistě, po 30 s).
// Voda, parníky, lodičky a kreslení lodi a příšery bere z Izomapa.getLib('lode'); hraje se jen ve dne a mimo zimu (jezero zamrzlé).
(() => {
  const ID = 'rizeni_lodi';
  const Izomapa = window.Izomapa;
  if (!Izomapa) return;

  // ---- logika (bez kreslení, testuje tests/test-rizeni_lodi.mjs)
  const VMAX = 5, PLYN = [-0.4, 0, 0.3, 0.6, 1], PLYN_TXT = ['zpět', 'stop', 'pomalu', 'půl', 'plno'];
  // páka plynu: stisk nahoru/dolů posune o stupeň (držení klávesy neposouvá dál)
  function paka(s, k, pk) {
    if (k.up && !pk.up) s.g = Math.min(PLYN.length - 1, s.g + 1);
    if (k.down && !pk.down) s.g = Math.max(0, s.g - 1);
    pk.up = k.up; pk.down = k.down;
  }
  // rychlost se pomalu blíží stupni plynu (brzdí rychleji, než se rozjíždí), kormidlo se přetáčí postupně a loď zatáčí
  // jen za jízdy; poloměr otáčení roste s rychlostí (plno ~33 m, pomalu ~22 m)
  function krok(s, k, dt) {
    const cil = PLYN[s.g] * VMAX, a = Math.abs(cil) > Math.abs(s.v) && cil * s.v >= 0 ? 0.3 : 0.6;
    s.v += Math.max(-a * dt, Math.min(a * dt, cil - s.v));
    const r = (k.left ? 1 : 0) - (k.right ? 1 : 0);
    s.kor += Math.max(-1.5 * dt, Math.min(1.5 * dt, r - s.kor));
    s.h += s.kor * s.v / (18 + 3 * Math.abs(s.v)) * dt;
    s.x += Math.cos(s.h) * s.v * dt; s.y += Math.sin(s.h) * s.v * dt;
  }
  const trup = (s) => [-0.5, 0, 0.5].map((f) => [s.x + Math.cos(s.h) * s.len * f, s.y + Math.sin(s.h) * s.len * f]);   // záď, střed, příď
  const naBrehu = (s, voda) => trup(s).some(([x, y]) => !voda.inside(x, y) || voda.dist(x, y) < s.sir / 2);
  const odOsy = (s, x, y) => {                              // vzdálenost bodu od osy trupu (záď–příď)
    const [a, , b] = trup(s), dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
  };
  // krok s břehem: při nárazu se loď vrátí na poslední místo na vodě, zastaví a páka spadne na stop; true = náraz
  function plavba(s, k, dt, voda) {
    const p = [s.x, s.y, s.h];
    krok(s, k, dt);
    if (!naBrehu(s, voda)) return false;
    [s.x, s.y, s.h] = p; s.v = 0; s.kor = 0; s.g = 1;
    return true;
  }
  // lodičky, do kterých loď narazila (vzdálenost od osy trupu menší než půl délky lodičky a půl šířky parníku)
  function srazky(s, list, now) {
    return list.filter((o) => !(o.skryt_do > now) && odOsy(s, o.x, o.y) < (o.len || 3) / 2 + s.sir / 2);
  }
  // stání u mola: do 10 m od zastávky skoro na místě; true po 2 s
  function uMola(s, c, dt) {
    s.stoji = c && Math.hypot(c.x - s.x, c.y - s.y) < 10 && Math.abs(s.v) < 0.3 ? (s.stoji || 0) + dt : 0;
    return s.stoji >= 2;
  }
  // úkol: vyzvednout n lidí na zastávce a a dovézt je na jednu ze dvou nejbližších jiných zastávek; limit z přímé vzdálenosti
  // (polovina plné rychlosti, jezero je členité) a 40 s na nástup; r1, r2 náhodná čísla 0–1
  function novyUkol(cile, x, y, a, r1, r2, now) {
    const A = cile[a], dal = (i) => Math.hypot(cile[i].x - A.x, cile[i].y - A.y);
    const bl = cile.map((c, i) => i).filter((i) => i !== a).sort((i, j) => dal(i) - dal(j)), b = bl[Math.floor(r1 * Math.min(2, bl.length))];
    const d = Math.hypot(A.x - x, A.y - y) + dal(b);
    return { a, b, n: 3 + Math.floor(r2 * 4), faze: 'k_molu', do: now + Math.round(d / (VMAX / 2) + 40) * 1000 };
  }
  const zaDojezd = (u, now) => (now <= u.do ? 10 + 2 * u.n : Math.max(2, u.n));   // body za dovezené: včas víc, pozdě méně
  const lidi = (n) => `${n} ${n < 5 ? 'lidi' : 'lidí'}`;
  // chůze postavy po lomené čáře p.cesta rychlostí 1,3 m/s od času p.t0: poloha, směr, úsek i a jestli došla
  function chuze(p, now) {
    let w = Math.max(0, (now - p.t0) / 1000 * 1.3);
    for (let i = 1; i < p.cesta.length; i++) {
      const a = p.cesta[i - 1], b = p.cesta[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (w < d) return { x: a[0] + (b[0] - a[0]) * w / d, y: a[1] + (b[1] - a[1]) * w / d, dx: b[0] - a[0], dy: b[1] - a[1], i, hotovo: false };
      w -= d;
    }
    const n = p.cesta.length - 1, a = p.cesta[Math.max(0, n - 1)], b = p.cesta[n];
    return { x: b[0], y: b[1], dx: b[0] - a[0] || p.dx, dy: b[1] - a[1] || p.dy, i: n + 1, hotovo: true };
  }

  // ---- hra
  Izomapa.registerPlugin(ID, {
    onInit(api) {
      const D = api.getPluginData('lode');
      if (!D?.parniky?.length || !api.getLib('minihra')) return;       // bez doplňku lode se tlačítko neukáže
      const L = () => api.getLib('lode'), W = (q) => api.latLonToWorld(q[0], q[1]), toImg = api.toImg, gz = api.gz;
      const QS = new URLSearchParams(location.search), NTEST = QS.get('lochneska') === '1', ZOOM = 2.2, GULP = 8, NEP = 26;
      const ARR = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'];
      const rnd = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
      let s = null, pk = {}, hudTxt = '';
      if (QS.get('hra') === ID) window.izoParnik = () => s;     // zkoušení (Playwright): stav hry, jde i přesunout loď

      // start u mola: kotviště prvního parníku, jinak první zastávka jeho trasy, jinak voda u středu jezera; posunutý bokem,
      // aby nestál v lodi, která tam kotví (doplněk lode ji kreslí dál)
      function zacni(view) {
        const lib = L(), S = lib.ships[0], P = D.parniky[S.i], voda = lib.voda, tr = (P.trasa || []).map(W), sir = S.spec.sirka ?? S.len * 0.2;
        const blizko = (w) => tr.reduce((m, p, k) => Math.hypot(p[0] - w[0], p[1] - w[1]) < Math.hypot(tr[m][0] - w[0], tr[m][1] - w[1]) ? k : m, 0);
        // zastávka: místo lodi (bod trasy) a molo, kde čekají lidé: zastávka ve vodě (konec mola) o kus blíž ke břehu, aby stáli vedle lodi
        const cile = tr.length ? (P.zastavky || []).map((q, k) => {
          const p = tr[blizko(W(q))], m = W(q);
          if (voda.inside(m[0], m[1])) { const n = voda.near(m[0], m[1]), d = Math.hypot(n[0] - m[0], n[1] - m[1]) || 1, f = Math.min(d + 1.5, sir / 2 + 2.5) / d; m[0] += (n[0] - m[0]) * f; m[1] += (n[1] - m[1]) * f; }
          return { nazev: P.nazvy_zastavek?.[k] || `zastávka ${k + 1}`, x: p[0], y: p[1], mx: m[0], my: m[1] };
        }) : [];
        let x, y, h;
        if (S.kot) { const [a, b] = S.kot; x = (a[0] + b[0]) / 2; y = (a[1] + b[1]) / 2; h = Math.atan2(b[1] - a[1], b[0] - a[0]); }
        else if (cile.length) { const k = blizko([cile[0].x, cile[0].y]), [p, q] = tr[k + 1] ? [tr[k], tr[k + 1]] : [tr[k - 1], tr[k]]; x = cile[0].x; y = cile[0].y; h = Math.atan2(q[1] - p[1], q[0] - p[0]); }
        else {
          const [x0, y0, x1, y1] = voda.box; [x, y] = [(x0 + x1) / 2, (y0 + y1) / 2]; h = 0;
          for (let r = 0, a = 0; r < 2000 && !(voda.inside(x, y) && voda.dist(x, y) > 30); r += 5, a += 0.7) { x = (x0 + x1) / 2 + Math.cos(a) * r; y = (y0 + y1) / 2 + Math.sin(a) * r; }
        }
        s = { x, y, h, v: 0, kor: 0, g: 1, len: S.len, sir, kind: 'P' + S.i, c: S.spec, cile, u: null, lide: [], bub: [],
          body: 0, t0: Date.now(), msg: null, otres: 0, prevr: [], konec: null, nes: null, nesT: NTEST || Math.random() < 0.25 ? Date.now() + (NTEST ? 30 : 60 + Math.random() * 60) * 1000 : Infinity };
        const w = s.sir + 3;
        for (const d of [w, -w, 2 * w, -2 * w, 0]) {
          const q = { ...s, x: x - Math.sin(h) * d, y: y + Math.cos(h) * d };
          if (!naBrehu(q, voda)) { s.x = q.x; s.y = q.y; break; }
        }
        // první úkol začíná u nejbližší zastávky (u mola se hned nastupuje)
        if (cile.length > 1) ukol(cile.reduce((m, c, i) => Math.hypot(c.x - s.x, c.y - s.y) < Math.hypot(cile[m].x - s.x, cile[m].y - s.y) ? i : m, 0));
        pk = {};
        const [ix, iy] = toImg(s.x, s.y, gz(s.x, s.y));
        api.panTo(ix, iy, api.getView().zoom * ZOOM / view.sx, false);   // zblízka: ~2,2 px obrazovky na pixel mapy
      }
      // nový úkol: na molu zastávky a čeká hlouček (po délce mola, čelem k vodě)
      function ukol(a) {
        const u = s.u = novyUkol(s.cile, s.x, s.y, a, Math.random(), Math.random(), Date.now()), c = s.cile[a];
        const n = L().voda.near(c.mx, c.my), dx = n[0] - c.mx, dy = n[1] - c.my, d = Math.hypot(dx, dy) || 1;
        for (let k = 0; k < u.n; k++) {
          const f = (k >> 1) * 0.7, t = (k % 2 ? 0.45 : -0.45) + (rnd(k + u.do) - 0.5) * 0.3, x = c.mx + dx / d * f - dy / d * t, y = c.my + dy / d * f + dx / d * t;
          s.lide.push({ oi: Math.floor(Math.random() * 160), f: 'ceka', cesta: [[x, y]], t0: 0, dx: -dx, dy: -dy });
        }
      }
      const hlaska = (t, ms = 2500) => { s.msg = [t, Date.now() + ms]; };
      // všechny body a hlášky jdou tudy: skóre nejde pod nulu, hláška ukáže změnu
      const udalost = (b, t, ms) => { s.body = Math.max(0, s.body + b); hlaska(t + (b ? ` ${b > 0 ? '+' : '−'}${Math.abs(b)}` : ''), ms); };
      const bublina = (x, y, z, text, ms = 2500) => s.bub.push({ x, y, z, text, do: Date.now() + ms });
      const naPalube = () => s.u?.faze === 'veze';
      const nesMisto = (voda) => {                          // příšera bokem 6 m od lodi, na straně k volné vodě
        const nq = voda.near(s.x, s.y), a0 = Math.atan2(s.y - nq[1], s.x - nq[0]);
        for (const da of [0, 0.8, -0.8, 1.6, -1.6, Math.PI]) {
          const x = s.x + Math.cos(a0 + da) * (s.sir / 2 + 5), y = s.y + Math.sin(a0 + da) * (s.sir / 2 + 5);
          if (voda.inside(x, y) && voda.dist(x, y) > 4) return [x, y];
        }
        return null;
      };

      // nástup a výstup u mola (loď mezitím stojí): lidé jdou po jednom (po 0,5 s) po lávce z mola na palubu, nebo z paluby
      // na molo a odtud od vody pryč; lávka vede z mola k boku lodi
      const bok = (c) => { const d = Math.hypot(c.mx - s.x, c.my - s.y) || 1, f = Math.min(1, s.sir / 2 / d); return [s.x + (c.mx - s.x) * f, s.y + (c.my - s.y) * f]; };
      function prestup(now) {
        const u = s.u, c = s.cile[u.faze === 'nastup' ? u.a : u.b], palu = bok(c);
        if (u.faze === 'nastup') {
          let k = 0;
          for (const p of s.lide) if (p.f === 'ceka') { p.f = 'nastupuje'; p.t0 = now + 500 * k++; p.cesta = [p.cesta[0], palu]; }
          if (s.lide.some((p) => p.f === 'nastupuje' && chuze(p, now).hotovo)) s.lide = s.lide.filter((p) => !(p.f === 'nastupuje' && chuze(p, now).hotovo));
          if (!s.lide.some((p) => p.f === 'nastupuje')) { u.faze = 'veze'; s.kind += 'p'; udalost(0, `Nastoupili, dovez ${lidi(u.n)} do: ${s.cile[u.b].nazev}`, 4000); }
          return;
        }
        if (!s.lide.some((p) => p.f === 'vystupuje')) {     // začátek výstupu: z paluby na molo, odtud od vody pryč (z konce mola ke břehu)
          const voda = L().voda, n = voda.near(c.mx, c.my), na = voda.inside(c.mx, c.my), b0 = na ? n : [c.mx, c.my];
          const gx = na ? n[0] - c.mx : c.mx - n[0], gy = na ? n[1] - c.my : c.my - n[1], g = Math.hypot(gx, gy) || 1;
          for (let k = 0; k < u.n; k++) {
            const a = (rnd(k * 3 + u.do) - 0.5) * 1.6, r = 4 + rnd(k + 9 + u.do) * 4, ex = (gx * Math.cos(a) - gy * Math.sin(a)) / g, ey = (gy * Math.cos(a) + gx * Math.sin(a)) / g;
            s.lide.push({ oi: Math.floor(Math.random() * 160), f: 'vystupuje', t0: now + 500 * k, cesta: [palu, [c.mx, c.my], ...(na ? [b0] : []), [b0[0] + ex * r, b0[1] + ey * r]] });
          }
          s.kind = s.kind.replace('p', '');
        }
        if (s.lide.every((p) => p.f !== 'vystupuje' || chuze(p, now).i >= 2)) {   // všichni už jsou na molu
          const b = zaDojezd(u, now), vcas = now <= u.do;
          for (const p of s.lide) if (p.f === 'vystupuje') p.f = 'odchazi';
          udalost(b, `${c.nazev}: dovezl jsi ${lidi(u.n)} ${vcas ? 'včas' : 'pozdě'}`, 4000);
          bublina(c.mx, c.my, gz(c.mx, c.my) + 2, vcas ? 'Děkujeme!' : 'Konečně…');
          const bl = s.cile.map((q, i) => [Math.hypot(q.x - c.x, q.y - c.y), i]).filter(([, i]) => i !== u.b).sort((p, q) => p[0] - q[0]);
          ukol(bl[Math.floor(Math.random() * Math.min(3, bl.length))][1]);   // další hlouček čeká na některé z blízkých zastávek
        }
      }

      const hra = api.getLib('minihra').create(api, {
        id: ID, ikona: '🚢', nazev: 'Řídit parník', napoveda: 'Ilustrační hra: ▲▼ plyn, ◀▶ kormidlo, Esc konec. Vozíš cestující mezi zastávkami.',
        dostupna: () => { const e = api.getEnvironment(); return !!L()?.ships?.length && e.season !== 'winter' && e.night < 0.5; },
        onStart() { s = null; hudTxt = ''; }, onStop() { s = null; },
      });

      // krátký stisk klávesy (kratší než snímek) by páka ani mezerník v hra.keys nepoznaly: obslouží se hned při stisku
      const PAKA = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down' };
      window.addEventListener('keydown', (e) => {
        const k = PAKA[e.code];
        if (e.repeat || !hra.active || !s || e.target.closest?.('input, textarea')) return;
        if (s.konec && (e.code === 'Space' || e.code === 'Enter')) { s = null; pk.action = true; return; }   // nové kolo u mola
        if (!k || s.konec || s.nes || s.u?.faze === 'nastup' || s.u?.faze === 'vystup') return;
        paka(s, { [k]: true }, {}); pk[k] = true;
      }, true);
      // pixelová šipka dolů (žlutá s obrysem), k = velikost bodu v px
      const sipka = (ctx, X, Y, k) => {
        for (let i = 0; i < 6; i++) { ctx.fillStyle = '#1a1a1a'; ctx.fillRect(X - k * (6 - i), Y + k * i, k * (13 - 2 * i), k); ctx.fillStyle = '#ffd23c'; if (i < 5) ctx.fillRect(X - k * (5 - i), Y + k * i, k * (11 - 2 * i), k); }
      };
      api.onFrame((ctx, view) => {
        if (!hra.active) return;
        const lib = L(); if (!lib) return;
        if (!s) zacni(view);
        const now = Date.now(), dt = Math.min(0.1, view.dt || 0), k = hra.keys, voda = lib.voda, { sx, ox, oy } = view;
        const nt = s.nes ? (now - s.nes.t0) / 1000 : -1, snedena = nt >= GULP, u = s.u;
        if (s.konec) { if (k.action && !pk.action) { s = null; pk.action = true; return; } }
        else if (s.nes) { s.g = 1; plavba(s, {}, dt, voda); }                // příšera: loď dobrzdí a nejde řídit
        else {
          const drzi = u && (u.faze === 'nastup' || u.faze === 'vystup');   // u mola při nástupu a výstupu loď stojí
          if (drzi) { s.g = 1; pk.up = k.up; pk.down = k.down; } else paka(s, k, pk);
          if (plavba(s, drzi ? {} : k, dt, voda)) {
            s.otres = now + 700; udalost(-5, 'Bum! Náraz do břehu. Couvni (▼).');
            if (naPalube()) { udalost(-3, 'Cestující se lekli!'); bublina(s.x, s.y, gz(s.x, s.y) + 3, 'Áááá!'); }
          }
          for (const b of srazky(s, lib.lodicky, now)) {
            b.skryt_do = now + 20000; s.prevr.push({ ...b, t0: now }); s.v *= 0.6;
            udalost(-3, b.kind === 'sl' ? 'Převrhl jsi šlapadlo!' : 'Převrhl jsi plachetnici!');
          }
          if (u && (u.faze === 'k_molu' || u.faze === 'veze') && now - s.t0 > 4000 && uMola(s, s.cile[u.faze === 'k_molu' ? u.a : u.b], dt)) { u.faze = u.faze === 'k_molu' ? 'nastup' : 'vystup'; s.stoji = 0; }
          if (s.u && (s.u.faze === 'nastup' || s.u.faze === 'vystup')) prestup(now);
          if (now > s.nesT) { const m = nesMisto(voda); if (m) s.nes = { t0: now, mx: m[0], my: m[1] }; else s.nesT = now + 5000; }
        }
        pk.action = k.action;
        if (snedena && !s.konec) s.konec = `Spolkla tě Lochneska${naPalube() ? ' i s cestujícími' : ''}! Body ${s.body}, rekord ${hra.best(s.body)}. Mezerník = znovu u mola.`;
        hra.follow(s.x, s.y);
        const hpx = Math.abs(toImg(0, 0, 1)[1] - toImg(0, 0, 0)[1]), P = (x, y, z) => { const p = toImg(x, y, z); return [Math.round(ox + p[0] * sx), Math.round(oy + p[1] * sx), p]; };

        // převržené lodičky: dnem vzhůru, kolem kruhy na vodě; po 20 s je doplněk lode zase kreslí sám
        s.prevr = s.prevr.filter((b) => now - b.t0 < 20000);
        for (const b of s.prevr) {
          const z = gz(b.x, b.y), [X, Y, ip] = P(b.x, b.y, z), a = (now - b.t0) / 1000;
          if (!view.vis(ip[0], ip[1], 60) || api.occluded(b.x, b.y, z + 0.3)) continue;
          ctx.strokeStyle = 'rgba(236,246,255,0.8)'; ctx.lineWidth = Math.max(1, sx * 0.6);
          for (let r = 0; r < 3; r++) { const R = ((a * 1.5 + r * 1.3) % 4) * hpx * sx; ctx.globalAlpha = 0.7 * (1 - R / (4 * hpx * sx)); ctx.beginPath(); ctx.ellipse(X, Y, R + 1, R / 2 + 0.5, 0, 0, 6.2832); ctx.stroke(); }
          ctx.globalAlpha = Math.min(1, (20 - a) / 3);
          const fx = Math.cos(b.h), fy = Math.sin(b.h), hl = (b.len || 3) / 2, hw = b.kind === 'sl' ? 0.8 : 0.9;
          const Q = (uu, w) => P(b.x + fx * uu - fy * w, b.y + fy * uu + fx * w, z + 0.1);
          const poly = (pts, fill) => { ctx.beginPath(); pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py))); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = '#1b1c22'; ctx.lineWidth = 1; ctx.stroke(); };
          if (b.kind !== 'sl') poly([Q(0.5, 0.2), Q(0.5, 6), Q(-2, 5.5)], 'rgba(246,246,240,0.85)');   // plachta ležící na vodě
          poly([Q(-hl, -hw), Q(hl * 0.7, -hw), Q(hl, 0), Q(hl * 0.7, hw), Q(-hl, hw)], `rgb(${(b.c || [200, 200, 200]).map((q) => Math.round(q * 0.7)).join(',')})`);   // dno
          ctx.globalAlpha = 1;
        }

        // cestující: čekající hlouček na molu, nástup a výstup po lávce, rozchod; za stromem nebo domem se nekreslí
        const U = s.u, cil = U && s.cile[U.faze === 'k_molu' || U.faze === 'nastup' ? U.a : U.b];
        if (U && (U.faze === 'nastup' || U.faze === 'vystup')) {                    // lávka z mola na palubu
          const [X0, Y0] = P(cil.mx, cil.my, gz(cil.mx, cil.my) + 0.6), [X1, Y1] = P(...bok(cil), gz(s.x, s.y) + 0.9);
          ctx.strokeStyle = '#1b1c22'; ctx.lineWidth = Math.max(3, sx * 2.6); ctx.beginPath(); ctx.moveTo(X0, Y0); ctx.lineTo(X1, Y1); ctx.stroke();
          ctx.strokeStyle = '#a77a4a'; ctx.lineWidth = Math.max(1, sx * 1.6); ctx.stroke();
        }
        const kresli = [];
        s.lide = s.lide.filter((p) => {
          const c = chuze(p, now);
          if (p.f === 'odchazi' && c.hotovo) return (p.t1 ??= now) > now - 1500;   // došel kus od vody a zmizí
          if (now >= p.t0 || p.f === 'ceka') kresli.push([p, c, toImg(c.x, c.y, 0)[1]]);
          return true;
        });
        for (const [p, c] of kresli.sort((a, b) => a[2] - b[2])) {
          const z = gz(c.x, c.y) + (voda.inside(c.x, c.y) ? 0.6 : 0), ip = toImg(c.x, c.y, z);
          if (!view.vis(ip[0], ip[1], 30) || api.occluded(c.x, c.y, z + 1)) continue;
          api.drawPerson(c.x, c.y, z, p.oi, { season: view.season, dx: c.dx, dy: c.dy, frame: c.hotovo ? 0 : Math.floor(now / 250 + p.oi) % 4 }, view);
        }

        // parník hráče (s cestujícími na palubě): brázda za zádí podle rychlosti, při nárazu se otřese
        if (!snedena) {
          const tre = now < s.otres ? Math.sin(now / 25) * 0.4 : 0, b = { x: s.x + tre, y: s.y - tre, h: s.h + tre * 0.1, kind: s.kind, c: s.c, len: s.len, moving: true };
          const z = gz(b.x, b.y) + 0.5, n = Math.round(12 * Math.min(1, Math.abs(s.v) / 3)), q = Math.max(1, Math.round(sx));
          if (n && s.v > 0 && !api.occluded(b.x - Math.cos(b.h) * b.len / 2, b.y - Math.sin(b.h) * b.len / 2, z)) {
            const fx = Math.cos(b.h), fy = Math.sin(b.h);
            ctx.fillStyle = 'rgba(236,246,255,0.55)';
            for (let i = 1; i <= n; i++) for (const sd of [-1, 1]) {
              const uu = -b.len / 2 - i * b.len * 0.11, w = sd * (b.len * 0.08 + i * b.len * 0.03), x = b.x + fx * uu - fy * w, y = b.y + fy * uu + fx * w, p = toImg(x, y, gz(x, y));
              ctx.globalAlpha = 1 - i / 13; ctx.fillRect(Math.round(ox + p[0] * sx), Math.round(oy + p[1] * sx), q * 2, q);
            }
            ctx.globalAlpha = 1;
          }
          lib.drawShip(ctx, view, b);
          if (api.occluded(b.x, b.y, z + 2)) {                           // loď schovaná pod korunami u břehu: hráč ji najde podle blikající šipky
            const [X, Y] = P(b.x, b.y, z + 2), kk = Math.max(2, Math.round(sx * 1.5));
            sipka(ctx, X, Y - kk * (8 + (now % 600 < 300 ? 1 : 0)), kk);
          }
        }
        if (s.nes && nt < NEP) lib.drawNessie(ctx, view, { x: s.x, y: s.y, mx: s.nes.mx, my: s.nes.my }, nt);
        if (cil && (U.faze === 'k_molu' || U.faze === 'veze')) {             // cíl: houpající se šipka nad molem
          const [X, Y, ip] = P(cil.mx, cil.my, gz(cil.mx, cil.my) + 2.2), kk = Math.max(2, Math.round(sx * 1.2));
          if (view.vis(ip[0], ip[1], 40)) sipka(ctx, X, Y - kk * (8 + Math.round(Math.sin(now / 250) + 1)), kk);
        }

        // bubliny: bílé s obrysem a ocáskem nad místem
        s.bub = s.bub.filter((b) => now < b.do);
        ctx.font = 'bold 12px system-ui, sans-serif'; ctx.textBaseline = 'middle';
        for (const b of s.bub) {
          const [X, Y, ip] = P(b.x, b.y, b.z);
          if (!view.vis(ip[0], ip[1], 80)) continue;
          const w = Math.ceil(ctx.measureText(b.text).width) + 10, bx = X - (w >> 1), by = Y - 24;
          ctx.fillStyle = '#1b1c22'; ctx.fillRect(bx - 1, by - 1, w + 2, 20); ctx.fillRect(X - 3, by + 18, 7, 3); ctx.fillRect(X - 2, by + 21, 4, 2);
          ctx.fillStyle = '#fbfaf4'; ctx.fillRect(bx, by, w, 18); ctx.fillRect(X - 2, by + 18, 5, 2); ctx.fillRect(X - 1, by + 20, 2, 1);
          ctx.fillStyle = '#1b1c22'; ctx.fillText(b.text, bx + 5, by + 9.5);
        }
        ctx.textBaseline = 'alphabetic';

        // panel: hláška nebo nápověda, body, páka a úkol se šipkou směru na obrazovce a zbývajícím časem
        let t;
        if (s.konec) t = s.konec;
        else {
          const msg = s.msg && now < s.msg[1] ? s.msg[0] : now - s.t0 < 6000 ? 'Ilustrační hra: ▲▼ plyn, ◀▶ kormidlo, Esc konec.' : '';
          let ut = '';
          if (U) {
            const a = toImg(s.x, s.y, 0), p = toImg(cil.x, cil.y, 0), d = Math.round(Math.hypot(cil.x - s.x, cil.y - s.y)), zb = Math.round((U.do - now) / 1000);
            const sm = ARR[((Math.round(Math.atan2(p[1] - a[1], p[0] - a[0]) / (Math.PI / 4)) % 8) + 8) % 8], cas = zb >= 0 ? `${Math.floor(zb / 60)}:${String(zb % 60).padStart(2, '0')}` : 'pozdě';
            ut = U.faze === 'k_molu' ? ` · Vyzvedni ${lidi(U.n)}: ${cil.nazev} ${d} m ${sm} · ${cas}`
              : U.faze === 'veze' ? ` · Dovez ${lidi(U.n)}: ${cil.nazev} ${d} m ${sm} · ${cas}`
                : U.faze === 'nastup' ? ' · Nastupují…' : ' · Vystupují…';
          }
          t = `${msg ? msg + ' · ' : ''}Body ${s.body} · Plyn: ${PLYN_TXT[s.g]} · ${(Math.abs(s.v) * 3.6).toFixed(0)} km/h${ut}`;
        }
        if (t !== hudTxt) hra.hud(hudTxt = t);
      }, { layer: 'world' });
    },
  });
})();
