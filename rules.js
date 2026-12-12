// Spelreglerna: poäng, utslagning och vinnare. Inga beroenden, så de går att testa utan mobil.
const Rules = (() => {
  const START_POINTS = 360;

  function newPlayers(names) {
    return names.map(name => ({ name, points: START_POINTS, out: false }));
  }

  // errors: felet i grader för varje spelare som var med i rundan, i samma ordning som players
  // (null för spelare som redan är utslagna).
  // Returnerar vad som hände: vilka som åkte ut, om spelet är slut och vem som vann.
  function applyRound(players, errors) {
    const inRound = players.filter(p => !p.out);
    const raw = new Map();
    players.forEach((p, i) => {
      if (p.out) return;
      const lost = Math.round(errors[i]);
      p.lastLost = lost;
      raw.set(p, p.points - lost);
      p.points = Math.max(0, p.points - lost);
    });

    const eliminated = inRound.filter(p => p.points <= 0);
    eliminated.forEach(p => { p.out = true; });
    const alive = players.filter(p => !p.out);

    // En spelare: spela tills poängen är slut.
    if (players.length === 1) {
      return { eliminated, gameOver: alive.length === 0, winners: [] };
    }
    if (alive.length === 1) {
      return { eliminated, gameOver: true, winners: alive };
    }
    if (alive.length === 0) {
      // Alla kvarvarande åkte ut samtidigt: den som hade minst minuspoäng vinner.
      const best = Math.max(...inRound.map(p => raw.get(p)));
      return { eliminated, gameOver: true, winners: inRound.filter(p => raw.get(p) === best) };
    }
    return { eliminated, gameOver: false, winners: [] };
  }

  // Slumpar fram nästa plats utan upprepning tills alla har varit med.
  function makeDeck(count, random = Math.random) {
    let deck = [];
    return () => {
      if (!deck.length) {
        deck = [...Array(count).keys()];
        for (let i = deck.length - 1; i > 0; i--) {
          const j = Math.floor(random() * (i + 1));
          [deck[i], deck[j]] = [deck[j], deck[i]];
        }
      }
      return deck.pop();
    };
  }

  return { START_POINTS, newPlayers, applyRound, makeDeck };
})();

if (typeof module !== "undefined") module.exports = Rules;
