# Simple Anomaly

A small game in the style of *Carrion*: you are a purple blob that moves **only with its tentacles**.
They grab the rock, pull the soft body after them and let go again behind it. Tentacles also catch people –
the anomaly eats them, glows softly white and grows. Spikes tear pieces off it (it flashes red and white),
and the bigger it is, the easier they hit. Every dungeon has a **hatch** (you drop in) and a hidden **vent** (the way out).

**Play:** https://kapejkostudio.de/projects/simple-anomaly/ – hold the mouse or your finger where it should crawl.
**Project page:** https://kapejkostudio.de/showcase/assets.html

![the dungeon builds itself, then the tentacles grab](docs/preview.gif)

## How the dungeon is made

Every level is built in front of you, step by step, with **binary space partition** (like in many roguelikes):

1. **Split** – cut the area in two, cut the halves again, and again, until the parts are small.
2. **Carve rooms** – carve one room into every small part.
3. **Link corridors** – walk back up the cuts and join the two sides of every cut with a corridor, so every room can be reached.

The vent goes into the room that is the longest walk away from the hatch. Each level is a bit bigger and has more spikes.

## How it moves

- Each tentacle shoots a few rays towards where you want to go and grabs the best rock it hits.
- Tentacles in front pull the body, the ones behind push off; a tentacle that is left behind lets go and grabs again further ahead.
- No tentacle holds anything? Then it falls.
- The body is a soft blob: 20 points around it stretch where it moves and bulge towards its tentacles.

## Code

One file, `anomaly.js`, plain JavaScript and canvas, no libraries, no build step. One class per job:
`Level` (builds and draws a dungeon), `Person`, `Particles`, `Arm` (one tentacle), `Anomaly`, `Game`.

Ideas to try: change `MIN_R` / `MAX_R` at the top, give the people a way to fight back, or add a second kind of trap.

MIT licence – Kacper Nowochodzki
