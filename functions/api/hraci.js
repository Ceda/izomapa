// Živí hráči: Pages Function předá WebSocket workeru ze zavody/ přes service binding HRACI (Pages > Settings > Bindings).
// Bez bindingu 404: prohlížeč se po prvním nepovedeném spojení přestane ptát a hry běží sólo.
export const onRequest = ({ request, env }) => (env.HRACI ? env.HRACI.fetch(request) : new Response('', { status: 404 }));
