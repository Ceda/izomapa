// Doplněk „Měsíc nad vodou“: když je v noci Měsíc nad obzorem, třpytí se na hladině měsíční cesta ve směru k Měsíci.
// Poloha a fáze Měsíce se počítají ze skutečného času (zjednodušené vzorce, přesnost ~1° a pár minut, stačí pro obraz).
// Oblohu mapa nemá (kamera míří šikmo dolů), proto je Měsíc vidět jen na vodě a ve štítku s fází.
// Cesta vychází ze středu obrazovky (pozorovatel) směrem k Měsíci: nízký Měsíc = dlouhá úzká cesta, vysoký = krátká
// a širší, vítr ji rozšíří a rozjiskří, jas podle osvětlené části. Je ilustrační: ze skutečného pohledu od jihozápadu
// by byl odraz vidět, jen když je Měsíc nízko na severovýchodě. Body třpytu jsou v mřížce světa, při posunu mapy neplavou.
// Vyzkoušení: ?mesic=1 v adrese (úplněk 20° nad obzorem na jihovýchodě, hned a bez ohledu na čas a počasí).
(() => {
  const ID = 'mesic';
  const Izomapa = window.Izomapa;
  if (!Izomapa) return;
  const FORCE = new URLSearchParams(location.search).get('mesic') === '1';
  const rnd = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const rad = Math.PI / 180, E = 23.4397 * rad;

  // poloha Měsíce (výška a azimut v radiánech, azimut od severu po směru hodin) a fáze: frac osvětlená část 0–1,
  // phase 0 nov, 0,25 první čtvrť, 0,5 úplněk, 0,75 poslední čtvrť (vzorce podle Astronomical Algorithms, zkráceně)
  function moon(ms, lat, lon) {
    const d = ms / 864e5 - 10957.5;                                    // dny od J2000
    const L = rad * (218.316 + 13.176396 * d), M = rad * (134.963 + 13.064993 * d), F = rad * (93.272 + 13.229350 * d);
    const l = L + rad * 6.289 * Math.sin(M), b = rad * 5.128 * Math.sin(F), dist = 385001 - 20905 * Math.cos(M);
    const ra = Math.atan2(Math.sin(l) * Math.cos(E) - Math.tan(b) * Math.sin(E), Math.cos(l));
    const dec = Math.asin(Math.sin(b) * Math.cos(E) + Math.cos(b) * Math.sin(E) * Math.sin(l));
    const H = rad * (280.16 + 360.9856235 * d) + lon * rad - ra, phi = lat * rad;
    const alt = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
    const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi)) + Math.PI;
    const sM = rad * (357.5291 + 0.98560028 * d), sl = sM + rad * (1.9148 * Math.sin(sM) + 0.02 * Math.sin(2 * sM)) + rad * 102.9372 + Math.PI;
    const sra = Math.atan2(Math.sin(sl) * Math.cos(E), Math.cos(sl)), sdec = Math.asin(Math.sin(E) * Math.sin(sl));
    const el = Math.acos(Math.sin(sdec) * Math.sin(dec) + Math.cos(sdec) * Math.cos(dec) * Math.cos(sra - ra));   // úhel Slunce–Měsíc
    const inc = Math.atan2(149598000 * Math.sin(el), dist - 149598000 * Math.cos(el));
    const ang = Math.atan2(Math.cos(sdec) * Math.sin(sra - ra), Math.sin(sdec) * Math.cos(dec) - Math.cos(sdec) * Math.sin(dec) * Math.cos(sra - ra));
    return { alt, az, frac: (1 + Math.cos(inc)) / 2, phase: 0.5 + 0.5 * inc * (ang < 0 ? -1 : 1) / Math.PI };
  }
  const NAZVY = [[0.03, 'nov'], [0.22, 'dorůstající srpek'], [0.28, 'první čtvrť'], [0.47, 'dorůstá'], [0.53, 'úplněk'],
    [0.72, 'couvá'], [0.78, 'poslední čtvrť'], [0.97, 'ubývající srpek'], [1.01, 'nov']];
  const nazev = (p) => NAZVY.find(([h]) => p < h)[1];
  const ikona = (p) => ['🌑', '🌒', '🌓', '🌔', '🌕', '🌖', '🌗', '🌘'][Math.round(p * 8) % 8];
  // nejbližší východ nebo západ v příštích 24 h (po 10 min, pak půlením), ms nebo null
  function dalsiPrechod(ms, lat, lon) {
    const nad = (t) => moon(t, lat, lon).alt > 0.002, a0 = nad(ms);   // ~0,1°: refrakce a poloměr kotouče zhruba
    for (let t = ms + 6e5; t <= ms + 864e5; t += 6e5) {
      if (nad(t) === a0) continue;
      let lo = t - 6e5, hi = t;
      while (hi - lo > 3e4) { const m = (lo + hi) / 2; if (nad(m) === a0) lo = m; else hi = m; }
      return { ms: hi, vychod: !a0 };
    }
    return null;
  }
  const HM = new Intl.DateTimeFormat('cs-CZ', { timeZone: 'Europe/Prague', hour: 'numeric', minute: '2-digit' });

  Izomapa.registerPlugin(ID, {
    onInit(api) {
      const D = api.getPluginData(ID);
      if (!D || !D.voda?.length) return;
      const cam = api.getCam(), P0 = api.toImg(0, 0, 0), EX = api.toImg(1, 0, 0).map((v, i) => v - P0[i]), EY = api.toImg(0, 1, 0).map((v, i) => v - P0[i]);
      const pxM = (Math.hypot(EX[0], EX[1]) + Math.hypot(EY[0], EY[1])) / 2;   // px mapy na metr
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const r of D.voda) for (const [x, y] of r) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      // střed cesty pevně ve středu největší vodní plochy (podle středu obrazovky by cesta jezdila s mapou)
      const VR = D.voda.reduce((m, r) => (r.length > m.length ? r : m), D.voda[0]), JC = [0, 1].map((i) => VR.reduce((s, q) => s + q[i], 0) / VR.length);
      // maska vody (nejvýš 1024 px) jako u oparu, k břehu slábne jen do 8 m (odraz sahá skoro k břehu)
      const MS = Math.max(2, (x1 - x0) / 1024, (y1 - y0) / 1024), mask = document.createElement('canvas');
      mask.width = Math.ceil((x1 - x0) / MS) + 2; mask.height = Math.ceil((y1 - y0) / MS) + 2;
      {
        const g = mask.getContext('2d'), path = new Path2D();
        for (const r of D.voda) { r.forEach(([x, y], k) => (k ? path.lineTo : path.moveTo).call(path, (x - x0) / MS + 1, (y - y0) / MS + 1)); path.closePath(); }
        g.fillStyle = '#fff'; g.fill(path, 'evenodd');
        g.globalCompositeOperation = 'destination-out'; g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineJoin = 'round';
        for (let k = 4; k >= 1; k--) { g.lineWidth = 2 * 8 * pxM / MS * k / 4; g.stroke(path); }
      }
      const F = document.createElement('canvas'), fg = F.getContext('2d');
      const stitek = document.createElement('div');
      stitek.className = 'mesic-stitek'; stitek.hidden = true;
      stitek.title = 'Fáze a poloha Měsíce nad mapou, spočítané ze skutečného času. Měsíční cesta na vodě je ilustrační.';
      document.body.appendChild(stitek);
      let M = null, tM = 0, txt = '', tTxt = 0;

      api.onFrame((ctx, view) => {
        const now = Date.now();
        if (now - tM > 20000) { M = FORCE ? { alt: 20 * rad, az: 135 * rad, frac: 1, phase: 0.5 } : moon(now, cam.lat0, cam.lon0); tM = now; }
        const noc = FORCE ? 1 : Math.min(1, view.night || 0);
        // štítek: fáze vždy, k tomu výška nebo nejbližší východ/západ (obnova po 1 min, hledání přechodu je dražší)
        if (noc < 0.3) { if (!stitek.hidden) stitek.hidden = true; } else {
          if (now - tTxt > 60000 || !txt) {
            tTxt = now;
            const p = dalsiPrechod(now, cam.lat0, cam.lon0), kdy = p ? `${p.vychod ? 'vychází' : 'zapadá'} ${HM.format(p.ms)}` : '';
            const t = `${ikona(M.phase)} Měsíc: ${nazev(M.phase)}, ${Math.round(M.frac * 100)} %${M.alt > 0 ? '' : ', pod obzorem'}${kdy ? ` · ${kdy}` : ''}`;
            if (t !== txt) stitek.textContent = txt = t;
          }
          stitek.hidden = false;
        }
        if (view.eco && !FORCE) return;
        if (!FORCE && (view.season === 'winter' || view.snowy || view.weather !== 'clear')) return;   // led, déšť, sníh, mlha
        // až za šera: do noci ~0,6 je mapa ještě skoro denní (ztmavení applyTime od 0,35), měsíční cesta na denní vodě vypadá divně
        const altD = M.alt / rad, jas = Math.min(1, (noc - 0.65) / 0.25) * Math.min(1, altD / 3) * (0.25 + 0.75 * M.frac);
        if (jas <= 0.03 || M.frac < 0.06 || view.sx < 0.12) return;
        const { sx, ox, oy, cw, ch } = view, t = view.now / 1000, vitr = view.wind ? view.wind.strength : 0.4;
        // osy pásu ve světě (u k Měsíci, v napříč) a v pixelech mapy na metr
        const ue = Math.sin(M.az), un = Math.cos(M.az), DU = [ue * EX[0] + un * EY[0], ue * EX[1] + un * EY[1]], DV = [un * EX[0] - ue * EY[0], un * EX[1] - ue * EY[1]];
        const L = Math.max(150, Math.min(700, 140 / Math.tan(Math.max(M.alt, 0.05)))), W = 5 + 0.25 * altD + 10 * Math.min(1.5, vitr);   // délka, pološířka v m
        const ax = JC[0] - 0.45 * L * DU[0], ay = JC[1] - 0.45 * L * DU[1], aw = api.imgToWorld(ax, ay), u0 = aw[0] * ue + aw[1] * un, v0 = aw[0] * un - aw[1] * ue;
        // obdélník pásu v px mapy ∩ voda ∩ obrazovka
        let bx0 = 1e9, by0 = 1e9, bx1 = -1e9, by1 = -1e9;
        for (const [a, b] of [[-0.15 * L, -2.5 * W], [-0.15 * L, 2.5 * W], [L, -2.5 * W], [L, 2.5 * W]]) {
          const px = ax + a * DU[0] + b * DV[0], py = ay + a * DU[1] + b * DV[1];
          bx0 = Math.min(bx0, px); by0 = Math.min(by0, py); bx1 = Math.max(bx1, px); by1 = Math.max(by1, py);
        }
        const vx0 = Math.max(x0, bx0, -ox / sx), vy0 = Math.max(y0, by0, -oy / sx), vx1 = Math.min(x1, bx1, (cw - ox) / sx), vy1 = Math.min(y1, by1, (ch - oy) / sx);
        if (vx1 <= vx0 || vy1 <= vy0) return;
        const FS = Math.max(2 / sx, MS / 2);                           // px mapy na pixel plátna: ~2 px obrazovky (pixelový vzhled)
        const fw = Math.min(1024, Math.ceil((vx1 - vx0) / FS)), fh = Math.min(1024, Math.ceil((vy1 - vy0) / FS)), kx = vx1 - vx0, ky = vy1 - vy0;
        if (F.width < fw || F.height < fh) { F.width = Math.max(F.width, fw); F.height = Math.max(F.height, fh); }
        fg.setTransform(1, 0, 0, 1, 0, 0); fg.globalCompositeOperation = 'source-over'; fg.globalAlpha = 1; fg.clearRect(0, 0, fw, fh);
        fg.setTransform(fw / kx, 0, 0, fh / ky, -vx0 * fw / kx, -vy0 * fh / ky);   // kreslí se v px mapy
        // měkká záře pod jiskrami: několik průhledných tahů podél osy
        fg.lineCap = 'round'; fg.strokeStyle = 'rgb(255,244,214)';
        for (let k = 3; k >= 1; k--) {
          fg.globalAlpha = 0.035 * jas; fg.lineWidth = W * k / 1.2 * pxM;
          fg.beginPath(); fg.moveTo(ax + 0.1 * L * DU[0], ay + 0.1 * L * DU[1]); fg.lineTo(ax + 0.85 * L * DU[0], ay + 0.85 * L * DU[1]); fg.stroke();
        }
        // jiskry: mřížka po G m ve světě, v každé buňce jeden bod; svítí podle profilu pásu a bliká skokem (pixelový vzhled)
        const G = Math.max(2, 5 / (pxM * sx)), krok = 2 + 4 * Math.min(1.5, vitr), fill = 0.12 + 0.2 * M.frac;   // jen část buněk svítí, jinak splynou v bílý pruh
        const ka = Math.floor((u0 - 0.15 * L) / G), kb = Math.ceil((u0 + L) / G), ma = Math.floor((v0 - 2.2 * W) / G), mb = Math.ceil((v0 + 2.2 * W) / G);
        if ((kb - ka) * (mb - ma) > 12000) return;                     // pojistka výkonu (velmi oddálený pohled)
        fg.globalAlpha = 1; fg.fillStyle = 'rgb(255,248,226)';
        for (let k = ka; k <= kb; k++) {
          const tu = (k * G - u0) / L;
          if (tu < -0.15 || tu > 1) continue;
          const podel = tu < 0 ? 1 + tu / 0.15 : tu < 0.7 ? 1 : (1 - tu) / 0.3;   // náběh za pozorovatelem, slábne k obzoru
          for (let m = ma; m <= mb; m++) {
            const s = k * 7919 + m * 104729, dv = (m * G - v0) / W, b = podel * Math.exp(-dv * dv) * fill;
            if (b < 0.04) continue;
            if (rnd(s + Math.floor(t * krok + rnd(s) * 8) * 13.7) > b) continue;
            const u = k * G + (rnd(s + 1) - 0.5) * G - u0, v = m * G + (rnd(s + 2) - 0.5) * G - v0;
            const px = ax + u * DU[0] + v * DV[0], py = ay + u * DU[1] + v * DV[1], w = (1 + Math.floor(rnd(s + 3) * 6 * b)) * FS;
            fg.globalAlpha = 0.35 + 0.65 * rnd(s + 4); fg.fillRect(px - w / 2, py, w, FS);
          }
        }
        fg.setTransform(fw / kx, 0, 0, fh / ky, -vx0 * fw / kx, -vy0 * fh / ky);
        fg.globalAlpha = 1; fg.globalCompositeOperation = 'destination-in';
        fg.drawImage(mask, x0 - MS, y0 - MS, mask.width * MS, mask.height * MS);
        ctx.globalAlpha = Math.min(1, 0.35 + 0.65 * jas);
        ctx.drawImage(F, 0, 0, fw, fh, ox + vx0 * sx, oy + vy0 * sx, kx * sx, ky * sx);
        ctx.globalAlpha = 1;
      }, { layer: 'world', priority: -12 });                            // po lodích, pod oparem (mlha -10), kouřem a mraky
    },
  });
})();
