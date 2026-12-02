// Minihra „Ježíškova nadílka“ doplňku jezisek: hráč řídí zlatou jiskru a roznáší dárky podle dopisů dětí (skutečné ulice
// z adres ČÚZK, jméno a dárek vymyšlené). V okně domu svítí svíčka; zvonit se smí, jen když z okna nikdo nekouká.
// Herní hodiny 15:00 → 18:00 za 3 minuty, hra sama přepne zimu a soumrak a po konci vrátí pohled návštěvníka.
// Stahuje se až po Hrát (knihovna minihra, lina); data site/doplnky/jezisek/domy.json.
(() => {
  const ID = 'jezisek';
  const Izomapa = window.Izomapa;
  if (!Izomapa || Izomapa.getLib('jezisek_hra')) return;

  const rng = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const JMENA = [['Anička', 1], ['Tomáš', 0], ['Eliška', 1], ['Matěj', 0], ['Terezka', 1], ['Vojta', 0], ['Natálka', 1], ['Kuba', 0], ['Barunka', 1], ['Ondra', 0], ['Klárka', 1], ['Honzík', 0]];
  const DARKY = ['sáňky', 'pastelky', 'stavebnici', 'knížku o dinosaurech', 'brusle', 'plyšového medvěda', 'puzzle s vláčkem', 'flétnu', 'kouzelnickou sadu', 'boby', 'teplé rukavice', 'dalekohled'];
  // dopis: náhodný dům ulice s aspoň 2 adresami; stred = těžiště adres ulice (šipka ukazuje k ulici, ne k domu)
  // odkud = poloha jiskry: ulice jen do BLIZ_ULICE m (aspoň 4 nejbližší), ať se nelétá sem tam přes celou mapu
  const BLIZ_ULICE = 700, teziste = (ul) => [0, 1].map((k) => ul.a.reduce((s, p) => s + p[k], 0) / ul.a.length);
  const dopis = (u, seed, odkud) => {
    if (odkud) {
      const dal = u.map((q) => [Math.hypot(teziste(q)[0] - odkud[0], teziste(q)[1] - odkud[1]), q]).sort((a, b) => a[0] - b[0]);
      u = dal.filter((x, i) => i < 4 || x[0] <= BLIZ_ULICE).map((x) => x[1]);
    }
    const r = rng(seed), ul = u[Math.floor(r() * u.length)], dum = ul.a[Math.floor(r() * ul.a.length)], [jmeno, rod] = JMENA[Math.floor(r() * JMENA.length)];
    const stred = teziste(ul);
    return { ulice: ul.n, cast: ul.c, dum, jmeno, rod, darek: DARKY[Math.floor(r() * DARKY.length)], stred };
  };
  const cas = (s) => { const m = 15 * 60 + Math.floor(s); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };   // 1 s hry = 1 min, 15:00 → 18:00
  // z okna kouká dítě: pauza 3–8 s, pak silueta 2–5 s, dokola (seed dopisu)
  const kouka = (seed, t) => {
    const r = rng(seed * 7919 + 1);
    for (let s = 0; ; ) { s += 3 + 5 * r(); if (t < s) return false; s += 2 + 3 * r(); if (t < s) return true; }
  };
  const body = (s) => 10 + Math.round(Math.max(0, 20 - s) / 4);   // dárek 10 b + do 5 b za rychlost (s = sekund od dopisu)
  // ---- hra
  const DELKA = 180, BLIZKO = 12, ZVONIT = 1, VYSKA = 15 * 0.25;   // s hry, m od domu, s držet zvonek, jiskra 15 m kreslená ve čtvrtině
  const $ = (s) => document.querySelector(s);
  const div = (css, t) => { const e = document.createElement('div'); if (css) e.style.cssText = css; if (t) e.textContent = t; return e; };

  function start(J) {
    const { api, D } = J, toImg = api.toImg, gz = api.gz;
    let U = null, st = null, pohled = null;
    let chyba = '';
    fetch(`doplnky/${ID}/domy.json?${D.otisk}`).then((r) => (r.ok ? r.json() : Promise.reject())).then((d) => { U = d?.u || []; if (!U.length) chyba = 'Na téhle mapě nejsou adresy s ulicemi, nadílka tu nejde.'; })
      .catch(() => { U = []; chyba = 'Dopisy se nepodařilo stáhnout, zkus to znovu později.'; });
    // okno = adresní bod (uvnitř domu) posunutý ke kameře, dokud ho dům nezakrývá; null = zatím nevíme (dlaždice se načítají)
    const kamera = (() => { const a = toImg(0, 0, 0), x = toImg(1, 0, 0), y = toImg(0, 1, 0), det = (x[0] - a[0]) * (y[1] - a[1]) - (y[0] - a[0]) * (x[1] - a[1]);
      const w = [-(y[0] - a[0]) / det, (x[0] - a[0]) / det], n = Math.hypot(...w); return [w[0] / n, w[1] / n]; })();   // svět → obrazovka dolů
    const smerSveta = (sx, sy) => { const a = toImg(0, 0, 0), x = toImg(1, 0, 0), y = toImg(0, 1, 0), ax = x[0] - a[0], ay = x[1] - a[1], bx = y[0] - a[0], by = y[1] - a[1], det = ax * by - bx * ay;
      const w = [(sx * by - bx * sy) / det, (ax * sy - sx * ay) / det], n = Math.hypot(...w) || 1; return [w[0] / n, w[1] / n]; };
    // nejvýš 6 m: dál už by svíčka visela na zahradě (zakrývají i stromy); zakrytou svíčku je pak vidět přes větve
    const okno = (p) => { let x = p[0], y = p[1]; for (let k = 0; k <= 6; k++) { x = p[0] + kamera[0] * k; y = p[1] + kamera[1] * k; if (!api.occluded(x, y, gz(x, y) + 2.5)) break; } return [x, y]; };

    const novyDopis = () => {
      const s = st.seed++, d = dopis(U, s, [st.x, st.y]);
      st.d = d; st.ks = s; st.td = st.t; st.okno = null; st.zvon = 0;
      hra.hint(`„Milý Ježíšku, bydlím v ulici ${d.ulice} (${d.cast}) a moc bych ${d.rod ? 'chtěla' : 'chtěl'} ${d.darek}. ${d.jmeno}“ Hledej svíčku v okně.`);
    };
    const zacni = () => {
      const v = api.getView(), q = api.imgToWorld(v.x, v.y);   // start uprostřed pohledu, nejblíž k adrese
      let c = U[0].a[0], best = Infinity;
      for (const ul of U) for (const p of ul.a) { const e = Math.hypot(p[0] - q[0], p[1] - q[1]); if (e < best) { best = e; c = p; } }
      st = { t: 0, seed: (Date.now() / 1000) | 0, x: c[0], y: c[1], hist: [], darky: 0, body: 0, chyt: 0, hotovo: [], konec: false, zvon: 0, vx: 0, vy: 0, turbo: 1 };
      novyDopis();
    };
    // pohled návštěvníka: zima, jasno, soumrak; po konci zpátky
    // přes setEnvironment: na rozdíl od klikání do panelu neuloží „skutečný čas“ jako vypnutý ani nepřipíchne vzhled do odkazu
    const nocNa = (f) => { if (Math.round(api.getEnvironment().night * 100) !== Math.round(f * 100)) api.setEnvironment({ night: f }); };
    const vratPohled = (p) => p && api.setEnvironment({ season: p.season, weather: p.weather, realWeather: p.realWeather, realTime: p.realTime, ...(p.realTime ? {} : { night: p.night }) });

    const hra = api.getLib('minihra').create(api, {
      id: ID, ikona: '🎁', nazev: 'Ježíškova nadílka', napoveda: 'Ilustrační hra: dopis řekne ulici, dům najdeš podle svíčky v okně. Zvoň, jen když z okna nikdo nekouká. Esc konec.',
      klavesy: { up: 'let', down: 'let', left: 'let', right: 'let', action: 'zvonit (držet)' },
      popis: () => { const b = hra.best(); return `Roznes dárky podle dopisů dětí do 18:00, ať tě nikdo nevidí.${b ? ` Rekord ${b} b.` : ''}`; },
      kdy: 'Jen v adventu (1. 12.–6. 1.).', dostupna: J.dostupna, zebricek: { tabulka: `nadilka-${J.rok()}`, fmt: (v) => `${v} b` },
      souhrn: () => (st ? `Dárků ${st.darky}, ${st.body} b, rekord ${hra.best(st.body)} b.` : ''),
      onStart() { pohled = api.getEnvironment(); api.setEnvironment({ season: 'winter', weather: 'clear', night: 0.75 }); st = null; },
      onStop() { st = null; pustKnipl(); vratPohled(pohled); pohled = null; },
    });

    // pult: knipl (směr letu na obrazovce, víc vychýlit = rychleji), hodiny do 18:00, okno domu („kouká někdo?“), velké tlačítko 🔔 Nadělit (držet) / Znovu
    const NS = 'http://www.w3.org/2000/svg', svg = (tag, a) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); return e; };
    const pult = div('display:flex;flex-wrap:wrap;justify-content:center;align-items:flex-start;gap:8px 6px;touch-action:none');
    const sloupec = (el, popisek) => { const c = div('display:flex;flex-direction:column;align-items:center;gap:5px'), l = div('font:500 .62rem monospace;color:#a9b3c4;white-space:nowrap;height:12px', popisek); c.append(el, l); pult.append(c); return l; };
    const pad = div('position:relative;width:84px;height:84px;flex:none;background:#1b2233;border:2px solid #6b7488;cursor:grab;touch-action:none;'
      + 'background-image:linear-gradient(#3a4356,#3a4356),linear-gradient(#3a4356,#3a4356);background-size:2px 100%,100% 2px;background-position:center;background-repeat:no-repeat');
    const knob = div('position:absolute;left:29px;top:29px;width:22px;height:22px;background:#c8962a;border:2px solid #fff1b0;box-shadow:0 0 8px #ffd66e;pointer-events:none');
    pad.setAttribute('role', 'group'); pad.setAttribute('aria-label', 'Knipl'); pad.title = 'Knipl: táhni, kam má jiskra letět; čím dál, tím rychleji'; pad.append(knob);
    const hod = svg('svg', { width: 84, height: 84, viewBox: '-42 -42 84 84' });
    hod.append(svg('circle', { r: 40, fill: '#1b2233', stroke: '#6b7488', 'stroke-width': 2 }));
    for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, r1 = i % 3 ? 33 : 30; hod.append(svg('line', { x1: Math.sin(a) * r1, y1: -Math.cos(a) * r1, x2: Math.sin(a) * 36, y2: -Math.cos(a) * 36, stroke: '#6b7488', 'stroke-width': i % 3 ? 1.5 : 2.5 })); }
    hod.append(svg('line', { x1: 0, y1: 29, x2: 0, y2: 37, stroke: '#e8574a', 'stroke-width': 4 }));   // 18:00 = večeře
    const hodTxt = svg('text', { y: 17, 'text-anchor': 'middle', fill: '#ffe9a8', 'font-size': 11, 'font-family': 'monospace', 'font-weight': 600 });
    const rHod = svg('line', { x1: 0, y1: 0, x2: 0, y2: -18, stroke: '#ffe9a8', 'stroke-width': 3.5, 'stroke-linecap': 'round' }), rMin = svg('line', { x1: 0, y1: 0, x2: 0, y2: -28, stroke: '#ffe9a8', 'stroke-width': 2, 'stroke-linecap': 'round' });
    hod.append(hodTxt, rHod, rMin, svg('circle', { r: 3, fill: '#c8962a' })); hod.setAttribute('role', 'img');
    const ok = div('position:relative;width:60px;height:84px;flex:none;box-sizing:border-box;background:#2a2230;border:3px solid #6b5a44;box-shadow:inset 0 0 0 2px #3a3040');
    ok.setAttribute('role', 'img'); ok.title = 'Okno domu z dopisu: kouká někdo?';
    const sklo = div('position:absolute;inset:3px;background:#3a3550;transition:background .3s'), dite = div('position:absolute;left:18px;bottom:3px;width:18px;height:30px;background:#141018;border-radius:9px 9px 2px 2px;display:none');
    const svic = div('position:absolute;left:25px;bottom:3px;width:5px;height:9px;background:#f3ead8'), plam = div('position:absolute;left:25px;bottom:12px;width:5px;height:6px;background:#ffb93a;border-radius:50% 50% 40% 40%;box-shadow:0 0 6px #ffd66e');
    ok.append(sklo, dite, svic, plam);
    // radar jako u letadel: daleko ukazuje ulici, do 150 m dům; měřítko logaritmické (střed 0, okraj 3 km); do 40 m ho vystřídá okno
    const rad = document.createElement('canvas'); rad.width = rad.height = 128; rad.style.cssText = 'width:64px;height:64px;margin:10px 0;flex:none;border-radius:50%';   // 2× kvůli ostrosti
    rad.setAttribute('role', 'img'); const rc = rad.getContext('2d');
    const radR = (d) => 38 * Math.min(1, Math.log1p(d / 25) / Math.log1p(3000 / 25));
    const oknoRadar = div('display:grid;place-items:center;width:64px;height:84px'); oknoRadar.append(rad, ok);
    let blip = null;   // [x, y, jas] tečka cíle, obnoví ji až paprsek
    const kresliRadar = (now, uhel, d, cilDum) => {
      const sw = (now / 1400 * 2 * Math.PI) % (2 * Math.PI), pr = rad._sw ?? sw; rad._sw = sw;
      const prosel = (a) => { const x = ((a - pr) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI), y = ((sw - pr) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI); return x <= y; };
      if (!blip || prosel(uhel)) blip = [Math.cos(uhel) * radR(d), Math.sin(uhel) * radR(d), 1];
      else blip[2] = Math.max(0.25, blip[2] - 0.012);
      rc.setTransform(128 / 84, 0, 0, 128 / 84, 64, 64); rc.clearRect(-42, -42, 84, 84);
      rc.fillStyle = '#0d2418'; rc.beginPath(); rc.arc(0, 0, 41, 0, 7); rc.fill();
      rc.strokeStyle = '#2f6b45'; rc.lineWidth = 1;
      for (const m of [100, 500]) { rc.beginPath(); rc.arc(0, 0, radR(m), 0, 7); rc.stroke(); }
      rc.beginPath(); rc.moveTo(-40, 0); rc.lineTo(40, 0); rc.moveTo(0, -40); rc.lineTo(0, 40); rc.stroke();
      const g = rc.createConicGradient ? rc.createConicGradient(sw - 0.9, 0, 0) : null;   // vlečka paprsku
      if (g) { g.addColorStop(0, 'rgba(90,230,140,0)'); g.addColorStop(0.143, 'rgba(90,230,140,.35)'); g.addColorStop(0.144, 'rgba(90,230,140,0)'); rc.fillStyle = g; rc.beginPath(); rc.arc(0, 0, 40, 0, 7); rc.fill(); }
      rc.strokeStyle = '#7dffae'; rc.beginPath(); rc.moveTo(0, 0); rc.lineTo(Math.cos(sw) * 40, Math.sin(sw) * 40); rc.stroke();
      rc.fillStyle = `rgba(${cilDum ? '255,214,110' : '255,150,90'},${blip[2]})`; rc.beginPath(); rc.arc(blip[0], blip[1], cilDum ? 4 : 3.5, 0, 7); rc.fill();
      rc.fillStyle = '#fffbe0'; rc.fillRect(-1.5, -1.5, 3, 3);   // jiskra uprostřed
      rc.strokeStyle = '#6b7488'; rc.lineWidth = 2; rc.beginPath(); rc.arc(0, 0, 41, 0, 7); rc.stroke();
    };
    const tl = document.createElement('button'); tl.type = 'button'; tl.className = 'px-btn'; tl.style.cssText = 'min-width:96px;height:84px;font-size:1rem;padding:0 6px;touch-action:none';
    tl.textContent = '🔔 Nadělit';
    tl.addEventListener('pointerdown', (e) => { e.preventDefault(); if (st?.konec) { st = null; return; } hra.drz('action', true); try { tl.setPointerCapture(e.pointerId); } catch {} });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) tl.addEventListener(ev, () => hra.drz('action', false));
    tl.addEventListener('contextmenu', (e) => e.preventDefault());
    // superpohon: držet (Shift nebo tlačítko) = 2,2× rychleji, energie na 12 s, dobije se za 6 s
    let turboKl = false, turboTl = false;
    const tb = document.createElement('button'); tb.type = 'button'; tb.className = 'px-btn'; tb.style.cssText = 'position:relative;width:64px;height:84px;font-size:.75rem;touch-action:none;overflow:hidden;padding:0';
    const tbBar = div('position:absolute;left:0;bottom:0;height:6px;width:100%;background:#ffd66e;transform-origin:left'), tbTxt = div('position:relative;display:grid;gap:2px'); tbTxt.append(div('font-size:1.4rem', '🚀'), div('', 'Turbo'));
    tb.append(tbTxt, tbBar); tb.title = 'Superpohon (Shift): držet = rychleji, energie se dobíjí';
    tb.addEventListener('pointerdown', (e) => { e.preventDefault(); turboTl = true; try { tb.setPointerCapture(e.pointerId); } catch {} });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) tb.addEventListener(ev, () => { turboTl = false; });
    tb.addEventListener('contextmenu', (e) => e.preventDefault());
    const shift = (dole) => (e) => { if (e.key === 'Shift') turboKl = dole && hra.active; };
    window.addEventListener('keydown', shift(true)); window.addEventListener('keyup', shift(false)); window.addEventListener('blur', () => { turboKl = false; });
    sloupec(pad, 'let'); sloupec(tb, 'Shift').className = 'jz-klav'; sloupec(hod, 'do večeře'); const okTxt = sloupec(oknoRadar, ''), tlTxt = sloupec(tl, 'drž u domu 1 s');
    const sty = document.createElement('style'); sty.textContent = '@media (max-width:640px){.jz-klav{visibility:hidden}}'; document.head.append(sty);   // telefon: bez popisku klávesy (Shift)
    pult.classList.add('minihra-rada'); hra.ovladani(pult);   // telefon: jedna řada, knihovna ji zmenší na šířku
    const kl = pult.querySelector('.minihra-kl');   // popisky kláves: jeden řádek pod přístroji
    // display z CSS knihovny (na mobilu se popisky kláves skryjí)
    if (kl) { kl.style.cssText = 'flex-basis:100%;grid-area:auto;grid-auto-flow:column;justify-content:center;gap:14px;padding:0;font-size:.72rem;color:#a9b3c4'; const t = document.createElement('span'); t.textContent = 'Shift = superpohon'; kl.append(t); }
    let pid = null, kx = 0, ky = 0, kStr = '', pStr = '', tbE = -1, tbZ = false, kmStr = null;
    const knipl = (x, y) => { kx = x; ky = y; };
    const tah = (e) => { const r = pad.getBoundingClientRect(), o = (q) => Math.max(-1, Math.min(1, q * 2 - 1)); knipl(o((e.clientX - r.left) / r.width), o((e.clientY - r.top) / r.height)); };
    function pustKnipl() { pid = null; kx = ky = 0; }
    pad.addEventListener('pointerdown', (e) => { if (pid !== null) return; e.preventDefault(); pid = e.pointerId; try { pad.setPointerCapture(pid); } catch {} tah(e); });
    pad.addEventListener('pointermove', (e) => { if (e.pointerId === pid) tah(e); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(ev, (e) => { if (e.pointerId === pid) { knipl(0, 0); pid = null; } });
    pad.addEventListener('contextmenu', (e) => e.preventDefault());

    const ukazPult = (dd, dUl, k, uhel, kDomu) => {             // uhel = směr k cíli na obrazovce (rad)                  // dd = k domu, dUl = k těžišti ulice (m)
      const blizko = dd <= 40;
      // jak blízko: daleko metry k ulici (zaokrouhleně), pak přihořívá / hoří, u domu okno                      // DOM jen při změně
      const K = hra.keys, x = pid === null ? +K.right - +K.left : kx, y = pid === null ? +K.down - +K.up : ky;
      const t = `translate(${Math.round(x * 29)}px,${Math.round(y * 29)}px)`;
      if (t !== kStr) knob.style.transform = kStr = t;
      const radarem = !st.konec && dd > 40;
      if (radarem !== kmStr) { kmStr = radarem; rad.style.display = radarem ? '' : 'none'; ok.style.display = radarem ? 'none' : ''; }
      if (radarem) kresliRadar(performance.now(), uhel, kDomu ? dd : dUl, kDomu);
      const e = Math.round(st.turbo * 50) / 50;
      if (e !== tbE) { tbE = e; tbBar.style.transform = `scaleX(${e})`; tbBar.style.background = e < 0.25 ? '#e8574a' : '#ffd66e'; }
      if (st.zene !== tbZ) { tbZ = st.zene; tb.style.boxShadow = tbZ ? '0 0 12px #ffd66e' : ''; }
      const dCil = kDomu ? dd : dUl;
      const [txt, barva] = st.konec ? ['', '#a9b3c4'] : dd <= BLIZKO ? (k ? ['kouká dítě!', '#ff8a7a'] : ['nikdo, zvoň!', '#9be39b']) : dd <= 40 ? ['hoří!', '#ff6a4a']
        : dd <= 150 ? ['přihořívá', '#ffb347'] : [`${(kDomu ? 'k domu ' : '') + (dCil < 1000 ? Math.round(dCil / 10) * 10 + ' m' : (dCil / 1000).toFixed(1).replace('.', ',') + ' km')}`, kDomu ? '#ffd66e' : '#a9b3c4'];
      const s = `${cas(st.t)}|${blizko}|${k}|${st.konec}|${txt}`;
      if (s === pStr) return;
      pStr = s; hodTxt.textContent = cas(Math.min(DELKA, st.t)); hod.setAttribute('aria-label', `Hodiny ${hodTxt.textContent}`);
      const m = 15 * 60 + Math.min(DELKA, st.t);   // herní minuty od půlnoci
      rHod.setAttribute('transform', `rotate(${(m / 60 % 12) * 30})`); rMin.setAttribute('transform', `rotate(${(m % 60) * 6})`);
      sklo.style.background = blizko ? (k ? '#e8b25a' : '#f2c46e') : '#3a3550'; dite.style.display = blizko && k ? 'block' : 'none';
      svic.style.display = plam.style.display = blizko ? 'block' : 'none';
      okTxt.textContent = txt; okTxt.style.color = barva;
      ok.setAttribute('aria-label', `Okno: ${okTxt.textContent}`);
      tl.textContent = st.konec ? '↺ Znovu' : '🔔 Nadělit'; tlTxt.textContent = st.konec ? 'nové kolo' : 'drž u domu 1 s'; pad.style.visibility = st.konec ? 'hidden' : '';
    };

    const glow = (ctx, x, y, r, rgb, a) => { const gr = ctx.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(1, `rgba(${rgb},0)`); ctx.fillStyle = gr; ctx.fillRect(x - r, y - r, 2 * r, 2 * r); };
    const zvonek = (ctx, x, y, u, uhel) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(uhel); ctx.scale(u, u);
      ctx.fillStyle = 'rgba(40,24,8,0.9)'; ctx.fillRect(-3.4, 0.6, 6.8, 6.4);
      ctx.fillStyle = '#e8b83a'; ctx.beginPath(); ctx.moveTo(-1.6, 1); ctx.lineTo(1.6, 1); ctx.lineTo(3, 6); ctx.lineTo(-3, 6); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff1b0'; ctx.fillRect(-1, 1.6, 0.8, 3.4); ctx.fillStyle = '#b8862a'; ctx.fillRect(-0.6, 6, 1.2, 1.2); ctx.restore();
    };
    const sipka = (ctx, view, cx, cy, sx, sy) => {        // šipka na okraji obrazovky k ulici z dopisu
      const W = ctx.canvas.width, Hh = ctx.canvas.height, dx = sx - cx, dy = sy - cy, m = 40;
      if (sx > m && sx < W - m && sy > m && sy < Hh - m) return;
      const k = Math.min((W / 2 - m) / Math.abs(dx || 1e-6), (Hh / 2 - m) / Math.abs(dy || 1e-6)), x = cx + dx * k, y = cy + dy * k, a = Math.atan2(dy, dx);
      ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.fillStyle = 'rgba(20,16,10,.8)'; ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(-10, -12); ctx.lineTo(-10, 12); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffd66e'; ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(-7, -8); ctx.lineTo(-7, 8); ctx.closePath(); ctx.fill(); ctx.restore();
    };
    const zprava = (t) => { st.zpr = t; st.zprT = 2.5; };

    api.onFrame((ctx, view) => {
      if (!hra.active || !U) return;
      if (!U.length) { if (chyba) { hra.hint(chyba); chyba = ''; } return; }
      if (!st) { zacni(); return; }
      const dt = Math.min(0.1, view.dt || 0), K = hra.keys;
      if (!st.konec) {
        st.t += dt;
        nocNa(0.75 + 0.25 * Math.min(1, st.t / DELKA));   // prosincový podvečer: hned tma, do 18:00 úplná noc
        const jx = pid === null ? +K.right - +K.left : kx, jy = pid === null ? +K.down - +K.up : ky, m = Math.min(1, Math.hypot(jx, jy));
        let vx = 0, vy = 0;
        const turbo = (turboKl || turboTl) && st.turbo > 0 && m > 0.15;
        st.turbo = Math.max(0, Math.min(1, st.turbo + (turbo ? -dt / 12 : dt / 6))); st.zene = turbo;
        if (m > 0.15) { const [wx, wy] = smerSveta(jx, jy), v0 = (pid === null ? 25 : 12 + 18 * m) * (turbo ? 2.2 : 1),
            v = turbo || Math.hypot(st.d.dum[0] - st.x, st.d.dum[1] - st.y) > 40 ? v0 : Math.min(v0, 12);   // u domu bez turba zpomalí, ať jde zastavit
          vx = wx * v; vy = wy * v; }
        st.vx += (vx - st.vx) * Math.min(1, dt * 4); st.vy += (vy - st.vy) * Math.min(1, dt * 4);   // jiskra se rozjíždí a brzdí plynule
        st.x += st.vx * dt; st.y += st.vy * dt;
        const d = st.d, dd = Math.hypot(d.dum[0] - st.x, d.dum[1] - st.y), k = kouka(st.ks, st.t - st.td);
        if (K.action) {
          if (dd > BLIZKO * 2.5) { if (!st.zvon) zprava('Tady nikdo dopis nepsal. Hledej svíčku v okně.'); st.zvon = 0.01; }
          else if (k && st.zvon >= 0) {                  // dítě u okna: viděli tě
            st.chyt++; if (st.darky) { st.darky--; st.hotovo.pop(); } st.body = Math.max(0, st.body - 10); hra.drz('action', false);
            zprava('Málem tě viděli! Dárek se ztratil, dítě napsalo nový dopis.'); novyDopis();
          } else if (dd <= BLIZKO) {
            st.zvon += dt;
            if (st.zvon >= ZVONIT) {
              st.darky++; st.body += body(st.t - st.td); st.hotovo.push(st.okno || st.d.dum); hra.drz('action', false);
              zprava(`Naděleno! ${d.jmeno} dostane ${d.darek}.`); novyDopis();
            }
          } else if (!st.zvon) { zprava('Blíž k oknu se svíčkou.'); st.zvon = 0.01; }
        } else st.zvon = 0;
        if (st.t >= DELKA) {
          st.konec = true; hra.drz('action', false); hra.best(st.body);
          hra.hint(`18:00, štědrovečerní večeře. Rozneseno: ${st.darky} ${st.darky === 1 ? 'dárek' : st.darky < 5 && st.darky ? 'dárky' : 'dárků'}, ${st.body} b. Znovu = nová nadílka.`);
          if (st.body > 0) hra.vysledek(st.body, { tabulka: `nadilka-${J.rok()}`, tez: ['nadilka'] });
        }
      } else if (hra.pressed('action')) { st = null; return; }
      hra.pressed('action');
      hra.follow(st.x, st.y, gz(st.x, st.y) + VYSKA, hra.zoomM(0.18, dt));   // zblízka (0,18 m na px obrazovky), ať jsou vidět okna
      const u = Math.max(2, Math.abs(toImg(0, 0, 1)[1] - toImg(0, 0, 0)[1]) * 0.1 * view.sx),   // px na 10 cm, aspoň 2 (jiskra a svíčka musí být vidět)
        { sx, ox, oy } = view, noc = Math.min(1, view.night);
      const scr = (x, y, z) => { const ip = toImg(x, y, z); return [ox + ip[0] * sx, oy + ip[1] * sx]; };
      // okno z dopisu: svíčka, za ní občas silueta dítěte; nadělené domy svítí dál
      if (!st.okno && Math.hypot(st.d.dum[0] - st.x, st.d.dum[1] - st.y) < 150) st.okno = okno(st.d.dum);   // až zblízka: data domů čtverce už jsou načtená
      for (const w of st.hotovo) { const W = scr(w[0], w[1], gz(w[0], w[1]) + 2.5); if (W[0] < -50 || W[1] < -50 || W[0] > ctx.canvas.width + 50 || W[1] > ctx.canvas.height + 50) continue; glow(ctx, W[0], W[1], 14 * u, '255,206,120', 0.6 * noc + 0.2); }
      const k = kouka(st.ks, st.t - st.td), dd = Math.hypot(st.d.dum[0] - st.x, st.d.dum[1] - st.y);
      if (st.okno && !st.konec) {
        const [wx, wy] = st.okno, W = scr(wx, wy, gz(wx, wy) + 2.5), f = 0.7 + 0.3 * Math.sin(view.now / 90 + Math.sin(view.now / 37));
        glow(ctx, W[0], W[1], 10 * u, '255,190,90', (0.35 + 0.4 * noc) * f);
        ctx.fillStyle = 'rgba(50,30,20,.9)'; ctx.fillRect(Math.round(W[0] - 2.2 * u), Math.round(W[1] - 3 * u), Math.round(4.4 * u), Math.round(5.4 * u));
        ctx.fillStyle = `rgba(242,196,110,${0.8 * f})`; ctx.fillRect(Math.round(W[0] - 1.8 * u), Math.round(W[1] - 2.6 * u), Math.round(3.6 * u), Math.round(4.6 * u));
        if (k) { ctx.fillStyle = '#141018'; ctx.fillRect(Math.round(W[0] - 1 * u), Math.round(W[1] - 2 * u), Math.round(2 * u), Math.round(4 * u)); }   // silueta dítěte
        ctx.fillStyle = '#f3ead8'; ctx.fillRect(Math.round(W[0] + 0.6 * u), Math.round(W[1] + 0.6 * u), Math.max(1, Math.round(0.5 * u)), Math.max(1, Math.round(1.2 * u)));
        ctx.fillStyle = '#ffb93a'; ctx.fillRect(Math.round(W[0] + 0.6 * u), Math.round(W[1] + 0.6 * u - Math.max(1, 0.8 * u * f)), Math.max(1, Math.round(0.5 * u)), Math.max(1, Math.round(0.8 * u * f)));
      }
      // jiskra s ohonem a stínem na zemi
      const z = gz(st.x, st.y), S = scr(st.x, st.y, z + VYSKA), G = scr(st.x, st.y, z);
      st.hist.unshift([st.x, st.y]); if (st.hist.length > (st.zene ? 24 : 14)) st.hist.pop();
      ctx.fillStyle = 'rgba(20,16,30,.35)'; ctx.fillRect(Math.round(G[0] - 1.5 * u), Math.round(G[1] - 0.5 * u), Math.round(3 * u), Math.max(1, Math.round(u)));
      st.hist.forEach(([hx, hy], j) => {
        if (!j) return;
        const Q = scr(hx, hy, gz(hx, hy) + VYSKA), tw = 0.5 + 0.5 * Math.sin(view.now / 40 + j * 2.1), s = Math.max(1, Math.round(u * (1.4 - j * 0.07)));
        ctx.fillStyle = `rgba(255,${200 + 2 * j},${90 + 5 * j},${Math.max(0, 1 - j / st.hist.length) * 0.8 * tw})`; ctx.fillRect(Math.round(Q[0] + Math.sin(j * 1.7) * u), Math.round(Q[1] + Math.cos(j * 2.3) * u), s, s);
      });
      glow(ctx, S[0], S[1], 10 * u, '255,214,110', 0.85);
      const c = Math.max(2, Math.round(1.8 * u)); ctx.fillStyle = '#fffbe0'; ctx.fillRect(Math.round(S[0] - c / 2), Math.round(S[1] - c / 2), c, c);
      if (st.zvon > 0.01) {                               // zvoní: zvoneček a kroužek, jak dlouho ještě držet
        zvonek(ctx, S[0] + 4 * u, S[1] - 9 * u, u, Math.sin(view.now / 60) * 0.5);
        ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = Math.max(2, u * 0.6); ctx.beginPath(); ctx.arc(S[0], S[1], 6 * u, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * Math.min(1, st.zvon / ZVONIT)); ctx.stroke();
      }
      // na ulici (do 120 m od jejího středu) nebo do 150 m od domu míří radar a šipka už k domu: dlouhá ulice má dům daleko od středu
      const dUl = Math.hypot(st.d.stred[0] - st.x, st.d.stred[1] - st.y), kDomu = dd <= 150 || dUl <= 120, cil = kDomu ? st.d.dum : st.d.stred;
      const C = scr(cil[0], cil[1], gz(cil[0], cil[1]) + VYSKA);
      if (!st.konec && dd > 40) sipka(ctx, view, ctx.canvas.width / 2, ctx.canvas.height / 2, C[0], C[1]);
      if (st.zprT > 0) { st.zprT -= dt; if (st.zprT <= 0) st.zpr = ''; }
      hra.hud(st.konec ? `Konec · ${st.darky} 🎁 · ${st.body} b` : `${cas(st.t)} · ${st.d.ulice} · ${st.darky} 🎁 · ${st.body} b${st.zpr ? ` · ${st.zpr}` : ''}`);
      ukazPult(dd, dUl, k, Math.atan2(C[1] - S[1], C[0] - S[0]), kDomu);
    }, { layer: 'world' });
    if (/[?&]hra=jezisek\b/.test(location.search)) window.izoNadilka = () => st;   // zkoušení: stav kola (jen s ?hra=jezisek)
    return hra;
  }
  Izomapa.registerLib('jezisek_hra', { start });
  const J = Izomapa.getLib(ID);
  if (J) start(J);
})();
