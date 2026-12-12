// Matematik för riktningar och poäng. Inga beroenden, så den går att testa utan mobil.
const Geo = (() => {
  const rad = d => d * Math.PI / 180;
  const deg = r => r * 180 / Math.PI;
  const norm = d => ((d % 360) + 360) % 360;

  // Startriktning längs storcirkeln (kortaste vägen över jordklotet), 0 = norr, 90 = öster.
  function bearing(lat1, lon1, lat2, lon2) {
    const φ1 = rad(lat1), φ2 = rad(lat2), Δλ = rad(lon2 - lon1);
    const y = Math.sin(Δλ) * Math.cos(φ2);
    const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
    return norm(deg(Math.atan2(y, x)));
  }

  function distanceKm(lat1, lon1, lat2, lon2) {
    const φ1 = rad(lat1), φ2 = rad(lat2), dφ = φ2 - φ1, dλ = rad(lon2 - lon1);
    const a = Math.sin(dφ / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin(dλ / 2) ** 2;
    return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  // Minsta vinkeln mellan två riktningar, 0–180 grader.
  function angleDiff(a, b) {
    const d = Math.abs(norm(a) - norm(b));
    return d > 180 ? 360 - d : d;
  }

  // Medelvärde av riktningar. Vanligt medelvärde av 350 och 10 blir 180, men rätt svar är 0.
  function circularMean(angles) {
    if (!angles.length) return null;
    let s = 0, c = 0;
    for (const a of angles) { s += Math.sin(rad(a)); c += Math.cos(rad(a)); }
    return norm(deg(Math.atan2(s, c)));
  }

  // Hur mycket riktningarna sprider sig (0 = helt stilla). Ungefärlig standardavvikelse i grader.
  function circularSpread(angles) {
    if (angles.length < 2) return 0;
    let s = 0, c = 0;
    for (const a of angles) { s += Math.sin(rad(a)); c += Math.cos(rad(a)); }
    const R = Math.min(1, Math.hypot(s, c) / angles.length);
    return deg(Math.sqrt(-2 * Math.log(Math.max(R, 1e-9))));
  }

  return { norm, bearing, distanceKm, angleDiff, circularMean, circularSpread };
})();

if (typeof module !== "undefined") module.exports = Geo;
