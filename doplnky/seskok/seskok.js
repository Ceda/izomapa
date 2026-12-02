// Doplněk „Seskok z An-2“ (minihra, knihovna minihra): An-2 letí proti větru nad místem seskoků ("dz" z doplňku letiste),
// hráč ve správnou chvíli vyskočí (mezerník), ve volném pádu ho unáší vítr, otevře padák (mezerník; pod 300 m se otevře
// záložní sám a body se půlí) a řídí padák (←→ zatáčka, ↓ brzda, ↑ plný výkon) na kříž. Body podle vzdálenosti dopadu od
// středu kříže, dopad do jezera (doplněk lode) = koupel. Skutečný vítr jako u plachetnic, jinak výchozí. Výšky jsou kvůli
// délce hry snížené (výskok 700 m), kreslí se ve čtvrtině skutečné výšky jako kluzák. Ilustrační hra, jen ve dne a za sucha.
(() => {
  const ID = 'seskok';
  const Izomapa = window.Izomapa;
  if (!Izomapa) return;

  // ---- logika (tests/test-seskok.mjs)
  // s = { faze: letadlo|pad|padak|dole, x, y, z (m nad terénem), vx, vy, vz (klesání), h (směr), zalozni }, W = vítr ve světě (m/s, kam fouká)
  const H0 = 700, V_AN2 = 40, NAJEZD = 900, PRELET = 1200, VPAD = 50, AUTO = 300, OTOC = 0.7;
  // padák: v = rychlost vpřed (m/s), vz = klesání; brzda zpomalí obojí, plný výkon (přední popruhy) zrychlí obojí.
  // Vpřed vždy víc než nejsilnější vítr mapy (6,6 m/s), ať jde na kříž doletět i proti větru.
  const PADAK = { zaklad: { v: 10, vz: 5 }, brzda: { v: 4, vz: 3 }, plny: { v: 13, vz: 6.5 } };
  // nálet An-2 proti větru přes kříž (seskok se dělá proti větru); bez větru od jihozápadu
  const nalet = (dz, W) => {
    const l = Math.hypot(W[0], W[1]), d = l > 0.3 ? [-W[0] / l, -W[1] / l] : [Math.SQRT1_2, Math.SQRT1_2];
    return { x: dz[0] - d[0] * NAJEZD, y: dz[1] - d[1] * NAJEZD, z: H0, h: Math.atan2(d[1], d[0]), vx: d[0] * V_AN2, vy: d[1] * V_AN2, vz: 0, faze: 'letadlo', zalozni: false };
  };
  // stoupavé proudy hodiny `hod` kolem kříže (jako termiky kluzáku, ale silnější: padák klesá ~5 m/s, ve středu termiky
  // stoupá 2–4 m/s, na kraji ještě trochu); 3 termiky 200–450 m od kříže, mimo vodu (voda(x, y) = true) -> [{ x, y, r (70–110 m), w (7–9 m/s) }]
  const hs = (a, b) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
  function termiky(hod, dz, voda = () => false) {
    const out = [];
    for (let i = 0; out.length < 3 && i < 60; i++) {
      const a = (i / 3 + hs(hod, i)) * 2.0944, d = 200 + hs(hod, i + 100) * 250, x = dz[0] + Math.cos(a) * d, y = dz[1] + Math.sin(a) * d;
      if (voda(x, y) || out.some((t) => Math.hypot(t.x - x, t.y - y) < 220)) continue;
      out.push({ x, y, r: 70 + hs(hod, i + 200) * 40, w: 7 + hs(hod, i + 300) * 2 });
    }
    return out;
  }
  // stoupání vzduchu v bodě (m/s): uprostřed termiky w, na nakresleném okraji ještě 0,75 w (víc než klesání padáku), takže
  // uvnitř kruhu se stoupá vždy a hned za ním klesá; nad 1500 m nad terénem slábne (strop hry ~1800 m)
  const stoupani = (T, x, y, z) => {
    let w = 0;
    for (const t of T) { const d = ((x - t.x) ** 2 + (y - t.y) ** 2) / (t.r * t.r); if (d < 1) w += t.w * (1 - 0.25 * d); }
    return w * Math.max(0, Math.min(1, (1800 - z) / 300));
  };
  // krok hry; k = { left, right, up, down } drženo a skok = stisk mezerníku od minula; T = termiky (bez nich jen klesá);
  // vrací událost nebo null
  function krok(s, k, dt, W, dz, T = []) {
    if (s.faze === 'letadlo') {
      s.x += s.vx * dt; s.y += s.vy * dt;
      if (k.skok) { s.faze = 'pad'; s.vz = 0; return 'skok'; }   // vyskočí s rychlostí letadla
      if ((s.x - dz[0]) * Math.cos(s.h) + (s.y - dz[1]) * Math.sin(s.h) > PRELET) { Object.assign(s, nalet(dz, W)); return 'prelet'; }
      return null;
    }
    if (s.faze === 'dole') return null;
    let ev = null;
    if (s.faze === 'pad') {
      s.vz = Math.min(VPAD, s.vz + 9.81 * (1 - (s.vz / VPAD) ** 2) * dt);   // zrychlí na mezní rychlost ~50 m/s
      const f = Math.min(1, dt / 2); s.vx += (W[0] - s.vx) * f; s.vy += (W[1] - s.vy) * f;   // odpor vzduchu: za ~2 s letí s větrem
      if (k.skok || s.z <= AUTO) { s.zalozni = !k.skok; s.faze = 'padak'; ev = s.zalozni ? 'zalozni' : 'padak'; }
    } else {
      // řidičky k.lt, k.rt (0–1, z pultu): rozdíl zatáčí, společná část brzdí; bez nich klávesy (←→ zatáčka, ↓ brzda)
      const an = Number.isFinite(k.lt), br = an ? Math.min(k.lt, k.rt) : k.down ? 1 : 0, tah = an ? k.lt - k.rt : (k.left ? 1 : 0) - (k.right ? 1 : 0);
      const P = br > 0 ? { v: PADAK.zaklad.v + (PADAK.brzda.v - PADAK.zaklad.v) * br, vz: PADAK.zaklad.vz + (PADAK.brzda.vz - PADAK.zaklad.vz) * br } : k.up ? PADAK.plny : PADAK.zaklad;
      s.h += Math.max(-1, Math.min(1, tah)) * OTOC * dt;
      s.bt = br >= 0.7 ? (s.bt || 0) + dt : 0;                       // jak dlouho drží plnou brzdu (podrázek před zemí)
      const f = Math.min(1, dt / 1.2);                               // padák se plní a reaguje asi za sekundu
      s.vz += (P.vz - s.vz) * f;
      const up = stoupani(T, s.x, s.y, s.z);
      for (const t of T) {                                           // přítok do termiky: táhne ke středu o něco silněji než vítr, ať z ní kroužícího neodfoukne (hra, jako kluzák)
        const dx = t.x - s.x, dy = t.y - s.y, d = Math.hypot(dx, dy), p = 1.5 + Math.hypot(W[0], W[1]);
        if (d > 3 && d < t.r) { s.x += dx / d * p * dt; s.y += dy / d * p * dt; }
      }
      if (up > 0) { s.vz -= up * f; s.zisk = (s.zisk || 0) + Math.max(0, up - P.vz) * dt; }   // zisk: nastoupané metry (body navíc)
      s.vx += (Math.cos(s.h) * P.v + W[0] - s.vx) * f; s.vy += (Math.sin(s.h) * P.v + W[1] - s.vy) * f;
    }
    s.x += s.vx * dt; s.y += s.vy * dt; s.z -= s.vz * dt;
    if (s.z <= 0) {                                                  // měkké přistání: plná brzda zatažená až v posledních ~3 s (podrázek), ne celý sestup
      s.mekke = s.faze === 'padak' && s.bt > 0.3 && s.bt < 3;
      s.z = 0; s.faze = 'dole'; s.vx = s.vy = s.vz = 0; ev = 'dopad';
    }
    return ev;
  }
  // body podle vzdálenosti dopadu od středu kříže (m): střed 100, za 150 m nic; záložní padák půlí, voda nic, měkké přistání +10,
  // nastoupané metry v termikách +1 b. za 20 m (nejvýš 50), jen když dopad do kříže boduje
  const body = (d, zalozni, voda, mekke, zisk = 0) => {
    if (voda) return 0; let b = Math.max(0, Math.round(100 * (1 - d / 150))); if (zalozni) b = Math.round(b / 2);
    return b ? b + (mekke ? 10 : 0) + Math.min(50, Math.floor(zisk / 20)) : 0;
  };
  // ---- hra

  const VH = 0.25, NDIR = 48;                          // kreslí se ve čtvrtině výšky (jako kluzák), ať je na obrazovce i stín a kříž
  const SUNV = (() => { const v = [0.38, -0.68, 0.62], n = Math.hypot(...v); return v.map((q) => q / n); })();
  const lit = (rgb, d) => { const f = (0.62 + 0.42 * Math.max(0, d)) / 0.88; return `rgb(${rgb.map((q) => Math.min(255, Math.round(q * f))).join(',')})`; };
  const SIPKY = ['→', '↗', '↑', '↖', '←', '↙', '↓', '↘'];
  const sipka = (dx, dy) => SIPKY[((Math.round(Math.atan2(-dy, dx) / (Math.PI / 4)) % 8) + 8) % 8];   // směr na obrazovce (y dolů)
  const PADAK_BARVY = ['#e8402a', '#f2c230', '#2f6fd1'];
  const CIZI = 'rgb(138,76,196)', CIZI_PADAK = ['#8a4cc4', '#c7a6e6', '#5e3290'];   // jiní živí hráči fialově

  let unsubW = null, unsubS = null;
  Izomapa.registerPlugin(ID, {
    onInit(api) {
      const L = api.getPluginData('letiste'), lib = api.getLib('minihra');
      if (!lib) return;
      const zivi = api.getLib('zivi_hraci');               // živí hráči (doplněk zivi_hraci), bez něj sólo
      const toImg = api.toImg, gz = api.gz, cam = api.getCam(), DZ = L?.dz ? api.latLonToWorld(L.dz[0], L.dz[1]) : null;   // bez dz hra není dostupná
      let WD = [0.7071, -0.7071], windSt = 1, SW = [1, 0];   // jako plachetnice: WD = kam vítr fouká ve světě, síla 1 ≈ 3 m/s, SW na obrazovce
      const setWind = (w) => {
        if (!w || !Number.isFinite(w.strength) || !Number.isFinite(w.dx) || !Number.isFinite(w.dy)) return;
        windSt = w.strength; SW = [w.dx, w.dy]; const a = w.dx / 0.7071, c = -w.dy / 0.3536, e = (a + c) / 2, nn = (c - a) / 2, l = Math.hypot(e, nn); if (l > 1e-6) WD = [e / l, nn / l];
      };
      const vitr = () => [WD[0] * windSt * 3, WD[1] * windSt * 3];
      let s = null, vysl = null, text = '', rada = '', kl = 0, kr = 0;
      const radit = (t) => { if (t !== rada) hra.hint(rada = t); };
      const NAP = 'Skoč nad křížem, otevři padák a řidičkami doleť na kříž. Těsně nad zemí obě dolů = měkké přistání. Klávesy ←→ řidičky, ↓ obě, ↑ plný výkon, mezerník skok a padák.';
      let T = [];
      const novy = () => { zivi?.konec(); T = termiky(Math.floor(Date.now() / 3600e3), DZ, (x, y) => !!api.getLib('lode')?.voda?.inside(x, y)); s = nalet(DZ, vitr()); vysl = null; text = ''; rada = ''; kl = kr = 0; };   // nový nálet: ostatním zmizí, skok na start server nebere za podvod
      const hra = lib.create(api, {
        id: ID, ikona: '🪂', nazev: 'Seskok z An-2', napoveda: NAP,
        zebricek: { fmt: (v) => `${v} b` },
        popis: () => { const b = hra.best(); return `Seskok padákem na kříž letiště, vítr tě unáší. Ilustrační hra.${b ? ` Rekord ${b} b.` : ''}`; },
        kdy: DZ ? 'Jen ve dne, bez deště, sněhu a mlhy.' : 'Potřebuje místo seskoků (dz) v doplňku letiste.',
        dostupna: () => { const e = api.getEnvironment(); return !!DZ && e.night < 0.5 && !['rain', 'snow', 'fog'].includes(e.weather); },
        souhrn: () => (vysl ? `${vysl.b} b., rekord ${hra.best()} b.` : ''),
        onStart() { s = null; vysl = null; },          // nálet se postaví v prvním snímku, až je známý skutečný vítr
        onStop() { s = null; zivi?.konec(); for (const k in pid) { pid[k] = null; rid[k] = 0; } },
      });

      // vlastní pult jako u kluzáku: dvě řidičky (táhnout dolů: jedna zatáčí, obě brzdí, těsně nad zemí podrážka),
      // výškoměr (jedna otáčka = 1000 m, červeně pod 300 m, kde se otevře záložní) a velké tlačítko podle fáze; klávesy fungují dál
      const div = (css) => { const e = document.createElement('div'); e.style.cssText = css; return e; };
      const pult = div('display:flex;justify-content:center;align-items:center;gap:6px;touch-action:none');
      pult.classList.add('minihra-rada');   // telefon: jedna řada, knihovna ji zmenší na šířku panelu
      const rid = { l: 0, r: 0 }, pid = { l: null, r: null }, knob = {};
      const ridicka = (k, popis) => {
        const t = div('position:relative;width:44px;height:80px;flex:none;background:#1b2233;border:2px solid #6b7488;cursor:grab;touch-action:none;'
          + 'background-image:linear-gradient(#3a4356,#3a4356);background-size:2px 100%;background-position:center;background-repeat:no-repeat');
        t.setAttribute('role', 'slider'); t.setAttribute('aria-label', popis); t.setAttribute('aria-valuemin', '0'); t.setAttribute('aria-valuemax', '100'); t.title = `${popis}: táhni dolů`;
        const z = div('position:absolute;left:0;right:0;bottom:2px;text-align:center;font:9px/12px var(--display, monospace);color:#6b7488;pointer-events:none'); z.textContent = k === 'l' ? 'L' : 'P';
        const kn = knob[k] = div('position:absolute;left:10px;top:2px;width:20px;height:16px;background:#f07a1e;border:2px solid #1b1c22;box-shadow:inset -3px -3px 0 #b4561a,inset 3px 3px 0 #ffb070;pointer-events:none');
        t.append(z, kn);
        const tah = (e) => { const r = t.getBoundingClientRect(); rid[k] = Math.max(0, Math.min(1, (e.clientY - r.top - 10) / (r.height - 34))); };
        t.addEventListener('pointerdown', (e) => { if (pid[k] !== null) return; e.preventDefault(); pid[k] = e.pointerId; try { t.setPointerCapture(e.pointerId); } catch {} tah(e); });
        t.addEventListener('pointermove', (e) => { if (e.pointerId === pid[k]) tah(e); });
        for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) t.addEventListener(ev, (e) => { if (e.pointerId === pid[k]) { pid[k] = null; rid[k] = 0; } });   // puštěná řidička vyjede nahoru
        t.addEventListener('contextmenu', (e) => e.preventDefault());
        return t;
      };
      const tL = ridicka('l', 'Levá řidička'), tR = ridicka('r', 'Pravá řidička');
      const ryska = Array.from({ length: 10 }, (_, i) => { const r = i / 10 * Math.PI * 2;
        return `<line x1="${30 + 21 * Math.sin(r)}" y1="${30 - 21 * Math.cos(r)}" x2="${30 + 26 * Math.sin(r)}" y2="${30 - 26 * Math.cos(r)}" stroke="#d9dde5" stroke-width="${i ? 1 : 2}"/>`
          + `<text x="${30 + 15 * Math.sin(r)}" y="${32.5 - 15 * Math.cos(r)}" text-anchor="middle" font-size="6" fill="#a9b3c4" font-family="monospace">${i}</text>`; }).join('');
      const R0 = 24, bod = (f) => `${(30 + R0 * Math.sin(f * 6.2832)).toFixed(1)} ${(30 - R0 * Math.cos(f * 6.2832)).toFixed(1)}`;
      const vys = div('line-height:0;flex:none'); vys.setAttribute('role', 'img'); vys.title = 'Výškoměr: jedna otáčka = 1000 m, červeně pod 300 m (záložní padák)';
      vys.innerHTML = `<svg viewBox="0 0 60 60" width="72" height="72"><circle cx="30" cy="30" r="28" fill="#1b2233" stroke="#6b7488" stroke-width="2"/>`
        + `<path d="M${bod(0)} A${R0} ${R0} 0 0 1 ${bod(AUTO / 1000)}" fill="none" stroke="#e0503c" stroke-width="4"/>${ryska}`
        + '<g><line x1="30" y1="30" x2="30" y2="8" stroke="#ffd640" stroke-width="2.5"/><circle cx="30" cy="30" r="3" fill="#ffd640"/></g></svg>';
      const rucka = vys.querySelector('g'), cisla = div('display:grid;gap:4px;padding:5px 7px;background:#1b2233;border:2px solid #6b7488;font:500 .8rem var(--display, monospace);color:#d9dde5;white-space:nowrap');
      const hTxt = document.createElement('b'), vTxt = document.createElement('span'), kTxt = document.createElement('span');
      cisla.append(hTxt, vTxt, kTxt);
      const akce = document.createElement('button'); akce.type = 'button'; akce.className = 'px-btn'; akce.style.cssText = 'width:92px;min-width:0;min-height:56px;padding:4px 6px;font-size:.85rem;line-height:1.2;white-space:normal';   // dvouřádkové, ať se pult vejde do 460 px
      akce.addEventListener('click', () => { hra.drz('action', true); hra.drz('action', false); });
      pult.append(tL, vys, cisla, tR, akce); hra.ovladani(pult);
      let pStr = '';
      function ukazPult(rl, rr) {                        // DOM jen při změně
        const z = s ? Math.max(0, Math.round(s.z)) : 0, f = s?.faze || 'letadlo';
        const st = `${Math.round(rl * 20)}|${Math.round(rr * 20)}|${z}|${f}|${s ? Math.round(s.vz) : 0}|${s ? Math.round(Math.hypot(s.vx, s.vy)) : 0}`;
        if (st === pStr) return;
        pStr = st;
        knob.l.style.transform = `translateY(${Math.round(rl * 46)}px)`; knob.r.style.transform = `translateY(${Math.round(rr * 46)}px)`;
        tL.setAttribute('aria-valuenow', Math.round(rl * 100)); tR.setAttribute('aria-valuenow', Math.round(rr * 100));
        rucka.setAttribute('transform', `rotate(${(z / 1000 * 360).toFixed(1)} 30 30)`);
        hTxt.textContent = `${z} m`; hTxt.style.color = f === 'pad' && z < AUTO + 150 ? '#ff7a62' : '#d9dde5';
        vTxt.textContent = s && s.vz < -0.4 ? `stoupá ${Math.round(-s.vz)} m/s` : `klesá ${s ? Math.round(s.vz) : 0} m/s`; kTxt.textContent = `vpřed ${s ? Math.round(Math.hypot(s.vx, s.vy) * 3.6) : 0} km/h`;
        vys.setAttribute('aria-label', `Výškoměr ${z} m`);
        akce.textContent = f === 'letadlo' ? '🪂 Skočit' : f === 'pad' ? 'Otevřít padák' : f === 'dole' ? '↺ Další seskok' : '';
        akce.hidden = f === 'padak'; tL.style.filter = tR.style.filter = f === 'padak' ? '' : 'brightness(.6)';   // opacity prosvítala terénem: pravá řidička vypadala bledší než levá
      }

      const SPR = new Map();
      function sprite(k) {                            // An-2 z kvádrů stínovaných sluncem, obrys 1 px (shortcut: zjednodušená kopie z letiste.js, ten kresbu nezveřejňuje)
        if (SPR.has(k)) return SPR.get(k);
        const a = k / NDIR * Math.PI * 2, fx = Math.cos(a), fy = Math.sin(a), sxv = -fy, syv = fx;
        const O = toImg(0, 0, 0), R = (p, q, h) => { const r = toImg(fx * p + sxv * q, fy * p + syv * q, h); return [r[0] - O[0], r[1] - O[1]]; };
        const faces = [], vis = (nx, ny) => nx + ny < 0, sun = (nx, ny, nz) => nx * SUNV[0] + ny * SUNV[1] + nz * SUNV[2];
        const box = (s0, s1, t0, t1, z0, z1, rgb) => {
          for (const [nx, ny, P0, P1] of [[fx, fy, [s1, t0], [s1, t1]], [-fx, -fy, [s0, t1], [s0, t0]], [sxv, syv, [s1, t1], [s0, t1]], [-sxv, -syv, [s0, t0], [s1, t0]]])
            if (vis(nx, ny)) faces.push([[R(P0[0], P0[1], z0), R(P1[0], P1[1], z0), R(P1[0], P1[1], z1), R(P0[0], P0[1], z1)], lit(rgb, sun(nx, ny, 0)), (z0 + z1) / 2]);
          faces.push([[R(s0, t0, z1), R(s1, t0, z1), R(s1, t1, z1), R(s0, t1, z1)], lit(rgb, sun(0, 0, 1)), z1]);
        };
        const C = [178, 184, 180], S = [214, 64, 40], GL = [64, 84, 108], DK = [44, 46, 50];
        box(-6.3, -2.5, -0.4, 0.4, 1.2, 2.0, C);                                              // zadní trup
        box(0.2, 2.2, -7.1, 7.1, 0.7, 0.85, C);                                               // dolní křídlo 14,2 m
        box(-2.5, 5.1, -0.75, 0.75, 0.6, 2.2, C);                                             // trup
        box(4.0, 5.0, -0.6, 0.6, 2.2, 2.5, GL);                                               // kabina
        box(5.1, 6.3, -0.7, 0.7, 0.7, 2.1, DK);                                               // hvězdicový motor
        box(-6.3, -5.1, -2.4, 2.4, 1.9, 2.0, C);                                              // vodorovná ocasní plocha
        box(-6.3, -4.9, -0.08, 0.08, 2.0, 4.2, C); box(-6.3, -4.9, -0.09, 0.09, 3.4, 3.8, S);   // kýlovka s pruhem
        box(0.6, 2.8, -9.1, 9.1, 3.1, 3.25, C);                                               // horní křídlo 18,2 m
        box(0.6, 2.8, -9.1, -8.0, 3.11, 3.26, S); box(0.6, 2.8, 8.0, 9.1, 3.11, 3.26, S);     // červené konce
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
        const spr = { c: cv, x0, y0 }; SPR.set(k, spr); return spr;
      }
      const an2 = (ctx, sx, X, Y, h) => {              // An-2 v (X, Y) na obrazovce s kurzem h
        const k = ((Math.round(h / (Math.PI * 2) * NDIR) % NDIR) + NDIR) % NDIR, spr = sprite(k), sc = Math.max(sx, 60 / spr.c.width);
        ctx.drawImage(spr.c, Math.round(X + spr.x0 * sc), Math.round(Y + spr.y0 * sc), Math.round(spr.c.width * sc), Math.round(spr.c.height * sc));
      };
      // parašutista ve výšce zv (faze pad nebo padak, i dole bez padáku); br = brzda (odtoková hrana níž), barvy komor padáku, telo = barva kombinézy
      const skokan = (ctx, view, x, y, zv, h, faze, br, barvy, telo) => {
        const { sx, ox, oy } = view, P = (x, y, z) => { const q = toImg(x, y, z); return [ox + q[0] * sx, oy + q[1] * sx]; };
        const [X, Y] = P(x, y, zv), Xr = Math.round(X), Yr = Math.round(Y), q = Math.max(2, Math.round(sx * 1.6));
        if (faze === 'padak') {
          // padák křídlo 9 × 3,5 m: vrchlík klenutý přes rozpětí (kraje o 1,6 m níž a dovnitř), profil s tlustou náběžnou hranou
          // a otevřenými komorami vpředu, 7 komor ve třech barvách se švy, odtoková hrana stažená řidičkou na její straně
          const c = Math.cos(h), e = Math.sin(h), zc = zv + 6.5, N = 9, SP = 4.5;
          const K = (p, t, z) => P(x + c * p - e * t, y + e * p + c * t, z);
          const obl = (u) => { const a = u * 1.05; return [Math.sin(a) / Math.sin(1.05) * SP, (Math.cos(a) - 1) / (1 - Math.cos(1.05)) * 1.6]; };   // u −1…1 → (t, dz)
          const PRO = [[1.7, 0], [1.2, 0.32], [0, 0.4], [-1.9, 0]];   // profil podél tětivy: (p, výška nad spodní plochou)
          const zad = (u) => (u > 0 ? br[0] : br[1]) * Math.abs(u) * 1.4;   // levá strana (t > 0) je levá řidička
          const bodU = (u, i, spod) => { const [t, dz] = obl(u), [pp, hh] = PRO[i], st = i === 3 ? zad(u) : 0; return K(pp, t, zc + dz - st + (spod ? 0 : hh)); };
          const poly = (pts, f) => { ctx.fillStyle = f; ctx.beginPath(); pts.forEach(([X, Y], j) => (j ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y))); ctx.closePath(); ctx.fill(); };
          const tm = (col, k) => { const n = parseInt(col.slice(1), 16); return `rgb(${[n >> 16, (n >> 8) & 255, n & 255].map((q) => Math.round(q * k)).join(',')})`; };
          const kom = Array.from({ length: N }, (_, i) => [-1 + 2 * i / N, -1 + 2 * (i + 1) / N, barvy[Math.abs(i - 4) % 3]]);
          // spodní plocha a ústí komor (vidět zpředu a zespodu), pak horní plocha po pásech profilu, nakonec švy
          for (const [u0, u1, col] of kom) poly([bodU(u0, 0, true), bodU(u1, 0, true), bodU(u1, 3, true), bodU(u0, 3, true)], tm(col, 0.62));
          for (const [u0, u1, col] of kom) {
            const fp = (pts, k) => poly(pts, tm(col, k));
            fp([bodU(u0, 0, true), bodU(u1, 0, true), bodU(u1, 0, false), bodU(u0, 0, false)], 0.42);                // ústí komory
            fp([bodU(u0, 0, false), bodU(u1, 0, false), bodU(u1, 1, false), bodU(u0, 1, false)], 1.08);              // náběžná hrana
            fp([bodU(u0, 1, false), bodU(u1, 1, false), bodU(u1, 2, false), bodU(u0, 2, false)], 1);
            fp([bodU(u0, 2, false), bodU(u1, 2, false), bodU(u1, 3, false), bodU(u0, 3, false)], 0.86);              // zadní část ve stínu
          }
          ctx.strokeStyle = 'rgba(20,20,26,0.55)'; ctx.lineWidth = 1; ctx.beginPath();
          for (let i = 0; i <= N; i++) { const u = -1 + 2 * i / N; [0, 1, 2, 3].forEach((j) => { const [X, Y] = bodU(u, j, false); j ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }); }
          ctx.stroke();
          // šňůry: od spodní plochy ve čtyřech řadách k popruhům, řidičky od odtokové hrany
          ctx.strokeStyle = 'rgba(30,30,36,0.7)'; ctx.beginPath();
          for (const u of [-1, -0.55, 0.55, 1]) for (const j of [0, 2]) { const [X, Y] = bodU(u, j, true); ctx.moveTo(X, Y); ctx.lineTo(Xr + (u > 0 ? -1 : 1), Yr - 3 * q); }
          ctx.stroke();
          ctx.strokeStyle = '#f07a1e'; ctx.beginPath();
          for (const u of [-1, 1]) { const [X, Y] = bodU(u, 3, true); ctx.moveTo(X, Y); ctx.lineTo(Xr, Yr - 2 * q); }
          ctx.stroke();
        }
        // parašutista po bodech: ve volném pádu roztažené ruce a nohy, pod padákem visí
        ctx.fillStyle = telo; ctx.fillRect(Xr - q, Yr - 3 * q, 2 * q, 2 * q);
        if (faze === 'pad') { ctx.fillRect(Xr - 3 * q, Yr - 3 * q, 6 * q, q); ctx.fillRect(Xr - 2 * q, Yr - q, q, 2 * q); ctx.fillRect(Xr + q, Yr - q, q, 2 * q); }
        else { ctx.fillRect(Xr - q, Yr - q, q, q * 2); ctx.fillRect(Xr, Yr - q, q, q * 2); }
        ctx.fillStyle = '#e8b894'; ctx.fillRect(Xr - q / 2, Yr - 4 * q, q, q);
      };
      // cizí skokan (živí hráči): An-2, nebo fialový parašutista; výšku mezi zprávami dopočítá z klesání, kreslí ve čtvrtině jako vlastní
      zivi?.registrujKresleni(ID, (ctx, view, h) => {
        const e = h.extra || {}, dt = Math.min(12, Math.max(0, Date.now() - h.t) / 1000), z = Math.max(0, (+e.z || 0) - (+e.vz || 0) * dt) * VH, zv = gz(h.x, h.y) + z;
        if (e.f === 'letadlo') { const p = toImg(h.x, h.y, zv); ctx.filter = 'sepia(1) saturate(3) hue-rotate(225deg)'; an2(ctx, view.sx, view.ox + p[0] * view.sx, view.oy + p[1] * view.sx, h.smer); return z + 5; }
        const padak = e.f === 'padak';
        skokan(ctx, view, h.x, h.y, zv, Number.isFinite(e.h) ? e.h : h.smer, padak ? 'padak' : 'pad', [0, 0], CIZI_PADAK, CIZI);
        return z + (padak ? 8 : 3);
      });
      const elipsa = (ctx, view, x, y, z, r) => {     // kruh na zemi (v izometrii elipsa) jako cesta plátna
        const { sx, ox, oy } = view, c = toImg(x, y, z), ux = toImg(x + r, y, z), uy = toImg(x, y + r, z);
        ctx.save(); ctx.translate(ox + c[0] * sx, oy + c[1] * sx);
        ctx.transform((ux[0] - c[0]) * sx, (ux[1] - c[1]) * sx, (uy[0] - c[0]) * sx, (uy[1] - c[1]) * sx, 0, 0);
        ctx.beginPath(); ctx.arc(0, 0, 1, 0, 6.2832); ctx.restore();
      };

      // země: krok hry, kroužky 50 a 100 m (67 a 33 b.), kříž a stín padáku nebo letadla
      unsubW = api.onFrame((ctx, view) => {
        if (!hra.active) return;
        const dt = Math.min(0.1, view.dt || 0), skok = hra.pressed('action');
        setWind(view.wind);
        if (!s) {
          novy();
          const [ix, iy] = toImg(s.x, s.y, gz(s.x, s.y) + H0 * VH * 0.6);
          api.panTo(ix, iy, cam.w * cam.mpp / (420 * (0.35 + H0 * 0.0009) / 0.45), false);   // start ve stejném zoomu, jaký pak drží zoomM podle výšky
        } else if (s.faze === 'dole') { if (skok) novy(); } else {
          const k = hra.keys, sm = Math.min(1, dt * 4);
          kl += ((k.left || k.down ? 1 : 0) - kl) * sm; kr += ((k.right || k.down ? 1 : 0) - kr) * sm;   // klávesy táhnou řidičku plynule
          const lt = Math.max(rid.l, kl), rt = Math.max(rid.r, kr);
          const ev = krok(s, { up: k.up, lt, rt, skok }, dt, vitr(), DZ, T);
          if (ev === 'prelet') { s.msg = ['Přelet! An-2 to zkusí znovu.', performance.now() + 2500]; zivi?.konec(); }   // letadlo skočí zpátky na nájezd
          if (ev === 'zalozni') s.msg = ['Záložní padák! Body se půlí.', performance.now() + 3000];
          if (ev === 'dopad') {
            const d = Math.hypot(s.x - DZ[0], s.y - DZ[1]), voda = !!api.getLib('lode')?.voda?.inside(s.x, s.y), b = body(d, s.zalozni, voda, s.mekke, s.zisk);
            vysl = { b, d, voda, zisk: Math.min(50, Math.floor((s.zisk || 0) / 20)), best: hra.best(b) };
            if (b > 0) hra.vysledek(b);
            zivi?.konec();
          }
          // ostatním: vodorovný kurz a rychlost, fáze, výška po 10 m a klesání (výšku mezi zprávami dopočítají), natočení padáku
          else if (zivi) { const v = Math.hypot(s.vx, s.vy); zivi.posli({ hra: ID, x: s.x, y: s.y, smer: v > 0.3 ? Math.atan2(s.vy, s.vx) : s.h, v: Math.min(59, v), extra: { f: s.faze, z: Math.round(s.z / 10) * 10, vz: Math.round(s.vz), ...(s.faze === 'padak' && { h: Math.round(s.h * 4) / 4 }) } }); }
        }
        const { sx, ox, oy } = view, P = (x, y, z) => { const q = toImg(x, y, z); return [ox + q[0] * sx, oy + q[1] * sx]; };
        const gd = gz(DZ[0], DZ[1]);
        for (const [r, al] of [[50, 0.5], [100, 0.4]]) {
          elipsa(ctx, view, DZ[0], DZ[1], gd, r); ctx.setLineDash([6, 4]); ctx.strokeStyle = `rgba(255,255,255,${al})`; ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]);
        }
        const pl = (pts, c) => { ctx.fillStyle = c; ctx.beginPath(); pts.forEach(([x, y], i) => { const [X, Y] = P(DZ[0] + x, DZ[1] + y, gd); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }); ctx.closePath(); ctx.fill(); };
        for (const [c, w, l] of [['#1b1c22', 2.2, 13], ['#f07a1e', 1.5, 12]]) { pl([[-l, -w], [l, -w], [l, w], [-l, w]], c); pl([[-w, -l], [w, -l], [w, l], [-w, l]], c); }   // oranžový kříž s obrysem
        elipsa(ctx, view, DZ[0], DZ[1], gd, 2.5); ctx.fillStyle = '#f6f6f0'; ctx.fill();                                                   // bílý střed
        const g = gz(s.x, s.y);
        if (s.faze === 'padak' || s.faze === 'letadlo') {   // stín: obdélník padáku nebo křídla na terénu
          const [a, b] = s.faze === 'letadlo' ? [1.5, 9] : [1.6, 4.5], c = Math.cos(s.h), e = Math.sin(s.h);
          ctx.fillStyle = 'rgba(20,26,30,0.3)'; ctx.beginPath();
          [[-a, -b], [a, -b], [a, b], [-a, b]].forEach(([p, q], i) => { const [X, Y] = P(s.x + c * p - e * q, s.y + e * p + c * q, g); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); });
          ctx.fill();
        }
      }, { layer: 'world' });

      // obloha: letadlo, parašutista s padákem, svislá čára ke stínu, šipka ke kříži a panel
      unsubS = api.onFrame((ctx, view) => {
        if (!hra.active || !s) return;
        const { sx, ox, oy, cw, ch } = view, now = performance.now(), P = (x, y, z) => { const q = toImg(x, y, z); return [ox + q[0] * sx, oy + q[1] * sx]; };
        const g = gz(s.x, s.y), zv = g + s.z * VH, [Xg, Yg] = P(s.x, s.y, g), [X, Y] = P(s.x, s.y, zv);
        hra.follow(s.x, s.y, g + s.z * VH * 0.6, hra.zoomM(Math.min(1.5, 0.35 + s.z * 0.0009), Math.min(0.1, view.dt || 0)));   // výš = víc mapy (700 m ≈ 1 m/px), u země blíž na podrážku
        if (s.faze !== 'dole') for (const t of T) {      // termiky: kroužky ve výšce skokana stoupají ke středu, nad nimi kumulus
          const gt = gz(t.x, t.y), ht = gt + s.z * VH, [Xt, Yt] = P(t.x, t.y, ht), uvnitr = Math.hypot(s.x - t.x, s.y - t.y) < t.r;
          if (Xt < -300 || Yt < -500 || Xt > cw + 300 || Yt > ch + 300) continue;
          elipsa(ctx, view, t.x, t.y, ht, t.r); ctx.fillStyle = uvnitr ? 'rgba(120,230,120,0.16)' : 'rgba(255,255,255,0.1)'; ctx.fill();
          ctx.setLineDash([8, 6]); ctx.strokeStyle = uvnitr ? 'rgba(140,240,140,0.9)' : 'rgba(255,255,255,0.7)'; ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]);
          for (let i = 0; i < 3; i++) {
            const f = (now / 3000 + i / 3) % 1, al = Math.sin(f * Math.PI);
            elipsa(ctx, view, t.x, t.y, ht + f * 20, t.r * (1 - 0.7 * f));
            ctx.strokeStyle = `rgba(20,26,34,${(0.35 * al).toFixed(2)})`; ctx.lineWidth = 4.5; ctx.stroke();
            ctx.strokeStyle = `rgba(255,255,255,${(0.9 * al).toFixed(2)})`; ctx.lineWidth = 2.5; ctx.stroke();
          }
          const [Xc, Yc] = P(t.x, t.y, ht + 6), qc = Math.max(3, Math.round(sx * 6));
          for (const [a, b, w, h] of [[-5, -2, 10, 3], [-3, -4, 4, 2], [0, -5, 4, 3], [-7, -1, 3, 2], [4, -2, 4, 2]]) { ctx.fillStyle = '#f6f7fa'; ctx.fillRect(Math.round(Xc + a * qc), Math.round(Yc + b * qc), w * qc, h * qc); }
          ctx.fillStyle = 'rgba(170,180,196,0.9)'; ctx.fillRect(Math.round(Xc - 6 * qc), Math.round(Yc + qc), 12 * qc, qc);
        }
        if (s.faze === 'padak' && T.length && stoupani(T, s.x, s.y, s.z) <= 0) {   // mimo termiku bílá šipka s mráčkem k nejbližší (jako kluzák)
          const t = T.reduce((a, b) => (Math.hypot(b.x - s.x, b.y - s.y) < Math.hypot(a.x - s.x, a.y - s.y) ? b : a));
          const [Xs, Ys] = P(s.x, s.y, g + s.z * VH), [Xt, Yt] = P(t.x, t.y, gz(t.x, t.y) + s.z * VH), a = Math.atan2(Yt - Ys, Xt - Xs);
          if (Math.hypot(Xt - Xs, Yt - Ys) > 90) {
            const Ax = Math.round(Xs + Math.cos(a) * 70), Ay = Math.round(Ys + Math.sin(a) * 70);
            ctx.save(); ctx.translate(Ax, Ay); ctx.rotate(a); ctx.fillStyle = '#fff'; ctx.strokeStyle = '#1b1c22'; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(-5, -6); ctx.lineTo(-2, 0); ctx.lineTo(-5, 6); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
            const Cx = Math.round(Ax - Math.cos(a) * 16), Cy = Math.round(Ay - Math.sin(a) * 16);
            ctx.fillStyle = '#f6f7fa'; ctx.fillRect(Cx - 6, Cy - 2, 12, 4); ctx.fillRect(Cx - 3, Cy - 5, 6, 3); ctx.strokeStyle = '#1b1c22'; ctx.strokeRect(Cx - 6.5, Cy - 2.5, 13, 5);
          }
        }
        if (s.faze !== 'dole') {
          ctx.strokeStyle = 'rgba(40,44,52,0.45)'; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
          ctx.beginPath(); ctx.moveTo(Math.round(X) + 0.5, Y); ctx.lineTo(Math.round(Xg) + 0.5, Yg); ctx.stroke(); ctx.setLineDash([]);
        }
        const q = Math.max(2, Math.round(sx * 1.6));
        if (s.faze === 'letadlo') an2(ctx, sx, X, Y, s.h);
        else {
          skokan(ctx, view, s.x, s.y, zv, s.h, s.faze, [Math.max(rid.l, kl), Math.max(rid.r, kr)], PADAK_BARVY, '#2f6fd1');   // řidičky stáhnou odtokovou hranu
          if (s.faze === 'dole' && !vysl?.voda) { ctx.fillStyle = PADAK_BARVY[0]; ctx.fillRect(Math.round(X) + 2 * q, Math.round(Y), 6 * q, q); }   // složený padák na zemi
        }
        // šipka na okraji obrazovky ke kříži, když není vidět
        const [TX, TY] = P(DZ[0], DZ[1], gz(DZ[0], DZ[1])), dzD = Math.round(Math.hypot(DZ[0] - s.x, DZ[1] - s.y)), MG = 40;
        if (TX < 0 || TY < 0 || TX > cw || TY > ch) {
          const cx = cw / 2, cy = ch / 2, dx = TX - cx, dy = TY - cy, kk = Math.min((cx - MG) / Math.abs(dx || 1e-6), (cy - MG) / Math.abs(dy || 1e-6));
          const Ax = Math.round(cx + dx * kk), Ay = Math.round(cy + dy * kk), an = Math.atan2(dy, dx);
          ctx.save(); ctx.translate(Ax, Ay); ctx.rotate(an);
          ctx.fillStyle = '#f07a1e'; ctx.strokeStyle = '#1b1c22'; ctx.lineWidth = 2; ctx.beginPath();
          ctx.moveTo(16, 0); ctx.lineTo(-8, -11); ctx.lineTo(-3, 0); ctx.lineTo(-8, 11); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
        }
        const vt = `vítr ${(windSt * 3).toFixed(1).replace('.', ',')} m/s ${sipka(SW[0], SW[1])}`, kriz = `kříž ${dzD} m ${sipka(TX - Xg, TY - Yg)}`, h = `výška ${Math.round(s.z)} m`;
        const zpr = s.msg && now < s.msg[1] ? s.msg[0] + ' · ' : '';
        let t;
        if (s.faze === 'letadlo') { t = `${zpr}An-2 · ${kriz} · ${vt}`; radit('Skoč (mezerník), až budeš nad křížem; v silném větru až za ním, vítr tě přinese zpátky.'); }
        else if (s.faze === 'pad') { t = `Volný pád · ${h} · ${vt}`; radit('Otevři padák (mezerník)! Pod 300 m se otevře záložní a body se půlí.'); }
        else if (s.faze === 'padak') {
          t = `${zpr}${h} · ${kriz} · ${vt}`;
          radit(s.z < 12 ? 'Teď! Obě řidičky dolů = podrážka a měkké přistání (+10 b.).' : s.z < 60 ? 'Míř na kříž proti větru, u země připrav podrážku (obě řidičky).'
            : s.vz < -0.4 ? 'Stoupáš v termice! Krouž v kroužcích (jedna řidička), každých 20 m výšky je bod navíc.' : 'Táhni levou nebo pravou řidičku = zatáčka, obě = brzda. V bílých kroužcích jsou termiky: krouž v nich a nastoupáš výš.');
        }
        else {
          const v = vysl;
          t = v.voda ? `Koupel! Přistání do vody · 0 b. (rekord ${v.best} b.)`
            : `${v.d < 3 ? 'Přímo na kříž! ' : ''}Dopad ${Math.round(v.d)} m od středu${s.zalozni ? ' (záložní)' : ''}${s.mekke && v.b ? ', měkce +10' : ', tvrdě'}${v.b && v.zisk ? `, termika +${v.zisk}` : ''} · ${v.b} b. (rekord ${v.best} b.)`;
          radit('Mezerník = další seskok.');
        }
        if (t !== text) hra.hud(text = t);
        ukazPult(Math.max(rid.l, kl), Math.max(rid.r, kr));
      }, { layer: 'sky' });
    },
    onDestroy() { unsubW?.(); unsubS?.(); },
  });
})();
