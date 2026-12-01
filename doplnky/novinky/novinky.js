// Novinky: tlačítko 📰 v liště a seznam novinek podle dnů s proklikem do hry (?hra=) nebo na místo (#@lat,lon,km).
// Tečka na tlačítku, dokud návštěvník neotevřel novinky od posledního data (pamatuje si prohlížeč).
(() => {
  const ID = 'novinky', KLIC = 'izomapa-novinky-videno';
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const DNY = new Intl.DateTimeFormat('cs-CZ', { day: 'numeric', month: 'long', year: 'numeric' });

  Izomapa.registerPlugin(ID, {
    onInit(api) {
      const P = api.getPluginData(ID)?.polozky;
      if (!P?.length) return;
      const nej = P[0].datum;
      let videno = ''; try { videno = localStorage.getItem(KLIC) || ''; } catch {}

      const btn = el('button', 'px-btn', '📰'); btn.type = 'button'; btn.title = 'Novinky na mapě'; btn.setAttribute('aria-label', 'Novinky');
      btn.style.position = 'relative';
      const tecka = el('span'); tecka.style.cssText = 'position:absolute;top:3px;right:3px;width:8px;height:8px;border-radius:50%;background:var(--lamp,#f4c542)';
      tecka.hidden = videno >= nej; btn.append(tecka);

      const dlg = el('dialog', 'help'); dlg.setAttribute('aria-labelledby', 'novinkyTitle');
      const zavri = el('button', 'px-btn close', '×'); zavri.type = 'button'; zavri.setAttribute('aria-label', 'Zavřít'); zavri.addEventListener('click', () => dlg.close());
      const h = el('h2', '', 'Novinky'); h.id = 'novinkyTitle';
      dlg.append(zavri, h);
      let den = '', ul = null;
      for (const p of P) {
        if (p.datum !== den) { den = p.datum; dlg.append(el('h3', '', DNY.format(new Date(den + 'T12:00:00')))); ul = el('ul'); ul.style.cssText = 'list-style:none;padding:0'; dlg.append(ul); }
        const li = el('li'), b = el('strong', '', `${p.ikona || '✨'} `);
        if (p.odkaz) {
          const a = el('a', '', p.nazev);
          a.href = p.odkaz.startsWith('#') ? location.pathname + location.search + p.odkaz : p.odkaz.startsWith('?') ? location.pathname + p.odkaz : p.odkaz;
          if (p.odkaz.startsWith('https://')) { a.target = '_blank'; a.rel = 'noopener'; }
          else if (p.odkaz.startsWith('#')) a.addEventListener('click', () => dlg.close());   // posun pohledu bez načtení stránky
          b.append(a);
        } else b.append(p.nazev);
        li.append(b); if (p.text) li.append(' – ' + p.text);
        ul.append(li);
      }
      dlg.append(el('p', 'muted', 'Odkaz u hry ji rovnou spustí. Některé hry jdou jen ve dne nebo v určitém ročním období, hra pak počká nebo napíše proč.'));
      dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
      btn.addEventListener('click', () => { dlg.showModal(); tecka.hidden = true; try { localStorage.setItem(KLIC, nej); } catch {} });
      document.body.append(dlg); api.getUiSlot('sidebar-tabs')?.appendChild(btn);
    },
  });
})();
