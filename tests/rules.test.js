// Kör med: node tests/rules.test.js
const assert = require("assert");
const Geo = require("../geo.js");
const Rules = require("../rules.js");

// Riktningar från Stockholm
const sthlm = [59.3293, 18.0686];
const b = (lat, lon) => Geo.bearing(...sthlm, lat, lon);
assert(Math.abs(b(67.8558, 20.2253) - 7) < 3, "Kiruna ligger nästan rakt norrut");
assert(Math.abs(b(57.7089, 11.9746) - 246) < 5, "Göteborg ligger västsydväst");
assert(Math.abs(b(40.7128, -74.006) - 295) < 3, "New York startar mot nordväst");
assert.strictEqual(Math.round(b(-89.9, 0)), 180, "Sydpolen är rakt söderut");

// Vinkelskillnad och medelvärde runt norr
assert.strictEqual(Geo.angleDiff(350, 10), 20);
assert.strictEqual(Geo.angleDiff(0, 180), 180);
assert(Geo.angleDiff(Geo.circularMean([350, 10]), 0) < 1e-9);
assert(Geo.circularSpread([90, 90, 90]) < 1e-6);
assert(Geo.circularSpread([80, 100]) > 5);

// Poäng och utslagning
let ps = Rules.newPlayers(["A", "B", "C"]);
let r = Rules.applyRound(ps, [0, 100, 360]);
assert.deepStrictEqual(ps.map(p => p.points), [360, 260, 0]);
assert(ps[2].out && !r.gameOver);
r = Rules.applyRound(ps, [170, 170, null]);
assert(!r.gameOver);
r = Rules.applyRound(ps, [190, 50, null]);
assert(r.gameOver && r.winners[0].name === "B", "A åker ut, B vinner");

// Alla åker ut samtidigt: minst minus vinner
ps = Rules.newPlayers(["A", "B"]);
ps[0].points = 10; ps[1].points = 20;
r = Rules.applyRound(ps, [50, 30]);
assert(r.gameOver && r.winners.length === 1 && r.winners[0].name === "B");
// Lika: delad seger
ps = Rules.newPlayers(["A", "B"]);
ps[0].points = 10; ps[1].points = 10;
r = Rules.applyRound(ps, [40, 40]);
assert.strictEqual(r.winners.length, 2);

// En spelare
ps = Rules.newPlayers(["Solo"]);
assert(!Rules.applyRound(ps, [200]).gameOver);
assert(Rules.applyRound(ps, [170]).gameOver);

// Kortleken upprepar inget förrän alla platser har kommit
const draw = Rules.makeDeck(10);
const seen = new Set(Array.from({ length: 10 }, draw));
assert.strictEqual(seen.size, 10);

console.log("Alla tester gick igenom.");
