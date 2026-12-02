// Doplněk „Lov na Lochnesku“ (minihra, ilustrační, smyšlená postava): Lochneska se na 3–5 s vynoří na jezeře z doplňku lode
// a hráč ji vyfotí kliknutím nebo ťuknutím, dokud je nad hladinou (záblesk, polaroid se snímkem v panelu). Čím rychleji, tím víc
// bodů. Občas se místo ní vynoří kachna nebo pneumatika (fotka = minus body). Kolo je 10 vynoření s pauzou 2–8 s; místa a časy
// jsou ze seedu týdne (pražské datum, ISO týden), takže celý týden mají všichni stejné kolo. Výsledek jde do týdenního
// a celkového žebříčku miniher. Během hry se ilustrační Lochneska doplňku lode nevynořuje (lib.bezPrisery).
(() => {
  const ID = 'lov_lochnesky';
  const Izomapa = window.Izomapa;
  if (!Izomapa) return;

  // ---- logika (bez kreslení, testuje tests/test-lov_lochnesky.mjs)
  const NKOLO = 10, BREH = 20, ZONA = 100, BMAX = 100, BMIN = 20, KLAM = -25;
  // ISO týden podle pražského data: "2026-w49" (malé w: žebříček bere jen [a-z0-9_-]); rok je rok čtvrtka téhož týdne
  function tyden(ms) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Prague', year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(new Date(ms)).map((q) => [q.type, +q.value]));
    const t = new Date(Date.UTC(p.year, p.month - 1, p.day));
    t.setUTCDate(p.day + 3 - (t.getUTCDay() + 6) % 7);
    const w = 1 + Math.floor((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 / 7);
    return `${t.getUTCFullYear()}-w${String(w).padStart(2, '0')}`;
  }
  // deterministická náhoda ze seedu (hash řetězce + mulberry32)
  function los(seed) {
    let a = 0;
    for (const c of seed) a = Math.imul(a ^ c.charCodeAt(0), 2654435761) >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  // kolo týdne: střed zóny a v ní NKOLO vynoření {t (s od startu), d (3–5 s), x, y, druh nes|kachna|pneu, dir}, všechna na vodě
  // aspoň BREH m od břehu; první je vždy Lochneska. null = jezero je na lov moc malé
  function rozvrh(tyd, voda, n = NKOLO) {
    const r = los('lochneska-' + tyd), [x0, y0, x1, y1] = voda.box, ok = (x, y) => voda.inside(x, y) && voda.dist(x, y) >= BREH;
    let c = null;
    for (let k = 0; k < 4000 && !c; k++) { const x = x0 + r() * (x1 - x0), y = y0 + r() * (y1 - y0); if (ok(x, y)) c = [x, y]; }
    if (!c) return null;
    const out = []; let t = 2;
    for (let i = 0; i < n; i++) {
      let p = null;
      for (let k = 0; k < 2000 && !p; k++) { const a = r() * 6.2832, q = ZONA * Math.sqrt(r()), x = c[0] + Math.cos(a) * q, y = c[1] + Math.sin(a) * q; if (ok(x, y)) p = [x, y]; }
      if (!p) return null;
      const q = r(), d = 3 + r() * 2;
      out.push({ t, d, x: p[0], y: p[1], druh: i && q < 0.2 ? (q < 0.1 ? 'kachna' : 'pneu') : 'nes', dir: r() < 0.5 ? -1 : 1 });
      t += d + 2 + r() * 6;
    }
    return out;
  }
  // body za fotku Lochnesky tl s od vynoření (z d s nad vodou): hned BMAX, na konci BMIN
  const body = (tl, d) => Math.round(BMAX - (BMAX - BMIN) * Math.max(0, Math.min(1, tl / d)));
  // čas vynoření tl (0..d) → čas animace drawNessie z doplňku lode: vynoření (0–3), krk nahoru (3–6), ponor (15–19); výpad a žvýkání přeskočí
  const ntZ = (tl, d) => (tl < 1 ? 3 * tl : tl < d - 1 ? 3 + 3 * (tl - 1) / (d - 2) : 15 + 4 * (tl - d + 1));
  // zásah kliknutím (px obrazovky): obdélník šířky w kolem X, od Y - h nahoru po kousek pod hladinu
  const zasah = (cx, cy, X, Y, w, h) => Math.abs(cx - X) <= w / 2 && cy >= Y - h && cy <= Y + h * 0.25;
  const HLASKY = { kachna: ['Kvák! To byla kachna.', 'Kachna se urazila.', 'Pěkná fotka kachny, na Lochnesku to nevypadá.'],
    pneu: ['Pneumatika. Lochneska tu nebydlí.', 'Fotka pneumatiky, redakce děkuje.', 'Pneumatika není příšera.'] };

  // ---- hra
  Izomapa.registerPlugin(ID, {
    onInit(api) {
      if (!api.getPluginData('lode')?.voda || !api.getLib('minihra')) return;   // bez doplňku lode s vodou se hra neukáže
      const L = () => api.getLib('lode'), toImg = api.toImg, gz = api.gz;
      const zivi = api.getLib('zivi_hraci');               // živí hráči (doplněk zivi_hraci), bez něj sólo
      let s = null, cache = null, hudTxt = '';
      const kolo = () => { const tyd = tyden(Date.now()); if (cache?.tyd !== tyd && L()?.voda) cache = { tyd, R: rozvrh(tyd, L().voda) }; return cache?.R; };
      if (new URLSearchParams(location.search).get('hra') === ID) window.izoLochneska = () => s;   // zkoušení: stav hry v konzoli
      const tydTxt = (tyd) => `týden ${+tyd.split('-w')[1]}`;

      const hra = api.getLib('minihra').create(api, {
        id: ID, ikona: '📸', nazev: 'Lov na Lochnesku',
        napoveda: 'Ilustrační hra se smyšlenou postavou: klikni nebo ťukni na Lochnesku, dokud je nad vodou. Kachny a pneumatiky nefoť. Esc konec.',
        zebricek: { fmt: (v) => `${v} b`, get tabulky() { const t = tyden(Date.now()); return [[`lochneska-${t}`, tydTxt(t)], ['lochneska', 'celkově']]; } },
        popis: () => { const b = hra.best(); return `Vyfoť Lochnesku, než se ponoří. Každý týden nové kolo, stejné pro všechny.${b ? ` Rekord ${b} b.` : ''}`; },
        kdy: 'Jen ve dne a mimo zimu (jezero zamrzá).',
        dostupna: () => { const e = api.getEnvironment(); return e.season !== 'winter' && e.night < 0.3 && !!kolo(); },
        souhrn: () => (s && !s.konec ? `Body ${s.body}, rekord ${hra.best(s.body)}.` : ''),   // dohrané kolo ukázalo souhrn samo
        onStart() { s = null; hudTxt = ''; const lib = L(); if (lib) lib.bezPrisery = true; },
        onStop() { s = null; zivi?.konec(); const lib = L(); if (lib) lib.bezPrisery = false; },
      });

      // panel: body a rekord, řada vynoření (hotová, právě teď, čekající), polaroidy posledních fotek, nové kolo
      const div = (css) => { const d = document.createElement('div'); d.style.cssText = css; return d; };
      const css = document.createElement('style');
      css.textContent = `@media (max-width:640px){.lln-pult{gap:8px!important;min-height:0!important;padding:4px 6px!important}.lln-pult .px-btn{min-height:48px}
.lln-rada{flex:none;width:112px;max-width:none!important}.lln-fotky{min-height:0!important}.lln-fotky>:nth-child(n+2){display:none!important}.lln-fotky>div{width:64px!important;height:64px!important}}`;   // telefon: jedna nízká řada, jen poslední fotka
      document.head.append(css);
      const pult = div('display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:10px 18px;min-height:84px;padding:6px;background:var(--panel, #1d2639)');   // na telefonu jinak průhledný nad mapou
      const skore = div('display:grid;text-align:center;min-width:72px'), bodyEl = div('font:500 1.8rem/1 var(--display, system-ui);color:var(--lamp, #f2c66d)'), rekEl = div('font-size:.75rem;color:var(--muted, #a9b3c4)');
      const rada = div('display:flex;gap:4px;max-width:220px;flex-wrap:wrap'), fotky = div('display:flex;gap:8px;min-height:76px;align-items:center');
      const znovu = document.createElement('button');
      pult.className = 'lln-pult minihra-rada'; rada.className = 'lln-rada'; fotky.className = 'lln-fotky'; skore.append(bodyEl, rekEl); rada.setAttribute('aria-hidden', 'true'); fotky.setAttribute('aria-label', 'Fotky');
      znovu.type = 'button'; znovu.className = 'px-btn'; znovu.textContent = '↺ Nové kolo'; znovu.title = 'Nové kolo (mezerník)'; znovu.hidden = true;
      znovu.addEventListener('click', () => { if (s?.konec) s = null; });
      pult.append(skore, rada, fotky, znovu); hra.ovladani(pult);
      const prazdne = () => fotky.replaceChildren(...[0, 1, 2].map(() => div('width:72px;height:72px;border:2px dashed var(--edge, #3a4762);display:grid;place-items:center;font-size:1.4rem;opacity:.5'))
        .map((d) => (d.textContent = '📷', d)));
      let radaKlic = '';
      // tečka za vynoření: zelená = vyfocená Lochneska, červená = zmeškaná nebo vyfocený klam, žlutá = právě teď, šedá = proběhlý klam
      function kresliRadu(t, E) {
        const klic = `${E ? s.R.indexOf(E) : -1}|${s.R.filter((e) => t >= e.t + e.d).length}|${s.hit.size}|${s.body}`;
        if (klic === radaKlic) return; radaKlic = klic;
        bodyEl.textContent = s.body; rekEl.textContent = `bodů · rekord ${hra.best(s.body) || 0}`;
        rada.replaceChildren(...s.R.map((e) => {
          const hit = s.hit.has(e), pryc = t >= e.t + e.d, barva = e === E ? '#ffd23a' : !pryc ? 'transparent'
            : e.druh === 'nes' ? (hit ? '#5cbf6a' : '#d0574a') : hit ? '#d0574a' : '#6b7486';
          return div(`width:14px;height:14px;border:2px solid ${e === E ? '#ffd23a' : 'var(--edge, #3a4762)'};background:${barva}`);
        }));
      }
      // polaroid: výřez kolem příšery z plátna animací na modré vodě, bílý rámeček s popiskem
      function polaroid(ctx, X, Y, r, text) {
        const c = document.createElement('canvas'), g = c.getContext('2d'), T = ctx.getTransform();
        c.width = 72; c.height = 60; g.fillStyle = '#3b6f9a'; g.fillRect(0, 0, 72, 60); g.imageSmoothingEnabled = false;
        try { g.drawImage(ctx.canvas, T.a * (X - r) + T.e, T.d * (Y - r * 0.9) + T.f, T.a * 2 * r, T.d * 1.66 * r, 0, 0, 72, 60); } catch { /* plátno bez výřezu: jen voda */ }
        const f = document.createElement('figure'), cap = document.createElement('figcaption');
        f.style.cssText = 'margin:0;padding:4px 4px 2px;background:#fbfaf4;box-shadow:0 2px 4px rgba(0,0,0,.4);transform:rotate(' + (Math.random() * 6 - 3).toFixed(1) + 'deg)';
        cap.style.cssText = 'font:600 .7rem var(--display, system-ui);color:#1b1c22;text-align:center'; cap.textContent = text;
        c.style.cssText = 'display:block;image-rendering:pixelated'; c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'Fotka Lochnesky');
        f.append(c, cap); fotky.prepend(f);
        while (fotky.children.length > 3) fotky.lastChild.remove();   // vyfocené odsunou prázdné rámečky
      }

      // kamera: celá zóna kola nad panelem hry; Lochneska aspoň ~0,7 px obrazovky na článek (25 cm), jinak ji lode nekreslí
      function kamera(view) {
        const P = s.R.map((e) => toImg(e.x, e.y, gz(e.x, e.y))), xs = P.map((p) => p[0]), ys = P.map((p) => p[1]);
        const hpx = Math.abs(toImg(0, 0, 1)[1] - toImg(0, 0, 0)[1]), panT = panelTop(view);
        const w = Math.max(...xs) - Math.min(...xs) || 1, h = Math.max(...ys) - Math.min(...ys) || 1;
        const sxT = Math.max(0.7 / (hpx * 0.25), Math.min(2, (view.cw - 120) / w, (panT - 140) / h));
        const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2;
        api.panTo(cx, cy + (view.ch - panT) / 2 / sxT, api.getView().zoom * sxT / view.sx, false);
      }
      const panelTop = (view) => Math.min(view.ch, (pult.closest('.minihra-panel') || pult).getBoundingClientRect().top || view.ch);
      const zacni = (view) => {
        s = { tyd: cache.tyd, R: kolo(), t0: Date.now(), body: 0, fot: 0, hit: new Set(), msg: null, blesk: 0, hl: null, cvak: null, scr: null, konec: null };
        prazdne(); radaKlic = ''; kamera(view);
      };
      const hlaska = (t, ms = 2200) => { s.msg = [t, Date.now() + ms]; };

      // klik na mapu během hry patří hře (karta budovy ani bublina lode se neotevře)
      api.onMapClick((e) => {
        if (!hra.active) return false;
        if (!s || s.konec) return true;
        const now = Date.now();
        if (now < (s.zaver || 0)) return true;               // závěrka se natahuje
        s.zaver = now + 400; s.hl = { X: e.screenX, Y: e.screenY, t: now };
        const c = s.scr;
        if (!c || s.hit.has(c.e) || !zasah(e.screenX, e.screenY, c.X, c.Y, c.w, c.h)) { hlaska('Cvak… jen voda.', 1200); return true; }
        s.hit.add(c.e);
        if (c.e.druh === 'nes') {
          const b = body((now - s.t0) / 1000 - c.e.t, c.e.d);
          s.body += b; s.fot++; s.blesk = now; s.cvak = { X: c.X, Y: c.Y - c.h / 2, r: c.w / 2 + 6, text: `+${b} b` };
          hlaska(b >= 80 ? `Cvak! Ostrá fotka Lochnesky +${b}` : `Cvak! Lochneska na fotce +${b}`);
        } else {
          s.body = Math.max(0, s.body + KLAM); s.blesk = now;
          const H = HLASKY[c.e.druh]; hlaska(`${H[Math.floor(Math.random() * H.length)]} ${KLAM}`, 2600);
        }
        return true;
      }, { priority: 10 });

      // kachna (kačer) a pneumatika: kreslené přes míru jako Lochneska, u = bod v px
      const R = (ctx, X, Y, u, bx, by, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round(X + bx * u), Math.round(Y + by * u), Math.ceil(w * u), Math.ceil(h * u)); };
      function klam(ctx, X, Y, u, e) {
        const m = e.dir;
        if (e.druh === 'kachna') {
          R(ctx, X, Y, u, -5, -3, 10, 4, '#1b1c22'); R(ctx, X, Y, u, -4, -2, 8, 2, '#8a7a66'); R(ctx, X, Y, u, -4, -3, 6, 1, '#c9c2b4');
          R(ctx, X, Y, u, m > 0 ? 2 : -5, -6, 3, 4, '#1b1c22'); R(ctx, X, Y, u, m > 0 ? 2.5 : -4.5, -5.5, 2, 2, '#2f7a3c');
          R(ctx, X, Y, u, m > 0 ? 2.5 : -4.5, -3.5, 2, 0.6, '#f2f0ea'); R(ctx, X, Y, u, m > 0 ? 5 : -6.5, -4.5, 1.5, 1, '#e8b030');
        } else {
          R(ctx, X, Y, u, -6, -4, 12, 5, '#1b1c22'); R(ctx, X, Y, u, -5, -3, 10, 3, '#34363c'); R(ctx, X, Y, u, -3, -2.5, 6, 2, '#3b6f9a');
          R(ctx, X, Y, u, -5, -3.5, 3, 0.6, '#5a5d66');
        }
      }
      const ring = (ctx, X, Y, a, k) => {                   // kruhy na vodě kolem vynoření
        ctx.strokeStyle = 'rgba(236,246,255,0.8)'; ctx.lineWidth = 1;
        for (let i = 0; i < 2; i++) { const r = (a * 1.6 + i) * k; ctx.globalAlpha = Math.max(0, 0.7 - a * 0.25); ctx.beginPath(); ctx.ellipse(X, Y, r, r / 2, 0, 0, 6.2832); ctx.stroke(); }
        ctx.globalAlpha = 1;
      };

      api.onFrame((ctx, view) => {
        if (!hra.active) return;
        const lib = L(); if (!lib?.voda) return;
        if (!s) { if (!kolo()) return; zacni(view); }
        const now = Date.now(), t = (now - s.t0) / 1000, { sx, ox, oy } = view, posl = s.R.at(-1);
        if (s.konec) { if (hra.pressed('action')) s = null; }
        else if (t > posl.t + posl.d + 1) {
          const n = s.R.filter((e) => e.druh === 'nes').length;
          s.konec = `Konec kola (${tydTxt(s.tyd)}): ${s.fot}/${n} fotek, ${s.body} b, rekord ${hra.best(s.body)}.${matchMedia('(max-width:640px)').matches ? '' : ' Mezerník nebo Nové kolo = znovu.'}`;   // telefon: bez popisku klávesy
          if (s.body > 0) hra.vysledek(s.body, { tabulka: `lochneska-${s.tyd}`, nadpis: tydTxt(s.tyd), tez: ['lochneska'] });
          zivi?.konec();
        }
        if (!s) return;
        if (zivi && !s.konec) { const n = s.R.length; zivi.posli({ hra: ID, x: s.R.reduce((a, e) => a + e.x, 0) / n, y: s.R.reduce((a, e) => a + e.y, 0) / n, smer: 0, v: 0 }); }   // ostatním: fotograf uprostřed zóny vynoření
        hra.pressed('action');                                // mezerník během kola nic nedělá
        const hpx = Math.abs(toImg(0, 0, 1)[1] - toImg(0, 0, 0)[1]), bp = hpx * 0.25 * sx, panT = panelTop(view);
        const E = !s.konec && s.R.find((e) => t >= e.t && t < e.t + e.d);
        s.scr = null;
        if (E) {
          const tl = t - E.t, z = gz(E.x, E.y), p = toImg(E.x, E.y, z), X = Math.round(ox + p[0] * sx), Y = Math.round(oy + p[1] * sx);
          if (E.druh === 'nes') {
            lib.drawNessie(ctx, view, { x: E.x + E.dir * 3, y: E.y, mx: E.x, my: E.y }, ntZ(tl, E.d));
            s.scr = { e: E, X, Y, w: Math.max(44, 36 * bp), h: Math.max(36, 22 * bp) };
          } else {
            const u = Math.max(1, bp * 0.9), f = Math.min(1, tl / 0.6, (E.d - tl) / 0.6);
            ring(ctx, X, Y, tl, u * 3);
            ctx.save(); ctx.beginPath(); ctx.rect(X - 10 * u, Y - 10 * u, 20 * u, 10.5 * u); ctx.clip();   // pod hladinou schovaná
            klam(ctx, X, Y + Math.round((1 - f) * 6 * u + Math.sin(now / 300) * u * 0.5), u, E); ctx.restore();
            s.scr = { e: E, X, Y, w: Math.max(36, 14 * u), h: Math.max(30, 9 * u) };
          }
          // mimo obraz (nebo pod panelem): šipka na okraji, bez prozrazení, co se vynořilo
          if (!s.hit.has(E) && (X < 0 || Y < 0 || X > view.cw || Y > panT)) {
            const cw = view.cw, MG = 40, cx = cw / 2, cy = (panT - 10) / 2, dx = X - cx, dy = Y - cy, k = Math.min((cx - MG) / Math.abs(dx || 1e-6), (cy - MG) / Math.abs(dy || 1e-6));
            const AX = Math.round(cx + dx * k), AY = Math.round(cy + dy * k), an = Math.atan2(dy, dx);
            ctx.save(); ctx.translate(AX, AY); ctx.rotate(an);
            ctx.fillStyle = '#ffd23a'; ctx.strokeStyle = '#1b1c22'; ctx.lineWidth = 2; ctx.beginPath();
            ctx.moveTo(16, 0); ctx.lineTo(-8, -11); ctx.lineTo(-3, 0); ctx.lineTo(-8, 11); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
          }
        }
        if (s.cvak) { const c = s.cvak; s.cvak = null; polaroid(ctx, c.X, c.Y, c.r, c.text); }   // výřez až po nakreslení příšery
        if (s.hl && now - s.hl.t < 350) {                    // hledáček: rohy kolem místa kliknutí
          const { X, Y } = s.hl, r = 22; ctx.strokeStyle = '#fbfaf4'; ctx.lineWidth = 2;
          for (const [cx, cy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { ctx.beginPath(); ctx.moveTo(X + cx * r, Y + cy * r - cy * 8); ctx.lineTo(X + cx * r, Y + cy * r); ctx.lineTo(X + cx * r - cx * 8, Y + cy * r); ctx.stroke(); }
        }
        if (now - s.blesk < 300) { ctx.fillStyle = `rgba(255,255,255,${0.7 * (1 - (now - s.blesk) / 300)})`; ctx.fillRect(0, 0, view.cw, view.ch); }   // záblesk

        let txt;
        if (s.konec) txt = s.konec;
        else {
          const i = s.R.filter((e) => t >= e.t).length, msg = s.msg && now < s.msg[1] ? s.msg[0] + ' · ' : '';
          txt = `${msg}${tydTxt(s.tyd)} · vynoření ${Math.max(1, i)}/${s.R.length}`;
        }
        if (txt !== hudTxt) hra.hud(hudTxt = txt);
        kresliRadu(t, E);
        if (znovu.hidden === !!s.konec) znovu.hidden = !s.konec;
      }, { layer: 'world' });
    },
  });
})();
