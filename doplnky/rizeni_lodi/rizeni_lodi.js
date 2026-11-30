// Doplněk „Řídit parník“ (minihra, ilustrační): hráč řídí první parník z doplňku lode (assets/doplnky/lode.json) od zastávky
// k zastávce jeho linky. Páka plynu (zpět, stop, pomalu, půl, plno) a kormidlo, loď má setrvačnost a zatáčí jen za jízdy.
// Za zastavení u další zastávky body, náraz do břehu a převržené šlapadlo nebo plachetnice body ubírají; občas se po minutě
// či dvou vynoří Lochneska a loď spolkne (?lochneska=1 jistě, po 30 s). Voda, parníky, lodičky a kreslení lodi a příšery
// bere z Izomapa.getLib('lode'); hraje se jen ve dne a mimo zimu (jezero zamrzlé).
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
    const [a, , b] = trup(s), dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1;
    return list.filter((o) => {
      if (o.skryt_do > now) return false;
      const t = Math.max(0, Math.min(1, ((o.x - a[0]) * dx + (o.y - a[1]) * dy) / L2));
      return Math.hypot(o.x - a[0] - t * dx, o.y - a[1] - t * dy) < (o.len || 3) / 2 + s.sir / 2;
    });
  }

  // ---- hra
  Izomapa.registerPlugin(ID, {
    onInit(api) {
      const D = api.getPluginData('lode');
      if (!D?.parniky?.length || !api.getLib('minihra')) return;       // bez doplňku lode se tlačítko neukáže
      const L = () => api.getLib('lode'), W = (q) => api.latLonToWorld(q[0], q[1]), toImg = api.toImg, gz = api.gz;
      const NTEST = new URLSearchParams(location.search).get('lochneska') === '1', ZOOM = 2.2, GULP = 8, NEP = 26;
      const ARR = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'];
      let s = null, pk = {}, hudTxt = '';

      // start u mola: kotviště prvního parníku, jinak první zastávka jeho trasy, jinak voda u středu jezera; posunutý bokem,
      // aby nestál v lodi, která tam kotví (doplněk lode ji kreslí dál)
      function zacni(view) {
        const lib = L(), S = lib.ships[0], P = D.parniky[S.i], voda = lib.voda, tr = (P.trasa || []).map(W);
        const blizko = (w) => tr.reduce((m, p, k) => Math.hypot(p[0] - w[0], p[1] - w[1]) < Math.hypot(tr[m][0] - w[0], tr[m][1] - w[1]) ? k : m, 0);
        const cile = tr.length ? (P.zastavky || []).map((q, k) => { const p = tr[blizko(W(q))]; return { nazev: P.nazvy_zastavek?.[k] || `zastávka ${k + 1}`, x: p[0], y: p[1] }; }) : [];
        let x, y, h;
        if (S.kot) { const [a, b] = S.kot; x = (a[0] + b[0]) / 2; y = (a[1] + b[1]) / 2; h = Math.atan2(b[1] - a[1], b[0] - a[0]); }
        else if (cile.length) { const k = blizko([cile[0].x, cile[0].y]), [p, q] = tr[k + 1] ? [tr[k], tr[k + 1]] : [tr[k - 1], tr[k]]; x = cile[0].x; y = cile[0].y; h = Math.atan2(q[1] - p[1], q[0] - p[0]); }
        else {
          const [x0, y0, x1, y1] = voda.box; [x, y] = [(x0 + x1) / 2, (y0 + y1) / 2]; h = 0;
          for (let r = 0, a = 0; r < 2000 && !(voda.inside(x, y) && voda.dist(x, y) > 30); r += 5, a += 0.7) { x = (x0 + x1) / 2 + Math.cos(a) * r; y = (y0 + y1) / 2 + Math.sin(a) * r; }
        }
        s = { x, y, h, v: 0, kor: 0, g: 1, len: S.len, sir: S.spec.sirka ?? S.len * 0.2, kind: 'P' + S.i + 'p', c: S.spec, cile, ci: 0,
          body: 0, t0: Date.now(), msg: null, otres: 0, prevr: [], konec: null, nes: null, nesT: NTEST || Math.random() < 0.25 ? Date.now() + (NTEST ? 30 : 60 + Math.random() * 60) * 1000 : Infinity };
        const w = s.sir + 3;
        for (const d of [w, -w, 2 * w, -2 * w, 0]) {
          const q = { ...s, x: x - Math.sin(h) * d, y: y + Math.cos(h) * d };
          if (!naBrehu(q, voda)) { s.x = q.x; s.y = q.y; break; }
        }
        if (cile.length) s.ci = (cile.reduce((m, c, i) => Math.hypot(c.x - x, c.y - y) < Math.hypot(cile[m].x - x, cile[m].y - y) ? i : m, 0) + 1) % cile.length;   // další po té, u které začíná
        pk = {};
        const [ix, iy] = toImg(s.x, s.y, gz(s.x, s.y));

        api.panTo(ix, iy, api.getView().zoom * ZOOM / view.sx, false);   // zblízka: ~2,2 px obrazovky na pixel mapy
      }
      const hlaska = (t, ms = 2500) => { s.msg = [t, Date.now() + ms]; };
      const nesMisto = (voda) => {                          // příšera bokem 6 m od lodi, na straně k volné vodě
        const nq = voda.near(s.x, s.y), a0 = Math.atan2(s.y - nq[1], s.x - nq[0]);
        for (const da of [0, 0.8, -0.8, 1.6, -1.6, Math.PI]) {
          const x = s.x + Math.cos(a0 + da) * (s.sir / 2 + 5), y = s.y + Math.sin(a0 + da) * (s.sir / 2 + 5);
          if (voda.inside(x, y) && voda.dist(x, y) > 4) return [x, y];
        }
        return null;
      };

      const hra = api.getLib('minihra').create(api, {
        id: ID, ikona: '🚢', nazev: 'Řídit parník', napoveda: 'Ilustrační hra: ▲▼ plyn, ◀▶ kormidlo, Esc konec. Dojeď k zastávce a zastav.',
        dostupna: () => { const e = api.getEnvironment(); return !!L()?.ships?.length && e.season !== 'winter' && e.night < 0.5; },
        onStart() { s = null; hudTxt = ''; }, onStop() { s = null; },
      });

      // krátký stisk klávesy (kratší než snímek) by páka ani mezerník v hra.keys nepoznaly: obslouží se hned při stisku
      const PAKA = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down' };
      window.addEventListener('keydown', (e) => {
        const k = PAKA[e.code];
        if (e.repeat || !hra.active || !s || e.target.closest?.('input, textarea')) return;
        if (s.konec && (e.code === 'Space' || e.code === 'Enter')) { s = null; pk.action = true; return; }   // nové kolo u mola
        if (!k || s.konec || s.nes) return;
        paka(s, { [k]: true }, {}); pk[k] = true;
      }, true);
      api.onFrame((ctx, view) => {
        if (!hra.active) return;
        const lib = L(); if (!lib) return;
        if (!s) zacni(view);
        const now = Date.now(), dt = Math.min(0.1, view.dt || 0), k = hra.keys, voda = lib.voda, { sx, ox, oy } = view;
        const nt = s.nes ? (now - s.nes.t0) / 1000 : -1, snedena = nt >= GULP;
        if (s.konec) { if (k.action && !pk.action) { s = null; pk.action = true; return; } }
        else if (s.nes) { s.g = 1; plavba(s, {}, dt, voda); }                // příšera: loď dobrzdí a nejde řídit
        else {
          paka(s, k, pk);
          if (plavba(s, k, dt, voda)) { s.body = Math.max(0, s.body - 5); s.otres = now + 700; hlaska('Bum! Náraz do břehu, −5 bodů. Couvni (▼).'); }
          for (const b of srazky(s, lib.lodicky, now)) {
            b.skryt_do = now + 20000; s.prevr.push({ ...b, t0: now }); s.v *= 0.6; s.body = Math.max(0, s.body - 3);
            hlaska(b.kind === 'sl' ? 'Převrhl jsi šlapadlo! −3 body' : 'Převrhl jsi plachetnici! −3 body');
          }
          const c = s.cile[s.ci];
          if (c && s.cile.length > 1 && Math.hypot(c.x - s.x, c.y - s.y) < 15 && Math.abs(s.v) < 0.3) {
            s.body += 10; hlaska(`Zastávka ${c.nazev}: +10 bodů`); s.ci = (s.ci + 1) % s.cile.length;
          }
          if (now > s.nesT) { const m = nesMisto(voda); if (m) s.nes = { t0: now, mx: m[0], my: m[1] }; else s.nesT = now + 5000; }
        }
        pk.action = k.action;
        if (snedena && !s.konec) s.konec = `Spolkla tě Lochneska! Body ${s.body}, rekord ${hra.best(s.body)}. Mezerník = znovu u mola.`;
        hra.follow(s.x, s.y);

        // převržené lodičky: dnem vzhůru, kolem kruhy na vodě; po 20 s je doplněk lode zase kreslí sám
        const hpx = Math.abs(toImg(0, 0, 1)[1] - toImg(0, 0, 0)[1]);
        s.prevr = s.prevr.filter((b) => now - b.t0 < 20000);
        for (const b of s.prevr) {
          const z = gz(b.x, b.y), [ix, iy] = toImg(b.x, b.y, z), X = ox + ix * sx, Y = oy + iy * sx, a = (now - b.t0) / 1000;
          if (!view.vis(ix, iy, 60) || api.occluded(b.x, b.y, z + 0.3)) continue;
          ctx.strokeStyle = 'rgba(236,246,255,0.8)'; ctx.lineWidth = Math.max(1, sx * 0.6);
          for (let r = 0; r < 3; r++) { const R = ((a * 1.5 + r * 1.3) % 4) * hpx * sx; ctx.globalAlpha = 0.7 * (1 - R / (4 * hpx * sx)); ctx.beginPath(); ctx.ellipse(X, Y, R + 1, R / 2 + 0.5, 0, 0, 6.2832); ctx.stroke(); }
          ctx.globalAlpha = Math.min(1, (20 - a) / 3);
          const fx = Math.cos(b.h), fy = Math.sin(b.h), hl = (b.len || 3) / 2, hw = b.kind === 'sl' ? 0.8 : 0.9;
          const P = (u, w) => { const p = toImg(b.x + fx * u - fy * w, b.y + fy * u + fx * w, z + 0.1); return [Math.round(ox + p[0] * sx), Math.round(oy + p[1] * sx)]; };
          const poly = (pts, fill) => { ctx.beginPath(); pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py))); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = '#1b1c22'; ctx.lineWidth = 1; ctx.stroke(); };
          if (b.kind !== 'sl') poly([P(0.5, 0.2), P(0.5, 6), P(-2, 5.5)], 'rgba(246,246,240,0.85)');   // plachta ležící na vodě
          poly([P(-hl, -hw), P(hl * 0.7, -hw), P(hl, 0), P(hl * 0.7, hw), P(-hl, hw)], `rgb(${(b.c || [200, 200, 200]).map((q) => Math.round(q * 0.7)).join(',')})`);   // dno
          ctx.globalAlpha = 1;
        }

        // parník hráče: brázda za zádí podle rychlosti, při nárazu se otřese
        if (!snedena) {
          const tre = now < s.otres ? Math.sin(now / 25) * 0.4 : 0, b = { x: s.x + tre, y: s.y - tre, h: s.h + tre * 0.1, kind: s.kind, c: s.c, len: s.len, moving: true };
          const z = gz(b.x, b.y) + 0.5, n = Math.round(12 * Math.min(1, Math.abs(s.v) / 3)), q = Math.max(1, Math.round(sx));
          if (n && s.v > 0 && !api.occluded(b.x - Math.cos(b.h) * b.len / 2, b.y - Math.sin(b.h) * b.len / 2, z)) {
            const fx = Math.cos(b.h), fy = Math.sin(b.h);
            ctx.fillStyle = 'rgba(236,246,255,0.55)';
            for (let i = 1; i <= n; i++) for (const sd of [-1, 1]) {
              const u = -b.len / 2 - i * b.len * 0.11, w = sd * (b.len * 0.08 + i * b.len * 0.03), x = b.x + fx * u - fy * w, y = b.y + fy * u + fx * w, p = toImg(x, y, gz(x, y));
              ctx.globalAlpha = 1 - i / 13; ctx.fillRect(Math.round(ox + p[0] * sx), Math.round(oy + p[1] * sx), q * 2, q);
            }
            ctx.globalAlpha = 1;
          }
          lib.drawShip(ctx, view, b);
          if (api.occluded(b.x, b.y, z + 2)) {                           // loď schovaná pod korunami u břehu: hráč ji najde podle blikající šipky
            const p = toImg(b.x, b.y, z + 2), k = Math.max(2, Math.round(sx * 1.5)), X = Math.round(ox + p[0] * sx), Y = Math.round(oy + p[1] * sx) - k * (8 + (now % 600 < 300 ? 1 : 0));
            for (let i = 0; i < 6; i++) { ctx.fillStyle = '#1a1a1a'; ctx.fillRect(X - k * (6 - i), Y + k * i, k * (13 - 2 * i), k); ctx.fillStyle = '#ffd23c'; if (i < 5) ctx.fillRect(X - k * (5 - i), Y + k * i, k * (11 - 2 * i), k); }
          }
        }
        if (s.nes && nt < NEP) lib.drawNessie(ctx, view, { x: s.x, y: s.y, mx: s.nes.mx, my: s.nes.my }, nt);

        // panel: hláška nebo nápověda, body, páka a cíl se šipkou směru na obrazovce
        let t;
        if (s.konec) t = s.konec;
        else {
          const c = s.cile[s.ci], msg = s.msg && now < s.msg[1] ? s.msg[0] : now - s.t0 < 6000 ? 'Ilustrační hra: ▲▼ plyn, ◀▶ kormidlo, Esc konec.' : '';
          let cil = '';
          if (c && s.cile.length > 1) {
            const a = toImg(s.x, s.y, 0), p = toImg(c.x, c.y, 0), d = Math.round(Math.hypot(c.x - s.x, c.y - s.y));
            cil = ` · Cíl: ${c.nazev} ${d} m ${ARR[((Math.round(Math.atan2(p[1] - a[1], p[0] - a[0]) / (Math.PI / 4)) % 8) + 8) % 8]}`;
          }
          t = `${msg ? msg + ' · ' : ''}Body ${s.body} · Plyn: ${PLYN_TXT[s.g]} · ${(Math.abs(s.v) * 3.6).toFixed(0)} km/h${cil}`;
        }
        if (t !== hudTxt) hra.hud(hudTxt = t);
      }, { layer: 'world' });
    },
  });
})();
