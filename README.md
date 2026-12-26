# Pocket Solar System

Pocket Solar System: fly a small ship over a miniature Earth, up into orbit and on to the Moon. Inspired by Outer Wilds.

A game in a web page: plain JavaScript and WebGL, no build step, no dependencies.

## Run it

The page fetches its scripts and data, so it must be served over HTTP (opening `index.html` as a file will not do). From this folder:

    python3 -m http.server 8000

and open http://localhost:8000/ in a browser. Any static file server will do, at any address and under any folder: every script finds the others, and the data in `terrain/` and `stars/`, beside itself.

To put the game in a page of your own, give the page a full-window `<canvas id="c" data-ship data-stars>` and load `render.js`, `sky.js`, `sky-flight.js` and `ship.js`, in that order, from wherever this folder is served; `index.html` is the smallest such page. The game makes its own readout and buttons.

## Graphics

Open **Graphics** in the top right to choose a preset. Applying a different preset restarts the flight. Motion blur can be switched off while flying, and respects the system’s reduced motion setting. The browser saves these preferences when local storage is available. To try a preset temporarily, open the page with a query such as `?quality=cinematic&blur=off`.

| Preset | Fixed desktop buffer | What changes |
| --- | --- | --- |
| Auto | 2560 × 1600 on a typical desktop | Starts lower on smaller devices. Changes the effects after sustained slow or fast frames. |
| Cinematic | 3840 × 2400 | Full lighting, up to nine samples per cloud dot, screen-space reflections, ambient occlusion, volumetric haze, light shafts and velocity-based blur. |
| Balanced | 1920 × 1200 | Mapped materials, probe reflections, tree shadows, temporal anti-aliasing, bloom and a filmic colour LUT. |
| Performance | 1280 × 800 | Direct rendering with simpler materials, less grass, shorter tree detail range and one sample per cloud dot. |

The cloud dots belong to the screen. The render resolution stays locked throughout a flight, including when Auto changes the lighting budget. CSS scales and crops the canvas to cover the window. Phones lock to their initial device pixels up to 2× and swap the axes on rotation. The dots change size in stages with altitude. Reprojection and motion blur skip visible cloud cells.

The high settings use generated normal, roughness, metallic and ambient occlusion maps and a local HDR cubemap calculated from the current world, sky and sunlight. A small shadow map projects nearby tree crowns onto the ground and grass. Scattering through leaves and snow is approximate. Reflections use the probe where the screen has no information. The final WebGL canvas is standard dynamic range. Without depth textures the game skips post-processing.

On Earth, nearby tree branches carry clusters of leaves, needles or palm leaflets. The lighter settings use fewer branches and share the same leaf texture. Ocean colour follows the depth chart, and ripples break up reflections on lakes and rivers. The aurora follows the magnetic poles and uses the cloud dot spacing. Crater brightness, shading and shadows fade along each rim’s ellipse. Flight and landing use the original height field.

## Check rendering and performance

Run `node --test tests/*.test.cjs` for the renderer, foliage, aurora and lunar terrain tests. Open [the crater shading test](tests/craters.html) to check the WebGL shader. It compares brightness and slope at 64 angles around an off-centre crater and verifies that both return to the surrounding terrain before reaching a grid edge.

With the server running, open [the flight profiler](tests/profile.html). Leave the controls alone during the opening flight. Select another preset to repeat the run. For dense tree cover use `tests/profile.html?start=-3.6,-60.3`. For snowy conifers use `?start=62.4,26.2`.

The profiler samples 180 frames after warmup. Use the p95, p99 and maximum columns to spot short stalls. It counts instanced draws and bytes uploaded by bufferData and bufferSubData, excluding textures. GPU time requires the browser’s disjoint timer query extension. Compare the same scene and viewport across runs and check the printed render resolution. A display refresh cap can hide differences in GPU work.

## Licence and credits

Copyright 2026 Scott Fitzgerald.

Required Notice: Copyright Scott Fitzgerald (https://scottfitzgerald.ai)

The game's code, and the models and pictures drawn for it, are under the PolyForm Noncommercial License 1.0.0: you may use, change and share them for noncommercial purposes. The terms are in [LICENSE.md](LICENSE.md). Commercial licences are available from the author on request: get in touch through https://scottfitzgerald.ai.

The data the game uses comes from other people's work and keeps its own sources' terms. The sources and their terms are in [CREDITS.md](CREDITS.md).
