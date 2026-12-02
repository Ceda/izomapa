// Minihra „Penalty“: na nejbližším velkém fotbalovém hřišti (hook: hřiště ze scén, brány 7,32 m jsou v dlaždicích) kope hráč
// pět penalt z pokutové značky 11 m před bránou. Šipky vlevo/vpravo míří (ukazatel v bráně kmitá), nahoru/dolů výška
// (zem, půl, šibenice), mezerník držet a pustit = síla (moc = přes nebo vedle, málo = brankář chytí). Brankář skočí náhodně,
// trochu podle míření. Výsledek (gól, chytil, tyč, vedle) se určí při kopu z místa, kde míč protne rovinu brány. Jen ve dne,
// mimo zimu (zasněžené dlaždice) a za pěkného počasí. Ilustrační hra; vyzkoušet ?hra=penalty.
(() => {
  const ID = 'penalty';
  const Izomapa = window.Izomapa;
  if (!Izomapa) return;

  // ---- logika (bez kreslení, testuje tests/test-penalty.mjs; zavody/sestav-hry.mjs ji vyřízne pro hry agentů)
  const GW = 3.66, GH = 2.44, TYC = 0.1, MIC = 0.11;      // brána jako render.html goalG: tyče ±3,66 m silné 0,2 m, břevno 2,24–2,44 m; poloměr míče
  const LVL = [0.3, 1.1, 1.95], LVL_N = ['zem', 'půl', 'šibenice'];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), sm = (f) => f * f * (3 - 2 * f);
  // brány hřiště p [cx, cy, natočení, délka, šířka] jako prep.py: na koncích delší osy, a = natočení brány (render.html),
  // e = podél brány, o = ven z hřiště (dozadu do sítě); bod světa (s podél brány, d za čárou) = x + s·e + d·o
  function brany(p) {
    const u = [Math.cos(p[2]), Math.sin(p[2])];
    return [-1, 1].map((sg) => {
      const a = p[2] - sg * Math.PI / 2, x = p[0] + sg * p[3] / 2 * u[0], y = p[1] + sg * p[3] / 2 * u[1];
      return { x, y, a, e: [Math.cos(a), Math.sin(a)], o: [sg * u[0], sg * u[1]] };
    });
  }
  // míč protne čáru brány v (s, z): vedle, tyč (tyč nebo břevno), chycen (brankář s dosahem kolem bodu ks, kz), nebo gól
  function vyhodnot(s, z, ks, kz, dosah) {
    const as = Math.abs(s);
    if (z > GH + MIC || as > GW + TYC + MIC) return 'vedle';
    if (as > GW - TYC - MIC || z > GH - 2 * TYC - MIC) return 'tyc';
    if (Math.hypot(s - ks, (z - kz) * 0.8) < dosah) return 'chycen';
    return 'gol';
  }
  // kop na cíl (s, z) silou 0–1; r1–r4 náhodná čísla 0–1. Přesila zvedá míč a rozptyl, slabý kop je pomalý a brankář na něj dosáhne dál.
  // Brankář ve 20 % uhádne stranu podle míření, jinak skočí náhodně vlevo, zůstane, nebo vpravo; výšku odhadne podle míření.
  function kop(cs, cz, sila, r1, r2, r3, r4) {
    const s = cs + (r1 - 0.5) * 2 * (0.25 + 3 * Math.max(0, sila - 0.8));
    const z = Math.max(MIC, (sila < 0.35 ? Math.min(cz, 0.3) : cz) + Math.max(0, sila - 0.85) * 10 + (r2 - 0.5) * 0.3);
    const ks = r3 < 0.2 ? clamp(cs, -2.9, 2.9) : [-2.3, 0, 2.3][Math.floor(r4 * 3)], kz = cz > 1.5 ? 1.7 : cz > 0.7 ? 1.0 : 0.4;
    const dosah = 0.75 + Math.max(0, 0.55 - sila) * 4;
    return { s, z, ks, kz, T: 1.1 - 0.6 * sila, vysledek: vyhodnot(s, z, ks, kz, dosah) };
  }
  // ---- kreslení

  Izomapa.registerPlugin(ID, {
    onInit(api) {
      const D = api.getPluginData(ID);
      if (!D || !(D.hriste || []).length) return;
      const toImg = api.toImg, gz = api.gz;
      const zivi = api.getLib('zivi_hraci');               // živí hráči (doplněk zivi_hraci), bez něj sólo
      let maStromy = false;                                  // stromy u hřišť (data čtverců mají jen stromy u cest): soubor se stáhne při spuštění hry
      let B = null, dres = null, faze = '', cil = 0, lvl = 1, sila = 0, tNab = -1, t0 = 0, K = null, kopu = 0, golu = 0, vys = [], hudTxt = '', hlaska = '';
      const serie = () => { kopu = golu = 0; vys = []; faze = 'miri'; sila = 0; tNab = -1; hlaska = ''; };
      const W3 = (s, d) => [B.x + s * B.e[0] + d * B.o[0], B.y + s * B.e[1] + d * B.o[1]];
      const hra = api.getLib('minihra').create(api, {
        id: ID, ikona: '⚽', nazev: 'Penalty',
        klavesy: { left: 'míření', right: 'míření', up: 'výška', down: 'výška', action: 'drž a pusť = síla' },
        napoveda: 'Pět kopů, trefa mimo brankáře je gól. Esc konec.',
        zebricek: { fmt: (v) => `${v} z 5` },
        popis: () => { const b = hra.best(); return `Pět kopů na bránu, trefa mimo brankáře je gól.${b ? ` Rekord ${b} z 5.` : ''}`; },
        kdy: 'Jen ve dne mimo zimu, bez deště, sněhu a mlhy.',
        dostupna: () => { const e = api.getEnvironment(); return e.season !== 'winter' && e.night < 0.5 && !['rain', 'snow', 'fog'].includes(e.weather); },
        onStart() {
          if (!maStromy && D.stromy) { maStromy = true; fetch(`doplnky/${ID}/stromy.json?${D.stromy}`).then((r) => (r.ok ? r.json() : [])).then(api.addTrees).catch(() => {}); }
          hudTxt = ''; zivi?.konec();                     // jiné hřiště: ostatním zmizí ze starého
          const v = api.getView();                           // nejbližší hřiště ke středu obrazovky
          const p = D.hriste.reduce((a, q) => { const m = toImg(q[0], q[1], 0); const d = Math.hypot(m[0] - v.x, m[1] - v.y); return d < a[0] ? [d, q] : a; }, [Infinity, null])[1];
          // brána, na kterou je zepředu vidět: pokutová značka je na obrazovce níž než brána (jinak by míč letěl do zadní sítě z dlaždic)
          B = brany(p).find((b) => { const z = gz(b.x, b.y); return toImg(b.x - 11 * b.o[0], b.y - 11 * b.o[1], z)[1] > toImg(b.x, b.y, z)[1]; }) || null;
          if (!B) { faze = ''; hud('Na bránu tu není vidět zepředu, zkus jiné hřiště.'); return; }   // hřiště přesně napříč obrazovkou
          B.z = gz(B.x, B.y); dres = p[5] || ['#c23a2a', '#f2f0ea'];
          const m = toImg(B.x - 6 * B.o[0], B.y - 6 * B.o[1], B.z);
          api.panTo(m[0], m[1], 8 * api.getCam().w / Math.max(innerWidth, 760), true);   // na úzkém displeji oddálit, ať je vidět kopáč i brána
          serie(); cil = 0; lvl = 1; K = null;
        },
        onStop() { faze = ''; B = null; zivi?.konec(); },
      });
      const hud = (t) => { if (t !== hudTxt) hra.hud(hudTxt = t); };
      // ovládání na displeji: branka s křížkem (klepnutí nebo tažení míří, ukazuje i míření ze šipek), ukazatel síly, Kopnout
      // (držet a pustit jako mezerník), pět teček s výsledky kopů a po sérii Nová série; klávesy fungují dál
      const el = (tag, css, txt) => { const n = document.createElement(tag); if (css) n.style.cssText = css; if (txt) n.textContent = txt; return n; };
      const RAM = 'background:#1b2233;border:2px solid var(--edge,#3a4762)';
      const css = el('style', '', '@media (max-width:640px){.pen-pult .pen-pravy{flex:1}.pen-pult .px-btn{height:56px!important;font-size:1rem}}');   // telefon: velké Kopnout pod palcem
      document.head.append(css);
      const pult = el('div', 'display:flex;justify-content:center;align-items:stretch;gap:8px;touch-action:none'); pult.className = 'pen-pult';
      // branka v jednotkách viewBoxu: s podél brány → x = 48 + 10·s, výška z → y = 44 − 12·z (tyče ±3,66 m, břevno 2,44 m)
      const X = (s) => 48 + 10 * s, Y = (z) => 44 - 12 * z, sit = [];
      for (let x = X(-GW) + 4; x < X(GW); x += 4) sit.push(`<path d="M${x} ${Y(GH)}V44"/>`);
      for (let y = Y(GH) + 4; y < 44; y += 4) sit.push(`<path d="M${X(-GW)} ${y}H${X(GW)}"/>`);
      const pad = el('div', `${RAM};cursor:crosshair;touch-action:none;line-height:0`);
      pad.innerHTML = `<svg viewBox="0 0 96 48" width="120" height="60" shape-rendering="crispEdges" aria-hidden="true"><rect y="44" width="96" height="4" fill="#3f8a3a"/><g stroke="#8f9aaa" stroke-width=".5">${sit.join('')}</g><path d="M${X(-GW)} 44V${Y(GH)}H${X(GW)}V44" fill="none" stroke="#fbfbf6" stroke-width="2"/><g><path d="M-1 -4h2v8h-2zM-4 -1h8v2h-8z" fill="#1d1f24" transform="scale(1.4)"/><path d="M-.5 -3.5h1v7h-1zM-3.5 -.5h7v1h-7z" fill="#f2e030" transform="scale(1.4)"/></g></svg>`;
      pad.title = 'Míření: klepni nebo táhni do brány (šipky)'; pad.setAttribute('role', 'group'); pad.setAttribute('aria-label', 'Míření');
      const kriz = pad.firstChild.lastChild;
      const bar = el('div', `${RAM};width:14px;position:relative`), plna = el('div', 'position:absolute;left:0;right:0;bottom:0;height:0');
      bar.append(el('div', 'position:absolute;left:0;right:0;top:15%;height:30%;background:rgba(120,220,120,.45)'), plna);   // nejlepší síla 0,55–0,85
      bar.title = 'Síla kopu';
      const pravy = el('div', 'display:grid;gap:6px;align-content:space-between'), tecky = el('div', `${RAM};display:flex;gap:4px;padding:4px 6px;justify-content:center`);
      pravy.className = 'pen-pravy'; tecky.setAttribute('aria-label', 'Kopy'); const T = Array.from({ length: 5 }, () => tecky.appendChild(el('span', 'width:10px;height:10px;border:2px solid #3a4762')));
      const kopB = el('button', 'height:40px', 'Kopnout'), znovu = el('button', 'height:40px', 'Nová série');
      for (const b of [kopB, znovu]) { b.type = 'button'; b.className = 'px-btn'; }
      kopB.title = 'Drž a pusť = síla (mezerník)'; znovu.hidden = true;
      pravy.append(tecky, kopB, znovu); pult.append(pad, bar, pravy); hra.ovladani(pult);
      let padId = null, kopId = null;
      const mir = (e) => {                                 // bod v brance → cil a výška (nejbližší ze tří)
        const r = pad.getBoundingClientRect(), s = ((e.clientX - r.left) / r.width * 96 - 48) / 10, z = (44 - (e.clientY - r.top) / r.height * 48) / 12;
        if (faze !== 'miri') return;
        cil = clamp(s, -4.8, 4.8); lvl = LVL.reduce((a, v, i) => Math.abs(v - z) < Math.abs(LVL[a] - z) ? i : a, 0);
      };
      pad.addEventListener('pointerdown', (e) => { e.preventDefault(); padId = e.pointerId; mir(e); try { pad.setPointerCapture(e.pointerId); } catch {} });
      pad.addEventListener('pointermove', (e) => { if (e.pointerId === padId) mir(e); });
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(ev, (e) => { if (e.pointerId === padId) padId = null; });
      kopB.addEventListener('pointerdown', (e) => { e.preventDefault(); if (kopId != null) return; kopId = e.pointerId; hra.drz('action', true); try { kopB.setPointerCapture(e.pointerId); } catch {} });
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) kopB.addEventListener(ev, (e) => { if (e.pointerId === kopId) { kopId = null; hra.drz('action', false); } });
      kopB.addEventListener('contextmenu', (e) => e.preventDefault());
      znovu.addEventListener('click', () => { if (faze === 'konec') serie(); });
      let pStr = '';
      const ukazPult = () => {                            // jen při změně (každý snímek)
        const konec = faze === 'konec', h = Math.round(sila * 100);
        const str = `${Math.round(X(cil) * 2)},${lvl},${h},${vys.join('')},${konec},${kopId != null}`;
        if (str === pStr) return; pStr = str;
        kriz.setAttribute('transform', `translate(${X(cil)} ${Y(LVL[lvl])})`);
        plna.style.height = h + '%'; plna.style.background = sila > 0.85 ? '#e0452a' : sila < 0.35 ? '#e8c840' : '#5ad05a';
        T.forEach((t, i) => { t.style.background = vys[i] == null ? 'none' : vys[i] ? '#5ad05a' : '#e0452a'; t.title = vys[i] == null ? '' : vys[i] ? 'gól' : 'bez gólu'; });
        kopB.hidden = konec; znovu.hidden = !konec; kopB.setAttribute('aria-pressed', kopId != null);
      };

      api.onFrame((ctx, view) => {
        if (!hra.active || !B) return;
        const t = performance.now() / 1000, dt = Math.min(0.1, view.dt || 0.016), k = hra.keys;
        const P = (s, d, z) => { const [x, y] = W3(s, d), m = toImg(x, y, B.z + z); return [view.ox + m[0] * view.sx, view.oy + m[1] * view.sx]; };
        const u = Math.abs(toImg(0, 0, 1)[1] - toImg(0, 0, 0)[1]) * 0.1 * view.sx;   // px na 10 cm jako drawPerson
        const st = { up: hra.pressed('up'), down: hra.pressed('down'), action: hra.pressed('action') }, stisk = (q) => st[q];   // i ťuknutí kratší než snímek
        // ---- pravidla
        const aim = cil + 0.3 * Math.sin(t * 2.3) + 0.15 * Math.sin(t * 5.1);   // ukazatel kmitá
        if (faze === 'miri') {
          cil = clamp(cil + ((k.right ? 1 : 0) - (k.left ? 1 : 0)) * 3 * dt, -4.8, 4.8);
          if (stisk('up')) lvl = Math.min(2, lvl + 1);
          if (stisk('down')) lvl = Math.max(0, lvl - 1);
          if (stisk('action')) tNab = t;
          if (tNab >= 0) { const q = ((t - tNab) / 0.9) % 2; sila = q < 1 ? q : 2 - q; }
          if (tNab >= 0 && !k.action) { K = kop(aim, LVL[lvl], sila, Math.random(), Math.random(), Math.random(), Math.random()); faze = 'rozbeh'; t0 = t; tNab = -1; }
          hud(`Kop ${kopu + 1}/5 · góly ${golu} · výška: ${LVL_N[lvl]}`);
        } else if (faze === 'rozbeh' && t - t0 > 0.45) { faze = 'let'; t0 = t; }
        else if (faze === 'let' && t - t0 > K.T) {
          faze = 'po'; t0 = t; kopu++; vys.push(K.vysledek === 'gol'); if (K.vysledek === 'gol') golu++;
          hlaska = { gol: 'GÓL!', chycen: 'Chytil!', tyc: 'Tyč!', vedle: K.z > GH ? 'Přes!' : 'Vedle' }[K.vysledek];
          hud(`${hlaska} · góly ${golu}/${kopu}`);
        } else if (faze === 'po' && t - t0 > 1.8) {
          if (kopu < 5) { faze = 'miri'; sila = 0; hlaska = ''; }
          else { faze = 'konec'; hlaska = `${golu}/5`; hud(`Konec: ${golu} z 5 · rekord ${hra.best(golu)}${matchMedia('(max-width:640px)').matches ? '' : ' · mezerník = nová série'}`); hra.vysledek(golu); zivi?.konec(); }
        } else if (faze === 'konec' && stisk('action')) serie();
        if (faze !== 'konec') { const [x, y] = W3(0, -11); zivi?.posli({ hra: ID, x, y, smer: Math.atan2(B.o[1], B.o[0]), v: 0 }); }   // ostatním: kopáč na pokutové značce
        ukazPult();

        // ---- poloha míče, kopáče a brankáře (s podél brány, d za čárou brány, z nad terénem)
        const f = faze === 'let' ? Math.min(1, (t - t0) / K.T) : faze === 'po' || faze === 'konec' ? 1 : 0, tau = faze === 'po' ? t - t0 : faze === 'konec' ? 9 : 0;
        // brankář: skok vrcholí, když míč doletí k čáře (výška podle odhadu kz), po něm dopadne na zem
        const skok = K && faze !== 'miri' && faze !== 'rozbeh' ? sm(clamp((f - 0.1) / 0.8, 0, 1)) : 0, lezi = K && Math.abs(K.ks) > 0.5 && skok > 0.35;
        const vyskok = K ? Math.max(0, K.kz - 0.5) : 0, bs = K && faze !== 'miri' ? K.ks * skok : 0.15 * Math.sin(t * 3);
        const bz = !lezi ? 0 : faze === 'let' ? vyskok * skok : vyskok * Math.max(0, 1 - tau / 0.35) ** 2;
        let mic = [0, -11, MIC];
        if (K && f > 0) {
          const v = 11 / K.T, R = K.vysledek;
          if (faze === 'let') mic = [K.s * f, -11 + (R === 'chycen' ? 10.4 : 11) * f, Math.max(MIC, K.z * f + (K.z > 1 ? 0.5 : 0.1) * 4 * f * (1 - f))];
          else if (R === 'gol') mic = [K.s, Math.min(1.7, v * tau), Math.max(MIC, K.z - (tau > 0.12 ? 6 * (tau - 0.12) ** 2 : 0))];
          else if (R === 'vedle') mic = [K.s * (1 + 0.1 * Math.min(tau, 1)), Math.min(9, v * 0.8 * tau), Math.max(MIC, K.z + 1.5 * tau - 5 * tau * tau)];
          else if (R === 'tyc') mic = [K.s * 0.97, Math.max(-6, -v * 0.3 * tau), Math.max(MIC, K.z - 5 * tau * tau)];
          else mic = lezi ? [bs + Math.sign(K.ks) * 1.05, -0.4, bz + 0.3] : [0.25, -0.5, 1.0];   // v rukavicích brankáře
        }
        const kd = faze === 'miri' ? -13 : faze === 'rozbeh' ? -13 + 1.7 * sm((t - t0) / 0.45) : -11.3;

        // ---- kreslení (podle hloubky: kopáč vpředu, brankář a míč u brány)
        const items = [];
        const osoba = (s, d, z, i, o) => { const [x, y] = W3(s, d), zz = B.z + z; if (!api.occluded(x, y, zz + 1)) items.push({ y: toImg(x, y, zz)[1], f: () => api.drawPerson(x, y, zz, i, o, view) }); };
        osoba(0.4, kd, 0, 7, { dres, dx: B.o[0], dy: B.o[1], frame: faze === 'rozbeh' ? Math.floor(t * 10) % 4 : 0, season: 'summer' });
        if (lezi) {                                          // brankář ve skoku a na zemi: postava naležato podél brány, hlava ve směru skoku
          const sg = Math.sign(K.ks), [x, y] = W3(bs, -0.35);
          items.push({ y: toImg(x, y, B.z)[1], f: () => {
            const r = Math.max(2, Math.round(3.2 * u)), C = [['#1d1f24', 0.4], ['#2aa36b', 0.8], ['#e8b894', 1]];
            if (bz > 0.1) for (let i = 0; i <= 10; i++) { const [X, Y] = P(bs - sg * 0.9 + sg * 1.8 * i / 10, -0.35, 0); ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(Math.round(X - r / 2), Math.round(Y - r / 4), r, Math.ceil(r / 2)); }   // stín ve skoku
            for (const obrys of [1, 0]) for (let i = 0; i <= 10; i++) {   // nejdřív tmavý obrys, pak tělo (nohy, dres, hlava)
              const q = i / 10, [X, Y] = P(bs - sg * 0.9 + sg * 1.8 * q, -0.35, bz + 0.15);
              ctx.fillStyle = obrys ? 'rgba(24,26,32,0.85)' : C.find((c) => q <= c[1])[0]; ctx.fillRect(Math.round(X - r / 2) - obrys, Math.round(Y - r / 2) - obrys, r + 2 * obrys, r + 2 * obrys);
            }
            const [X, Y] = P(bs + sg * 1.25, -0.35, bz + 0.25); ctx.fillStyle = '#f2c230'; ctx.fillRect(Math.round(X - r / 3), Math.round(Y - r / 3), Math.ceil(r / 1.5), Math.ceil(r / 1.5));   // rukavice
          } });
        } else osoba(bs, -0.35, 0, 3, { dres: ['#2aa36b', '#1d1f24'], dx: -B.o[0], dy: -B.o[1], frame: 0, season: 'summer' });
        {
          const [x, y] = W3(mic[0], mic[1]), zz = B.z + mic[2];
          const zaCarou = mic[1] > 0.05 && Math.abs(mic[0]) < GW && mic[2] < GH;   // v bráně za čárou: za tyčemi a sítí z dlaždic, kreslit ztlumeně
          if (!api.occluded(x, y, zz)) items.push({ y: toImg(x, y, B.z)[1] + 0.1, f: () => {
            const r = Math.max(2, Math.round(2.2 * u)), [X0, Y0] = P(mic[0], mic[1], 0), [X, Y] = P(mic[0], mic[1], mic[2]);
            ctx.globalAlpha = zaCarou ? 0.55 : 1;
            ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fillRect(Math.round(X0 - r * 0.8), Math.round(Y0 - r / 4), Math.round(r * 1.6), Math.max(1, Math.round(r / 2)));   // stín: podle něj je vidět výška míče
            const bx = Math.round(X - r / 2), by = Math.round(Y - r / 2);
            ctx.fillStyle = '#1d1f24'; ctx.fillRect(bx - 1, by - 1, r + 2, r + 2);
            ctx.fillStyle = '#fbfbf6'; ctx.fillRect(bx, by, r, r);
            if (r >= 3) { ctx.fillStyle = '#1d1f24'; ctx.fillRect(bx + Math.floor(r / 3), by + Math.floor(r / 3), Math.ceil(r / 3), Math.ceil(r / 3)); }
            ctx.globalAlpha = 1;
          } });
        }
        items.sort((a, b) => a.y - b.y);
        for (const it of items) it.f();

        if (faze === 'miri') {                               // ukazatel cíle v rovině brány a ukazatel síly u kopáče
          const [X, Y] = P(aim, 0, LVL[lvl]), q = Math.max(2, Math.round(u * 1.2)), Lr = 3 * q;
          for (const [w, h, c] of [[Lr * 2 + 3, q + 2, '#1d1f24'], [q + 2, Lr * 2 + 3, '#1d1f24'], [Lr * 2 + 1, q, '#f2e030'], [q, Lr * 2 + 1, '#f2e030']]) { ctx.fillStyle = c; ctx.fillRect(Math.round(X - w / 2), Math.round(Y - h / 2), w, h); }
          const [KX, KY] = P(0.4, kd, 0), bw = Math.max(3, Math.round(2.5 * u)), bh = Math.round(20 * u), x0 = Math.round(KX + 6 * u), y0 = Math.round(KY - bh);
          ctx.fillStyle = '#1d1f24'; ctx.fillRect(x0 - 1, y0 - 1, bw + 2, bh + 2);
          ctx.fillStyle = '#3a3d44'; ctx.fillRect(x0, y0, bw, bh);
          ctx.fillStyle = 'rgba(120,220,120,0.45)'; ctx.fillRect(x0, Math.round(y0 + bh * 0.15), bw, Math.round(bh * 0.3));   // nejlepší síla 0,55–0,85
          const hs = Math.round(bh * sila); ctx.fillStyle = sila > 0.85 ? '#e0452a' : sila < 0.35 ? '#e8c840' : '#5ad05a'; ctx.fillRect(x0, y0 + bh - hs, bw, hs);
        }
        if (hlaska) {                                        // hláška nad bránou
          const [X, Y] = P(0, 0, GH + 1.2), fs = Math.max(16, Math.round(8 * u));
          ctx.font = `bold ${fs}px monospace`; ctx.textAlign = 'center'; ctx.lineWidth = Math.max(3, fs / 5); ctx.strokeStyle = '#1d1f24'; ctx.strokeText(hlaska, X, Y);
          ctx.fillStyle = K?.vysledek === 'gol' && faze === 'po' ? '#f2e030' : '#fbfbf6'; ctx.fillText(hlaska, X, Y);
        }
      }, { layer: 'world' });
    },
  });
})();
