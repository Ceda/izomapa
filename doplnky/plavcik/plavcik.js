// Minihra „Plavčík“ (ilustrační): hráč hlídá pláž z doplňku lode nejblíž středu obrazovky. Ve vodě u pláže plave pár
// plavců (kreslí je hra), řada bójek HRANICE m od pláže vyznačuje koupaliště. Občas (z čísla kola, ne náhodně za běhu)
// někdo odplave za bójky nebo se začne topit (mává rukama, bliká „!“). Klik nebo ťuk na plavce: topícímu hodí kruh (do KRUH m
// od plavčíka) nebo pošle člun, plavce za bójkami vrátí píšťalkou. Nikdo-li topícího nezachrání do ~8 s, kolo končí
// (vtipně, nikdo se neutopí). S časem je to těžší, za tmy, v dešti, v bouřce a v mlze je míň času a hůř vidět.
// Voda a pláže jsou z doplňku lode. Jen v létě, ve dne nebo za soumraku.
(() => {
  const ID = 'plavcik';
  const Izomapa = window.Izomapa;
  if (!Izomapa) return;

  // ---- logika (tests/test-plavcik.mjs)
  const rng = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const HRANICE = 40, PRUH = 50, KRUH = 25, LIMIT = 8, VEN_MAX = 12;   // bójky m od pláže, hlídaný pruh m od plavčíka, dohoz kruhu m, s na záchranu, s za bójkami, než ho přejdou síly
  // A = pláž, V = voda: { inside(x, y), dist(x, y), near(x, y) → [x, y] } ve světě (m), jako area v doplňku lode
  // stanoviště plavčíka: místo pláže nejblíž bodu vody 5–20 m od pláže, který je nejblíž (cx, cy); null = u pláže není voda
  const stanoviste = (A, V, cx, cy) => {
    const [ax, ay] = A.near(cx, cy); let z = null, zd = 1e9;
    for (let x = -60; x <= 60; x += 4) for (let y = -60; y <= 60; y += 4) {
      const X = ax + x, Y = ay + y, d = Math.hypot(X - cx, Y - cy), a = A.dist(X, Y);
      if (d < zd && a >= 5 && a <= 20 && !A.inside(X, Y) && V.inside(X, Y)) { z = [X, Y]; zd = d; }
    }
    return z && A.near(z[0], z[1]);
  };
  // bójky: body na vodě HRANICE m od pláže do PRUH + 20 m od plavčíka, po ~8 m
  const bojky = (A, V, px, py) => {
    const B = [], R = PRUH + 20;
    for (let x = px - R; x <= px + R; x += 1) for (let y = py - R; y <= py + R; y += 1) {
      if (Math.hypot(x - px, y - py) > R || Math.abs(A.dist(x, y) - HRANICE) > 0.5 || A.inside(x, y)) continue;
      if (V.inside(x, y) && V.dist(x, y) >= 2 && !B.some((b) => Math.hypot(b[0] - x, b[1] - y) < 8)) B.push([x, y]);
    }
    return B;
  };
  // místo plavce: na vodě do PRUH m od plavčíka, 4 m od pláže až 8 m před bójkami
  const misto = (A, V, px, py, r) => {
    for (let k = 0; k < 300; k++) {
      const a = r() * 6.2832, d = PRUH * Math.sqrt(r()), x = px + Math.cos(a) * d, y = py + Math.sin(a) * d, b = A.dist(x, y);
      if (b >= 4 && b <= HRANICE - 8 && !A.inside(x, y) && V.inside(x, y) && V.dist(x, y) >= 2) return [x, y];
    }
    return null;
  };
  // stav kola; plavec st: plave | ven (plave za bójky, za = už je za nimi) | topi | zachrana (kruh nebo člun na cestě) | zpet
  const novaHra = (seed, A, V, px, py, n = 6) => {
    const r = rng(seed), plavci = [];
    for (let k = 0; k < n; k++) { const p = misto(A, V, px, py, r); if (p) plavci.push({ k, x: p[0], y: p[1], hx: p[0], hy: p[1], st: 'plave', t: 0, lim: 0, eta: 0, za: false }); }
    return { r, t: 0, body: 0, zachr: 0, vrac: 0, dalsi: 4, konec: null, plavci };
  };
  const interval = (t, r) => Math.max(2.5, 9 - t / 20) * (0.75 + 0.5 * r);   // s do další příhody, s časem kratší
  // čas na záchranu podle počasí: env = { night 0–1, weather, vitr (síla větru, 1 ≈ 3 m/s) }; bouřka = déšť a silný vítr
  const pocasi = (env) => (env.night > 0.3 ? 0.8 : 1) * (env.weather === 'rain' ? (env.vitr >= 2.5 ? 0.65 : 0.8) : env.weather === 'fog' ? 0.85 : 1);
  const limit = (t, env) => Math.max(5, LIMIT - t / 60) * pocasi(env);
  const KONCE = ['Plavce vylovil rybář. Plavčík dostal vytýkací dopis.', 'Plavce dotáhla na břeh paní na šlapadle. Plavčík jde na přeškolení.',
    'Plavec se vyškrábal na bójku a mává z ní. Plavčíkovi strhli prémie.', 'Plavce vytáhl pes z vedlejší pláže. Dostal buřta, plavčík vytýkací dopis.'];
  const krok = (G, dt, env, A, V) => {
    if (G.konec) return;
    G.t += dt; G.dalsi -= dt;
    if (G.dalsi <= 0) {                                    // příhoda: někdo z plavajících se začne topit, nebo plave za bójky
      const volni = G.plavci.filter((s) => s.st === 'plave');
      if (volni.length) {
        const s = volni[Math.floor(G.r() * volni.length)];
        if (G.r() < Math.min(0.7, 0.4 + G.t / 300)) { s.st = 'topi'; s.lim = limit(G.t, env); } else s.st = 'ven';
        s.t = 0;
      }
      G.dalsi = interval(G.t, G.r());
    }
    for (const s of G.plavci) {
      s.t += dt;
      if (s.st === 'ven') {                                // plave od pláže 0,7 m/s až kus za bójky
        const [qx, qy] = A.near(s.x, s.y), l = Math.hypot(s.x - qx, s.y - qy) || 1, nx = s.x + (s.x - qx) / l * 0.7 * dt, ny = s.y + (s.y - qy) / l * 0.7 * dt;
        if (A.dist(s.x, s.y) < HRANICE + 12 && V.inside(nx, ny) && V.dist(nx, ny) >= 2) { s.x = nx; s.y = ny; }
        if (!s.za && A.dist(s.x, s.y) > HRANICE) { s.za = true; s.t = 0; }
        if (s.za && s.t > VEN_MAX) { s.st = 'topi'; s.t = 0; s.lim = limit(G.t, env); }   // za bójkami ho přejdou síly
      } else if (s.st === 'topi' && s.t >= s.lim) G.konec = KONCE[Math.floor(G.r() * KONCE.length)];
      else if (s.st === 'zachrana' && s.t >= s.eta) { s.st = 'zpet'; s.t = 0; }
      else if (s.st === 'zpet') {                          // zachráněný nebo vrácený plave zpátky na své místo 1,2 m/s
        const d = Math.hypot(s.hx - s.x, s.hy - s.y);
        if (d < 0.5) { s.st = 'plave'; s.t = 0; s.za = false; s.lim = 0; } else { const k = Math.min(1, 1.2 * dt / d); s.x += (s.hx - s.x) * k; s.y += (s.hy - s.y) * k; }
      }
    }
  };
  // klik na plavce i: topícímu kruh (do KRUH m od plavčíka) nebo člun, za rychlou záchranu víc bodů; plavce za bójkami
  // vrátí píšťalka (méně bodů, kdo ještě nedoplaval k bójkám, ještě méně). null = nic se neděje
  const zachran = (G, i, px, py) => {
    const s = G.plavci[i];
    if (!s || G.konec) return null;
    if (s.st === 'topi') {
      const d = Math.hypot(s.x - px, s.y - py), typ = d > KRUH ? 'clun' : 'kruh', body = 100 + Math.round(50 * Math.max(0, 1 - s.t / s.lim));
      s.st = 'zachrana'; s.t = 0; s.eta = typ === 'clun' ? 1 + d / 6 : 0.9; G.body += body; G.zachr++;
      return { typ, body, d };
    }
    if (s.st === 'ven') { const body = s.za ? 30 : 10; s.st = 'zpet'; s.t = 0; G.body += body; G.vrac++; return { typ: 'pistalka', body }; }
    return null;
  };
  // ---- hra

  const OUT = 'rgba(24,26,32,0.85)', SKIN = ['#f0c8a0', '#d8a878', '#b07a50', '#e8b890'], CAP = ['#e8402a', '#2a62c8', '#f2c230', '#3a3a3a', '#7a4a2a', '#e8e4da'];
  const NAP = 'Hlídej koupaliště: klikni na topícího se plavce (kruh, dál člun) nebo na plavce za bójkami (píšťalka). Esc konec.';
  const cas = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  Izomapa.registerPlugin(ID, {
    onInit(api) {
      const lode = () => api.getLib('lode'), lib = api.getLib('minihra');
      const plaze = () => api.getPluginData('lode')?.plaze?.filter((P) => P.q?.length >= 3) || [];
      if (!lib) return;
      const { toImg, gz } = api;
      const zivi = api.getLib('zivi_hraci');               // živí hráči (doplněk zivi_hraci), bez něj sólo
      let G = null, P = null, unsubClick = null;          // stav kola, pláž a místo hry (jednou za start)
      const hra = lib.create(api, {
        id: ID, ikona: '🛟', nazev: 'Plavčík', napoveda: NAP,
        klavesy: { action: 'nové kolo' },   // zachraňuje se jen klikem nebo ťuknutím na plavce
        zebricek: { fmt: (v) => `${v} b.` },
        popis: () => { const b = hra.best(); return `Hlídej pláž, zachraňuj topící se a vracej plavce zpoza bójek. Ilustrační hra.${b ? ` Rekord ${b} b.` : ''}`; },
        kdy: 'Jen v létě ve dne nebo za soumraku, na jezeře s plážemi z doplňku lode.',
        dostupna: () => { const e = api.getEnvironment(); return e.season === 'summer' && e.night < 0.75 && !!lode()?.voda && plaze().length > 0; },
        souhrn: () => (G ? `Body ${G.body}, zachráněno ${G.zachr}, vráceno ${G.vrac}. Rekord ${hra.best(G.body)} b.` : ''),
        onStart() {
          zivi?.konec();                                   // jiná pláž: ostatním zmizí ze staré
          const L = lode(), v = api.getView(), [cx, cy] = api.imgToWorld(v.x, v.y);
          const A = plaze().map((Q) => L.area([Q.q])).reduce((a, b) => (b.dist(cx, cy) < a.dist(cx, cy) ? b : a));
          const st = stanoviste(A, L.voda, cx, cy);
          if (!st) { G = null; hra.hud('U pláže není voda.'); return; }
          P = { A, V: L.voda, x: st[0], y: st[1], B: bojky(A, L.voda, st[0], st[1]) };
          P.lana = [];                                     // lano mezi sousedními bójkami
          P.B.forEach((a, i) => P.B.forEach((b, j) => { if (j > i && Math.hypot(a[0] - b[0], a[1] - b[1]) < 11) P.lana.push([a, b]); }));
          kolo(); P.start = true;
          P.dx = G.plavci.reduce((a, s) => a + s.x - P.x, 0) || 1; P.dy = G.plavci.reduce((a, s) => a + s.y - P.y, 0);
          unsubClick = api.onMapClick(klik, { priority: 50 });
        },
        onStop() { if (G && !G.konec && G.body) hra.vysledek(G.body); G = null; unsubClick?.(); unsubClick = null; zivi?.konec(); },
      });
      // pult: místo mřížky šipek jen pokyn (hraje se klikem do mapy) a po konci kola tlačítko Nové kolo
      const css = document.createElement('style');
      css.textContent = `.plv-pult{display:flex;justify-content:center;align-items:center;min-height:56px}.plv-pult .px-btn{min-width:140px;height:52px;font-size:1rem}
.plv-pult .minihra-kl{display:none}.plv-tip{font:500 .95rem var(--display)}
@media (max-width:640px){.plv-pult{min-height:0}.plv-pult .px-btn{width:100%;height:56px}}`;
      document.head.append(css);
      const pult = document.createElement('div'), tip = document.createElement('span'), znovu = document.createElement('button');
      pult.className = 'plv-pult'; tip.className = 'plv-tip'; tip.textContent = '👆 Klikni v mapě na plavce';
      znovu.type = 'button'; znovu.className = 'px-btn'; znovu.textContent = 'Nové kolo'; znovu.hidden = true;
      znovu.addEventListener('click', () => { if (G?.konec && G.t - G.konecT > 1) kolo(); });
      pult.append(tip, znovu); hra.ovladani(pult);
      const ukazPult = (konec) => { if (znovu.hidden === konec) { znovu.hidden = !konec; tip.hidden = konec; } };
      let hint = '';
      const napis = (t) => { if (t !== hint) hra.hint(hint = t); };   // nápověda je aria-live: měnit jen při změně, ne každý snímek
      const kolo = () => { G = novaHra(Date.now() % 2147483647, P.A, P.V, P.x, P.y); G.fx = []; G.drawn = []; napis(NAP); };
      const akce = (i) => {
        const r = zachran(G, i, P.x, P.y); if (!r) return;
        const s = G.plavci[i];
        G.fx.push({ typ: r.typ, x: s.x, y: s.y, t0: G.t, dur: r.typ === 'pistalka' ? 1.2 : s.eta + (r.typ === 'clun' ? 1.5 : 0.6), body: r.body });
      };
      // klik během hry patří hře (jinak by otevřel kartu místa); po konci kola klik začne nové
      function klik(e) {
        if (!hra.active || !G) return false;
        if (G.konec) { if (G.t - G.konecT > 1) kolo(); return true; }
        let hit = -1, hd = 26;
        for (const [X, Y, i] of G.drawn) { const s = G.plavci[i], d = Math.hypot(X - e.screenX, Y - e.screenY) - (s.st === 'topi' ? 8 : 0); if (d < hd) { hd = d; hit = i; } }
        if (hit >= 0) akce(hit);
        return true;
      }

      api.onFrame((ctx, view) => {
        if (!hra.active || !G) return;
        const S = (x, y, z) => { const p = toImg(x, y, z); return [view.ox + p[0] * view.sx, view.oy + p[1] * view.sx]; };
        const mpx = Math.hypot(S(1, 0, 0)[0] - S(0, 0, 0)[0], S(1, 0, 0)[1] - S(0, 0, 0)[1]);
        const pz = gz(P.x, P.y);
        if (P.start) {                                     // pohled na koupaliště: asi 130 m přes kratší stranu obrazovky
          P.start = false; const ip = toImg(P.x, P.y, pz);
          api.panTo(ip[0], ip[1], api.getView().zoom * Math.min(view.cw, view.ch) / 130 / mpx, false);
        }
        const env = { night: view.night, weather: view.weather, vitr: view.wind?.strength || 0 };
        if (hra.pressed('action') && G.konec && G.t - G.konecT > 1) kolo();
        const byl = G.konec;
        if (!G.konec) krok(G, Math.min(view.dt, 0.1), env, P.A, P.V); else G.t += view.dt;
        if (G.konec && !byl) {
          G.konecT = G.t; hra.best(G.body); if (G.body) hra.vysledek(G.body); zivi?.konec();
          napis(`${G.konec} Body ${G.body}.${matchMedia('(max-width:640px)').matches ? '' : ' Klikni nebo mezerník = nové kolo, Esc konec.'}`);   // telefon: kolo začne tlačítko, hint má jen 2 řádky
        } else if (!G.konec) napis(G.plavci.some((s) => s.st === 'topi') ? 'Někdo se topí! Klikni na něj.' : NAP);
        ukazPult(!!G.konec);
        if (!G.konec) zivi?.posli({ hra: ID, x: P.x, y: P.y, smer: Math.atan2(P.dy, P.dx), v: 0 });   // ostatním: plavčík na stanovišti
        hra.hud(`Body ${G.body} · zachráněno ${G.zachr} · ${cas(G.konec ? G.konecT : G.t)}`);

        // ---- kreslení (body po 10 cm jako plavci v doplňku lode, zvětšené, ať jsou na kliknutí)
        const u = Math.max(mpx * 0.1, 2), tt = view.now / 1000;
        const R = (X, Y, x0, y0, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round(X + x0 * u), Math.round(Y + y0 * u), Math.max(1, Math.round(w * u)), Math.max(1, Math.round(h * u))); };
        const vz = (x, y) => gz(x, y);
        ctx.strokeStyle = 'rgba(240,240,232,0.7)'; ctx.lineWidth = 1; ctx.beginPath();
        for (const [a, b] of P.lana) { const A = S(a[0], a[1], vz(...a)), B = S(b[0], b[1], vz(...b)); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); }
        ctx.stroke();
        for (const [x, y] of P.B) { const [X, Y] = S(x, y, vz(x, y)), b = Math.sin(tt * 2 + x) > 0.5 ? 1 : 0; R(X, Y + b * u, -2.5, -3.5, 5, 5, OUT); R(X, Y + b * u, -2, -3, 4, 4, '#e8402a'); R(X, Y + b * u, -2, -1.5, 4, 1, '#f2f0ea'); }
        G.drawn.length = 0;
        const list = G.plavci.map((s, i) => [s, i, S(s.x, s.y, vz(s.x, s.y))]).sort((a, b) => a[2][1] - b[2][1]);
        for (const [s, i, [X, Y0]] of list) {
          const Y = Y0 + (Math.sin(tt * 2 + s.k * 5) > 0.6 ? u : 0), skin = SKIN[s.k % SKIN.length], cap = CAP[s.k % CAP.length];
          G.drawn.push([X, Y0 - 3 * u, i]);
          if (s.st === 'topi') {                           // mává nad hlavou, cáká, bliká „!“
            const m = Math.floor(tt * 6 + s.k) % 2;
            R(X, Y, -6, -1, 12, 2, 'rgba(236,246,255,0.8)');
            R(X, Y, -2, -4, 4, 4, OUT); R(X, Y, -1.5, -3.5, 3, 3, skin); R(X, Y, -1.5, -3.5, 3, 1.2, cap);
            R(X, Y, -4 - m, -9, 1.5, 6, skin); R(X, Y, 2.5 + m, -9, 1.5, 6, skin);
            if (Math.floor(tt * 4) % 2 === 0) { R(X, Y, -1.5, -18, 3, 6, OUT); R(X, Y, -1, -17.5, 2, 4, '#f2c230'); R(X, Y, -1, -13, 2, 1.5, '#f2c230'); }
            continue;
          }
          R(X, Y, -4, 0, 2, 1, 'rgba(236,246,255,0.7)'); R(X, Y, 2, 0, 2, 1, 'rgba(236,246,255,0.7)');
          if (s.st === 'zachrana' || (s.st === 'zpet' && s.t < 3 && s.lim)) { R(X, Y, -4, -1, 8, 2, '#e8402a'); R(X, Y, -2, -1, 1, 2, '#f2f0ea'); R(X, Y, 1, -1, 1, 2, '#f2f0ea'); }
          R(X, Y, -2, -4, 4, 4, OUT); R(X, Y, -1.5, -3.5, 3, 3, skin); R(X, Y, -1.5, -3.5, 3, 1.2, cap); R(X, Y, -3, -0.5, 6, 1, skin);
          if (s.st === 'ven' && s.za) { R(X, Y, -1, -9, 2, 3, OUT); R(X, Y, -0.5, -8.5, 1, 2, '#f2f0ea'); }   // za bójkami: zdvižená ruka
        }
        api.drawPerson(P.x, P.y, pz, 11, { dx: P.dx, dy: P.dy, dres: ['#d8302a', '#d8302a'], season: 'summer' }, view);   // plavčík v červeném kouká k vodě
        // efekty: kruh letí obloukem, člun jede od plavčíka, píšťalka nad plavčíkem, body nad zachráněným
        G.fx = G.fx.filter((f) => G.t - f.t0 < f.dur + 1);
        for (const f of G.fx) {
          const k = Math.min(1, (G.t - f.t0) / (f.typ === 'clun' ? f.dur - 1.5 : f.typ === 'kruh' ? 0.9 : 1));
          if (f.typ === 'kruh' && k < 1) {
            const x = P.x + (f.x - P.x) * k, y = P.y + (f.y - P.y) * k, [X, Y] = S(x, y, pz + Math.sin(k * Math.PI) * 4);
            R(X, Y, -3, -2, 6, 4, OUT); R(X, Y, -2.5, -1.5, 5, 3, '#e8402a'); R(X, Y, -1, -1.5, 2, 3, '#f2f0ea');
          } else if (f.typ === 'clun') {
            const x = P.x + (f.x - P.x) * k, y = P.y + (f.y - P.y) * k, [X, Y] = S(x, y, vz(x, y)), sg = f.x > P.x ? 1 : -1;
            R(X, Y, -9, -3, 18, 4, OUT); R(X, Y, -8.5, -2.5, 17, 3, '#e8602a'); R(X, Y, -8.5, -1, 17, 1, '#f2f0ea'); R(X, Y, -2 - sg * 3, -8, 4, 6, OUT); R(X, Y, -1.5 - sg * 3, -7.5, 3, 5, '#d8302a');
            if (k < 1) R(X, Y, -sg * 13, 0, 4, 1, 'rgba(236,246,255,0.8)');
          } else if (f.typ === 'pistalka' && G.t - f.t0 < 1.2) {
            const [X, Y] = S(P.x, P.y, pz + 2.4); ctx.font = `bold ${Math.round(Math.max(11, 4 * u))}px system-ui,sans-serif`; ctx.textAlign = 'center';
            ctx.fillStyle = OUT; ctx.fillText('Píííp!', X + 1, Y + 1); ctx.fillStyle = '#f2f0ea'; ctx.fillText('Píííp!', X, Y);
          }
          if (G.t - f.t0 > (f.typ === 'pistalka' ? 0 : f.dur - 0.6)) {
            const [X, Y] = S(f.x, f.y, vz(f.x, f.y) + 1.5 + (G.t - f.t0) * 0.6); ctx.font = `bold ${Math.round(Math.max(11, 3.5 * u))}px system-ui,sans-serif`; ctx.textAlign = 'center';
            ctx.fillStyle = OUT; ctx.fillText(`+${f.body}`, X + 1, Y + 1); ctx.fillStyle = '#f2c230'; ctx.fillText(`+${f.body}`, X, Y);
          }
        }
        // horší viditelnost (tma, déšť, bouřka, mlha): kolem plavčíka světlo, dál tma
        const vid = pocasi(env);
        if (vid < 1) {
          const [X, Y] = S(P.x, P.y, pz), g = ctx.createRadialGradient(X, Y, 25 * mpx, X, Y, 75 * mpx);
          g.addColorStop(0, 'rgba(10,14,24,0)'); g.addColorStop(1, `rgba(10,14,24,${(1.6 * (1 - vid)).toFixed(2)})`);
          ctx.fillStyle = g; ctx.fillRect(0, 0, view.cw, view.ch);
        }
      }, { layer: 'world' });
      if (new URLSearchParams(location.search).get('hra') === ID) window.izoPlavcik = () => ({ G, P });   // zkoušení: stav kola
    },
  });
})();
