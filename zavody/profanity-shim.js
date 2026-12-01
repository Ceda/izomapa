// Knihovna knihovny/profanity je skript pro prohlížeč (čte window.Izomapa). Tenhle modul jí před načtením podstrčí
// falešné window.Izomapa, ať server používá stejný seznam slov jako klient; logika.js pak window zase smaže.
export const P = { lib: null };
globalThis.window = { Izomapa: { getLib: () => null, registerLib: (id, api) => { if (id === 'profanity') P.lib = api; } } };
