// Hämtar kända platser nära spelarna från Wikipedia: artiklar med koordinater inom 10 km,
// sorterade efter hur många som har läst dem senaste månaden (så de mest kända kommer först).
const Local = (() => {
  const RADIUS_M = 10000;      // Wikipedia tillåter max 10 km
  const MIN_DIST_KM = 0.4;     // närmare än så blir riktningen för känslig
  const MAX_PLACES = 40;
  const SKIP_TYPES = new Set(["country", "adm1st", "adm2nd", "adm3rd"]);

  async function query(lang, lat, lon) {
    const base = `https://${lang}.wikipedia.org/w/api.php`;
    const params = new URLSearchParams({
      action: "query", format: "json", formatversion: "2", origin: "*",
      generator: "geosearch", ggscoord: `${lat}|${lon}`, ggsradius: RADIUS_M, ggslimit: "100",
      prop: "coordinates|pageviews", coprop: "type", pvipdays: "30",
    });
    const pages = new Map();
    let cont = {};
    // Sidvisningar kommer i omgångar, så vi fortsätter tills allt är hämtat (högst 6 anrop).
    for (let i = 0; i < 6; i++) {
      const res = await fetch(`${base}?${params}&${new URLSearchParams(cont)}`);
      if (!res.ok) throw new Error("Wikipedia svarade inte.");
      const data = await res.json();
      for (const p of data.query?.pages || []) {
        const old = pages.get(p.pageid) || {};
        pages.set(p.pageid, { ...old, ...p, pageviews: { ...(old.pageviews || {}), ...(p.pageviews || {}) } });
      }
      if (!data.continue) break;
      cont = data.continue;
    }
    return [...pages.values()];
  }

  function toPlaces(pages, lat, lon) {
    return pages
      .filter(p => p.coordinates?.length && !SKIP_TYPES.has(p.coordinates[0].type))
      .map(p => {
        const c = p.coordinates[0];
        const views = Object.values(p.pageviews || {}).reduce((a, v) => a + (v || 0), 0);
        const name = p.title.replace(/\s*\([^)]*\)$/, "");   // "Globen (arena)" → "Globen"
        return { place: [name, c.lat, c.lon, "i närheten"], views, km: Geo.distanceKm(lat, lon, c.lat, c.lon) };
      })
      .filter(x => x.km >= MIN_DIST_KM)
      .sort((a, b) => b.views - a.views)
      .slice(0, MAX_PLACES)
      .map(x => x.place);
  }

  // Svenska Wikipedia först, engelska om det finns för få svenska artiklar (t.ex. utomlands).
  async function find(lat, lon) {
    let places = toPlaces(await query("sv", lat, lon), lat, lon);
    if (places.length < 15) {
      try {
        const en = toPlaces(await query("en", lat, lon), lat, lon);
        if (en.length > places.length) places = en;
      } catch {}
    }
    return places;
  }

  return { find, toPlaces };
})();
