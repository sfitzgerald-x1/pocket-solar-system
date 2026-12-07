# Pocket Solar System

Pocket Solar System: fly a small ship over a miniature Earth, up into orbit and on to the Moon. Inspired by Outer Wilds.

A game in a web page: plain JavaScript and WebGL, no build step, no dependencies.

## Run it

The page fetches its scripts and data, so it must be served over HTTP (opening `index.html` as a file will not do). From this folder:

    python3 -m http.server 8000

and open http://localhost:8000/ in a browser. Any static file server will do, at any address and under any folder: every script finds the others, and the data in `terrain/` and `stars/`, beside itself.

To put the game in a page of your own, give the page a full-window `<canvas id="c" data-ship data-stars>` and load `sky.js`, `sky-flight.js` and `ship.js`, in that order, from wherever this folder is served; `index.html` is the smallest such page. The game makes its own readout and buttons.

## Fly it

- Space or W: the main engines, while held (Shift + Space locks them on). S: the retro boosters. R: the lift engines, to leave the ground and to settle on it.
- Left and right arrows, or A and D: bank; twice quickly, a barrel roll. Up and down arrows: nose up, nose down. Q and E: the rudder.
- Click or tap a world, or press T, to lock on to it. X, held: match its velocity. Enter: the autopilot.
- C: cruise. V: the view. F: the warp drive.
- With the mouse or a finger, press and hold: the ship turns toward the pointer with its engines lit.

Places to begin, in the page's address: `?at=moon`, `?at=mars`, `?at=venus`, `?at=mercury`, `?at=phobos`, `?at=deimos`, `?at=sun`, `?at=apollo11`, `?eclipse=sun`, `?eclipse=moon`.

## Licence and credits

Copyright 2026 Scott Fitzgerald.

Required Notice: Copyright Scott Fitzgerald (https://scottfitzgerald.ai)

The game's code, and the models and pictures drawn for it, are under the PolyForm Noncommercial License 1.0.0: you may use, change and share them for noncommercial purposes. The terms are in [LICENSE.md](LICENSE.md). Commercial licences are available from the author on request: get in touch through https://scottfitzgerald.ai.

The data the game uses comes from other people's work and keeps its own sources' terms. The sources and their terms are in [CREDITS.md](CREDITS.md).
