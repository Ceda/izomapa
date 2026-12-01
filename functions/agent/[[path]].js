// Hry pro agenty na adrese mapy (/agent/<host mapy>/…): Pages Function předá požadavek workeru ze zavody/ přes service binding
// HRACI (Pages > Settings > Bindings), worker skládá odkazy z adresy požadavku, takže zůstanou na doméně mapy. Bez bindingu 404.
export const onRequest = ({ request, env }) => (env.HRACI ? env.HRACI.fetch(request) : new Response('Hry pro agenty tu nejsou nastavené.\n', { status: 404 }));
