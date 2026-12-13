// Spelflödet: välj spelare → kalibrera → varje runda siktar alla i tur och ordning → resultat.
const COLORS = ["#e8b73c", "#5aa9ff", "#ff7aa8", "#b48cff", "#4fd1c5", "#ff9a4c", "#c7e35c", "#ffffff"];
const FALLBACK_POS = { lat: 59.3293, lon: 18.0686, label: "Stockholm" };
const STORE_KEY = "kompasspel.names";
const SETTINGS_KEY = "kompasspel.settings";
const AREA_HINTS = {
  local: "Kända platser inom 1 mil från där ni sitter, hämtade från Wikipedia.",
  sweden: "Städer, sevärdheter och natur i hela Sverige.",
  world: "Kända platser över hela världen.",
};
const MIN_KM = { local: 0, sweden: 15, world: 100 };   // hoppa över platser som ligger för nära

const $ = id => document.getElementById(id);
const game = {
  names: [], showNorth: true, area: "world", kind: "all", timer: 0, places: [], players: [], round: 0,
  place: null, turn: 0, guesses: [], pos: null, nextPlace: null,
};

// ---------- Skärmar ----------
function show(id) {
  document.querySelectorAll(".screen").forEach(s => s.classList.toggle("hidden", s.id !== id));
  window.scrollTo(0, 0);
}

// ---------- Kompassritning ----------
function drawDial(dialId, heading, rays = []) {
  const dial = $(dialId), rose = dial.querySelector(".rose");
  dial.classList.toggle("no-north", !game.showNorth && dialId === "aimDial");
  if (heading !== null) rose.style.transform = `rotate(${-heading}deg)`;
  if (rays) {
    rose.querySelectorAll(".ray").forEach(r => r.remove());
    for (const r of rays) {
      const el = document.createElement("div");
      el.className = "ray" + (r.target ? " target" : "");
      el.style.transform = `rotate(${r.angle + 180}deg)`;
      if (r.color) el.style.background = r.color;
      if (r.label) {
        const s = document.createElement("span");
        s.textContent = r.label; s.style.color = r.color;
        s.style.setProperty("--unrot", `${-(r.angle + 180)}deg`);
        el.appendChild(s);
      }
      rose.appendChild(el);
    }
  }
}

// Uppdatera den kompass som syns just nu varje gång sensorn ger nytt värde.
Compass.onChange(st => {
  const visible = document.querySelector(".screen:not(.hidden)")?.id;
  if (visible === "calibrate") {
    drawDial("calDial", st.heading, null);
    const el = $("calStatus");
    if (st.accuracy !== null) {
      const ok = st.accuracy <= 15;
      el.textContent = `Noggrannhet: ±${Math.round(st.accuracy)}° ${ok ? "– bra!" : "– fortsätt rita åttor"}`;
      el.classList.toggle("ok", ok);
    } else {
      el.textContent = "Kompassen är igång.";
      el.classList.add("ok");
    }
  } else if (visible === "aim") {
    drawDial("aimDial", st.heading, null);
    const warn = $("aimWarn");
    if (st.poor) { warn.textContent = "Kompassen är osäker. Rita en åtta i luften och lägg ner mobilen igen."; warn.classList.remove("off"); }
    else if (st.shaky) { warn.textContent = "Håll mobilen stilla en stund innan du låser."; warn.classList.remove("off"); }
    else warn.classList.add("off");
  } else if (visible === "reveal") {
    drawDial("revDial", st.heading, null);
  }
});

// ---------- 1. Spelare ----------
function renderPlayerInputs() {
  const list = $("playerList");
  list.innerHTML = "";
  game.names.forEach((name, i) => {
    const li = document.createElement("li");
    li.innerHTML = `<span class="dot" style="background:${COLORS[i % COLORS.length]}"></span>`;
    const input = document.createElement("input");
    input.value = name; input.placeholder = `Spelare ${i + 1}`; input.maxLength = 16;
    input.oninput = () => { game.names[i] = input.value; };
    li.appendChild(input);
    if (game.names.length > 1) {
      const rm = document.createElement("button");
      rm.className = "icon"; rm.textContent = "✕"; rm.setAttribute("aria-label", "Ta bort");
      rm.onclick = () => { game.names.splice(i, 1); renderPlayerInputs(); };
      li.appendChild(rm);
    }
    list.appendChild(li);
  });
  $("addPlayer").classList.toggle("hidden", game.names.length >= COLORS.length);
}

$("addPlayer").onclick = () => { game.names.push(""); renderPlayerInputs(); };

$("startGame").onclick = async () => {
  const btn = $("startGame");
  $("setupErr").textContent = "";
  game.names = game.names.map((n, i) => n.trim() || `Spelare ${i + 1}`);
  localStorage.setItem(STORE_KEY, JSON.stringify(game.names));
  game.showNorth = $("showNorth").checked;
  saveSettings();
  try {
    await Compass.start();   // måste komma direkt efter knapptrycket på iPhone
  } catch (e) { $("setupErr").textContent = e.message; return; }
  keepAwake();

  btn.disabled = true;
  try {
    $("setupStatus").textContent = "Hämtar din position…";
    await getPosition(game.area === "local");
    if (game.area === "local") {
      $("setupStatus").textContent = "Letar efter kända platser nära er…";
      game.places = await Local.find(game.pos.lat, game.pos.lon);
      if (game.places.length < 5) throw new Error("Hittade för få kända platser i närheten. Välj Sverige eller Världen i stället.");
    } else {
      const list = game.area === "sweden" ? SWEDEN_PLACES : WORLD_PLACES;
      game.places = list.filter(p =>
        (game.area !== "world" || game.kind === "all" || p[3] === "stad") &&
        Geo.distanceKm(game.pos.lat, game.pos.lon, p[1], p[2]) >= MIN_KM[game.area]);
    }
  } catch (e) {
    $("setupErr").textContent = e.message || "Något gick fel. Försök igen.";
    $("setupStatus").textContent = "";
    btn.disabled = false;
    return;
  }
  btn.disabled = false;
  $("setupStatus").textContent = "";
  game.nextPlace = Rules.makeDeck(game.places.length);
  show("calibrate");
  setTimeout(() => {
    if (!Compass.hasData()) $("calStatus").textContent = "Ingen kompassdata. Mobilen eller webbläsaren kanske saknar kompass.";
  }, 3000);
};

// Väntar på positionen. Om den saknas räknar vi från Stockholm, utom i "Nära oss" där den behövs.
function getPosition(required) {
  return new Promise((resolve, reject) => {
    const fail = () => {
      if (required) return reject(new Error("Nära oss behöver din position. Tillåt plats för sidan (iPhone: Inställningar → Integritet → Platstjänster → Safari-webbplatser), eller välj Sverige eller Världen."));
      if (!game.pos) game.pos = { ...FALLBACK_POS, fallback: true };
      resolve();
    };
    if (!navigator.geolocation) return fail();
    navigator.geolocation.getCurrentPosition(
      g => { game.pos = { lat: g.coords.latitude, lon: g.coords.longitude }; resolve(); },
      fail,
      { enableHighAccuracy: game.area === "local", maximumAge: 300000, timeout: 15000 }
    );
  });
}

// ---------- Inställningar ----------
function renderSettings() {
  document.querySelectorAll("#areaSeg button").forEach(b => b.classList.toggle("on", b.dataset.v === game.area));
  document.querySelectorAll("#kindSeg button").forEach(b => b.classList.toggle("on", b.dataset.v === game.kind));
  document.querySelectorAll("#timerSeg button").forEach(b => b.classList.toggle("on", Number(b.dataset.v) === game.timer));
  $("kindField").classList.toggle("hidden", game.area !== "world");
  $("areaHint").textContent = AREA_HINTS[game.area];
  $("showNorth").checked = game.showNorth;
}
function saveSettings() {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify({ area: game.area, kind: game.kind, timer: game.timer, showNorth: game.showNorth }));
}
document.querySelectorAll("#areaSeg button").forEach(b => b.onclick = () => { game.area = b.dataset.v; renderSettings(); });
document.querySelectorAll("#kindSeg button").forEach(b => b.onclick = () => { game.kind = b.dataset.v; renderSettings(); });
document.querySelectorAll("#timerSeg button").forEach(b => b.onclick = () => { game.timer = Number(b.dataset.v); renderSettings(); });

let wakeLock = null;
async function keepAwake() {
  try { wakeLock = await navigator.wakeLock?.request("screen"); } catch {}
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && wakeLock?.released) keepAwake();
});

// ---------- 2. Kalibrering ----------
$("calDone").onclick = () => newGame();

function newGame() {
  game.players = Rules.newPlayers(game.names);
  game.players.forEach((p, i) => { p.color = COLORS[i % COLORS.length]; });
  game.round = 0;
  startRound();
}

function startRound() {
  game.round++;
  game.place = game.places[game.nextPlace()];
  game.guesses = game.players.map(() => null);
  game.turn = -1;
  nextTurn();
}

function nextTurn() {
  do { game.turn++; } while (game.turn < game.players.length && game.players[game.turn].out);
  if (game.turn >= game.players.length) return reveal();
  startAim();
}

// ---------- Sikta ----------
// "Phil" → "Phils", men "Lars" → "Lars"
const genitive = n => /[sxz]$/i.test(n) ? n : n + "s";

function startAim() {
  const p = game.players[game.turn];
  $("aimWho").textContent = game.players.length > 1 ? `${genitive(p.name)} tur · ${p.points} poäng` : `${p.points} poäng`;
  $("aimWho").style.color = p.color;
  $("aimRound").textContent = `Runda ${game.round}`;
  $("aimPlace").textContent = game.place[0];
  $("aimType").textContent = game.place[3];
  $("aimWarn").classList.add("off");
  setArrow(0);
  drawDial("aimDial", Compass.state().heading, []);
  show("aim");
  startTimer();
}

// Den stora pilen: dra med fingret var som helst i cirkeln.
game.arrow = 0;
function setArrow(a) {
  game.arrow = Geo.norm(a);
  $("arrow").style.transform = `rotate(${game.arrow}deg)`;
}
(() => {
  const dial = $("aimDial");
  let dragging = false;
  const angleFrom = e => {
    const r = dial.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    return Math.atan2(dx, -dy) * 180 / Math.PI;    // 0 = upp, medurs
  };
  dial.addEventListener("pointerdown", e => { dragging = true; dial.setPointerCapture(e.pointerId); setArrow(angleFrom(e)); });
  dial.addEventListener("pointermove", e => { if (dragging) setArrow(angleFrom(e)); });
  const stop = () => { dragging = false; };
  dial.addEventListener("pointerup", stop);
  dial.addEventListener("pointercancel", stop);
})();

// Nedräkning: när tiden är slut låses pilen där den pekar.
let timerId = null;
function stopTimer() { clearInterval(timerId); timerId = null; }
function startTimer() {
  stopTimer();
  const box = $("aimTimer");
  box.classList.toggle("hidden", !game.timer);
  if (!game.timer) return;
  const end = performance.now() + game.timer * 1000;
  let lastWhole = null;
  const tick = () => {
    const left = Math.max(0, end - performance.now()) / 1000;
    const whole = Math.ceil(left);
    $("aimSecs").textContent = whole + " s";
    $("aimBar").style.width = (100 * left / game.timer) + "%";
    box.classList.toggle("low", left <= 5);
    if (whole !== lastWhole && whole <= 3 && whole > 0) navigator.vibrate?.(30);
    lastWhole = whole;
    if (left <= 0) lockGuess(true);
  };
  tick();
  timerId = setInterval(tick, 100);
}

function lockGuess(timeUp = false) {
  if (!Compass.hasData() && !timeUp) return;
  stopTimer();
  // Gissningen = mobilens riktning + pilens vinkel på skärmen.
  game.guesses[game.turn] = Geo.norm((Compass.lockedHeading() ?? 0) + game.arrow);
  navigator.vibrate?.(timeUp ? [60, 60, 60] : 40);
  nextTurn();
}
$("lock").onclick = () => lockGuess();

// ---------- 5. Resultat ----------
function reveal() {
  const [name, lat, lon] = game.place;
  const target = Geo.bearing(game.pos.lat, game.pos.lon, lat, lon);
  const km = Geo.distanceKm(game.pos.lat, game.pos.lon, lat, lon);
  const before = game.players.map(p => p.points);
  const errors = game.guesses.map(g => g === null ? null : Geo.angleDiff(g, target));
  const result = Rules.applyRound(game.players, errors);

  $("revRound").textContent = `Runda ${game.round}`;
  $("revPlace").textContent = name;
  $("revDist").textContent = `${Math.round(km).toLocaleString("sv-SE")} km bort, rätt riktning ${Math.round(target)}°`
    + (game.pos.fallback ? ` (räknat från ${FALLBACK_POS.label}, positionen var avstängd)` : "");

  const rays = [{ angle: target, target: true }];
  game.guesses.forEach((g, i) => {
    if (g !== null) rays.push({ angle: g, color: game.players[i].color, label: game.players.length > 1 ? game.players[i].name.slice(0, 2) : "" });
  });
  drawDial("revDial", Compass.state().heading, rays);

  const list = $("revList");
  list.innerHTML = "";
  game.players.forEach((p, i) => {
    if (errors[i] === null) return;
    const err = Math.round(errors[i]);
    const li = document.createElement("li");
    if (p.out) li.className = "out";
    li.innerHTML = `<span class="dot" style="background:${p.color}"></span><span></span><span class="pts">${p.points}</span><span class="sub"></span>`;
    li.children[1].textContent = p.name;
    li.children[3].textContent = err === 0
      ? "Pricken! Behåller alla poäng."
      : `${err}° fel, −${Math.min(err, before[i])} poäng` + (p.out ? " · utslagen" : "");
    list.appendChild(li);
  });

  game.lastResult = result;
  $("next").textContent = result.gameOver ? "Se resultatet" : "Nästa runda";
  show("reveal");
}

$("next").onclick = () => game.lastResult.gameOver ? gameOver(game.lastResult) : startRound();

// ---------- 6. Slut ----------
function gameOver(result) {
  if (game.players.length === 1) {
    const survived = game.round - 1;
    $("overTitle").textContent = "Slut på poäng!";
    $("overText").textContent = `Du klarade ${survived} ${survived === 1 ? "runda" : "rundor"} innan poängen tog slut.`;
  } else if (result.winners.length === 1) {
    $("overTitle").textContent = `${result.winners[0].name} vinner!`;
    $("overText").textContent = result.winners[0].points > 0
      ? `Efter ${game.round} rundor.`
      : `Alla åkte ut i runda ${game.round}, men ${result.winners[0].name} missade minst.`;
  } else {
    $("overTitle").textContent = "Delad seger!";
    $("overText").textContent = result.winners.map(w => w.name).join(" och ") + ` delar vinsten efter ${game.round} rundor.`;
  }
  const list = $("overList");
  list.innerHTML = "";
  game.players.forEach(p => {
    if (game.players.length === 1) return;
    const li = document.createElement("li");
    if (result.winners.includes(p)) li.className = "win";
    li.innerHTML = `<span class="dot" style="background:${p.color}"></span><span></span><span class="pts">${p.points}</span>`;
    li.children[1].textContent = p.name;
    list.appendChild(li);
  });
  show("over");
}

$("again").onclick = () => newGame();
$("newPlayers").onclick = () => { renderPlayerInputs(); show("setup"); };

// ---------- Start ----------
try { game.names = JSON.parse(localStorage.getItem(STORE_KEY)) || []; } catch {}
if (!game.names.length) game.names = ["", ""];
try { Object.assign(game, JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {}); } catch {}
renderSettings();
renderPlayerInputs();
