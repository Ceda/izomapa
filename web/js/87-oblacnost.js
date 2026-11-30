  // skutečná oblačnost: pokrytí oblohy v % z modelu Open-Meteo ve středu mapy (modelový odhad, ne měření).
  // Řídí jen počet mraků, ne jejich polohu (jeden bod modelu; družicové snímky ČHMÚ nemají zveřejněné georeferencování ani CORS).
  // Bez dat (výpadek) nebo s ručně zvoleným počasím zůstává dřívější chování: za jasna 21 mraků, jinak 30.
  let realCloud = null;
  const cloudsFor = (cover, weather) => cover == null ? (weather === 'clear' ? 21 : 30) : Math.round(30 * Math.min(100, Math.max(0, cover)) / 100);
  const loadCloud = () => fetch(`https://api.open-meteo.com/v1/forecast?latitude=${OV.cam.lat0}&longitude=${OV.cam.lon0}&current=cloud_cover`)
    .then((r) => r.json()).then(({ current: c }) => {
      realCloud = Number.isFinite(c?.cloud_cover) ? { cover: c.cloud_cover, time: c.time } : null;
      $('realWeatherRow').title = realCloud ? `Oblačnost ${realCloud.cover} % – modelový odhad Open-Meteo pro ${realCloud.time.slice(11)} UTC, ne měření` : '';
    }).catch(() => { realCloud = null; $('realWeatherRow').title = ''; });   // výpadek: zpět na dřívější chování
  if ({{POCASI}}) { loadCloud(); setInterval(loadCloud, 30 * 60 * 1000); }
  const cloudsShown = () => cloudsFor(realCloud && $('realWeather').checked ? realCloud.cover : null, state.weather);
