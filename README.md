# Simple Anomaly

A very small game in the style of *Carrion*: you are a red blob, your tentacles grab people,
and every person you eat makes you bigger.

**Play:** https://kapejkostudio.de/projects/simple-anomaly/ – move with WASD or the arrow keys.

![red blob with tentacles](docs/preview.png)

I wrote it for people who are just starting with programming, so it stays as simple as possible:

- **4 small classes:** `Game`, `Anomaly`, `Tentacle`, `Person`
- only numbers, booleans and arrays – no libraries, no build step
- every line has a comment that says what it does
- about 230 lines in `anomaly.js`

## Ideas to try yourself

1. Change `PEOPLE_COUNT` or `START_SIZE` at the top of `anomaly.js`.
2. Give the people a second colour when they are very close.
3. Add walls: a `Wall` class with `x, y, width, height`, and stop the blob when it touches one.
4. Make the blob slower when it gets big.

MIT licence – Kacper Nowochodzki
