// Kulturní akce: tlačítko 🎭 v liště otevře program podle dnů (čas, místo, „Na mapě“ a „Detail ↗“ na oficiální stránku akce)
// a do lišty aktualit dá dnešní a zítřejší akce (knihovna aktuality). Akce bere živě z prostředníka api/akce (Cloudflare,
// kalendář iCal pořadatele, cache 30 min); dokud neodpoví, nebo když není (404, jiný hosting), použije snímek z buildu.
// Polohy míst jsou z buildu (tabulka "mista" podle prvního kusu textu místa, overlay_hook.py klic).
// Texty z cizího kalendáře jdou jen do textContent, odkazy jen https (kontroluje i hook).
(() => {
  const ID = 'akce', MAX_LISTA = 3;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const DEN = new Intl.DateTimeFormat('cs-CZ', { weekday: 'long', day: 'numeric', month: 'long' });
  const KRAT = new Intl.DateTimeFormat('cs-CZ', { day: 'numeric', month: 'numeric' });
  const PRAHA = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Prague', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  const ted = () => PRAHA.format(new Date()).replace(' ', 'T');            // '2026-12-05T16:20' pražský čas
  const posun = (d, n) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  const datum = (d) => new Date(d + 'T12:00:00');
  const cas = (a) => (a.cely_den ? '' : a.od.slice(11, 16));
  const konec = (a) => a.do || (a.cely_den ? a.od : a.od.slice(0, 10) + 'T23:59');

  Izomapa.registerPlugin(ID, {
    onInit(api) {
      const D = api.getPluginData(ID);
      if (!D?.akce?.length && !D?.zivy) return;
      const klic = (m) => m.split(',')[0].replace(/\s+/g, ' ').trim().toLowerCase();
      const spolohou = (akce) => akce.map((a) => ({ ...a, q: a.misto ? D.mista?.[klic(a.misto)] : undefined }));
      let A = spolohou(D.akce || []);
      const naMape = (a) => { location.hash = `${location.hash.slice(1).split('@')[0]}@${a.q[0]},${a.q[1]},0.6,1`; };

      // okno s programem
      const dlg = el('dialog', 'help akce-dlg'); dlg.setAttribute('aria-labelledby', 'akceTitle');
      const zavri = el('button', 'px-btn close', '×'); zavri.type = 'button'; zavri.setAttribute('aria-label', 'Zavřít'); zavri.addEventListener('click', () => dlg.close());
      dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
      const polozka = (a) => {
        const li = el('li');
        li.append(el('span', 'nov-ikona akce-cas', a.cely_den ? '🖼' : cas(a)), el('span', 'nov-nazev', a.nazev));
        const kde = [a.cely_den && a.do ? `do ${KRAT.format(datum(a.do))}` : '', a.misto || ''].filter(Boolean).join(' · ');
        if (kde) li.append(el('span', 'nov-text', kde));
        if (a.popis) li.append(el('span', 'nov-text', a.popis));
        const r = el('span', 'akce-odkazy');
        if (a.q) { const b = el('button', 'nov-akce', '📍 Na mapě'); b.type = 'button'; b.addEventListener('click', () => { dlg.close(); naMape(a); }); r.append(b); }
        if (/^https:\/\//.test(a.url || '')) { const o = el('a', 'nov-akce', 'Detail ↗'); o.href = a.url; o.target = '_blank'; o.rel = 'noopener'; r.append(o); }
        if (r.childElementCount) li.append(r);
        return li;
      };
      const kresliOkno = () => {
        const t = ted(), dnes = t.slice(0, 10);
        const zbyva = A.filter((a) => konec(a) >= (a.cely_den ? dnes : t));
        dlg.replaceChildren(zavri);
        const h = el('h2', '', 'Kulturní akce'); h.id = 'akceTitle'; dlg.append(h);
        const sekce = (nadpis, seznam) => { if (!seznam.length) return; dlg.append(el('h3', '', nadpis)); const ul = el('ul', 'novinky'); ul.append(...seznam.map(polozka)); dlg.append(ul); };
        sekce('Právě probíhá', zbyva.filter((a) => a.cely_den && a.od <= dnes));
        const dny = [...new Set(zbyva.filter((a) => !(a.cely_den && a.od <= dnes)).map((a) => a.od.slice(0, 10)))];
        for (const d of dny) {
          const nad = d === dnes ? 'Dnes' : d === posun(dnes, 1) ? 'Zítra' : DEN.format(datum(d));
          sekce(nad[0].toUpperCase() + nad.slice(1), zbyva.filter((a) => a.od.slice(0, 10) === d && !(a.cely_den && a.od <= dnes)));
        }
        if (!zbyva.length) dlg.append(el('p', 'muted', 'Teď v kalendáři nejsou žádné další akce.'));
        const p = el('p', 'muted', 'Program přebíráme z kalendáře pořadatelů, změny a podrobnosti ověř u akce (Detail ↗). ');
        if (D.zdroj?.text) { const z = D.zdroj.url ? el('a', '', D.zdroj.text) : el('span', '', D.zdroj.text); if (D.zdroj.url) { z.href = D.zdroj.url; z.target = '_blank'; z.rel = 'noopener'; } p.append('Zdroj: ', z, '.'); }
        dlg.append(p);
      };
      const otevri = () => { kresliOkno(); if (!dlg.open) dlg.showModal(); };
      document.body.append(dlg);

      const btn = el('button', 'px-btn', '🎭'); btn.type = 'button'; btn.title = 'Kulturní akce: co se kde koná'; btn.setAttribute('aria-label', 'Kulturní akce');
      btn.addEventListener('click', otevri); btn.dataset.poradi = 94; api.getUiSlot('sidebar-tabs')?.appendChild(btn);

      // lišta aktualit: dnešní a zítřejší akce s časem, text stálý celý den (× lištu skryje podle textu)
      const lista = () => {
        const akt = Izomapa.getLib('aktuality');
        if (!akt) return;
        const dnes = ted().slice(0, 10);
        for (const [kl, den, slovo] of [['akce-dnes', dnes, 'Dnes'], ['akce-zitra', posun(dnes, 1), 'Zítra']]) {
          const S = A.filter((a) => !a.cely_den && a.od.slice(0, 10) === den);
          if (!S.length) { akt.nastav(kl, null); continue; }
          const odkazy = S.slice(0, MAX_LISTA).map((a) => ({ text: `${cas(a)} ${a.nazev}`, klik: () => (a.q ? naMape(a) : otevri()) }));
          if (S.length > MAX_LISTA) odkazy.push({ text: `+ ${S.length - MAX_LISTA} další`, klik: otevri });
          akt.nastav(kl, { ikona: '🎭', text: `${slovo} v okolí:`, odkazy });
        }
      };
      let zivy = D.zivy;
      const obnov = () => {   // živý program; 404 = bez prostředníka, pak se už neptá
        if (!zivy || document.hidden) return lista();
        fetch('api/akce', { signal: AbortSignal.timeout(12000) })
          .then((r) => { if (r.status === 404) zivy = false; return r.ok ? r.json() : null; })
          .then((d) => { if (Array.isArray(d?.akce) && d.akce.length) { A = spolohou(d.akce); if (dlg.open) kresliOkno(); $box?.remove(); $box = null; karta(); } })
          .catch(() => {})
          .finally(lista);
      };
      // scény k probíhajícím akcím (čertovská show…): kreslení se stáhne, až nějaká akce běží (15 min před začátkem až do konce,
      // bez konce 2 h). ?krampus=1 pustí scénu hned u první odpovídající akce. Pražský čas jako naivní UTC, jen na porovnání.
      const TEST = new URLSearchParams(location.search).get('krampus') === '1';
      let scena = null;
      const sceny = () => {
        const nyni = Date.parse(ted() + 'Z'), out = [];
        for (const c of D.sceny || []) {
          let re; try { re = new RegExp(c.vzor, 'i'); } catch { continue; }
          for (const a of A) {
            const od = Date.parse(a.od + (a.cely_den ? 'T00:00Z' : 'Z')), dok = a.do ? Date.parse(a.do + (a.cely_den ? 'T23:59Z' : 'Z')) : od + 2 * 3600e3;
            const q = c.q || a.q;
            if (!re.test(a.nazev) || !q || !(TEST || (nyni >= od - 15 * 60e3 && nyni <= dok))) continue;
            out.push({ ...c, q, nazev: a.nazev, url: a.url });
            if (TEST) break;
          }
        }
        if (!out.length && !scena) return;
        (scena || (scena = new Promise((ok) => {
          const s = document.createElement('script'); s.src = `doplnky/${ID}/akce_scena.js?${D.otisk || ''}`;
          s.onload = () => { const l = Izomapa.getLib('akce_scena'); l?.start(api); ok(l); }; s.onerror = () => ok(null);
          document.head.append(s);
        }))).then((l) => l?.nastav(out));
      };
      // karta místa (mista.json, budova): když se název karty shoduje s místem akcí ("Kino Máj" = "Kino Máj, Máchova 542, Doksy"),
      // ukáže dnešní a zítřejší program (jinak nejbližší 3 akce) a odkaz na celý program; na ostatních kartách nic
      const karta = () => {
        $box?.remove(); $box = null; kartaPro = document.getElementById('cardTitle')?.textContent ?? null;
        const card = document.getElementById('card'), title = document.getElementById('cardTitle'), links = document.getElementById('cardLinks');
        if (!card || card.hidden || !title || !links) return;
        const nazev = klic(title.firstChild?.textContent || '');
        const t = ted(), dnes = t.slice(0, 10), zitra = posun(dnes, 1);
        const tu = A.filter((a) => a.misto && klic(a.misto) === nazev && konec(a) >= (a.cely_den ? dnes : t));
        if (!nazev || !tu.length) return;
        const blizke = tu.filter((a) => a.od.slice(0, 10) <= zitra);
        const ukaz = blizke.length ? blizke.slice(0, 8) : tu.slice(0, 3);
        $box = el('div', 'akce-karta');
        $box.append(el('h3', '', blizke.length ? 'Program dnes a zítra' : 'Nejbližší program'));
        const ul = el('ul');
        for (const a of ukaz) {
          const d = a.od.slice(0, 10), den = d === dnes ? 'dnes' : d === zitra ? 'zítra' : KRAT.format(datum(d));
          const li = el('li'); li.append(el('span', 'akce-kdy', a.cely_den ? (a.do ? `do ${KRAT.format(datum(a.do))}` : den) : `${den} ${cas(a)}`));
          if (/^https:\/\//.test(a.url || '')) { const o = el('a', '', a.nazev); o.href = a.url; o.target = '_blank'; o.rel = 'noopener'; li.append(o); } else li.append(el('span', '', a.nazev));
          ul.append(li);
        }
        $box.append(ul);
        if (/^https:\/\//.test(D.zdroj?.url || '')) { const o = el('a', '', 'Celý program ↗'); o.href = D.zdroj.url; o.target = '_blank'; o.rel = 'noopener'; $box.append(o); }
        else { const b = el('button', 'px-btn', 'Celý program 🎭'); b.type = 'button'; b.addEventListener('click', otevri); $box.append(b); }
        links.before($box);
      };
      let $box = null, kartaPro = null;   // kartaPro: název karty, pro který je program spočítaný (jiná karta = přepočítat)
      const cardEl = document.getElementById('card');
      if (cardEl && globalThis.MutationObserver) new MutationObserver(() => { if (cardEl.hidden || document.getElementById('cardTitle')?.textContent !== kartaPro) karta(); })
        .observe(cardEl, { attributes: true, attributeFilter: ['hidden'], childList: true, subtree: true, characterData: true });

      lista(); obnov(); sceny();
      const t1 = setInterval(obnov, 10 * 60000), t2 = setInterval(sceny, 60000);   // nové akce a o půlnoci nový den; scény po minutě
      this.konec = () => { clearInterval(t1); clearInterval(t2); };
    },
  });
})();
