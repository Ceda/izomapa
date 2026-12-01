// Živí hráči (a později závody): Cloudflare Worker s jedním Durable Objectem (SQLite) na mapu, WebSocket Hibernation API.
// Kdo hraje minihru, posílá svou polohu, směr a rychlost; objekt ji rozešle ostatním na téže mapě. Diváci mají spojení
// uspané. Nic se neukládá kromě denního počítadla spotřeby (žádné IP, účty ani přezdívky). Návod je v zavody/README.md.
// Protokol (JSON): klient → server  {t:'hello', nick?} | {t:'stav', hra, x, y, smer, v, extra} | {t:'konec'}
//                  server → klient  {t:'vitej', id, nick, rezim, hraci:[{id, nick, hra, x, y, smer, v, extra, a}]}
//                                   {t:'stav', id, nick, hra, x, y, smer, v, extra} | {t:'odchod', id} | {t:'limit', rezim?, duvod?}
import { DurableObject } from 'cloudflare:workers';
import { MAX_HRACU, MAX_SPOJENI, STARY, nick, zprava, stav, skok, token, zapocti, rezim, limity, mapaZOriginu } from './logika.js';

export class Mapa extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.lim = limity(env); this.r = null; this.rz = ''; this.ulozeno = Date.now();
    // po probuzení je paměť prázdná: stav hráčů je v přílohách spojení, počítadlo v úložišti (zápis nejvýš 1× za minutu)
    ctx.blockConcurrencyWhile(async () => { this.r = (await ctx.storage.get('rozpocet')) || null; if (this.r) this.rz = rezim(this.r, this.lim); });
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
    return out;
  }

  async fetch() {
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
}

export default {
  async fetch(req, env) {
    const mapa = mapaZOriginu(env, req.headers.get('origin'));
    if (!mapa) return new Response('cizí origin', { status: 403 });
    if ((req.headers.get('upgrade') || '').toLowerCase() !== 'websocket') return new Response('jen WebSocket', { status: 426 });
    return env.MAPA.get(env.MAPA.idFromName(mapa)).fetch(req);
  },
};
