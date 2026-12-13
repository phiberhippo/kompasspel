# Kompasspel

Gissa riktningen till kända platser med mobilens kompass. Spelas tillsammans på en mobil som ligger platt på bordet.
Alla börjar med 360 poäng och tappar en poäng per grad fel. Den som har poäng kvar sist vinner.

Spela: https://phiberhippo.github.io/kompasspel/ · Kompasstest: `test.html`

## Filer
- `index.html`, `style.css`: skärmarna och utseendet
- `game.js`: spelflödet (spelare, rundor, resultat)
- `rules.js`: poäng, utslagning och vinnare
- `geo.js`: riktning och avstånd mellan platser på jordklotet
- `compass.js`: läser mobilens kompass, jämnar ut och låser gissningen
- `places.js`: platser för Världen och Sverige
- `local.js`: hämtar kända platser nära spelarna från Wikipedia

## Testa reglerna
    node tests/rules.test.js
