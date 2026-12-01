// Doplněk „Pověsti“: místa z assets/doplnky/povesti.json (overlay_hook.py) jako pixelový svitek s názvem místa, při každém
// přiblížení, vlastní přepínač „Pověsti“ ve Vrstvách. Klik na svitek otevře kartu jádra s pověstmi místa: pixelový obrázek,
// převyprávění, štítek, jak je pověst doložená, a zdroje. Texty jsou z dat, vkládají se jen jako textContent.
(() => {
  const ID = 'povesti';
  const Izomapa = window.Izomapa;
  if (!Izomapa) return;
  let unsub = null, unsubClick = null, obs = null, onMove = null;
  const $ = (id) => document.getElementById(id);
  const layerOn = (id) => { const e = $(id); return !e || e.checked; };
  const JIST = { dolozena: 'doložená', stredni: 'částečně doložená', slaba: 'slabě doložená' };
  const KARTA = 'Pověsti: ';

  let G = [], ukaz = null;                               // průvodce: všechny pověsti za sebou, nejlépe doložené první; ukaz(i, posun) z onInit
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

  // shortcut: API doplňků nemá showCard, karta jádra se plní přes její prvky jako v doplňcích kopce a priroda; až jádro dostane api.showCard, přejít na něj
  function karta(i) {
    const card = $('card'), t = $('cardTitle'), txt = $('cardText'), { m, p } = G[i];
    if (!card || !t || !txt) return;
    $('cardClose')?.click();
    $('cardLinks')?.replaceChildren(); $('cardDl')?.replaceChildren();
    if ($('cardFoto')) $('cardFoto').hidden = true;
    if ($('report')) $('report').hidden = true;
    t.textContent = KARTA + p.nazev;
    txt.hidden = false; txt.textContent = `📍 ${m.n}`;
    const box = el('div', 'pov-box'); box.id = 'povBox';
    const nav = el('div', 'pov-nav'), zpet = el('button', 'px-btn', '‹ Předchozí'), dal = el('button', 'px-btn', 'Další ›');
    zpet.type = dal.type = 'button'; zpet.disabled = i === 0; dal.disabled = i === G.length - 1;
    zpet.addEventListener('click', () => ukaz(i - 1, true)); dal.addEventListener('click', () => ukaz(i + 1, true));
    nav.append(zpet, el('span', 'pov-pocet', `${i + 1} / ${G.length}`), dal);
    const h = el('div', 'pov-stitek'), tag = el('span', `pov-tag ${p.jistota}`, JIST[p.jistota]); h.append(tag);
    if (p.druh) h.append(el('span', 'pov-zdroj', ' ' + p.druh));
    box.append(nav, h);
    if (p.img) { const im = el('img'); im.src = p.img; im.alt = p.nazev; box.append(im); }
    box.append(el('p', '', p.text));
    const z = el('div', 'pov-zdroj', 'Zdroj: ');
    for (const q of p.zdroje) { const a = el('a', '', q.text + ' ↗'); a.href = q.url; a.target = '_blank'; a.rel = 'noopener'; z.append(a); }
    box.append(z, el('div', 'pov-zdroj pov-pozn', 'Pověst je lidové vyprávění, ne historie. Obrázky jsou ilustrační.'));
    $('povBox')?.remove(); txt.after(box);
    card.style.transform = ''; card.hidden = false;
  }

  Izomapa.registerPlugin(ID, {
    onInit(api) {
      const D = api.getPluginData(ID);
      if (!D?.m?.length) return;
      if (!$('l-povesti')) {                             // vlastní přepínač ve Vrstvách, před „Zvýraznit budovy“
        const lab = document.createElement('label'), box = $('l-hover')?.closest('label');
        lab.innerHTML = '<input type="checkbox" id="l-povesti" checked> Pověsti';
        if (box) box.before(lab); else document.querySelector('.layers')?.append(lab);
      }
      // jádro kartu jen přepisuje: náš oddíl zmizí, jakmile karta ukáže něco jiného
      obs = new MutationObserver(() => { if (!$('cardTitle')?.textContent.startsWith(KARTA)) $('povBox')?.remove(); });
      if ($('cardTitle')) obs.observe($('cardTitle'), { childList: true, characterData: true, subtree: true });
      let drawn = [], hover = null, sxNow = 1;           // [místo, obdélník na obrazovce] z posledního snímku
      const R = ['dolozena', 'stredni', 'slaba'];
      G = D.m.flatMap((m) => m.p.map((p) => ({ m, p }))).sort((a, b) => R.indexOf(a.p.jistota) - R.indexOf(b.p.jistota));
      ukaz = (i, posun) => {
        karta(i);
        if (posun) api.panTo(G[i].m.ix, G[i].m.iy, api.getView().zoom * Math.max(1, sxNow) / sxNow);   // přiblížit aspoň na 1 px mapy na px plátna
      };
      const btn = el('button', 'px-btn', '📜'); btn.type = 'button'; btn.title = 'Průvodce pověstmi'; btn.setAttribute('aria-label', 'Průvodce pověstmi');
      btn.addEventListener('click', () => { if ($('l-povesti')) $('l-povesti').checked = true; ukaz(0, true); });
      api.getUiSlot('sidebar-tabs')?.appendChild(btn);

      unsub = api.onFrame((ctx, view) => {
        drawn = [];
        if (!layerOn('l-povesti')) return;
        // u = jeden pixel kresby v pixelech plátna; svitek pod bodem místa, nad bodem bývá cedulka z mista.json a zakryla by ho
        const { sx, ox, oy, cw, ch } = view, zdalky = sx < 0.45, u = zdalky ? 1 : 2;   // zdálky menší svitek
        sxNow = sx;
        ctx.save(); ctx.font = '600 11px system-ui, sans-serif'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
        for (const m of D.m) {
          const X = Math.round(ox + m.ix * sx), Y = Math.round(oy + m.iy * sx) + 4 * u;
          if (X < -200 || Y < -60 || X > cw + 60 || Y > ch + 60) continue;
          const R = (c, x, y, w, h) => { ctx.fillStyle = c; ctx.fillRect(X + x * u, Y + y * u, w * u, h * u); };
          R('#3b2a1a', -7, -1, 13, 1); R('#3b2a1a', -7, 8, 13, 1);   // role pergamenu s tmavými konci, řádky textu a červenou pečetí
          R('#3b2a1a', -7, 0, 1, 8); R('#3b2a1a', 5, 0, 1, 8);
          R('#efe0b8', -6, 0, 11, 8); R('#d9c28c', -6, 7, 11, 1);
          R('#7a6447', -4, 2, 6, 1); R('#7a6447', -4, 4, 7, 1); R('#7a6447', -4, 6, 4, 1);
          R('#b3261e', 2, 5, 2, 2);
          const r = [X - 8 * u, Y - 2 * u, X + 7 * u, Y + 10 * u];
          if (zdalky || hover === m) {
            const w = ctx.measureText(m.n).width, tx = X + 8 * u, ty = Y + 4 * u;
            ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(244,240,230,0.9)'; ctx.strokeText(m.n, tx, ty);
            ctx.fillStyle = '#6a2a14'; ctx.fillText(m.n, tx, ty);
            r[2] = tx + w + 2;
          }
          drawn.push([m, r]);
        }
        ctx.restore();
      }, { layer: 'world' });

      const at = (x, y) => drawn.find(([, r]) => x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3])?.[0] || null;
      const osd = $('osd');
      onMove = (e) => {                                  // jádro nemá hover pro doplňky: vlastní posluchač jako u vyhlídek
        if (e.pointerType === 'touch') { hover = null; return; }
        const r = osd.getBoundingClientRect();
        hover = at(e.clientX - r.left, e.clientY - r.top);
        if (hover) osd.style.cursor = 'pointer';
      };
      osd?.addEventListener('pointermove', onMove);
      unsubClick = api.onMapClick((e) => {
        const m = at(e.screenX, e.screenY);
        if (!m) return false;
        ukaz(G.findIndex((g) => g.m === m), false); return true;
      }, { priority: 6 });
    },
    onDestroy() {
      ukaz = null;
      if (unsub) unsub(); if (unsubClick) unsubClick(); if (obs) obs.disconnect(); $('povBox')?.remove();
      if (onMove) $('osd')?.removeEventListener('pointermove', onMove);
    },
  });
})();
