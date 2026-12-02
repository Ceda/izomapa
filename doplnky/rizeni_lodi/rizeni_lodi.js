// Doplněk „Řídit parník“ (minihra, ilustrační): hráč řídí první parník z doplňku lode (assets/doplnky/lode.json) a vozí
// cestující mezi zastávkami jeho linky. Páka plynu (zpět, stop, pomalu, půl, plno) a kormidlo, loď má setrvačnost a zatáčí
// jen za jízdy. Úkol „vyzvedni N lidí na X, dovez je do Y“ s časomírou: na molu čeká hlouček, po zastavení u mola nastoupí,
// v cíli vystoupí a rozejdou se; včas víc bodů, pozdě méně. Náraz do břehu a převržené šlapadlo nebo plachetnice body ubírají,
// s cestujícími na palubě víc (lekli se). Pomalu u břehu loď uvízne na mělčině (nakloní se, pustí ji jen 1 s plynu opačně);
// rychlá jízda kolem kolonie racků (doplněk ptaci) je splaší. Po minutě či dvou se před přídí vynoří Lochneska: kdo jí neuhne (být při výpadu
// dál než 6 m), toho spolkne a parník se potopí; kdo ji pak zblízka a pomalu udrží 3 s v záběru, má fotku (?lochneska=1: po 20 s).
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
  // krok s břehem: loď se vrátí na poslední místo na vodě, zastaví a páka spadne na stop; rychle (od 7 km/h) = 'naraz',
  // pomalu = 'melcina': uvízne (s.mel) a pustí ji jen plyn proti směru, kterým najela, držený 1 s; jinak false
  function plavba(s, k, dt, voda) {
    if (s.mel) {
      s.mel.t = PLYN[s.g] * s.mel.dir < 0 ? s.mel.t + dt : 0;
      if (s.mel.t >= 1) { s.v = -s.mel.dir * 0.5; s.mel = null; }
      return false;
    }
    const p = [s.x, s.y, s.h], v = s.v;
    krok(s, k, dt);
    if (!naBrehu(s, voda)) return false;
    [s.x, s.y, s.h] = p; s.v = 0; s.kor = 0; s.g = 1;
    if (Math.abs(v) >= 2) return 'naraz';
    s.mel = { dir: v < 0 ? -1 : 1, t: 0 };
    return 'melcina';
  }
  // lodičky, do kterých loď narazila (vzdálenost od osy trupu menší než půl délky lodičky a půl šířky parníku)
  function srazky(s, list, now) {
    return list.filter((o) => !(o.skryt_do > now) && odOsy(s, o.x, o.y) < (o.len || 3) / 2 + s.sir / 2);
  }
  // Lochneska při výpadu spolkne loď, jejíž trup (osa) je do DOSAHu od hlavy
  const DOSAH = 6, spolkne = (s, x, y) => odOsy(s, x, y) < DOSAH;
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
  // úspěchy (m = uložené {bez, foto, plach, n: převržených plachetnic celkem}) jako řádek pro konec hry
  const USPECHY = [['bez', 'Bez škrábnutí'], ['foto', 'Fotograf Lochnesky'], ['plach', 'Postrach plachtařů']], PLACH = 5;
  const uspechyTxt = (m) => USPECHY.map(([k, n]) => `${n} ${m[k] ? '✓' : k === 'plach' ? `${Math.min(m.n || 0, PLACH)}/${PLACH}` : '–'}`).join(', ');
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
      const zivi = api.getLib('zivi_hraci');                 // živí hráči: ostatní návštěvníci vidí parník (bez serveru nic)
      // cizí parník: stejný model s fialovým trupem (vlastní druh 'c', ať se nemíchá v mezipaměti spritů lode)
      let cSpec = null, cSpec0 = null;
      zivi?.registrujKresleni(ID, (ctx, view, h) => {
        const lib = L(), S = lib?.ships?.[0]; if (!S) return;
        if (cSpec0 !== S.spec) { cSpec0 = S.spec; cSpec = { ...S.spec, barvy: { ...S.spec.barvy, trup: [138, 76, 196] } }; }
        lib.drawShip(ctx, view, { x: h.x, y: h.y, h: Number.isFinite(h.extra?.h) ? h.extra.h : h.smer, kind: 'P' + S.i + (h.extra?.p ? 'p' : '') + 'c', c: cSpec, len: S.len, moving: h.v > 0.3 });
        return 5;
      });
      if (QS.get('hra') === ID) window.izoParnik = () => s;     // zkoušení (Playwright): stav hry, jde i přesunout loď

      // start u mola: kotviště prvního parníku, jinak první zastávka jeho trasy, jinak voda u středu jezera; posunutý bokem,
      // aby nestál v lodi, která tam kotví (doplněk lode ji kreslí dál)
      function zacni(view) {
        zivi?.konec();                                         // nové kolo u mola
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
        s = { x, y, h, v: 0, kor: 0, g: 1, len: S.len, sir, kind: 'P' + S.i, c: S.spec, cile, u: null, lide: [], bub: [], odstr: [], plavT: 0, plaz: null, plavcik: null, plaze: plaze(lib, voda),
          body: 0, t0: Date.now(), msg: null, otres: 0, prevr: [], konec: null, nes: null, nesT: Date.now() + (NTEST ? 20 : 60 + Math.random() * 60) * 1000, potop: 0, foto: 0, racT: 0, hejno: null };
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
      // pláže (plaze z lode.json): zóna 30 m od pláže, kde se smí jen pomalu; bójky po ~8 m na hranici zóny ve vodě
      const ZONA = 30;
      function plaze(lib, voda) {
        return (D.plaze || []).map((P) => {
          const A = lib.area([P.q]), [x0, y0, x1, y1] = A.box, boje = [];
          for (let x = x0 - ZONA - 4; x < x1 + ZONA + 4; x += 2) for (let y = y0 - ZONA - 4; y < y1 + ZONA + 4; y += 2) {
            if (Math.abs(A.dist(x, y) - ZONA) < 1 && !A.inside(x, y) && voda.inside(x, y) && voda.dist(x, y) > 3 && boje.every(([bx, by]) => Math.hypot(bx - x, by - y) > 8)) boje.push([x, y]);
          }
          return { nazev: P.nazev || 'pláž', A, boje };
        });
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
      // úspěchy v localStorage (jen try/catch: soukromé okno, zakázané úložiště); nový ukáže hlášku
      const KLIC = 'izomapa-minihra-rizeni_lodi-uspechy';
      const mam = (() => { try { return JSON.parse(localStorage.getItem(KLIC)) || {}; } catch { return {}; } })();
      const uloz = () => { try { localStorage.setItem(KLIC, JSON.stringify(mam)); } catch { /* bez úložiště jen do konce stránky */ } };
      const ziskej = (k) => { if (mam[k]) return; mam[k] = 1; uloz(); hlaska(`Úspěch: ${USPECHY.find((u) => u[0] === k)[1]}!`, 5000); };
      const bublina = (x, y, z, text, ms = 2500) => s.bub.push({ x, y, z, text, do: Date.now() + ms });
      const naPalube = () => s.u?.faze === 'veze';
      const nesMisto = (voda) => {                          // příšera 18–26 m před přídí (podle rychlosti), na volné vodě a na očích
        const sm = s.v < 0 ? s.h + Math.PI : s.h, d0 = s.len / 2 + 12 + Math.abs(s.v) * 2;
        for (const da of [0, 0.25, -0.25, 0.5, -0.5]) for (const d of [d0, d0 - 5, d0 + 5]) {
          const x = s.x + Math.cos(sm + da) * d, y = s.y + Math.sin(sm + da) * d;
          if (voda.inside(x, y) && voda.dist(x, y) > 5 && !api.occluded(x, y, gz(x, y) + 1)) return [x, y];
        }
        return null;
      };
      // kam míří výpad: nejbližší bod trupu, nejvýš DOSAH od hlavy (dál krk nedosáhne)
      const cilVypadu = () => {
        const [a, , b] = trup(s), dx = b[0] - a[0], dy = b[1] - a[1], { mx, my } = s.nes;
        const f = Math.max(0, Math.min(1, ((mx - a[0]) * dx + (my - a[1]) * dy) / (dx * dx + dy * dy || 1))), px = a[0] + f * dx - mx, py = a[1] + f * dy - my, d = Math.hypot(px, py) || 1;
        return [mx + px * Math.min(1, DOSAH / d), my + py * Math.min(1, DOSAH / d)];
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
          if (!s.lide.some((p) => p.f === 'nastupuje')) { u.faze = 'veze'; s.kind += 'p'; s.skrab = false; udalost(0, `Nastoupili, dovez ${lidi(u.n)} do: ${s.cile[u.b].nazev}`, 4000); }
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
          if (!s.skrab) ziskej('bez');                      // celá cesta s cestujícími bez nárazu, mělčiny a srážky
          const bl = s.cile.map((q, i) => [Math.hypot(q.x - c.x, q.y - c.y), i]).filter(([, i]) => i !== u.b).sort((p, q) => p[0] - q[0]);
          ukol(bl[Math.floor(Math.random() * Math.min(3, bl.length))][1]);   // další hlouček čeká na některé z blízkých zastávek
        }
      }

      const kolonie = (api.getPluginData('ptaci')?.kolonie || []).map((K) => { const [x, y] = W(K.q); return { x, y, r: K.r || 10, sezona: K.sezona }; });
      // odstrčení stranou od osy lodi (za 1 s, jen na vodu): šlapadlo (objekt doplňku lode) nebo kopie kajaku
      function odstrc(o, b, now, voda) {
        const [a, , c] = trup(s), dx = c[0] - a[0], dy = c[1] - a[1], f = Math.max(0, Math.min(1, ((b.x - a[0]) * dx + (b.y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
        let nx = b.x - a[0] - f * dx, ny = b.y - a[1] - f * dy, n = Math.hypot(nx, ny);
        if (n < 0.1) { nx = -Math.sin(s.h); ny = Math.cos(s.h); n = 1; }
        const d = s.sir / 2 + (b.len || 3) / 2 + 3 - n, x1 = b.x + nx / n * d, y1 = b.y + ny / n * d, ok = voda.inside(x1, y1) && voda.dist(x1, y1) > 1;
        s.odstr.push({ o, t0: now, x0: b.x, y0: b.y, x1: ok ? x1 : b.x, y1: ok ? y1 : b.y });
      }
      // srážky a ohleduplnost: plachetnice se převrhne (posádka plave), šlapadlo a kajak odletí stranou, u pláže pomalu
      // (plavčík píská), kolem rybářů na loďce pomalu (vlna loďku rozhoupe a ryba uteče)
      function kolize(lib, now) {
        const voda = lib.voda;
        for (const b of srazky(s, lib.lodicky, now)) {
          if (b.kind === 'sl') {
            if (b.imun > now) continue;
            b.imun = now + 3000; b.t = null; b.wait = 3; odstrc(b, b, now, voda);
            s.skrab = true; udalost(-2, 'Šplouch! Odstrčil jsi šlapadlo.'); bublina(b.x, b.y, gz(b.x, b.y) + 1.5, 'Šplouch!');
          } else {
            b.skryt_do = now + 20000; s.prevr.push({ ...b, t0: now }); s.v *= 0.6;
            s.skrab = true; udalost(-3, 'Převrhl jsi plachetnici!'); mam.n = (mam.n || 0) + 1; uloz(); if (mam.n >= PLACH) ziskej('plach'); bublina(b.x, b.y, gz(b.x, b.y) + 1, 'Hej, kapitáne!', 3500);
          }
        }
        for (const k of srazky(s, lib.kajaky || [], now)) {
          k.ref.skryt_do = now + 8000; const o = { ...k, moving: false }; odstrc(o, k, now, voda);
          s.skrab = true; udalost(-2, 'Šplouch! Kajak odletěl stranou.'); bublina(k.x, k.y, gz(k.x, k.y) + 1.2, 'Šplouch!');
        }
        const pl = s.plaze.find((P) => trup(s).some(([x, y]) => P.A.dist(x, y) < ZONA));
        if (pl && pl !== s.plaz) hlaska(`${pl.nazev}: koupající, jen pomalu!`, 3000);
        s.plaz = pl;
        if (pl && Math.abs(s.v) > 1.8 && now > s.plavT) {
          const q = pl.A.near(s.x, s.y); s.plavT = now + 8000; s.plavcik = { x: q[0], y: q[1], do: now + 5000 };
          udalost(-5, 'Píííp! Plavčík: u pláže pomalu!'); bublina(q[0], q[1], gz(q[0], q[1]) + 2, 'Píííp!', 3000);
        }
        for (const K of kolonie) {                         // racci z kolonie (doplněk ptaci) vzlétnou, když loď kolem projede rychle
          if (now < s.racT || Math.abs(s.v) < 3 || !(K.sezona || ['spring', 'summer']).includes(api.getEnvironment().season) || Math.hypot(K.x - s.x, K.y - s.y) > K.r + 35) continue;
          s.racT = now + 40000; s.hejno = { x: K.x, y: K.y, r: K.r, t0: now };
          udalost(-2, 'Splašil jsi racky z kolonie!'); bublina(K.x, K.y, gz(K.x, K.y) + 9, 'Kríí! Kríí!', 3000);
        }
        for (const o of api.getLib('rybari')?.lodky || []) {
          if (o.plasT > now || Math.abs(s.v) < 1.2 || odOsy(s, o.x, o.y) > 10) continue;
          o.plasT = now + 30000; o.houpe_do = now + 2500;
          udalost(-2, 'Rybáře jsi rozhoupal.'); bublina(o.x, o.y, gz(o.x, o.y) + 1.5, 'Utekla mi ryba!', 3000);
        }
      }

      // Lochneska: při výpadu (8. s) spolkne loď, jejíž trup je do DOSAHu od hlavy; jinak „chňapla vedle“, žvýká a za 26 s se
      // ponoří; fotka: loď pomalu (pod 9 km/h) 6–45 m od ní, dokud je nad vodou, 3 s v kuse; další za 1,5–2,5 min
      function lochneska(now, dt) {
        const N = s.nes; if (!N) return;
        let nt = (now - N.t0) / 1000;
        if (!N.vypad && nt > 1 && nt < GULP && odOsy(s, N.mx, N.my) < 3) { N.t0 = now - GULP * 1000; nt = GULP; }   // najel do ní: chňapne hned
        if (nt >= GULP && !N.vypad) {
          N.vypad = true;
          if (spolkne(s, N.mx, N.my)) { s.potop = now; zivi?.konec(); s.v = 0; s.g = 1; hlaska(`Lochneska spolkla parník${naPalube() ? ' i s cestujícími' : ''}!`, 4500); return; }
          udalost(5, 'Uf, chňapla vedle!'); bublina(N.mx, N.my, gz(N.mx, N.my) + 5, 'Mňam… vedle.');
        }
        const d = Math.hypot(N.mx - s.x, N.my - s.y);
        N.foto = !s.foto && nt > 2 && nt < 18 && d > 6 && d < 45 && Math.abs(s.v) < 2.5 ? N.foto + dt : 0;
        if (N.foto >= 3) { s.foto = now; udalost(0, 'Cvak! Máš fotku Lochnesky.', 4000); ziskej('foto'); }
        if (nt > NEP) { s.nes = null; s.nesT = now + (90 + Math.random() * 60) * 1000; }
      }

      const hra = api.getLib('minihra').create(api, {
        id: ID, ikona: '🚢', nazev: 'Řídit parník', napoveda: 'Ilustrační hra: vozíš cestující mezi zastávkami. Esc konec.',
        klavesy: { up: 'plyn +', down: 'plyn −', left: 'kormidlo', right: 'kormidlo', action: 'znovu u mola' },
        zebricek: { fmt: (v) => `${v} b` },
        popis: () => { const b = hra.best(); return `Vozíš cestující mezi zastávkami, pozor na lodičky a Lochnesku.${b ? ` Rekord ${b} b.` : ''} Úspěchy: ${uspechyTxt(mam)}.`; },
        kdy: 'Jen ve dne a mimo zimu (jezero zamrzá).',
        dostupna: () => { const e = api.getEnvironment(); return !!L()?.ships?.length && e.season !== 'winter' && e.night < 0.5; },
        souhrn: () => (s && !s.potop ? `Body ${s.body}, rekord ${hra.best(s.body)}. Úspěchy: ${uspechyTxt(mam)}.` : ''),   // po potopení už souhrn ukázal konec hry
        onStart() { s = null; hudTxt = ''; }, onStop() { if (s && !s.potop && s.body > 0) hra.vysledek(s.body); s = null; zivi?.konec(); },
      });

      // ovládání jako na lodi: lodní telegraf (klik na stupeň nastaví plyn) a kormidelní kolo (držení levé/pravé půlky
      // točí, kolo se otáčí podle skutečného kormidla); klávesy fungují dál
      const mosaz = '#d4a64a', drevo = '#8a5a2b';
      const pult = document.createElement('div'), tg = document.createElement('div'), kolo = document.createElement('div');
      pult.style.cssText = 'display:flex;justify-content:center;align-items:center;gap:18px;touch-action:none';
      tg.style.cssText = `display:grid;gap:2px;padding:4px;background:#1b2233;border:2px solid ${mosaz};font:500 .68rem var(--display);min-width:78px`;
      const css = document.createElement('style');   // telefon: telegraf ve dvou sloupcích s cíli 44 px, kolo vedle
      css.textContent = '@media (max-width:640px){.lod-tg{grid-template-columns:repeat(3,1fr);grid-auto-rows:44px;flex:1;min-width:0;font-size:.74rem!important;gap:4px!important}.lod-tg button{padding:0 4px!important;min-height:44px!important;display:flex!important;align-items:center!important;justify-content:center!important;text-align:center}.lod-tg button:nth-child(4){grid-column:span 2!important}.lod-znovu{flex:1;min-height:56px!important;font-size:1rem}.lod-kolo{flex:0 0 auto}.lod-kolo svg{width:112px;height:112px}}';
      document.head.append(css); tg.className = 'lod-tg'; kolo.className = 'lod-kolo';
      tg.setAttribute('role', 'radiogroup'); tg.setAttribute('aria-label', 'Plyn');
      const stupne = [4, 3, 2, 1, 0].map((g) => {
        const b = document.createElement('button'); b.type = 'button'; b.textContent = PLYN_TXT[g].toUpperCase();
        b.setAttribute('role', 'radio'); b.style.cssText = 'all:unset;cursor:pointer;padding:3px 8px;text-align:center;color:#a9b3c4';
        b.addEventListener('pointerdown', (e) => { e.preventDefault(); if (s && !s.konec && !s.potop && s.u?.faze !== 'nastup' && s.u?.faze !== 'vystup') s.g = g; });
        tg.append(b); return [g, b];
      });
      const spice = Array.from({ length: 8 }, (_, i) => { const a = i * Math.PI / 4, c = Math.cos(a), n = Math.sin(a);
        return `<line x1="${30 + c * 9}" y1="${30 + n * 9}" x2="${30 + c * 28}" y2="${30 + n * 28}" stroke="${drevo}" stroke-width="4" stroke-linecap="round"/>`; }).join('');
      kolo.innerHTML = `<svg viewBox="0 0 60 60" width="84" height="84" aria-hidden="true">${spice}<circle cx="30" cy="30" r="20" fill="none" stroke="${drevo}" stroke-width="5"/><circle cx="30" cy="30" r="20" fill="none" stroke="${mosaz}" stroke-width="1"/><circle cx="30" cy="30" r="6" fill="${mosaz}" stroke="${drevo}" stroke-width="2"/></svg>`;
      kolo.style.cssText = 'cursor:pointer;touch-action:none;line-height:0'; kolo.title = 'Kormidlo: drž levou nebo pravou půlku (←→)';
      kolo.setAttribute('role', 'group'); kolo.setAttribute('aria-label', 'Kormidlo');
      const svg = kolo.firstChild; let kStr = '', gAkt = -1;
      const prsty = new Map();                              // pointerId → strana kola (dva prsty nesmí nechat stranu drženou)
      const pustKolo = (e) => { if (!prsty.delete(e.pointerId)) return; for (const k of ['left', 'right']) hra.drz(k, [...prsty.values()].includes(k)); };
      kolo.addEventListener('pointerdown', (e) => { e.preventDefault(); const r = kolo.getBoundingClientRect(); const st = e.clientX < r.left + r.width / 2 ? 'left' : 'right'; prsty.set(e.pointerId, st); hra.drz(st, true); try { kolo.setPointerCapture(e.pointerId); } catch {} });
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) kolo.addEventListener(ev, pustKolo);
      const znovu = document.createElement('button'); znovu.type = 'button'; znovu.className = 'px-btn lod-znovu'; znovu.textContent = '↺ Znovu u mola'; znovu.hidden = true;
      znovu.addEventListener('click', () => { if (s?.konec) { s = null; pk.action = true; } });
      pult.append(tg, kolo, znovu); hra.ovladani(pult);
      const ukazPult = () => {                            // jen při změně (každý snímek)
        const kor = `rotate(${Math.round(-(s?.kor || 0) * 120)}deg)`, g = s ? s.g : 1;
        if (znovu.hidden === !!s?.konec) { znovu.hidden = !s?.konec; tg.hidden = kolo.hidden = !!s?.konec; }
        if (kor !== kStr) svg.style.transform = kStr = kor;
        if (g !== gAkt) { gAkt = g; for (const [gg, b] of stupne) { const on = gg === g; b.setAttribute('aria-checked', on); b.style.background = on ? mosaz : 'none'; b.style.color = on ? '#1b2233' : '#a9b3c4'; } }
      };

      // krátký stisk klávesy (kratší než snímek) by páka ani mezerník v hra.keys nepoznaly: obslouží se hned při stisku
      const PAKA = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down' };
      window.addEventListener('keydown', (e) => {
        const k = PAKA[e.code];
        if (e.repeat || !hra.active || !s || e.target.closest?.('input, textarea')) return;
        if (s.konec && (e.code === 'Space' || e.code === 'Enter')) { s = null; pk.action = true; return; }   // nové kolo u mola
        if (!k || s.konec || s.potop || s.u?.faze === 'nastup' || s.u?.faze === 'vystup') return;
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
        const u = s.u;
        if (s.konec) { if (k.action && !pk.action) { s = null; pk.action = true; return; } }
        else if (s.potop) { if (now - s.potop > 4500) { s.konec = `Parník se potopil. Lochneska děkuje za oběd. Body ${s.body}, rekord ${hra.best(s.body)}. Úspěchy: ${uspechyTxt(mam)}. Mezerník = znovu u mola.`; if (s.body > 0) hra.vysledek(s.body); } }
        else {
          const drzi = u && (u.faze === 'nastup' || u.faze === 'vystup');   // u mola při nástupu a výstupu loď stojí
          if (drzi) { s.g = 1; pk.up = k.up; pk.down = k.down; } else paka(s, k, pk);
          const br = plavba(s, drzi ? {} : k, dt, voda), zpet = s.mel?.dir < 0 ? '▲' : '▼';
          if (br === 'naraz') {
            s.otres = now + 700; s.skrab = true; udalost(-5, `Bum! Náraz do břehu. Couvni (${zpet}).`);
            if (naPalube()) { udalost(-3, 'Cestující se lekli!'); bublina(s.x, s.y, gz(s.x, s.y) + 3, 'Áááá!'); }
          } else if (br === 'melcina') {
            s.skrab = true; udalost(-2, `Mělčina! Uvízl jsi, vycouvej (${zpet}).`, 4000);
            if (naPalube()) { udalost(-2, `Mělčina, cestující se lekli! Vycouvej (${zpet}).`, 4000); bublina(s.x, s.y, gz(s.x, s.y) + 3, 'Co to bylo?'); }
          }
          kolize(lib, now);
          if (u && (u.faze === 'k_molu' || u.faze === 'veze') && now - s.t0 > 4000 && uMola(s, s.cile[u.faze === 'k_molu' ? u.a : u.b], dt)) { u.faze = u.faze === 'k_molu' ? 'nastup' : 'vystup'; s.stoji = 0; }
          if (s.u && (s.u.faze === 'nastup' || s.u.faze === 'vystup')) prestup(now);
          if (!s.nes && now > s.nesT) {
            const m = nesMisto(voda);
            if (m) { s.nes = { t0: now, mx: m[0], my: m[1], foto: 0 }; udalost(0, 'Pozor, Lochneska! Uhni jí, nebo tě spolkne!', 4000); bublina(m[0], m[1], gz(m[0], m[1]) + 5, 'Hladová…', 2500); }
            else s.nesT = now + 5000;
          }
          lochneska(now, dt);
        }
        pk.action = k.action;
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
          if (b.kind !== 'sl') for (const [k, w] of [[-0.5, 1.8], [1, -1.7]]) {   // posádka plave u lodi: hlava s vestou a kruhy
            const [hx, hy] = Q(k + Math.sin(a * 1.3 + k) * 0.3, w), m = Math.max(1, Math.round(hpx * 0.1 * sx));
            ctx.fillStyle = '#1b1c22'; ctx.fillRect(hx - 2 * m, hy - 3 * m, 4 * m, 5 * m);
            ctx.fillStyle = '#f08a24'; ctx.fillRect(hx - 2 * m, hy, 4 * m, 2 * m);
            ctx.fillStyle = '#e8b48c'; ctx.fillRect(hx - m, hy - 2 * m, 2 * m, 2 * m);
            ctx.fillStyle = '#5a3a22'; ctx.fillRect(hx - m, hy - 3 * m, 2 * m, m);
            if (Math.floor(a * 2 + k) % 3 === 0) { ctx.fillStyle = '#e8b48c'; ctx.fillRect(hx + 2 * m, hy - 5 * m, m, 3 * m); }   // mává
          }
          ctx.globalAlpha = 1;
        }
        // odstrčená šlapadla a kajaky: posun stranou za 1 s, kajak (kopie, doplněk lode ho 8 s nekreslí) se pak houpe a zmizí
        s.odstr = s.odstr.filter((e) => now - e.t0 < 8000);
        for (const e of s.odstr) {
          const f = Math.min(1, (now - e.t0) / 1000), g = 1 - (1 - f) * (1 - f);
          if (f < 1 || e.o.ref) { e.o.x = e.x0 + (e.x1 - e.x0) * g; e.o.y = e.y0 + (e.y1 - e.y0) * g; }
          if (!e.o.ref) continue;
          e.o.h += Math.sin(now / 300) * 0.002;
          ctx.globalAlpha = Math.min(1, (8000 - (now - e.t0)) / 1500); lib.drawShip(ctx, view, e.o); ctx.globalAlpha = 1;
        }
        // bójky zóny u pláží (žlutá s tmavým obrysem) a plavčík na břehu, který píská
        if (view.sx > 0.15) for (const PL of s.plaze) for (const [bx, by] of PL.boje) {
          const z = gz(bx, by), [X, Y, ip] = P(bx, by, z);
          if (!view.vis(ip[0], ip[1], 20)) continue;
          const m = Math.max(2, Math.round(hpx * 0.1 * sx)), dy = Math.round(Math.sin(now / 400 + bx) * m * 0.5);
          ctx.fillStyle = '#1b1c22'; ctx.fillRect(X - 2 * m, Y - 3 * m + dy, 4 * m, 4 * m);
          ctx.fillStyle = '#ffd23c'; ctx.fillRect(X - m, Y - 2 * m + dy, 2 * m, 2 * m);
        }
        if (s.hejno) {                                                  // splašené hejno: vzlétne, 10 s krouží nad kolonií a sedne
          const H = s.hejno, a = (now - H.t0) / 1000, m = Math.max(2, Math.round(hpx * 0.1 * sx * 1.5)), z0 = gz(H.x, H.y);
          if (a > 12) s.hejno = null;
          else for (let i = 0; i < 16; i++) {
            const vys = Math.min(1, a / 2, (12 - a) / 2) * (8 + rnd(i) * 8), R0 = H.r * 0.4 + 4 + rnd(i + 3) * 10, fi = rnd(i + 7) * 6.28 + a * (0.5 + rnd(i + 9) * 0.4) * (i % 3 ? 1 : -1);
            const x = H.x + Math.cos(fi) * R0, y = H.y + Math.sin(fi) * R0, [X, Y, ip] = P(x, y, z0 + vys);
            if (!view.vis(ip[0], ip[1], 20)) continue;
            const kr = Math.floor(now / 120 + i) % 2 ? -1 : 1;           // mávání: křídla nahoru a dolů
            ctx.fillStyle = '#1b1c22'; ctx.fillRect(X - 3 * m, Y - m * (kr > 0 ? 2 : 0), m, m); ctx.fillRect(X + 2 * m, Y - m * (kr > 0 ? 2 : 0), m, m);   // konce křídel
            ctx.fillStyle = '#c8ccd4'; ctx.fillRect(X - 2 * m, Y - m * (kr > 0 ? 1 : 0), m, m); ctx.fillRect(X + m, Y - m * (kr > 0 ? 1 : 0), m, m);
            ctx.fillStyle = '#fbfaf4'; ctx.fillRect(X - m, Y, 2 * m, m);
            ctx.fillStyle = '#3a2a22'; ctx.fillRect(X + (Math.sin(fi) > 0 ? m : -2 * m), Y, m, m);   // tmavá hlava
          }
        }
        if (s.plavcik && now < s.plavcik.do) {
          const { x, y } = s.plavcik, z = gz(x, y);
          if (!api.occluded(x, y, z + 1)) api.drawPerson(x, y, z, 7, { season: view.season, dx: s.x - x, dy: s.y - y, dres: ['#e8402a', '#e8402a'] }, view);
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

        // Lochneska: za lodí (menší y na obrazovce) se kreslí před ní, jinak po ní
        const kresliNes = () => {
          const nt = (now - s.nes.t0) / 1000;
          if (nt < NEP) { const [vx, vy] = s.nes.vypad || nt < 6.5 ? cilVypadu() : (s.nes.v ??= cilVypadu()); lib.drawNessie(ctx, view, { x: vx, y: vy, mx: s.nes.mx, my: s.nes.my }, nt); }
        };
        const nesVzadu = !!s.nes && toImg(s.nes.mx, s.nes.my, 0)[1] < toImg(s.x, s.y, 0)[1];
        if (nesVzadu) kresliNes();
        if (!s.potop && !s.konec) zivi?.posli({ hra: ID, x: s.x, y: s.y, smer: s.v < 0 ? s.h + Math.PI : s.h, v: Math.abs(s.v), extra: { h: Math.round(s.h * 5) / 5, p: naPalube() ? 1 : 0 } });   // couvání = pohyb proti přídi
        // parník hráče (s cestujícími na palubě): brázda za zádí podle rychlosti, při nárazu se otřese
        const pf = s.potop ? Math.min(1, (now - s.potop) / 3500) : 0;   // potápění 0–1
        if (pf < 1) {
          const tre = now < s.otres ? Math.sin(now / 25) * 0.4 : 0, b = { x: s.x + tre, y: s.y - tre, h: s.h + tre * 0.1, kind: s.kind, c: s.c, len: s.len, moving: true };
          const z = gz(b.x, b.y) + 0.5, n = Math.round(12 * Math.min(1, Math.abs(s.v) / 3)), q = Math.max(1, Math.round(sx));
          if (n && s.v > 0 && !s.mel && !api.occluded(b.x - Math.cos(b.h) * b.len / 2, b.y - Math.sin(b.h) * b.len / 2, z)) {
            const fx = Math.cos(b.h), fy = Math.sin(b.h);
            ctx.fillStyle = 'rgba(236,246,255,0.55)';
            for (let i = 1; i <= n; i++) for (const sd of [-1, 1]) {
              const uu = -b.len / 2 - i * b.len * 0.11, w = sd * (b.len * 0.08 + i * b.len * 0.03), x = b.x + fx * uu - fy * w, y = b.y + fy * uu + fx * w, p = toImg(x, y, gz(x, y));
              ctx.globalAlpha = 1 - i / 13; ctx.fillRect(Math.round(ox + p[0] * sx), Math.round(oy + p[1] * sx), q * 2, q);
            }
            ctx.globalAlpha = 1;
          }
          if (s.mel && !pf) {                                          // na mělčině: nakloněná, kolem kalná voda
            const [X, Y] = P(b.x, b.y, z), w = s.len * hpx * sx * 0.6;
            ctx.fillStyle = 'rgba(150,128,82,0.45)'; ctx.beginPath(); ctx.ellipse(X, Y, w, w / 2, 0, 0, 6.2832); ctx.fill();
            ctx.save(); ctx.translate(X, Y); ctx.rotate(0.07 * (Math.cos(s.h) > 0 ? 1 : -1)); ctx.translate(-X, -Y); b.moving = false;
          }
          if (pf) {                                                    // klesá pod hladinu, naklání se a bledne
            const [X, Y] = P(b.x, b.y, z); ctx.save(); ctx.globalAlpha = 1 - pf;
            ctx.translate(X, Y + pf * 3 * hpx * sx); ctx.rotate(pf * 0.25); ctx.translate(-X, -Y); b.moving = false;
          }
          lib.drawShip(ctx, view, b);
          if (pf || s.mel) ctx.restore();
          if (!pf && api.occluded(b.x, b.y, z + 2)) {                           // loď schovaná pod korunami u břehu: hráč ji najde podle blikající šipky
            const [X, Y] = P(b.x, b.y, z + 2), kk = Math.max(2, Math.round(sx * 1.5));
            sipka(ctx, X, Y - kk * (8 + (now % 600 < 300 ? 1 : 0)), kk);
          }
        }
        if (s.potop) {                                                  // bubliny nad místem a záchranné kruhy na hladině
          const z = gz(s.x, s.y), m = Math.max(2, Math.round(hpx * 0.1 * sx)), a = (now - s.potop) / 1000;
          for (let i = 0; i < 14; i++) {
            const f = ((a * 0.8 + rnd(i) * 3) % 3) / 3, [X, Y] = P(s.x + (rnd(i + 20) - 0.5) * s.len * 0.8, s.y + (rnd(i + 40) - 0.5) * s.sir, z);
            if (a > 12 + rnd(i) * 6) continue;
            ctx.globalAlpha = 1 - f; ctx.strokeStyle = '#eef6ff'; ctx.lineWidth = m; ctx.strokeRect(X - m, Y - f * 12 * m - m, 2 * m + 1, 2 * m + 1);
          }
          ctx.globalAlpha = 1;
          if (a > 1) for (let i = 0; i < 3; i++) {
            const [X, Y] = P(s.x + Math.cos(i * 2.1 + 0.4) * (3 + i), s.y + Math.sin(i * 2.1 + 0.4) * (2 + i), z), w = 3 * m, dy = Math.round(Math.sin(now / 500 + i) * m * 0.6);
            ctx.fillStyle = '#1b1c22'; ctx.fillRect(X - w - m, Y - w / 2 - m + dy, 2 * w + 2 * m, w + 2 * m);
            ctx.fillStyle = '#f2f0ea'; ctx.fillRect(X - w, Y - w / 2 + dy, 2 * w, w);
            ctx.fillStyle = '#e8402a'; ctx.fillRect(X - w, Y - w / 2 + dy, m * 2, w); ctx.fillRect(X + w - 2 * m, Y - w / 2 + dy, m * 2, w);
            ctx.fillStyle = '#3a6fb0'; ctx.fillRect(X - w + 2 * m, Y - w / 2 + m + dy, 2 * w - 4 * m, Math.max(1, w - 2 * m));   // voda uvnitř kruhu
          }
        }
        if (s.nes && !nesVzadu) kresliNes();
        if (s.nes) {
          if (s.nes.foto > 0) {                                          // záběr: rámeček kolem příšery, plní se 3 s
            const [X, Y] = P(s.nes.mx, s.nes.my, gz(s.nes.mx, s.nes.my) + 2), r = Math.round(14 + 10 * sx), f = Math.min(1, s.nes.foto / 3);
            ctx.strokeStyle = '#fbfaf4'; ctx.lineWidth = 2;
            for (const [cx, cy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { ctx.beginPath(); ctx.moveTo(X + cx * r, Y + cy * r - cy * 8); ctx.lineTo(X + cx * r, Y + cy * r); ctx.lineTo(X + cx * r - cx * 8, Y + cy * r); ctx.stroke(); }
            ctx.fillStyle = '#e8402a'; ctx.fillRect(X - r, Y + r + 4, Math.round(2 * r * f), 3);
          }
        }
        if (s.foto && now - s.foto < 400) { ctx.fillStyle = `rgba(255,255,255,${0.7 * (1 - (now - s.foto) / 400)})`; ctx.fillRect(0, 0, view.cw, view.ch); }   // blesk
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
          const msg = s.msg && now < s.msg[1] ? s.msg[0] : now - s.t0 < 6000 && !matchMedia('(max-width: 640px)').matches ? `Úspěchy: ${uspechyTxt(mam)}` : '';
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
        ukazPult();
      }, { layer: 'world' });
    },
  });
})();
