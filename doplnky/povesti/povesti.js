// Doplněk „Pověsti“: pověsti z assets/doplnky/povesti.json (overlay_hook.py) přes průvodce 📜 v liště: karta jádra s jednou
// pověstí (pixelový obrázek, převyprávění, štítek, jak je doložená, zdroje), Předchozí/Další posune mapu na místo pověsti. Texty jsou z dat, vkládají se jen jako textContent.
(() => {
  const ID = 'povesti';
  const Izomapa = window.Izomapa;
  if (!Izomapa) return;
  let obs = null, unsub = null, sxNow = 1;
  const $ = (id) => document.getElementById(id);
  const JIST = { dolozena: 'doložená', stredni: 'částečně doložená', slaba: 'slabě doložená' };
  const KARTA = 'Pověsti: ';

  let G = [], ukaz = null;                               // průvodce: všechny pověsti za sebou, nejlépe doložené první; ukaz(i) z onInit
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
    zpet.addEventListener('click', () => ukaz(i - 1)); dal.addEventListener('click', () => ukaz(i + 1));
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
      // jádro kartu jen přepisuje: náš oddíl zmizí, jakmile karta ukáže něco jiného
      obs = new MutationObserver(() => { if (!$('cardTitle')?.textContent.startsWith(KARTA)) $('povBox')?.remove(); });
      if ($('cardTitle')) obs.observe($('cardTitle'), { childList: true, characterData: true, subtree: true });
      const R = ['dolozena', 'stredni', 'slaba'];
      G = D.m.flatMap((m) => m.p.map((p) => ({ m, p }))).sort((a, b) => R.indexOf(a.p.jistota) - R.indexOf(b.p.jistota));
      unsub = api.onFrame((ctx, view) => { sxNow = view.sx; });   // jen měřítko pro přiblížení, nic nekreslí
      ukaz = (i) => { karta(i); api.panTo(G[i].m.ix, G[i].m.iy, api.getView().zoom * Math.max(1, sxNow) / sxNow); };   // aspoň 1 px mapy na px plátna
      const btn = el('button', 'px-btn', '📜'); btn.type = 'button'; btn.setAttribute('aria-label', 'Průvodce pověstmi');
      btn.dataset.popis = 'Pověsti od jezera: provede tě jednou pověstí po druhé a ukáže, kde se odehrály.';
      btn.addEventListener('click', () => ukaz(0));
      btn.dataset.poradi = 40; api.getUiSlot('sidebar-tabs')?.appendChild(btn);
    },
    onDestroy() {
      ukaz = null;
      if (unsub) unsub(); if (obs) obs.disconnect(); $('povBox')?.remove();
    },
  });
})();
