// Kreslení Štědrého večera doplňku „Ježíšek“: zlatá jiskra s třpytivým ohonem letí nízko nad střechami od domu k domu,
// u domu se rozzáří okno a zhoupne zvoneček. Načte ho jezisek.js jen 24. 12. v okně nadílky nebo s ?jezisek=1.
// Rozhraní: Izomapa.getLib('jezisek_vecer') = { start(api, D), ukaz(gi), akt, konec }.
(() => {
  const ID = 'jezisek';
  const Izomapa = window.Izomapa;
  if (!Izomapa || Izomapa.getLib('jezisek_vecer')) return;

  const V = 8, STOJI = 20, POSUN = 0.37;                 // m/s, s u domu, posun částí po okruhu
  const priprav = (g) => {                               // okruh přes domy d, rovně; T = doba okruhu
    const n = g.d.length, S = g.d.map((p, i) => Math.hypot(g.d[(i + 1) % n][0] - p[0], g.d[(i + 1) % n][1] - p[1]));
    return { ...g, S, T: S.reduce((a, b) => a + b, 0) / V + n * STOJI };
  };
  // poloha v čase t (s): {x, y, dum (index domu, -1 = letí), tw (s u domu), f (0..1 letu)}
  const poloha = (g, gi, t) => {
    let r = (((t + gi * POSUN * g.T) % g.T) + g.T) % g.T;
    for (let i = 0; i < g.d.length; i++) {
      const [x, y] = g.d[i];
      if (r < STOJI) return { x, y, dum: i, tw: r, f: 0 };
      r -= STOJI;
      const dt = g.S[i] / V;
      if (r < dt) { const [qx, qy] = g.d[(i + 1) % g.d.length], f = r / dt; return { x: x + (qx - x) * f, y: y + (qy - y) * f, dum: -1, tw: 0, f }; }
      r -= dt;
    }
    return { x: g.d[0][0], y: g.d[0][1], dum: 0, tw: 0, f: 0 };
  };
  // ---- kreslení
  const TEST = new URLSearchParams(location.search).get('jezisek') === '1';
  const layerOn = (id) => { const e = document.getElementById(id); return !e || e.checked; };
  const vyska = (p) => (p.dum >= 0 ? 4 : 4 + 9 * Math.sin(Math.PI * p.f));   // u okna 4 m, mezi domy oblouk nad střechami
  const glow = (ctx, x, y, r, rgb, a) => {
    const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = gr; ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  };
  const zvonek = (ctx, x, y, u, uhel) => {               // zlatý zvoneček zavěšený nad oknem, zhoupne se
    ctx.save(); ctx.translate(x, y); ctx.rotate(uhel); ctx.scale(u, u);
    ctx.fillStyle = 'rgba(40,24,8,0.9)'; ctx.fillRect(-3.4, 0.6, 6.8, 6.4);
    ctx.fillStyle = '#e8b83a'; ctx.beginPath(); ctx.moveTo(-1.6, 1); ctx.lineTo(1.6, 1); ctx.lineTo(3, 6); ctx.lineTo(-3, 6); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff1b0'; ctx.fillRect(-1, 1.6, 0.8, 3.4); ctx.fillStyle = '#b8862a'; ctx.fillRect(-0.6, 6, 1.2, 1.2); ctx.fillRect(-0.4, -0.4, 0.8, 1.4);
    ctx.restore();
  };

  let cil = -1;
  const lib = {
    akt: false,
    ukaz(gi) { cil = gi; },
    start(api, D) {
      const toImg = api.toImg, gz = api.gz, drawn = [];
      let G = null, skok = !TEST, unsub = null, unsubClick = null, pop = null, sled = null;   // sled: {gi, t0, ix, iy} = kamera jde za jiskrou
      fetch(`doplnky/${ID}/domy.json?${D.otisk}`).then((r) => (r.ok ? r.json() : null)).then((d) => { if (d) G = d.g.filter((g) => g.d.length >= 2).map(priprav); }).catch(() => {});
      // okno: adresní bod leží uvnitř domu, posunout ho ke kameře (dolů na obrazovce) po 1 m (nejvýš 6 m, dál je zahrada), dokud ho dům zakrývá; zakryté okno nesvítí, po 2 s znovu
      const a0 = toImg(0, 0, 0), a1 = toImg(1, 0, 0), a2 = toImg(0, 1, 0), det = (a1[0] - a0[0]) * (a2[1] - a0[1]) - (a2[0] - a0[0]) * (a1[1] - a0[1]);
      const kx = -(a2[0] - a0[0]) / det, ky = (a1[0] - a0[0]) / det, kn = Math.hypot(kx, ky), okna = new Map();
      const okno = (k, d, t) => {
        const o = okna.get(k);
        if (o && (o.p || t - o.t < 2)) return o.p;
        let w = null;
        for (let m = 0; m <= 6 && !w; m++) { const x = d[0] + kx / kn * m, y = d[1] + ky / kn * m; if (!api.occluded(x, y, gz(x, y) + 3)) w = [x, y]; }
        okna.set(k, { p: w, t }); return w;
      };
      unsub = api.onFrame((ctx, view) => {
        drawn.length = 0;
        if (!lib.akt || !G || !G.length || !layerOn('l-people')) { sled = null; return; }
        const t = Date.now() / 1000;
        if (!skok || cil >= 0) {                          // ?jezisek=1 nebo klik v liště: přiblížit na jiskru a sledovat ji
          const gi = cil >= 0 ? Math.min(cil, G.length - 1) : 0, p = poloha(G[gi], gi, t), ip = toImg(p.x, p.y, gz(p.x, p.y));
          skok = true; cil = -1; sled = { gi, t0: t }; api.panTo(ip[0], ip[1], Math.max(api.getView().zoom, api.getView().zoom * 4 / view.sx), !TEST); return;
        }
        if (sled) {                                       // první 1,5 s plynulý přelet, pak kamera přesně na jiskře
          const p = poloha(G[sled.gi], sled.gi, t), ip = toImg(p.x, p.y, gz(p.x, p.y) + vyska(p));
          api.panTo(ip[0], ip[1], undefined, t - sled.t0 < 1.5);
        }
        const u = Math.abs(toImg(0, 0, 1)[1] - toImg(0, 0, 0)[1]) * 0.1 * view.sx;   // bod 10 cm jako chodci
        if (u < 0.3) return;
        const { sx, ox, oy } = view, noc = Math.min(1, view.night), sila = 0.55 + 0.45 * noc;
        const scr = (x, y, z) => { const ip = toImg(x, y, z); return [ox + ip[0] * sx, oy + ip[1] * sx, ip]; };
        G.forEach((g, gi) => {
          const p = poloha(g, gi, t), z = gz(p.x, p.y) + vyska(p), S = scr(p.x, p.y, z);
          if (!view.vis(S[2][0], S[2][1], 80)) return;
          if (p.dum >= 0) {                               // u domu: okno se rozzáří (náběh a dohasnutí 2 s), první 2 s zvoneček
            const w = okno(gi + ':' + p.dum, g.d[p.dum], t), f = Math.min(1, p.tw / 2, (STOJI - p.tw) / 2);
            if (w) {
              const W = scr(w[0], w[1], gz(w[0], w[1]) + 3);
              glow(ctx, W[0], W[1], 16 * u, '255,206,120', 0.75 * f * sila);
              ctx.fillStyle = `rgba(255,236,170,${0.9 * f})`; ctx.fillRect(Math.round(W[0] - 1.2 * u), Math.round(W[1] - 1.6 * u), Math.max(2, Math.round(2.4 * u)), Math.max(2, Math.round(3.2 * u)));
              if (p.tw < 2.5) zvonek(ctx, W[0] + 4 * u, W[1] - 7 * u, u, Math.sin(p.tw * 9) * 0.5 * (1 - p.tw / 2.5));
            }
          }
          if (api.occluded(p.x, p.y, z)) return;
          for (let j = 12; j >= 1; j--) {                 // ohon: kde jiskra byla, třpytí se a hasne
            const q = poloha(g, gi, t - j * 0.07), Q = scr(q.x, q.y, gz(q.x, q.y) + vyska(q)), tw = 0.5 + 0.5 * Math.sin(t * 23 + j * 2.1 + gi);
            ctx.fillStyle = `rgba(255,${200 + 4 * j},${90 + 8 * j},${(1 - j / 13) * 0.8 * tw * sila})`;
            const s = Math.max(1, Math.round(u * (1.4 - j * 0.07)));
            ctx.fillRect(Math.round(Q[0] + Math.sin(j * 1.7 + t * 3) * u), Math.round(Q[1] + Math.cos(j * 2.3) * u), s, s);
          }
          glow(ctx, S[0], S[1], 9 * u, '255,214,110', 0.8 * sila);
          const c = Math.max(2, Math.round(1.6 * u)), bl = 0.75 + 0.25 * Math.sin(t * 17 + gi);
          ctx.fillStyle = `rgba(255,250,220,${bl})`; ctx.fillRect(Math.round(S[0] - c / 2), Math.round(S[1] - c / 2), c, c);
          ctx.fillStyle = `rgba(255,240,180,${0.6 * bl})`;   // čtyřcípý třpyt
          ctx.fillRect(Math.round(S[0] - 2.5 * c), Math.round(S[1]), 5 * c, 1); ctx.fillRect(Math.round(S[0]), Math.round(S[1] - 2.5 * c), 1, 5 * c);
          drawn.push([S[0] - 8 * u, S[1] - 8 * u, 16 * u, 16 * u, g.n, gi]);
        });
      }, { layer: 'world' });
      if (TEST) window.izoJezisek = () => ({ aktivni: lib.akt, casti: (G || []).map((g) => `${g.n} ${g.d.length} domů, okruh ${Math.round(g.T)} s`), drawn: drawn.length, sled: sled && sled.gi,
        jiskry: (G || []).map((g, gi) => { const p = poloha(g, gi, Date.now() / 1000); return [g.n, Math.round(p.x), Math.round(p.y), p.dum]; }) });
      const closePop = () => { if (pop) { pop.remove(); pop = null; } };
      unsubClick = api.onMapClick?.((e) => {
        closePop();
        const r = document.getElementById('osd')?.getBoundingClientRect(), pad = 6;
        const hit = [...drawn].reverse().find(([x, y, w, h]) => e.screenX >= x - pad && e.screenX <= x + w + pad && e.screenY >= y - pad && e.screenY <= y + h + pad);
        if (!r || !hit) return false;
        sled = { gi: hit[5], t0: Date.now() / 1000 };       // klik na jiskru: kamera ji sleduje
        pop = document.createElement('div');
        pop.style.cssText = 'position:fixed;z-index:50;max-width:260px;padding:8px 10px;border-radius:6px;background:rgba(24,26,32,.92);color:#f2f2ee;'
          + 'font:13px/1.35 system-ui,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.4)';
        if (matchMedia('(max-width: 640px)').matches) Object.assign(pop.style, { left: '8px', right: '8px', maxWidth: 'none', bottom: 'calc(72px + env(safe-area-inset-bottom, 0px))' });
        else { pop.style.left = `${Math.min(r.left + e.screenX + 12, innerWidth - 272)}px`; pop.style.top = `${Math.max(8, r.top + e.screenY - 70)}px`; }
        const b = document.createElement('b'); b.textContent = `Ježíšek · ${hit[4]} · ilustrační`; pop.appendChild(b);
        const tx = document.createElement('div');
        tx.textContent = 'Ježíška nikdo nevidí, prozradí ho jen zlatá jiskra, rozsvícené okno a zvoneček. Let i domy jsou vymyšlené, všichni návštěvníci vidí totéž. Kamera ho sleduje, posunutím mapy sledování ukončíš.';
        pop.appendChild(tx); document.body.appendChild(pop);
        return true;
      }, { priority: 4 });
      // sáhne-li návštěvník na mapu (tažení, kolečko), sledování končí; klik na jiskru ho po pointerdown zapne znovu
      const pust = () => { sled = null; }, osd = document.getElementById('osd');
      osd?.addEventListener('pointerdown', pust); osd?.addEventListener('wheel', pust, { passive: true });
      lib.konec = () => { osd?.removeEventListener('pointerdown', pust); osd?.removeEventListener('wheel', pust); if (unsub) unsub(); if (unsubClick) unsubClick(); closePop(); };
    },
  };
  Izomapa.registerLib('jezisek_vecer', lib);
})();
