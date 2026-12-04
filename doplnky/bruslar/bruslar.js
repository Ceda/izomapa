// Doplněk „Bruslař“: minihra na zamrzlém jezeře. Hráč bruslí po ledu (setrvačnost, odraz, zatáčení, brzda), za sebou nechává
// rýhy a sbírá body za ujetou vzdálenost a figury (kruh 360°, osmička, piruet, skok). Led nevydrží hlouček: když jsou
// u hráče aspoň 4 lidé do 8 m (bruslaři z doplňku lode a hráč), led praská, a kdo tam zůstane přes 2 s, propadne se.
// Hraje se jen v zimě ve dne bez deště; bruslaři kolem jsou jen za jasna. Ilustrační hra, na led se smí jen v mrazivé zimě.
(() => {
  const ID = 'bruslar';
  const Izomapa = window.Izomapa;
  if (!Izomapa) return;

  // ---- logika (tests/test-bruslar.mjs)
  const DAV_R = 8, DAV_N = 4, PROPAD_T = 2, VMAX = 9, KRUH = 2 * Math.PI;
  // lidé do DAV_R od bodu: bruslaři z lode (kind 'br', ne sražení) a hráč
  const lidi = (L, x, y) => 1 + L.filter((o) => o.kind === 'br' && !(o.skryt_do > Date.now()) && Math.hypot(o.x - x, o.y - y) <= DAV_R).length;
  // praskání: v hloučku čas roste, mimo něj led „odpočívá“ dvakrát rychleji; přes PROPAD_T = propadnutí
  const praska = (tl, n, dt) => (n >= DAV_N ? tl + dt : Math.max(0, tl - 2 * dt));
  const propad = (tl) => tl > PROPAD_T;
  // start: nejbližší bod na ledu aspoň mg od břehu k (x, y), po kružnicích po 5 m do 600 m; f(x, y) = navíc podmínka (ne v hloučku)
  const startBod = (A, x, y, mg, f) => {
    for (let r = 0; r <= 600; r += 5) for (let k = 0, n = Math.max(1, Math.round(r * 1.3)); k < n; k++) {
      const px = x + Math.cos(k / n * KRUH) * r, py = y + Math.sin(k / n * KRUH) * r;
      if (A.inside(px, py) && A.dist(px, py) >= mg && (!f || f(px, py))) return [px, py];
    }
    return null;
  };
  // jeden krok jízdy. s = {x, y, h směr, v rychlost, oto natočení v jednom oblouku, rovne s bez zatáčení, dráha}, k = klávesy
  // (up odraz, down brzda, left/right zatáčení, action piruet na místě); vrátí 'breh' při odrazu od břehu, nebo figuru
  // 'kruh+' / 'kruh-' (oblouk 360° doleva/doprava) a 'piruet', jinak null
  const krok = (s, k, dt, A) => {
    const pir = k.action && s.v < 1.5 && !s.skok;          // piruet: na místě se točí rychle
    const tr = pir ? 9 : 2.6 / (1 + s.v / 6);              // rychlý bruslař zatáčí ploššími oblouky
    const dh = pir ? tr * dt : ((k.left ? 1 : 0) - (k.right ? 1 : 0)) * tr * dt;
    s.h += dh;
    if (k.up && !s.skok) s.v = Math.min(VMAX, s.v + 2.4 * dt);
    if (k.down) s.v = Math.max(0, s.v - 7 * dt);
    s.v *= Math.exp(-(dh && !pir ? 0.25 : 0.06) * dt);     // led klouže, v oblouku brzdí hrany víc
    let fig = null;
    if (!dh) { s.rovne += dt; if (s.rovne > 1.5) s.oto = 0; }  // krátký rovný kus oblouk nepřeruší
    else { s.oto = Math.sign(dh) === Math.sign(s.oto || dh) ? s.oto + dh : dh; s.rovne = 0; }
    if (Math.abs(s.oto) >= KRUH) { fig = pir ? 'piruet' : s.oto > 0 ? 'kruh+' : 'kruh-'; s.oto = 0; }
    const nx = s.x + Math.cos(s.h) * s.v * dt, ny = s.y + Math.sin(s.h) * s.v * dt;
    if (!A.inside(nx, ny) || A.dist(nx, ny) < 2) {         // břeh: odraz zpátky na led (směr se zrcadlí podle břehu), zpomalí
      const q = A.near(s.x, s.y), l = Math.hypot(s.x - q[0], s.y - q[1]) || 1, n0 = (s.x - q[0]) / l, n1 = (s.y - q[1]) / l;
      const d0 = Math.cos(s.h), d1 = Math.sin(s.h), dn = d0 * n0 + d1 * n1;
      if (dn < 0) s.h = Math.atan2(d1 - 2 * dn * n1, d0 - 2 * dn * n0);
      const hit = s.v > 1; s.v *= 0.35;
      return hit ? 'breh' : fig;
    }
    s.drah = (s.drah || 0) + Math.hypot(nx - s.x, ny - s.y); s.x = nx; s.y = ny;
    return fig;
  };
  // ---- hra

  const BOD = { 'kruh+': 15, 'kruh-': 15, osmicka: 40, piruet: 10, skok: 5 };
  const NAPOVEDA = 'Na místě mezerník = piruet. Nestůj v hloučku, led praskne. Esc konec.';

  Izomapa.registerPlugin(ID, {
    onInit(api) {
      const lode = () => api.getLib('lode');               // lode registruje knihovnu až ve svém onInit
      const { toImg, gz } = api;
      const zivi = api.getLib('zivi_hraci');                // živí hráči: ostatní návštěvníci vidí bruslaře (bez serveru nic)
      let s = null;
      const hra = api.getLib('minihra').create(api, {
        id: ID, ikona: '⛸️', nazev: 'Bruslař', napoveda: NAPOVEDA,
        klavesy: { up: 'odraz', down: 'brzda', left: 'zatáčet', right: 'zatáčet', action: 'skok / piruet' },
        zebricek: { fmt: (v) => `${v} b` },
        popis: () => { const b = hra.best(); return `Bruslení po zamrzlém jezeře: body za dráhu a figury, led nevydrží hlouček.${b ? ` Rekord ${b} b.` : ''}`; },
        kdy: 'Jen v zimě (zamrzlé jezero), ve dne a bez deště. Bruslaři kolem jsou jen za jasna.',
        led: true,                                          // otevřená voda v zimě: led jen po dobu hry (knihovna minihra)
        dostupna: () => { const e = api.getEnvironment(); return e.season === 'winter' && e.night < 0.3 && e.weather !== 'rain' && !!lode()?.voda; },
        souhrn: () => (s ? `ujeto ${Math.round(s.drah || 0)} m, ${body()} b, rekord ${hra.best(body())} b` : ''),
        onStart() { s = null; novy(); },
        onStop() { s = null; zivi?.konec(); },
      });
      const body = () => Math.round(s.drah || 0) + s.bonus;
      const novy = (od) => {                               // start u středu pohledu (po propadnutí kousek od díry), ne v hloučku
        zivi?.konec();                                     // přeskok na start: ostatním zmizí a objeví se jinde
        const V = lode().voda, v = api.getView(), L = lode().led;
        const c = od || (Number.isFinite(v?.x) ? api.imgToWorld(v.x, v.y) : [(V.box[0] + V.box[2]) / 2, (V.box[1] + V.box[3]) / 2]);
        const p = startBod(V, c[0], c[1], 20, (x, y) => lidi(L, x, y) < DAV_N - 1 && (!od || Math.hypot(x - od[0], y - od[1]) > 25));
        if (!p) { s = null; hra.hud('Na jezeře není místo.'); return; }
        s = { x: p[0], y: p[1], h: 0, v: 0, oto: 0, rovne: 0, drah: 0, bonus: 0, tl: 0, n: 1, skok: 0, stopa: [], konec: null, msg: '', msgT: 0, text: '', zoom: !!s, posl: null, rek: hra.best() };
        hra.hint(NAPOVEDA);
      };
      // cizí bruslař: stejná postava ve fialové vestě
      zivi?.registrujKresleni(ID, (ctx, view, h) => {
        api.drawPerson(h.x, h.y, gz(h.x, h.y), 7, { season: 'winter', dx: Math.cos(h.smer), dy: Math.sin(h.smer), frame: h.v > 0.5 ? Math.floor(view.now / 250) % 4 : 0, vesta: ['#8a4cc4', '#2b3445'] }, view);
        return 2;
      });
      if (new URLSearchParams(location.search).get('hra') === ID) window.izoBruslar = () => s;   // zkoušení: stav jízdy (jde i měnit)
      const zprava = (m, t = 2) => { s.msg = m; s.msgT = t; };

      // ovládání jako na kluzišti: velké tlačítko Odraz, zatáčení ◀ ▶, brzda a skok; ukazatel ledu (pevný / praská) a rychlost.
      // Každé tlačítko drží jen jeden prst (pointerId), druhý ho nemůže nechat viset.
      const E = (tag, css, txt) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (txt) e.textContent = txt; return e; };
      const css = E('style', '', `@media (max-width:640px){
.brs-pult{gap:6px!important}.brs-pult .minihra-kl{display:none!important}
.brs-pult .px-btn{min-width:48px;min-height:48px!important}.brs-pult .brs-tl .px-btn{width:72px}.brs-pult .brs-mer{width:78px!important}.brs-pult .brs-znovu{flex:1;min-height:56px!important;font-size:1rem}}`);   // telefon: cíle aspoň 48 px, jedna řada, bez popisků kláves
      document.head.append(css);
      const pult = E('div', 'display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:8px;touch-action:none'); pult.className = 'brs-pult minihra-rada';
      const tlac = (txt, k, title, css = '') => {
        const b = E('button', `min-height:0;height:40px;padding:0 10px;font-size:.74rem;touch-action:none;white-space:nowrap;${css}`, txt); b.type = 'button'; b.className = 'px-btn'; b.title = title;
        let id = null;
        b.addEventListener('pointerdown', (e) => { e.preventDefault(); if (id !== null) return; id = e.pointerId; hra.drz(k, true); try { b.setPointerCapture(id); } catch {} });
        for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, (e) => { if (e.pointerId === id) { id = null; hra.drz(k, false); } });
        b.addEventListener('contextmenu', (e) => e.preventDefault());
        return b;
      };
      const vlevo = tlac('◀', 'left', 'Zatáčet vlevo (←)', 'width:44px;height:52px;font-size:1rem'), vpravo = tlac('▶', 'right', 'Zatáčet vpravo (→)', 'width:44px;height:52px;font-size:1rem');
      const odraz = tlac('⛸️ Odraz', 'up', 'Odraz: drž = zrychluješ (↑)', 'height:52px;padding:0 16px;font-size:.9rem');
      const brzda = tlac('▼ Brzda', 'down', 'Brzda: bruslemi napříč (↓)'), skok = tlac('★ Skok', 'action', 'V jízdě skok, na místě piruet (mezerník)');
      const tl = E('div', 'display:grid;gap:6px'); tl.className = 'brs-tl'; tl.append(skok, brzda);
      const mer = E('div', 'display:grid;gap:3px;padding:4px 6px;background:var(--panel,#232d42);border:2px solid var(--edge,#3a4762);box-sizing:border-box;width:92px;font-size:.66rem;line-height:1.15');
      mer.className = 'brs-mer'; mer.title = 'Led pod tebou a rychlost'; mer.setAttribute('aria-live', 'polite');
      const ledT = E('b', 'font-weight:500'), ledBar = E('div', 'height:6px;background:#1b2233;border:1px solid #3a4762'), ledFill = E('div', 'height:100%;width:0;background:#8fd0ff'), rych = E('span', 'color:var(--muted,#a9b3c4)');
      ledBar.append(ledFill); mer.append(ledT, ledBar, rych);
      const znovu = E('button', '', '↺ Znovu'); znovu.type = 'button'; znovu.className = 'px-btn brs-znovu'; znovu.hidden = true;
      znovu.addEventListener('click', () => { if (s?.konec) novy([s.konec.x, s.konec.y]); });
      pult.append(vlevo, odraz, vpravo, tl, mer, znovu); hra.ovladani(pult);
      if (pult.lastChild.classList.contains('minihra-kl')) pult.lastChild.style.cssText = 'flex-basis:100%;display:flex;justify-content:center;flex-wrap:wrap;gap:4px 14px;padding:0';   // popisky kláves řádkem pod ovládáním
      let pultSt = '';
      const ukazPult = () => {                            // DOM jen při změně (volá se každý snímek)
        const k = hra.keys, kon = !!s?.konec, f = Math.min(1, s.tl / PROPAD_T), kmh = Math.round(s.v * 3.6);
        const st = `${kon}${k.up}${k.left}${k.right}${k.down}${k.action}${Math.round(f * 10)}${s.n >= DAV_N}${kmh}`;
        if (st === pultSt) return; pultSt = st;
        znovu.hidden = !kon; vlevo.hidden = odraz.hidden = vpravo.hidden = tl.hidden = kon;
        for (const [b, on] of [[odraz, k.up], [vlevo, k.left], [vpravo, k.right], [brzda, k.down], [skok, k.action]]) b.style.background = on ? 'var(--tile,#c9583b)' : '';
        ledT.textContent = kon ? 'Led: prolomený' : s.n >= DAV_N ? `Led: praská (${s.n} lidí)` : f > 0 ? 'Led: dosedá' : 'Led: pevný';
        ledT.style.color = kon || s.n >= DAV_N ? '#ff8a6a' : '';
        ledFill.style.width = `${Math.round((kon ? 1 : f) * 100)}%`; ledFill.style.background = f > 0.5 || kon ? '#ff6a4a' : f > 0 ? '#ffc21a' : '#8fd0ff';
        rych.textContent = `${kmh} km/h`;
      };

      function jizda(dt, now) {
        const k = hra.keys, V = lode().voda;
        if (hra.pressed('up')) s.v = Math.min(VMAX, s.v + 0.8);   // ťuknutí na Odraz = jeden odraz
        if (hra.pressed('action') && s.v >= 1.5 && !s.skok) { s.skok = 0.6; s.bonus += BOD.skok; zprava(`Skok +${BOD.skok}`, 1); }
        if (s.skok) s.skok = Math.max(0, s.skok - dt);
        const fig = krok(s, k, dt, V);
        if (fig === 'breh') zprava('Břeh! Odraz zpátky na led.');
        else if (fig === 'piruet') { s.bonus += BOD.piruet; zprava(`Piruet +${BOD.piruet}`, 1.2); }
        else if (fig) {                                     // kruh; po kruhu na druhou stranu do 10 s je to osmička
          if (s.posl && s.posl.f !== fig && now - s.posl.t < 10000) { s.bonus += BOD.osmicka; zprava(`Osmička! +${BOD.osmicka}`, 2); s.posl = null; } else { s.bonus += BOD[fig]; zprava(`Kruh 360° +${BOD[fig]}`, 1.5); s.posl = { f: fig, t: now }; }
        }
        const q = s.stopa.at(-1);                          // stopa: bod po 1 m, mizí za minutu
        if (!s.skok && (!q || Math.hypot(q[0] - s.x, q[1] - s.y) > 1)) { s.stopa.push([s.x, s.y, now]); if (s.stopa.length > 400) s.stopa.shift(); }
        s.n = lidi(lode().led, s.x, s.y);
        s.tl = praska(s.tl, s.n, dt);
        if (s.n >= DAV_N) zprava('Led praská, moc lidí u sebe!', 0.3);
        if (propad(s.tl)) {
          s.konec = { t: now, x: s.x, y: s.y }; s.v = 0; zivi?.konec(); s.rek = hra.best(body()); if (body() > 0) hra.vysledek(body());
          zprava('Propadl ses – na ledu se nedrž v hloučku.', 1e9); hra.hint('Mezerník nebo Znovu = bruslit dál, Esc konec.');
        }
        s.msgT -= dt;
      }

      api.onFrame((ctx, view) => {
        if (!hra.active || !s) return;
        const dt = Math.min(0.1, view.dt || 0), now = view.now, { sx, ox, oy } = view;
        if (s.konec) { if (hra.pressed('action') && now - s.konec.t > 1500) novy([s.konec.x, s.konec.y]); } else jizda(dt, now);
        if (s && !s.konec) zivi?.posli({ hra: ID, x: s.x, y: s.y, smer: s.h, v: s.v });
        if (!s.zoom) { s.zoom = true; const [ix, iy] = toImg(s.x, s.y, gz(s.x, s.y)); api.panTo(ix, iy, api.getView().zoom * 1.5 / sx, false); }   // na startu přiblížit na 1,5 px obrazovky na pixel mapy
        const fx = s.x + Math.cos(s.h) * s.v * 0.8, fy = s.y + Math.sin(s.h) * s.v * 0.8;
        if (!(Math.hypot(fx - s.fx, fy - s.fy) < 0.05)) { s.fx = fx; s.fy = fy; hra.follow(fx, fy); }   // stojící kamera nevolá panTo (okamžité panTo občas dá prázdný snímek)
        const z0 = gz(s.x, s.y), scr = (x, y) => { const p = toImg(x, y, z0); return [ox + p[0] * sx, oy + p[1] * sx]; };
        const u = Math.max(1, Math.abs(toImg(0, 0, 1)[1] - toImg(0, 0, 0)[1]) * 0.1 * sx);   // 10 cm v px obrazovky
        const rn = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

        // stopa hráče: dvě světlé rýhy jako u bruslařů v lode, déle (minuta), čtyřmi tahy podle stáří
        const P = [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
        for (let i = 1; i < s.stopa.length; i++) {
          const [x0, y0] = s.stopa[i - 1], [x1, y1, t] = s.stopa[i], age = now - t;
          if (age > 60000 || Math.hypot(x1 - x0, y1 - y0) > 3) continue;   // po skoku nebo novém startu se nespojuje
          const p = P[Math.min(3, Math.floor(age / 15000))], [X0, Y0] = scr(x0, y0), [X1, Y1] = scr(x1, y1);
          p.moveTo(X0, Y0); p.lineTo(X1, Y1);
        }
        ctx.strokeStyle = '#f4faff'; ctx.lineWidth = Math.max(1, u * 0.6);
        [0.75, 0.5, 0.3, 0.14].forEach((a, i) => { ctx.globalAlpha = a; ctx.stroke(P[i]); });
        ctx.globalAlpha = 1;

        // praskliny: v hloučku kolem hráče rostou lomené čáry (délka podle času na místě), mimo něj se zase stáhnou
        const f = s.konec ? 1 : Math.min(1, s.tl / PROPAD_T);
        if (f > 0) {
          const c = s.konec || s;
          ctx.strokeStyle = `rgba(28,44,60,${0.35 + 0.5 * f})`; ctx.lineWidth = Math.max(1, u * 0.8); ctx.beginPath();
          for (let i = 0; i < 9; i++) {
            let a = rn(i + Math.round(c.x) * 3) * KRUH, d = 1.5;
            const [X, Y] = scr(c.x + Math.cos(a) * d, c.y + Math.sin(a) * d); ctx.moveTo(X, Y);
            for (let z = 0; z < 4; z++) { a += (rn(i * 9 + z) - 0.5) * 0.9; d += f * DAV_R * 0.28; const [X2, Y2] = scr(c.x + Math.cos(a) * d, c.y + Math.sin(a) * d); ctx.lineTo(X2, Y2); }
          }
          ctx.stroke();
        }

        if (s.konec) {                                      // propadnutí: díra s tmavou vodou a krami, šplouchnutí, bruslař zmizí pod hladinou
          const K = s.konec, p = Math.min(1, (now - K.t) / 1500), r0 = Math.min(1, p * 3);
          for (const [r, c] of [[3.2, '#e3edf3'], [2.6, '#16293a']]) {
            ctx.fillStyle = c; ctx.beginPath();
            for (let i = 0; i <= 16; i++) { const a = i * Math.PI / 8, rr = r * r0 * (0.85 + 0.15 * rn(i % 16 + 7)), [X, Y] = scr(K.x + Math.cos(a) * rr, K.y + Math.sin(a) * rr); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
            ctx.fill();
          }
          ctx.lineWidth = 1; ctx.strokeStyle = '#1b1c22'; ctx.fillStyle = '#eef5f9';
          for (let i = 0; i < 7; i++) {                     // kry na okraji díry
            const a = rn(i + 30) * KRUH, d = (2.4 + 1.6 * rn(i + 40)) * r0, [X, Y] = scr(K.x + Math.cos(a) * d, K.y + Math.sin(a) * d), w = Math.round(u * (3 + 3 * rn(i + 50)));
            ctx.fillRect(X - w, Y - (w >> 1), 2 * w, w); ctx.strokeRect(X - w + 0.5, Y - (w >> 1) + 0.5, 2 * w, w);
          }
          const [X, Y] = scr(K.x, K.y), ag = (now - K.t) / 1000;
          if (ag < 1.2) {                                   // šplouchnutí: kapky letí nahoru a padají
            ctx.fillStyle = '#dff2ff';
            for (let i = 0; i < 14; i++) { const a = rn(i + 60) * KRUH, v = 4 + 5 * rn(i + 70), q = Math.max(1, Math.round(u * 1.5)); ctx.fillRect(Math.round(X + Math.cos(a) * v * ag * 6 * u), Math.round(Y - (v * ag - 4.9 * ag * ag) * 10 * u + Math.sin(a) * 2 * u), q, q); }
          }
          if (p < 1) {
            ctx.save(); ctx.beginPath(); ctx.rect(X - 3000, Y - 3000, 6000, 3000); ctx.clip();   // pod hladinou se nekreslí
            api.drawPerson(K.x, K.y, z0 - p * 2, 7, { season: 'winter', vesta: ['#2aa36b', '#2b3445'] }, view);
            ctx.restore();
          }
        } else {                                            // hráč: postava chodců mapy v zelené vestě; skok = nad ledem, odrazy střídají nohy
          const sk = s.skok ? Math.sin((0.6 - s.skok) / 0.6 * Math.PI) * 0.5 : 0, pir = hra.keys.action && s.v < 1.5;
          api.drawPerson(s.x, s.y, z0 + sk, 7, { season: 'winter', dx: Math.cos(s.h), dy: Math.sin(s.h), frame: s.v > 0.5 && !pir ? Math.floor(now / 250) % 4 : 0, vesta: ['#2aa36b', '#2b3445'] }, view);
          const [X, Y] = scr(s.x, s.y), q = Math.max(2, Math.round(u * 1.5));   // značka nad hlavou, ať je hráč vidět i oddálený
          ctx.fillStyle = '#ffd23a'; ctx.strokeStyle = '#1b1c22'; ctx.lineWidth = 1; ctx.beginPath();
          const ty = Y - (22 + sk * 10) * u - 4 * q; ctx.moveTo(X - 2 * q, ty); ctx.lineTo(X + 2 * q, ty); ctx.lineTo(X, ty + 2.5 * q); ctx.closePath(); ctx.fill(); ctx.stroke();
        }

        const text = s.msgT > 0 ? s.msg : `${body()} b · ${Math.round(s.drah)} m${s.rek ? ` · rekord ${s.rek} b` : ''}`;
        ukazPult();
        if (text !== s.text) { s.text = text; hra.hud(text); }
      }, { layer: 'world', priority: -1 });
    },
  });
})();
