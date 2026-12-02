// Doplněk „Řídit vláček“ (minihra, ilustrační): hráč řídí silniční výletní vláček z doplňku vlacek po jeho okruhu přes
// zastávky. Jede po trase, takže řídí jen plyn (↑) a brzdu (↓); vláček má setrvačnost a nejvyšší rychlost z dat (rychlost_max).
// Na zastávce musí zastavit (do 6 m od ní skoro na místě), stojí stani_s, lidé vystoupí a nastoupí, pak jede dál.
// Hodiny hry jedou podle jízdního řádu vláčku (první odjezd otočky), HUD ukazuje další zastávku, vzdálenost a zpoždění
// nebo náskok; za příjezd do ±1 min plné body, pak méně, projetí zastávky bez zastavení ubírá. Na konečné začne další kolo.
// Trasu, jízdní řád a kreslení soupravy bere z Izomapa.getLib('vlacek'); ilustrační vláček během hry nejezdí (lib.skryt).
// Hraje se jen tehdy, kdy jezdí i ilustrační vláček: ve zvoleném období, ve dne, ne v dešti ani ve sněhu.
(() => {
  const ID = 'rizeni_vlacku';
  const Izomapa = window.Izomapa;
  if (!Izomapa) return;

  // ---- logika (bez kreslení, testuje tests/test-rizeni_vlacku.mjs)
  const OKNO = 6, PLYN = 0.5, BRZDA = 1.4, VALENI = 0.08, STOJI = 0.3, PROJETI = -5;   // m, m/s², m/s, body
  // jízdní řád hry: zastávky okruhu [{i, s, prij, odj}] (s m po okruhu, časy s od začátku otočky) z hooku vlacek (okruh,
  // kf seřazené podle času); zastávka = po sobě jdoucí body kf se stejnou vzdáleností, příjezd první, odjezd poslední;
  // k = měřítko délky okruhu v prohlížeči proti hooku; null, když zastávka v kf chybí
  function jizdniRad(okruh, kf, k) {
    const out = []; let j = 0;
    for (const [i, d] of okruh) {
      while (j < kf.length && Math.abs(kf[j][1] - d) > 0.5) j++;
      if (j >= kf.length) return null;
      const prij = kf[j][0];
      while (j + 1 < kf.length && Math.abs(kf[j + 1][1] - d) <= 0.5) j++;
      out.push({ i, s: d * k, prij, odj: kf[j][0] });
    }
    return out.length > 1 ? out : null;
  }
  // podélná jízda: plyn rozjíždí, brzda brzdí, bez obojího vláček pomalu dojíždí; nikdy necouvá, nejvýš vmax; při stání stojí
  function krok(st, k, dt, vmax) {
    const a = st.faze === 'stoji' ? -BRZDA : k.down ? -BRZDA : k.up ? PLYN : -VALENI;
    st.v = Math.max(0, Math.min(vmax, st.v + a * dt)); st.s += st.v * dt; st.t += dt;
  }
  const bodyZa = (zp) => { const a = Math.abs(zp); return a <= 60 ? 10 : Math.max(1, Math.round(10 - (a - 60) / 30)); };   // příjezd ±1 min plno
  // další zastávka; za konečnou (zpět na začátku okruhu) další kolo: poloha od začátku a hodiny znovu od prvního odjezdu
  function dalsi(st, rad, typ, b) {
    const z = rad[st.i];
    if (++st.i >= rad.length) { st.s -= z.s - rad[0].s; st.t = rad[0].odj; st.i = 1; st.kolo++; }
    return { typ, z, b };
  }
  // po kroku: 'prijezd' (zastavil do OKNO m od zastávky, body za dochvilnost), 'projel' (minul ji o víc než OKNO), 'odjezd'
  // (po stání); jinak null
  function zastavky(st, rad, dt, stani) {
    const z = rad[st.i];
    if (st.faze === 'stoji') {
      if ((st.cek -= dt) > 0) return null;
      st.faze = 'jede'; return dalsi(st, rad, 'odjezd', 0);
    }
    if (st.v < STOJI && Math.abs(st.s - z.s) <= OKNO) {
      const zp = st.t - z.prij, b = bodyZa(zp);
      st.body += b; st.faze = 'stoji'; st.cek = stani; st.v = 0;
      return { typ: 'prijezd', z, b, zp };
    }
    if (st.s > z.s + OKNO) { st.body += PROJETI; return dalsi(st, rad, 'projel', PROJETI); }
    return null;
  }
  // zpoždění (+) nebo náskok (−) v s: na trase proti plánu mezi odjezdem z minulé a příjezdem na další zastávku,
  // při stání proti odjezdu ze zastávky
  function zpozdeni(st, rad) {
    const b = rad[st.i];
    if (st.faze === 'stoji') return st.t + st.cek - b.odj;
    const a = rad[st.i - 1], f = Math.max(0, Math.min(1, (st.s - a.s) / ((b.s - a.s) || 1)));
    return st.t - (a.odj + (b.prij - a.odj) * f);
  }
  const mss = (t) => { t = Math.round(Math.abs(t)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
  const zpTxt = (zp) => (Math.abs(zp) < 30 ? 'včas' : zp > 0 ? `zpoždění +${mss(zp)}` : `náskok ${mss(zp)}`);
  const hodiny = (t) => { t = ((Math.floor(t) % 86400) + 86400) % 86400; return `${Math.floor(t / 3600)}:${String(Math.floor(t / 60) % 60).padStart(2, '0')}`; };
  // cestující na zastávce: kolik vystoupí a nastoupí (na konečné vystoupí všichni); r1, r2 náhodná čísla 0–1, kap míst
  function cestujici(ve, r1, r2, kap, konecna) {
    const vys = konecna ? ve : Math.floor(r1 * (ve + 1));
    return { vys, nas: Math.min(kap - (ve - vys), Math.floor(r2 * 9)) };
  }

  // ---- hra
  Izomapa.registerPlugin(ID, {
    onInit(api) {
      const D = api.getPluginData('vlacek');
      if (!D?.okruh?.length || !D.kf?.length || !api.getLib('minihra')) return;   // bez doplňku vlacek (nebo starých dat bez okruhu) hra není
      const V = () => api.getLib('vlacek'), toImg = api.toImg, gz = api.gz, ZOOM = 2.2;
      const vmax = D.vmax || 25 / 3.6, stani = D.stani ?? 30, kap = 12 * Math.max(1, D.vagony ?? 3);
      const nazev = (z) => D.zastavky?.[z.i]?.nazev || 'zastávka';
      const zivi = api.getLib('zivi_hraci');               // živí hráči (doplněk zivi_hraci), bez něj sólo
      // cizí vláček (živí hráči): poloha čela po okruhu = bod trasy nejblíž dopočtené poloze, hledaný ±40 m kolem poslané (po 50 m)
      zivi?.registrujKresleni(ID, (ctx, view, h) => {
        const lib = V(), s0 = h.extra?.s;
        if (!lib || !Number.isFinite(s0)) return;
        let b = s0, bd = Infinity;
        for (let s = s0 - 40; s <= s0 + 40; s++) { const [px, py] = lib.at(s), d = (px - h.x) ** 2 + (py - h.y) ** 2; if (d < bd) { bd = d; b = s; } }
        ctx.filter = 'sepia(1) saturate(3) hue-rotate(225deg)';   // cizí hráč fialově (filtr vrátí ctx.restore v zivi_hraci)
        lib.kresli(ctx, view, b);
        return 4;
      });
      let st = null, rad = null;
      if (new URLSearchParams(location.search).get('hra') === ID) window.izoVlacek = () => st;   // zkoušení: stav hry

      function zacni(view, lib) {
        rad = jizdniRad(D.okruh, D.kf, lib.k);
        if (!rad) { hra.stop(); return; }
        st = { s: rad[0].s, v: 0, t: rad[0].odj, i: 1, faze: 'jede', cek: 0, body: 0, kolo: 1, ve: 3 + Math.floor(Math.random() * 6), vys: 0, nas: 0 };
        hra.hint(`Odjezd ${hodiny(D.t0 + st.t)} z: ${nazev(rad[0])}. Plyn a brzda drž, na zastávce zastav. Esc konec.`);
        const [x, y] = lib.at(st.s), [ix, iy] = toImg(x, y, gz(x, y));
        api.panTo(ix, iy, api.getView().zoom * ZOOM / view.sx, false);   // zblízka: ~2,2 px obrazovky na pixel mapy
      }
      function udalost(e) {
        const n = nazev(e.z);
        if (e.typ === 'prijezd') {
          const c = cestujici(st.ve, Math.random(), Math.random(), kap, st.i === rad.length - 1);
          st.vys = c.vys; st.nas = c.nas; st.ve += c.nas - c.vys;
          hra.hint(`${n}: příjezd ${zpTxt(e.zp)}, +${e.b} b. Vystupuje ${c.vys}, nastupuje ${c.nas}.`);
        } else if (e.typ === 'projel') hra.hint(`Projel jsi zastávku ${n}! ${e.b} b, cestující nadávají.`);
        else hra.hint(`Odjezd z: ${n}. Další zastávka ${nazev(rad[st.i])}.`);
      }

      const hra = api.getLib('minihra').create(api, {
        id: ID, ikona: '🚂', nazev: 'Řídit vláček', napoveda: 'Ilustrační hra: jezdíš s vláčkem podle jízdního řádu. Esc konec.',
        klavesy: { up: 'plyn', down: 'brzda' },
        popis: () => { const b = hra.best(); return `Vozíš výletníky po zastávkách a držíš jízdní řád.${b ? ` Rekord ${b} b.` : ''}`; },
        kdy: 'Jen když vláček jezdí: ve zvoleném období, ve dne, ne v dešti ani ve sněhu.',
        dostupna: () => { const e = api.getEnvironment(); return !!V() && (D.obdobi || ['summer']).includes(e.season) && e.night <= 0.45 && e.weather !== 'rain' && e.weather !== 'snow'; },
        souhrn: () => (st ? `Body ${st.body}, rekord ${hra.best(st.body)}.` : ''),
        onStart() { st = null; zivi?.konec(); const l = V(); if (l) l.skryt = true; },
        onStop() { st = null; zivi?.konec(); const l = V(); if (l) l.skryt = false; },
      });

      // pult: dva velké pedály vedle sebe (držet = plyn / brzda), místo obecné mřížky šipek
      const css = document.createElement('style');
      css.textContent = `.vlk-pult{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:10px 14px;touch-action:none}
.vlk-pult .px-btn{min-width:118px;height:56px;font-size:1rem;touch-action:none}.vlk-pult .px-btn.on{filter:brightness(1.3)}
.vlk-pult .minihra-kl{flex-basis:100%;display:flex;justify-content:center;gap:2px 14px;padding:0}
@media (max-width:640px){.vlk-pult{flex-wrap:nowrap;gap:10px}.vlk-pult .px-btn{flex:1;min-width:0;height:72px;font-size:1.1rem}.vlk-pult .minihra-kl{display:none}}`;
      document.head.append(css);
      const pult = document.createElement('div'); pult.className = 'vlk-pult';
      for (const [txt, k] of [['▼ Brzda', 'down'], ['▲ Plyn', 'up']]) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'px-btn'; b.textContent = txt;
        const pust = () => { hra.drz(k, false); b.classList.remove('on'); };
        b.addEventListener('pointerdown', (e) => { e.preventDefault(); hra.drz(k, true); b.classList.add('on'); try { b.setPointerCapture(e.pointerId); } catch {} });
        for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, pust);
        b.addEventListener('contextmenu', (e) => e.preventDefault());
        pult.append(b);
      }
      hra.ovladani(pult);

      // pixelová šipka dolů (žlutá s obrysem) nad další zastávkou, k = velikost bodu v px
      const sipka = (ctx, X, Y, k) => {
        for (let i = 0; i < 6; i++) { ctx.fillStyle = '#1a1a1a'; ctx.fillRect(X - k * (6 - i), Y + k * i, k * (13 - 2 * i), k); ctx.fillStyle = '#ffd23c'; if (i < 5) ctx.fillRect(X - k * (5 - i), Y + k * i, k * (11 - 2 * i), k); }
      };
      api.onFrame((ctx, view) => {
        if (!hra.active) return;
        const lib = V(); if (!lib) return;
        if (!st) { zacni(view, lib); if (!st) return; }
        const dt = Math.min(0.1, view.dt || 0);
        krok(st, hra.keys, dt, vmax);
        const e = zastavky(st, rad, dt, stani);
        if (e) udalost(e);
        const [x, y] = lib.at(st.s);
        hra.follow(x, y);
        if (zivi) { const [x2, y2] = lib.at(st.s + 1); zivi.posli({ hra: ID, x, y, smer: Math.atan2(y2 - y, x2 - x), v: Math.min(59, st.v), extra: { s: Math.round(st.s / 50) * 50 } }); }   // ostatním: čelo, směr trasy, vzdálenost po okruhu hrubě
        const z = rad[st.i], [zx, zy] = lib.at(z.s), ip = toImg(zx, zy, gz(zx, zy) + 3), kk = Math.max(2, Math.round(view.sx * 1.2));
        if (st.faze === 'jede' && view.vis(ip[0], ip[1], 40)) sipka(ctx, Math.round(view.ox + ip[0] * view.sx), Math.round(view.oy + ip[1] * view.sx) - kk * (8 + Math.round(Math.sin(view.now / 250) + 1)), kk);
        lib.kresli(ctx, view, st.s);
        const zp = zpTxt(zpozdeni(st, rad)), cas = hodiny(D.t0 + st.t);
        hra.hud(st.faze === 'stoji'
          ? `${cas} · ${nazev(z)}: ven ${st.vys}, dovnitř ${st.nas} · odjezd za ${Math.ceil(st.cek)} s · ${zp} · ${st.body} b`
          : `${cas} · ${Math.round(st.v * 3.6)} km/h · další ${nazev(z)} ${Math.max(0, Math.round(z.s - st.s))} m · ${zp} · ${st.body} b · 👥 ${st.ve}`);
      }, { layer: 'world' });
    },
  });
})();
