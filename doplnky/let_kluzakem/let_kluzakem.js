// Doplněk „Let kluzákem“ (minihra, knihovna minihra): kluzák startuje ~400 m nad terénem uprostřed pohledu a má obletět
// cíle (assets/doplnky/let_kluzakem.json "cile", jinak místa z mista.json). Klouže a klesá, výšku nabírá v stoupavých
// proudech (1–2 termiky na čtverec vylosované podle hodiny nad poli a zástavbou, vidět jako kroužky a kumulus). Konec je přistání
// v poli nebo ve vodě. Ilustrační hra: fyzika je zjednodušená, termiky vymyšlené. Jen ve dne, ne v dešti, sněhu a mlze.
(() => {
  const ID = 'let_kluzakem';
  const Izomapa = window.Izomapa;
  if (!Izomapa) return;

  // ---- logika (testuje tests/test-let_kluzakem.mjs)
  const h32 = (a, b) => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
  const PRITOK = 2.5, VMIN = 19, VMAX = 35, VNOR = 23, BANK = Math.PI / 4, G = 9.81;
  const klesani = (v, bank) => (0.9 + 0.009 * (v - 22) ** 2) / Math.sqrt(Math.cos(bank));   // ~1 m/s, rychleji a v náklonu víc (mírněji než ve skutečnosti, ať jde kroužit)
  const naVode = (voda, x, y) => {                    // sudo-liché pravidlo: ostrov v jezeře je díra
    let c = false;
    for (const r of voda) for (let i = 0, j = r.length - 1; i < r.length; j = i++)
      if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
    return c;
  };
  // termiky hodiny `hod` (celé hodiny od 1970): z teplých míst (pole, zástavba) nebo náhodně ve čtvercích mapy mimo vodu,
  // 1–2 na čtverec, od sebe aspoň 400 m a 350 m od okraje mapy (tam kluzák sám otáčí) -> [{ x, y, r (140–200 m), w (stoupání 2–4 m/s) }]
  function termiky(hod, teplo, ctv, half, voda = []) {
    const r = (i) => h32(hod, i), n = Math.max(4, Math.round(ctv.length * (1 + r(0)))), out = [];
    const vMape = (x, y) => ctv.some(([cx, cy]) => Math.abs(x - cx) <= half && Math.abs(y - cy) <= half);
    for (let i = 1; out.length < n && i < 800; i += 4) {
      let x, y;
      if (teplo.length) [x, y] = teplo[Math.floor(r(i) * teplo.length)];
      else { const c = ctv[Math.floor(r(i) * ctv.length)]; x = c[0] + (r(i + 1) * 2 - 1) * half; y = c[1] + (r(i + 2) * 2 - 1) * half; }
      if (![[350, 0], [-350, 0], [0, 350], [0, -350]].every(([a, b]) => vMape(x + a, y + b))) continue;
      if (naVode(voda, x, y) || out.some((t) => Math.hypot(t.x - x, t.y - y) < 400)) continue;
      out.push({ x, y, r: 140 + r(i + 3) * 60, w: 2 + h32(hod + 7, i) * 2 });
    }
    return out;
  }
  // stoupání vzduchu v bodě: uprostřed termiky w, k okraji ubývá, nad 1200 m nad terénem slábne
  const stoupani = (T, x, y, agl) => {
    let w = 0;
    for (const t of T) { const d = ((x - t.x) ** 2 + (y - t.y) ** 2) / (t.r * t.r); if (d < 1) w += t.w * Math.min(1, 2.5 * (1 - d)); }
    return w * Math.max(0, Math.min(1, (1500 - agl) / 300));
  };
  // krok letu: s = { x, y, z (absolutní výška), hdg, v, bank, vz, te }, k = klávesy, gz(x, y) = terén; vrací výšku nad terénem
  function krok(s, k, dt, T, gz) {
    const tb = k.left ? BANK : k.right ? -BANK : 0, tv = k.up ? VMIN : k.down ? VMAX : VNOR;   // ▲ přitáhnout (stoupá za cenu rychlosti), ▼ potlačit (klesá a zrychlí)
    s.bank += Math.max(-1.2 * dt, Math.min(1.2 * dt, tb - s.bank));
    const v0 = s.v; s.v += Math.max(-4 * dt, Math.min(4 * dt, tv - s.v));
    const dzE = (v0 * v0 - s.v * s.v) / (2 * G);               // výměna rychlosti za výšku (energie), jinak by ▲▼ výšku skoro neměnily
    s.hdg += G * Math.tan(s.bank) / s.v * dt;
    s.x += Math.cos(s.hdg) * s.v * dt; s.y += Math.sin(s.hdg) * s.v * dt;
    for (const t of T) {                                        // přítok do termiky: kroužícího pomalu stáhne ke středu (hra, ať se kroužení nemusí trefovat)
      const dx = t.x - s.x, dy = t.y - s.y, d = Math.hypot(dx, dy);
      if (d > 5 && d < t.r) { s.x += dx / d * PRITOK * dt; s.y += dy / d * PRITOK * dt; }
    }
    const g = gz(s.x, s.y);
    s.vz = s.te = stoupani(T, s.x, s.y, s.z - g) - klesani(s.v, s.bank);   // te: variometr s kompenzací (bez výměny rychlosti za výšku)
    s.z += s.vz * dt + dzE; if (dt > 0) s.vz += dzE / dt;
    return s.z - g;
  }

  // ---- kreslení
  const NDIR = 48, VH = 0.25;                         // kluzák se kreslí ve čtvrtině skutečné výšky, ať je s ním na obrazovce i stín
  const BILA = [246, 246, 242], CIZI = [138, 76, 196];   // kluzák hráče bílý, jiných živých hráčů fialový
  const SUNV = (() => { const v = [0.38, -0.68, 0.62], n = Math.hypot(...v); return v.map((q) => q / n); })();
  const lit = (rgb, d) => { const f = (0.62 + 0.42 * Math.max(0, d)) / 0.88; return `rgb(${rgb.map((q) => Math.min(255, Math.round(q * f))).join(',')})`; };
  const SIPKY = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'];
  const km = (m) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`);

  let unsubW = null, unsubS = null;
  Izomapa.registerPlugin(ID, {
    onInit(api) {
      const D = api.getPluginData(ID), lib = api.getLib('minihra');
      if (!D || !lib) return;
      const toImg = api.toImg, gz = api.gz, cam = api.getCam();
      const zivi = api.getLib('zivi_hraci');               // živí hráči (doplněk zivi_hraci), bez něj sólo
      const CTV = cam.grounds.map((q) => [q.cx, q.cy]), HALF = cam.half;
      const uvnitr = (x, y) => CTV.some(([cx, cy]) => Math.abs(x - cx) <= HALF && Math.abs(y - cy) <= HALF);
      const STRED = CTV.reduce((a, c) => [a[0] + c[0] / CTV.length, a[1] + c[1] / CTV.length], [0, 0]);
      const CILE = (D.cile || []).map(([nazev, la, lo]) => { const [x, y] = api.latLonToWorld(la, lo); return { nazev, x, y }; }).filter((c) => uvnitr(c.x, c.y));
      const VODA = D.voda || [];
      let s = null, T = [], ci = 0, body = 0, konec = null, napoveda = 0, text = '', rada = '';
      const NAPOVEDA = 'Stoupej v termice, proleť cíle. Esc konec.';
      const radit = (t) => { if (t !== rada) hra.hint(rada = t); };
      const panel = (t) => { if (t !== text) hra.hud(text = t); };
      const elipsa = (ctx, view, x, y, z, r) => {     // cesta kruhu ležícího ve výšce z (v izometrii elipsa)
        const { sx, ox, oy } = view, c = toImg(x, y, z), ux = toImg(x + r, y, z), uy = toImg(x, y + r, z);
        ctx.save(); ctx.translate(ox + c[0] * sx, oy + c[1] * sx);
        ctx.transform((ux[0] - c[0]) * sx, (ux[1] - c[1]) * sx, (uy[0] - c[0]) * sx, (uy[1] - c[1]) * sx, 0, 0);
        ctx.beginPath(); ctx.arc(0, 0, 1, 0, 6.2832); ctx.restore();   // cesta zůstane v souřadnicích plátna, čára je všude stejně tlustá
      };

      const SPR = new Map();
      function sprite(k, C = BILA) {                  // kluzák jako v doplňku letiste (přelety): kvádry stínované sluncem, obrys 1 px; C = barva trupu a křídel
        const key = k + '|' + C;
        if (SPR.has(key)) return SPR.get(key);
        const a = k / NDIR * Math.PI * 2, fx = Math.cos(a), fy = Math.sin(a), sxv = -fy, syv = fx;
        const O = toImg(0, 0, 0), R = (p, q, h) => { const r = toImg(fx * p + sxv * q, fy * p + syv * q, h); return [r[0] - O[0], r[1] - O[1]]; };
        const faces = [], vis = (nx, ny) => nx + ny < 0, sun = (nx, ny, nz) => nx * SUNV[0] + ny * SUNV[1] + nz * SUNV[2];
        const box = (s0, s1, t0, t1, z0, z1, rgb) => {
          for (const [nx, ny, P0, P1] of [[fx, fy, [s1, t0], [s1, t1]], [-fx, -fy, [s0, t1], [s0, t0]], [sxv, syv, [s1, t1], [s0, t1]], [-sxv, -syv, [s0, t0], [s1, t0]]])
            if (vis(nx, ny)) faces.push([[R(P0[0], P0[1], z0), R(P1[0], P1[1], z0), R(P1[0], P1[1], z1), R(P0[0], P0[1], z1)], lit(rgb, sun(nx, ny, 0)), (z0 + z1) / 2]);
          faces.push([[R(s0, t0, z1), R(s1, t0, z1), R(s1, t1, z1), R(s0, t1, z1)], lit(rgb, sun(0, 0, 1)), z1]);
        };
        const l = 3.4, w = 7.5, S = [206, 46, 40], GL = [64, 84, 108], DK = [44, 46, 50];
        box(-0.3, 0.3, -0.08, 0.08, 0, 0.35, DK);
        box(-l, 0.2, -0.17, 0.17, 0.55, 0.85, C);                                              // ocasní nosník
        box(0.2, l - 0.6, -0.34, 0.34, 0.3, 1.0, C);                                           // trup
        box(0.7, l - 0.8, -0.3, 0.3, 1.0, 1.3, GL);                                            // dlouhý kryt kabiny
        box(l - 0.6, l, -0.22, 0.22, 0.45, 0.85, C);                                           // příď
        box(-0.4, 0.5, -w, w, 0.9, 1.0, C);                                                    // křídlo 15 m
        box(-0.4, 0.1, -w, -w + 0.9, 0.91, 1.01, S); box(-0.4, 0.1, w - 0.9, w, 0.91, 1.01, S);   // červené konce
        box(-l, -l + 0.9, -0.07, 0.07, 0.85, 2.0, C); box(-l, -l + 0.9, -0.08, 0.08, 1.35, 1.6, S);   // kýlovka
        box(-l, -l + 0.7, -1.5, 1.5, 2.0, 2.08, C);                                            // vodorovná plocha nahoře (T)
        faces.sort((p, q) => p[2] - q[2]);
        let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
        for (const [pts] of faces) for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
        x0 = Math.floor(x0) - 1; y0 = Math.floor(y0) - 1;
        const cw = Math.ceil(x1) - x0 + 2, chh = Math.ceil(y1) - y0 + 2, cv = document.createElement('canvas'); cv.width = cw; cv.height = chh;
        const g = cv.getContext('2d');
        for (const [pts, fill] of faces) { g.fillStyle = fill; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x - x0, y - y0) : g.moveTo(x - x0, y - y0))); g.closePath(); g.fill(); }
        const im = g.getImageData(0, 0, cw, chh), d = im.data, solid = new Uint8Array(cw * chh);
        for (let i = 0; i < cw * chh; i++) { solid[i] = d[i * 4 + 3] >= 110 ? 1 : 0; d[i * 4 + 3] = solid[i] ? 255 : 0; }
        for (let y = 0; y < chh; y++) for (let x = 0; x < cw; x++) {
          const i = y * cw + x; if (solid[i]) continue;
          if ((x > 0 && solid[i - 1]) || (x < cw - 1 && solid[i + 1]) || (y > 0 && solid[i - cw]) || (y < chh - 1 && solid[i + cw])) d.set([27, 28, 34, 255], i * 4);
        }
        g.putImageData(im, 0, 0);
        const spr = { c: cv, x0, y0 }; SPR.set(key, spr); return spr;
      }
      // svislá čára ke stínu (Xg, Yg) a kluzák v (X, Y) na obrazovce (hráče i cizí)
      const kluzak = (ctx, sx, X, Y, Xg, Yg, hdg, C) => {
        ctx.strokeStyle = 'rgba(40,44,52,0.45)'; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(Math.round(X) + 0.5, Y); ctx.lineTo(Math.round(Xg) + 0.5, Yg); ctx.stroke(); ctx.setLineDash([]);
        const k = ((Math.round(hdg / (Math.PI * 2) * NDIR) % NDIR) + NDIR) % NDIR, spr = sprite(k, C), sc = Math.max(sx, 40 / spr.c.width);
        ctx.drawImage(spr.c, Math.round(X + spr.x0 * sc), Math.round(Y + spr.y0 * sc), Math.round(spr.c.width * sc), Math.round(spr.c.height * sc));
      };
      // cizí kluzák (živí hráči): fialový, výška nad terénem z extra, kreslená ve čtvrtině jako vlastní; stín se nekreslí
      zivi?.registrujKresleni(ID, (ctx, view, h) => {
        const { sx, ox, oy } = view, g = gz(h.x, h.y), hv = Math.max(0, +h.extra?.z || 0) * VH, a = toImg(h.x, h.y, g), b = toImg(h.x, h.y, g + hv);
        kluzak(ctx, sx, ox + b[0] * sx, oy + b[1] * sx, ox + a[0] * sx, oy + a[1] * sx, h.smer, CIZI);
        return hv + 3;
      });

      function novyLet() {
        zivi?.konec();                                     // nový let: ostatním zmizí, skok na start server nebere za podvod
        const v = api.getView(), [x, y] = api.imgToWorld(v.x, v.y), [sx0, sy0] = uvnitr(x, y) ? [x, y] : STRED;
        s = { x: sx0, y: sy0, z: gz(sx0, sy0) + 400, hdg: Math.PI / 4, v: VNOR, bank: 0, vz: 0 };
        T = termiky(Math.floor(Date.now() / 3600e3), D.teplo || [], CTV, HALF, VODA);
        ci = 0; body = 0; konec = null; napoveda = performance.now() + 5000; text = ''; rada = '';
        if (CILE.length) { const c = CILE.reduce((a, b) => (Math.hypot(b.x - sx0, b.y - sy0) < Math.hypot(a.x - sx0, a.y - sy0) ? b : a)); CILE.push(...CILE.splice(0, CILE.indexOf(c))); }   // začni nejbližším cílem
        const [ix, iy] = toImg(s.x, s.y, gz(s.x, s.y) + 400 * VH * 0.6);
        api.panTo(ix, iy, cam.w * cam.mpp / (420 * (0.35 + 400 * 0.0011) / 0.45), false);   // start ve stejném zoomu, jaký pak drží zoomM podle výšky
        panel('Knipl: ◀ ▶ zatáčet, ▲ přitáhnout, ▼ potlačit. Leť za bílou šipkou ke kroužkům, krouž a obleť cíle.');
      }
      const hra = lib.create(api, {
        id: ID, ikona: '🛩', nazev: 'Let kluzákem',
        klavesy: { left: 'zatáčka', right: 'zatáčka', up: 'přitáhnout', down: 'potlačit', action: 'nový let' },
        napoveda: NAPOVEDA,
        zebricek: { fmt: (v) => `${v} b` },
        popis: () => { const b = hra.best(); return `Stoupej v termice a proleť cíle nad jezerem.${b ? ` Rekord ${b} b.` : ''}`; },
        kdy: 'Jen ve dne, bez deště, sněhu a mlhy.',
        dostupna: () => { const e = api.getEnvironment(); return e.night < 0.5 && !['rain', 'snow', 'fog'].includes(e.weather); },
        onStart: novyLet, onStop() { s = null; pustKnipl(); zivi?.konec(); },
      });

      // vlastní ovládání jako v kokpitu: knipl (táhnutím ◀ ▶ zatáčí, nahoru přitáhne, dolů potlačí, po puštění se vrátí
      // doprostřed), variometr (zelená stoupání, červená klesání), výška a po přistání Nový let; klávesy fungují dál
      const div = (css) => { const e = document.createElement('div'); e.style.cssText = css; return e; };
      const pult = div('display:flex;justify-content:center;align-items:center;gap:10px;touch-action:none');
      pult.classList.add('minihra-rada');   // telefon: jedna řada, knihovna ji zmenší na šířku panelu
      const pad = div('position:relative;width:96px;height:96px;flex:none;background:#1b2233;border:2px solid #6b7488;cursor:grab;touch-action:none;'
        + 'background-image:linear-gradient(#3a4356,#3a4356),linear-gradient(#3a4356,#3a4356);background-size:2px 100%,100% 2px;background-position:center;background-repeat:no-repeat');
      const knob = div('position:absolute;left:35px;top:35px;width:22px;height:22px;background:#2a2c31;border:2px solid #d9dde5;box-shadow:inset -3px -3px 0 #15161a,inset 3px 3px 0 #4a4e58;pointer-events:none');
      pad.setAttribute('role', 'group'); pad.setAttribute('aria-label', 'Knipl'); pad.title = 'Knipl: táhni do stran = zatáčka, nahoru = přitáhnout, dolů = potlačit';
      for (const [t, css] of [['▲', 'top:1px;left:42px'], ['▼', 'bottom:1px;left:42px'], ['◀', 'left:3px;top:39px'], ['▶', 'right:3px;top:39px']]) {
        const z = div(`position:absolute;${css};font:9px/12px var(--display, monospace);color:#6b7488;pointer-events:none`); z.textContent = t; pad.append(z);
      }
      pad.append(knob);
      const R = 22, bod = (st) => [30 - R * Math.cos(st * Math.PI / 180), 30 - R * Math.sin(st * Math.PI / 180)].map((q) => q.toFixed(1)).join(' ');
      const oblouk = (a, b, c) => `<path d="M${bod(a)} A${R} ${R} 0 0 1 ${bod(b)}" fill="none" stroke="${c}" stroke-width="4"/>`;
      const ryska = Array.from({ length: 11 }, (_, i) => { const st = (i - 5) * 27, r = st * Math.PI / 180;
        return `<line x1="${30 - 19 * Math.cos(r)}" y1="${30 - 19 * Math.sin(r)}" x2="${30 - 25 * Math.cos(r)}" y2="${30 - 25 * Math.sin(r)}" stroke="#d9dde5" stroke-width="${i === 5 ? 2 : 1}"/>`; }).join('');
      const vario = div('line-height:0;flex:none'); vario.setAttribute('role', 'img');
      vario.innerHTML = `<svg viewBox="0 0 60 60" width="72" height="72" shape-rendering="crispEdges"><circle cx="30" cy="30" r="28" fill="#1b2233" stroke="#6b7488" stroke-width="2"/>${oblouk(0, 135, '#3fbf5a')}${oblouk(-135, 0, '#e0503c')}${ryska}`
        + '<text x="30" y="44" text-anchor="middle" font-size="7" fill="#a9b3c4" font-family="monospace">m/s</text><g><line x1="30" y1="30" x2="8" y2="30" stroke="#ffd640" stroke-width="2.5"/><circle cx="30" cy="30" r="3" fill="#ffd640"/></g></svg>';
      const rucka = vario.querySelector('g'), cisla = div('display:grid;gap:4px;padding:5px 7px;background:#1b2233;border:2px solid #6b7488;font:500 .8rem var(--display, monospace);color:#d9dde5;white-space:nowrap');
      const vzTxt = document.createElement('b'), hTxt = document.createElement('span');
      cisla.append(vzTxt, hTxt);
      const znovu = document.createElement('button'); znovu.type = 'button'; znovu.className = 'px-btn'; znovu.textContent = '↺ Nový let'; znovu.hidden = true; znovu.style.cssText = 'white-space:nowrap;min-height:56px;min-width:96px';   // prst: aspoň 44 px
      znovu.addEventListener('click', () => { hra.drz('action', true); hra.drz('action', false); });
      pult.append(pad, vario, cisla, znovu); hra.ovladani(pult);

      let pid = null, kx = 0, ky = 0, kStr = '', vStr = '', vs = 0;
      const drzi = { left: false, right: false, up: false, down: false };
      const nastav = (k, v) => { if (drzi[k] !== v) { drzi[k] = v; hra.drz(k, v); } };   // pouští jen klávesy, které drží knipl sám
      const knipl = (x, y) => { kx = x; ky = y; nastav('left', x < -0.35); nastav('right', x > 0.35); nastav('up', y < -0.35); nastav('down', y > 0.35); };
      const tah = (e) => { const r = pad.getBoundingClientRect(), o = (q) => Math.max(-1, Math.min(1, q * 2 - 1)); knipl(o((e.clientX - r.left) / r.width), o((e.clientY - r.top) / r.height)); };
      function pustKnipl() { pid = null; for (const k in drzi) drzi[k] = false; kx = ky = 0; }
      pad.addEventListener('pointerdown', (e) => { if (pid !== null) return; e.preventDefault(); pid = e.pointerId; try { pad.setPointerCapture(pid); } catch {} tah(e); });
      pad.addEventListener('pointermove', (e) => { if (e.pointerId === pid) tah(e); });
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(ev, (e) => { if (e.pointerId === pid) { knipl(0, 0); pid = null; } });
      pad.addEventListener('contextmenu', (e) => e.preventDefault());
      function ukazPult(dt) {                            // DOM jen při změně (každý snímek)
        const k = hra.keys, x = pid === null ? +k.right - +k.left : kx, y = pid === null ? +k.down - +k.up : ky;
        const t = `translate(${Math.round(x * 35)}px,${Math.round(y * 35)}px)`;
        if (t !== kStr) knob.style.transform = kStr = t;
        vs += ((konec ? 0 : s.te || 0) - vs) * Math.min(1, dt * 3);   // ručka trochu zpožděná jako skutečný variometr
        const v = Math.round(Math.max(-5, Math.min(5, vs)) * 10) / 10, h = Math.round(Math.max(0, s.z - gz(s.x, s.y)));
        const st = `${v}|${h}|${!!konec}`;
        if (st === vStr) return;
        vStr = st;
        rucka.setAttribute('transform', `rotate(${(v * 27).toFixed(0)} 30 30)`);
        vzTxt.textContent = `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1).replace('.', ',')} m/s`;
        vzTxt.style.color = v > 0.05 ? '#5fd97a' : v < -0.05 ? '#ff7a62' : '#d9dde5';
        hTxt.textContent = `výška ${h} m`;
        vario.setAttribute('aria-label', `Variometr ${vzTxt.textContent}`);
        znovu.hidden = !konec; pad.hidden = !!konec;   // po přistání místo kniplu Nový let
      }

      // stín přímo pod kluzákem (slunce vysoko), cíl jako kruh 80 m na zemi s praporkem
      unsubW = api.onFrame((ctx, view) => {
        if (!hra.active || !s) return;
        const dt = Math.min(0.1, view.dt || 0);
        if (hra.pressed('action') && konec) novyLet();   // stisk se odebere každý snímek, ať nový let nespustí ťuknutí z letu
        let agl = s.z - gz(s.x, s.y);
        if (!konec) {
          if (!uvnitr(s.x + Math.cos(s.hdg) * 200, s.y + Math.sin(s.hdg) * 200)) {    // u okraje mapy otočí zpátky sám (200 m: zatáčka i při 35 m/s se vejde)
            const k = Math.atan2(STRED[1] - s.y, STRED[0] - s.x) - s.hdg, d = Math.atan2(Math.sin(k), Math.cos(k));
            agl = krok(s, { left: d > 0, right: d <= 0, up: false, down: true }, dt, T, gz); s.varuj = performance.now() + 2000;
          } else agl = krok(s, hra.keys, dt, T, gz);
          const c = CILE[ci];
          if (c && Math.hypot(c.x - s.x, c.y - s.y) < 80) { body += 100; ci++; s.cil = performance.now() + 2500; if (ci >= CILE.length) { body += Math.round(agl / 2); konec = 'Všechny cíle obletěny!'; s.v = 0; } }
          if (agl <= 0 || (agl < 3 && naVode(VODA, s.x, s.y))) { s.z = gz(s.x, s.y); konec = naVode(VODA, s.x, s.y) ? 'Přistání do vody' : 'Přistání v poli'; }
          if (konec) { panel(`${konec} · ${ci}/${CILE.length} cílů · ${body} b. (rekord ${hra.best(body)})`); if (body > 0) hra.vysledek(body); zivi?.konec(); }
          // ostatním: poloha, kurz, rychlost a výška nad terénem po 5 m (častěji se kvůli ní neposílá)
          else zivi?.posli({ hra: ID, x: s.x, y: s.y, smer: s.hdg, v: Math.min(59, s.v), extra: { z: Math.round(Math.max(0, agl) / 5) * 5 } });
          const vzduch = stoupani(T, s.x, s.y, agl);
          s.dolu = vzduch > 0 ? 0 : (s.dolu || 0) + dt;   // jak dlouho letí mimo termiku
          s.vTermice = vzduch > 0;
          radit(konec ? 'Mezerník nebo Nový let = další let.' : vzduch > klesani(s.v, s.bank) + 0.5 ? 'Stoupáš! Krouž (drž ← nebo →)'
            : s.dolu > 8 ? 'Stoupat jde jen v termice – leť ke kroužkům' : NAPOVEDA);
        }
        ukazPult(dt);
        const g = gz(s.x, s.y), zv = g + Math.max(0, agl) * VH;
        hra.follow(s.x, s.y, g + Math.max(0, agl) * VH * 0.6, hra.zoomM(Math.min(1.6, 0.35 + Math.max(0, agl) * 0.0011), dt));   // výš = víc mapy (400 m ≈ 0,8 m/px, 1100 m ≈ 1,6 m/px), u země blíž
        const { sx, ox, oy } = view, P = (x, y, z) => { const q = toImg(x, y, z); return [ox + q[0] * sx, oy + q[1] * sx]; };
        const c = CILE[ci];
        if (c && !konec) {
          const gc = gz(c.x, c.y);
          elipsa(ctx, view, c.x, c.y, gc, 80); ctx.fillStyle = 'rgba(255,214,64,0.16)'; ctx.fill();
          ctx.setLineDash([6, 4]); ctx.strokeStyle = 'rgba(255,200,40,0.9)'; ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]);
          const [X, Y] = P(c.x, c.y, gc), q = Math.max(2, Math.round(sx * 3)), [, Yt] = P(c.x, c.y, gc + 30);
          ctx.fillStyle = '#2a2c31'; ctx.fillRect(Math.round(X) - 1, Math.round(Yt), 2, Math.round(Y - Yt));   // tyč s praporkem
          ctx.fillStyle = '#e8402a'; ctx.fillRect(Math.round(X) + 1, Math.round(Yt), 6 * q, 4 * q);
          ctx.strokeStyle = '#1b1c22'; ctx.lineWidth = 1; ctx.strokeRect(Math.round(X) + 1.5, Math.round(Yt) + 0.5, 6 * q, 4 * q);
        }
        // stín: obrys kluzáku ležící na terénu
        const L = 3.4, W = 7.5, fx = Math.cos(s.hdg), fy = Math.sin(s.hdg);
        const Q = (p, t) => { const x = s.x + fx * p - fy * t, y = s.y + fy * p + fx * t; return P(x, y, gz(x, y)); };
        ctx.fillStyle = 'rgba(20,26,30,0.3)';
        for (const r of [[-L, L, -0.4, 0.4], [-0.4, 0.5, -W, W], [-L, -L + 0.7, -1.5, 1.5]]) {
          ctx.beginPath(); [Q(r[0], r[2]), Q(r[1], r[2]), Q(r[1], r[3]), Q(r[0], r[3])].forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.fill();
        }
        s.zv = zv;
      }, { layer: 'world' });

      // obloha: termiky (kroužky ve výšce kluzáku a kumulus nad nimi), svislá čára ke stínu, kluzák, šipka k cíli, panel
      unsubS = api.onFrame((ctx, view) => {
        if (!hra.active || !s || s.zv === undefined) return;
        const { sx, ox, oy, cw, ch } = view, now = performance.now(), P = (x, y, z) => { const q = toImg(x, y, z); return [ox + q[0] * sx, oy + q[1] * sx]; };
        const agl = Math.max(0, s.z - gz(s.x, s.y)), hv = agl * VH;
        for (const t of T) {
          const g = gz(t.x, t.y), [X, Y] = P(t.x, t.y, g + hv);
          if (X < -400 || Y < -600 || X > cw + 400 || Y > ch + 400) continue;
          elipsa(ctx, view, t.x, t.y, g + hv, t.r);    // okraj termiky: světlá plocha s přerušovaným obrysem
          ctx.fillStyle = 'rgba(255,255,255,0.1)'; ctx.fill();
          ctx.setLineDash([8, 6]); ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]);
          for (let i = 0; i < 3; i++) {                // tři kroužky stoupají ve smyčce od kraje ke středu
            const f = (now / 3000 + i / 3) % 1;
            elipsa(ctx, view, t.x, t.y, g + hv + f * 25, t.r * (1 - 0.7 * f));
            const al = Math.sin(f * Math.PI);          // tmavý podklad, ať je bílý kroužek vidět i nad loukou a vodou
            ctx.strokeStyle = `rgba(20,26,34,${(0.35 * al).toFixed(2)})`; ctx.lineWidth = 4.5; ctx.stroke();
            ctx.strokeStyle = `rgba(255,255,255,${(0.9 * al).toFixed(2)})`; ctx.lineWidth = 2.5; ctx.stroke();
          }
          const [Xc, Yc] = P(t.x, t.y, g + hv + 70), q = Math.max(3, Math.round(sx * 8 * (0.8 + t.w / 8)));   // pixelový kumulus, větší nad silnější termikou
          for (const [a, b, w, h] of [[-5, -2, 10, 3], [-3, -4, 4, 2], [0, -5, 4, 3], [-7, -1, 3, 2], [4, -2, 4, 2]]) {
            ctx.fillStyle = '#f6f7fa'; ctx.fillRect(Math.round(Xc + a * q), Math.round(Yc + b * q), w * q, h * q);
          }
          ctx.fillStyle = 'rgba(170,180,196,0.9)'; ctx.fillRect(Math.round(Xc - 6 * q), Math.round(Yc + q), 12 * q, q);   // stínovaná spodní hrana
        }
        const g = gz(s.x, s.y), [Xg, Yg] = P(s.x, s.y, g), [X, Y] = P(s.x, s.y, g + hv);
        kluzak(ctx, sx, X, Y, Xg, Yg, s.hdg, BILA);
        const c = CILE[ci];
        if (konec) return;
        if (!s.vTermice && T.length) {                 // mimo termiku bílá šipka s mráčkem k nejbližší
          const t = T.reduce((a, b) => (Math.hypot(b.x - s.x, b.y - s.y) < Math.hypot(a.x - s.x, a.y - s.y) ? b : a));
          const [Xt, Yt] = P(t.x, t.y, gz(t.x, t.y) + hv), a = Math.atan2(Yt - Y, Xt - X);
          if (Math.hypot(Xt - X, Yt - Y) > 90) {
            const Ax = Math.round(X + Math.cos(a) * 84), Ay = Math.round(Y + Math.sin(a) * 84);
            ctx.save(); ctx.translate(Ax, Ay); ctx.rotate(a);
            ctx.fillStyle = '#fff'; ctx.strokeStyle = '#1b1c22'; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(-5, -6); ctx.lineTo(-2, 0); ctx.lineTo(-5, 6); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
            ctx.fillStyle = '#f6f7fa'; ctx.strokeStyle = '#1b1c22';   // pixelový mráček za šipkou
            const Cx = Math.round(Ax - Math.cos(a) * 18), Cy = Math.round(Ay - Math.sin(a) * 18);
            for (const [u, v, w, h] of [[-6, -2, 12, 4], [-3, -5, 6, 3]]) { ctx.fillRect(Cx + u, Cy + v, w, h); ctx.strokeRect(Cx + u - 0.5, Cy + v - 0.5, w + 1, h + 1); }
            ctx.fillRect(Cx - 5, Cy - 1, 10, 2);
          }
        }
        let sip = '';
        if (c) {                                       // šipka k cíli na obrazovce kousek od kluzáku
          const [Xt, Yt] = P(c.x, c.y, gz(c.x, c.y)), a = Math.atan2(Yt - Yg, Xt - Xg);
          sip = SIPKY[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8] || '';
          if (Math.hypot(Xt - Xg, Yt - Yg) > 160) {
            const Ax = X + Math.cos(a) * 46, Ay = Y + Math.sin(a) * 46;
            ctx.save(); ctx.translate(Math.round(Ax), Math.round(Ay)); ctx.rotate(a);
            ctx.fillStyle = '#ffc828'; ctx.strokeStyle = '#1b1c22'; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(-5, -6); ctx.lineTo(-2, 0); ctx.lineTo(-5, 6); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
          }
        }
        if (now < napoveda) return;
        const cil = c ? `Cíl ${ci + 1}/${CILE.length}: ${c.nazev} ${km(Math.hypot(c.x - s.x, c.y - s.y))} ${sip}` : 'Volný let';
        panel(`${now < (s.varuj || 0) ? '⚠ Okraj mapy, zpátky! · ' : now < (s.cil || 0) ? '✓ Cíl splněn! · ' : ''}${cil} · ${body} b.`);
      }, { layer: 'sky' });
    },
    onDestroy() { unsubW?.(); unsubS?.(); },
  });
})();
