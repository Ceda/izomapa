// Živí hráči (a později závody): Cloudflare Worker s jedním Durable Objectem (SQLite) na mapu, WebSocket Hibernation API.
// Kdo hraje minihru, posílá svou polohu, směr a rychlost; objekt ji rozešle ostatním na téže mapě. Diváci mají spojení
// uspané. Nic se neukládá kromě denního počítadla spotřeby (žádné IP, účty ani přezdívky). Návod je v zavody/README.md.
// Protokol (JSON): klient → server  {t:'hello', nick?} | {t:'stav', hra, x, y, smer, v, extra} | {t:'konec'}
//                  server → klient  {t:'vitej', id, nick, rezim, hraci:[{id, nick, hra, x, y, smer, v, extra, a}]}
//                                   {t:'stav', id, nick, hra, x, y, smer, v, extra} | {t:'odchod', id} | {t:'limit', rezim?, duvod?}
import { DurableObject } from 'cloudflare:workers';
import { MAX_HRACU, MAX_SPOJENI, STARY, nick, zprava, stav, skok, token, zapocti, rezim, limity, mapaZOriginu } from './logika.js';
import { HRY, NECINNY, obsazeno, ZIVOT, OBNOVA, cesta, originMapy, zacni, hraj, text, rozcestnik, html, posunNa } from './agent.js';

const TXT = { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex', vary: 'Accept' };
const odpoved = (t, status = 200) => new Response(t, { status, headers: TXT });

export class Mapa extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.lim = limity(env); this.r = null; this.rz = ''; this.ulozeno = Date.now();
    // po probuzení je paměť prázdná: stav hráčů je v přílohách spojení, počítadlo v úložišti (zápis nejvýš 1× za minutu)
    // agenti (hry přes HTTP odkazy, zavody/agent.js): sezení v úložišti pod ag:<id>, v paměti this.ag
    this.ag = new Map(); this.svet = null;
    ctx.blockConcurrencyWhile(async () => {
      this.r = (await ctx.storage.get('rozpocet')) || null; if (this.r) this.rz = rezim(this.r, this.lim);
      for (const [, S] of await ctx.storage.list({ prefix: 'ag:' })) this.ag.set(S.id, S);
    });
  }

  pocitej(o, ulozit = false) {
    const now = Date.now(); this.r = zapocti(this.r, now, o);
    if (ulozit || now - this.ulozeno > 60000) { this.ulozeno = now; this.ctx.storage.put('rozpocet', this.r); }
    const rz = rezim(this.r, this.lim);
    if (rz !== this.rz) { this.rz = rz; this.vsem({ t: 'limit', rezim: rz }); }
  }

  vsem(m, krome) { const s = JSON.stringify(m); for (const ws of this.ctx.getWebSockets()) if (ws !== krome) try { ws.send(s); } catch {} }

  hraci(krome, now) {
    const out = [];
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (ws !== krome && a?.s && now - a.s.t < STARY) { const { t, ...s } = a.s; out.push({ id: a.id, nick: a.nick, ...s, a: now - t }); }
    }
    for (const S of this.ag.values()) if (S.zive) out.push({ ...this.agentStav(S), a: 0 });
    return out;
  }

  async fetch(req) {
    if (new URL(req.url).pathname.startsWith('/agent/')) return this.agent(req);
    const vse = this.ctx.getWebSockets();
    if (vse.length >= MAX_SPOJENI) return new Response('plno', { status: 503 });
    const { 0: klient, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    const n = vse.length + 1;
    server.serializeAttachment({ id: crypto.randomUUID().slice(0, 8), n, nick: `Hráč ${n}`, s: null, b: null, sk: 0 });
    this.pocitej({ spojeni: 1 });
    return new Response(null, { status: 101, webSocket: klient });
  }

  async webSocketMessage(ws, raw) {
    this.pocitej({ zpravy: 1 });
    const m = zprava(raw), a = ws.deserializeAttachment(), now = Date.now();
    if (!m || !a) return;
    const tk = token(a.b, now); a.b = tk.b;
    if (!tk.ok) { ws.serializeAttachment(a); return; }       // přes limit: zpráva se zahodí
    if (m.t === 'hello') {
      a.nick = nick(m.nick, a.n); ws.serializeAttachment(a);
      ws.send(JSON.stringify({ t: 'vitej', id: a.id, nick: a.nick, rezim: this.rz, hraci: this.hraci(ws, now) }));
      return;
    }
    if (m.t === 'konec') {                                    // konec hry nebo nový start (skok na start pak nevadí)
      const byl = a.s; a.s = null; a.sk = 0; ws.serializeAttachment(a);
      if (byl) this.vsem({ t: 'odchod', id: a.id }, ws);
      return;
    }
    if (this.rz === 'jen_solo') { ws.serializeAttachment(a); ws.send(JSON.stringify({ t: 'limit', rezim: this.rz })); return; }
    const s = stav(m, now);
    if (!s) { ws.serializeAttachment(a); return; }
    if (!a.s && this.hraci(ws, now).length >= MAX_HRACU) { ws.serializeAttachment(a); ws.send(JSON.stringify({ t: 'limit', duvod: 'plno' })); return; }
    // nemožný skok se zahodí; třetí po sobě se vezme (nový start bez konec, ať hráč nezůstane neviditelný)
    if (skok(a.s, s) && ++a.sk < 3) { ws.serializeAttachment(a); return; }
    a.sk = 0; a.s = s; ws.serializeAttachment(a);
    const { t, ...v } = s;
    this.vsem({ t: 'stav', id: a.id, nick: a.nick, ...v }, ws);
  }

  async webSocketClose(ws) {
    const a = ws.deserializeAttachment();
    if (a?.s) this.vsem({ t: 'odchod', id: a.id }, ws);
    this.pocitej({}, true);
    try { ws.close(1000, 'konec'); } catch {}
  }

  async webSocketError(ws) { return this.webSocketClose(ws); }

  // ---- agenti
  agentStav(S) { const { t, ...v } = S.zive; return { id: 'ag' + S.id.slice(0, 6), nick: '🤖 ' + S.jmeno, sez: S.sez, ...v }; }   // sez: prohlížeč ho ukáže jen ve stejném období

  // svět hry z dat mapy (overlay.json a název z manifest.webmanifest na adrese mapy); v paměti, dokud objekt nespí
  async nactiSvet(hra) {
    if (!this.svet || Date.now() - this.svet.t > 3600000) {
      const o = originMapy(this.env, this.mapa), [ov, man] = await Promise.all(['/overlay.json', '/manifest.webmanifest'].map((p) => fetch(o + p).then((r) => (r.ok ? r.json() : null)).catch(() => null)));
      if (!ov) return null;   // shortcut: mapa v podsložce webu (ne v kořeni originu) se nenačte; až bude potřeba, přidat proměnnou s adresou
      this.svet = { t: Date.now(), ov, nazev: man?.short_name || this.mapa, url: o, W: {} };
    }
    if (!(hra in this.svet.W)) this.svet.W[hra] = HRY[hra].svet(this.svet.ov);
    return this.svet.W[hra] ? { W: this.svet.W[hra], nazev: this.svet.nazev, url: this.svet.url } : null;
  }

  async agent(req) {
    const u = new URL(req.url), P = cesta(u.pathname), now = Date.now();
    this.mapa = P.mapa; this.pocitej({ spojeni: 1 });
    const base = `${u.origin}/agent/${encodeURIComponent(P.mapa)}`;
    if (P.chyba) return odpoved(`${P.chyba}\n\nZačni tady: ${base}/\n`, 404);
    if (!P.hra) {   // jen hry, na které má mapa data
      const ok = []; let s = null;
      for (const h of Object.keys(HRY)) { const w = await this.nactiSvet(h); if (w) { ok.push(h); s = w; } }
      return odpoved(rozcestnik(base, s?.nazev || P.mapa, s?.url, Date.now(), ok));
    }
    const svet = await this.nactiSvet(P.hra);
    if (!svet) return odpoved(`Tahle mapa hru ${HRY[P.hra].NAZEV} nemá (nebo se teď nedají načíst její data).\n\nJiné hry: ${base}/\n`, 404);
    let S;
    if (P.start) {
      if (this.rz === 'jen_solo') return odpoved(`Mapa má na dnešek vyčerpaný rozpočet, nové hry pro agenty až zítra (po půlnoci UTC).\n`, 503);
      let j = nick(P.jmeno, 0).slice(0, 13).trim();        // klient zkracuje jméno na 16 znaků, „🤖 “ zabere 3
      if (/^Hráč \d+$/.test(j) || j.length < 2) j = `Agent ${1 + Math.floor(Math.random() * 99)}`;
      const { plno, stare } = obsazeno(this.ag, j, now);
      if (plno || this.hraci(null, now).length >= MAX_HRACU) return odpoved(`Na mapě je teď plno hráčů. Zkus to za pár minut: ${base}/${P.hra}/start/${encodeURIComponent(P.jmeno)}\n`, 503);
      for (const o of stare) { o.zive = null; this.vsem({ t: 'odchod', id: 'ag' + o.id.slice(0, 6) }); await this.ctx.storage.put('ag:' + o.id, o); }
      const id = crypto.randomUUID().replace(/-/g, '').slice(0, 12), seed = crypto.getRandomValues(new Uint32Array(1))[0] | 0;
      S = zacni(P.hra, j, id, seed, svet.W, now, P.obdobi ? posunNa(P.obdobi, now) : 0);
      if (P.obdobi) S.ob = P.obdobi;
      S.pozn = [P.jmeno !== j && `Tvoje jméno na mapě je ${j}.`, P.obdobi && 'Trénink: hra běží jako v poledne v jiném ročním období. Na mapě tě uvidí jen ti, kdo mají přepnuté stejné období.'].filter(Boolean).join(' ');
    } else {
      S = this.ag.get(P.sezeni);
      if (!S || S.hra !== P.hra) return odpoved(`Tohle sezení už neexistuje (po ${NECINNY / 60000} minutách bez tahu končí). Začni znovu: ${base}/${P.hra}/start/<jmeno>\n`, 404);
      const tk = token(S.b, now); S.b = tk.b;
      if (!tk.ok) return odpoved(`Pomaleji, jeden tah za sekundu stačí. Otevři odkaz znovu za chvíli.\n\n${text(S, base, svet.nazev)}`, 429);
      const { novy } = hraj(S, svet.W, P, now);
      if (!novy) return odpoved(text(S, base, svet.nazev, 'Tenhle odkaz už byl použitý, tady je aktuální stav:'));
    }
    // poloha pro diváky; skončená hra nebo výběr místa = z mapy pryč
    const z = S.posledni.konec ? null : HRY[S.hra].zive(S.stav, svet.W, now + (S.posun || 0)), bylo = S.zive;
    S.zive = z && this.rz !== 'jen_solo' ? stav(z, now) : null;
    if (S.zive) this.vsem({ t: 'stav', ...this.agentStav(S) });
    else if (bylo) this.vsem({ t: 'odchod', id: 'ag' + S.id.slice(0, 6) });
    const pozn = S.pozn; delete S.pozn;
    this.ag.set(S.id, S); await this.ctx.storage.put('ag:' + S.id, S);
    if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(now + OBNOVA);
    return odpoved(text(S, base, svet.nazev, pozn));
  }

  // každých 15 s: obnovit agenty u diváků, nečinné odvést z mapy, staré sezení smazat; bez agentů se alarm nenastaví
  async alarm() {
    const now = Date.now(); this.pocitej({ spojeni: 1 });
    for (const S of [...this.ag.values()]) {
      if (S.zive && now - S.cas > NECINNY) { S.zive = null; this.vsem({ t: 'odchod', id: 'ag' + S.id.slice(0, 6) }); await this.ctx.storage.put('ag:' + S.id, S); }
      if (now - S.cas > ZIVOT) { this.ag.delete(S.id); await this.ctx.storage.delete('ag:' + S.id); }
      else if (S.zive) this.vsem({ t: 'stav', ...this.agentStav(S) });
    }
    if (this.ag.size) await this.ctx.storage.setAlarm(now + OBNOVA);
  }
}

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (u.pathname === '/agent' || u.pathname.startsWith('/agent/')) {   // hry pro agenty: obyčejné GET odkazy bez Originu
      const P = cesta(u.pathname);
      if (!P || !originMapy(env, P.mapa)) return odpoved('Neznámá mapa. Adresa her je /agent/<host mapy>/\n', 404);
      if (req.method !== 'GET' && req.method !== 'HEAD') return odpoved('jen GET', 405);
      const r = await env.MAPA.get(env.MAPA.idFromName(P.mapa)).fetch(req);
      if (!(req.headers.get('accept') || '').includes('text/html')) return r;
      return new Response(html(await r.text()), { status: r.status, headers: { ...TXT, 'content-type': 'text/html; charset=utf-8', vary: 'Accept' } });
    }
    const mapa = mapaZOriginu(env, req.headers.get('origin'));
    if (!mapa) return new Response('cizí origin', { status: 403 });
    if ((req.headers.get('upgrade') || '').toLowerCase() !== 'websocket') return new Response('jen WebSocket', { status: 426 });
    return env.MAPA.get(env.MAPA.idFromName(mapa)).fetch(req);
  },
};
