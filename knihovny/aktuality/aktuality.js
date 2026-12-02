/**
 * Lišta aktualit nahoře uprostřed mapy (vzhled jako v Liberci). Doplňky do ní posílají krátké zprávy:
 *   Izomapa.getLib('aktuality').nastav(id, { ikona, text, odkazy: [{ text, klik }] })   // zpráva doplňku id (přepíše starou)
 *   Izomapa.getLib('aktuality').nastav(id, null)                                       // smazat
 * Bez zpráv je lišta skrytá. × ji skryje do konce dne (prohlížeč si pamatuje), nová nebo změněná zpráva ji ukáže znovu.
 * Texty jdou do textContent, odkazy jsou tlačítka (klik = funkce doplňku, třeba posun mapy).
 */
(() => {
  const Izomapa = window.Izomapa;
  if (!Izomapa || Izomapa.getLib('aktuality')) return;
  const Z = new Map(), KLIC = 'izomapa-akt-skryto';
  const dnes = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Prague' }).format(new Date());
  const otisk = () => [...Z].map(([id, z]) => `${id}|${z.text}|${(z.odkazy || []).map((o) => o.text).join(',')}`).join('\n');
  const skryto = () => { try { const s = JSON.parse(localStorage.getItem(KLIC) || 'null'); return s && s.den === dnes() ? s.otisk : null; } catch { return null; } };
  let el = null, track = null;
  const postav = () => {
    el = document.createElement('div'); el.className = 'akt'; el.hidden = true; el.setAttribute('role', 'region'); el.setAttribute('aria-label', 'Aktuality');
    const run = document.createElement('div'); run.className = 'akt-run';
    const lbl = document.createElement('span'); lbl.className = 'akt-lbl'; lbl.textContent = 'Aktuality';
    const view = document.createElement('span'); view.className = 'akt-view';
    track = document.createElement('span'); track.className = 'akt-track'; view.append(track); run.append(lbl, view);
    const x = document.createElement('button'); x.type = 'button'; x.className = 'px-btn akt-x'; x.textContent = '×';
    x.setAttribute('aria-label', 'Skrýt lištu aktualit'); x.title = 'Skrýt do zítřka';
    x.onclick = () => { try { localStorage.setItem(KLIC, JSON.stringify({ den: dnes(), otisk: otisk() })); } catch { /* bez úložiště jen do obnovení */ } el.hidden = true; };
    el.append(run, x); document.body.append(el);
  };
  const zprava = (z) => {
    const s = document.createElement('span');
    s.append(`${z.ikona ? z.ikona + ' ' : ''}${z.text}${z.odkazy?.length ? ' ' : ''}`);
    for (const o of z.odkazy || []) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'akt-a'; b.textContent = o.text;
      b.onclick = () => o.klik?.(); s.append(b);
    }
    return s;
  };
  const kresli = () => {
    if (!Z.size) { if (el) el.hidden = true; return; }
    if (!el) postav();
    el.hidden = skryto() === otisk();
    track.classList.remove('jede'); track.replaceChildren(...[...Z.values()].map(zprava));
    requestAnimationFrame(() => {                         // jezdí jen, když se zprávy nevejdou; kopie za sebou = plynulá smyčka
      const w = track.scrollWidth;
      if (w <= track.parentElement.clientWidth) return;
      track.append(...[...Z.values()].map(zprava));
      track.style.setProperty('--akt-t', `${Math.max(12, w / 45)}s`); track.classList.add('jede');
    });
  };
  Izomapa.registerLib('aktuality', {
    nastav(id, z) {
      const pred = otisk();
      if (z && z.text) Z.set(id, z); else Z.delete(id);
      if (otisk() !== pred) kresli();
    },
  });
})();
