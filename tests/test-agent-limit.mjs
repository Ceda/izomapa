// Limit agentů na mapě: slot zabírá jen agent, který je na mapě vidět; nový start se stejným jménem ho nahradí.
import assert from 'assert'; import { execFileSync } from 'child_process';
execFileSync('node', ['zavody/sestav-hry.mjs']);
const { MAX_AGENTU, NECINNY, obsazeno } = await import('../zavody/agent.js');
const now = 1e9, ag = new Map();
const pridej = (id, jmeno, zive, cas = now) => ag.set(id, { id, jmeno, zive, cas });
for (let k = 0; k < 20; k++) pridej('h' + k, 'ChatGPT', null);                 // opakované starty, hra skončila nebo výběr místa
assert.deepStrictEqual(obsazeno(ag, 'ChatGPT', now), { plno: false, stare: [] }, 'neviditelná sezení slot nezabírají');
for (let k = 0; k < MAX_AGENTU; k++) pridej('v' + k, 'Bot' + k, { x: 0 });
assert.strictEqual(obsazeno(ag, 'Nový', now).plno, true, 'osm viditelných = plno');
const r = obsazeno(ag, 'Bot3', now);
assert.strictEqual(r.plno, false, 'stejné jméno svůj slot uvolní');
assert.deepStrictEqual(r.stare.map((s) => s.id), ['v3']);
pridej('v0', 'Bot0', { x: 0 }, now - NECINNY - 1);
assert.strictEqual(obsazeno(ag, 'Nový', now).plno, false, 'nečinný agent slot nezabírá');
console.log('limit agentů OK');
