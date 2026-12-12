// Läser mobilens kompass, jämnar ut värdet och håller koll på hur säker kompassen är.
const Compass = (() => {
  const SAMPLE_MS = 800;     // så långt bakåt vi minns värden för gissningen
  const SHAKY_DEG = 6;       // spridning över detta = mobilen rör sig eller sensorn hoppar
  const POOR_ACC_DEG = 25;   // iPhone: sämre än ±25° räknas som osäker

  let samples = [];          // [{t, h}]
  let accuracy = null;       // grader, bara på iPhone
  let source = null;
  let smooth = null;         // utjämnat värde för visning
  const listeners = new Set();

  function onEvent(e) {
    let h = null;
    if (typeof e.webkitCompassHeading === "number" && !isNaN(e.webkitCompassHeading)) {
      h = e.webkitCompassHeading;                 // iPhone: grader medurs från magnetisk nord
      source = "ios";
      accuracy = e.webkitCompassAccuracy >= 0 ? e.webkitCompassAccuracy : null;
    } else if (e.absolute && typeof e.alpha === "number") {
      h = Geo.norm(360 - e.alpha);                // Android: alpha räknas moturs
      source = "android";
    }
    if (h === null) return;

    const now = performance.now();
    samples.push({ t: now, h });
    while (samples.length && now - samples[0].t > SAMPLE_MS) samples.shift();

    // Mjuk utjämning för visningen: följ snabbt vid stora rörelser, jämna ut små darrningar.
    if (smooth === null) smooth = h;
    else {
      const diff = ((h - smooth + 540) % 360) - 180;
      const k = Math.abs(diff) > 20 ? 0.5 : 0.2;
      smooth = Geo.norm(smooth + diff * k);
    }
    listeners.forEach(fn => fn(state()));
  }

  function recent() { return samples.map(s => s.h); }

  function state() {
    const spread = Geo.circularSpread(recent());
    return {
      heading: smooth,
      accuracy,
      source,
      shaky: spread > SHAKY_DEG,
      poor: accuracy !== null && accuracy > POOR_ACC_DEG,
    };
  }

  // Måste anropas från ett knapptryck (iPhone kräver det för att fråga om lov).
  let started = false;
  async function start() {
    if (started) return;
    if (typeof DeviceOrientationEvent === "undefined") {
      throw new Error("Den här webbläsaren kan inte läsa kompassen.");
    }
    if (typeof DeviceOrientationEvent.requestPermission === "function") {
      const res = await DeviceOrientationEvent.requestPermission();
      if (res !== "granted") {
        throw new Error("Du behöver tillåta rörelse och orientering. Stäng fliken, öppna sidan igen och tryck Tillåt.");
      }
    }
    if ("ondeviceorientationabsolute" in window) window.addEventListener("deviceorientationabsolute", onEvent);
    else window.addEventListener("deviceorientation", onEvent);
    started = true;
  }

  // Gissningen = medelvärdet av de senaste ~0,8 sekunderna, så ett litet ryck vid tryckningen inte räknas.
  function lockedHeading() {
    return Geo.circularMean(recent()) ?? smooth;
  }

  return {
    start,
    lockedHeading,
    state,
    onChange: fn => { listeners.add(fn); return () => listeners.delete(fn); },
    hasData: () => smooth !== null,
  };
})();
