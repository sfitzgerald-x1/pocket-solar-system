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

## Licence

Copyright 2026 Scott Fitzgerald.

Required Notice: Copyright Scott Fitzgerald (https://scottfitzgerald.ai)

Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.md. You may use, change and share it for noncommercial purposes. Commercial licences are available from the author on request: get in touch through https://scottfitzgerald.ai.

The licence covers the game's code and the models and pictures drawn for it. The data it uses keep their own sources' terms; see Credits.

The data in `terrain/` and `stars/`, and the tables of real places and shapes in the scripts, are made from other people's work, credited below. Most are in the public domain or under CC0. Two publishers make citation a condition of use: the U.S. Geological Survey, for the maps of Venus and Mercury, and the National Snow and Ice Data Center, for the Sea Ice Index and the snow cover; all are cited below. One source carries a noncommercial term further back: the stars and the Milky Way are made from NASA's Deep Star Maps 2020, which NASA drew from the European Space Agency's star catalogues, and ESA distributes its Gaia data under CC BY-NC 3.0 IGO.

## Credits

- **Earth: heights and sea depths.** NOAA National Centers for Environmental Information, [ETOPO 2022 Global Relief Model](https://www.ncei.noaa.gov/products/etopo-global-relief-model), doi:10.25921/fd45-gt74. CC0.
- **Earth: land cover and greenness.** NASA MODIS Land Cover (MCD12Q1 v061) and Vegetation Indices (MOD13A3 v061). We acknowledge the use of imagery provided by services from NASA’s [Global Imagery Browse Services](https://gibs.earthdata.nasa.gov) (GIBS), part of NASA’s Earth Science Data and Information System (ESDIS).
- **Earth: town lights at night.** NASA’s Goddard Space Flight Center, [Black Marble 2016](https://svs.gsfc.nasa.gov/30876) (Suomi NPP VIIRS), via NASA GIBS. Public domain.
- **Earth: sea ice.** Fetterer, F., Knowles, K., Meier, W. N., Savoie, M., Windnagel, A. K. and Stafford, T. (2025). [Sea Ice Index, Version 4](https://doi.org/10.7265/a98x-0f50), March 2022. National Snow and Ice Data Center.
- **Earth: rivers and lakes.** Made with [Natural Earth](https://www.naturalearthdata.com/), 1:50m rivers and lakes. Public domain.
- **Earth: cloud climate.** MODIS Science Team, MODIS/Terra Clouds (MOD06_L2), collection 6.1, Marches 2013 to 2022. NASA LAADS DAAC. [doi:10.5067/MODIS/MOD06_L2.061](https://doi.org/10.5067/MODIS/MOD06_L2.061)
- **Earth: lightning.** Cecil, D. J. [LIS/OTD 0.5 Degree High Resolution Full Climatology (HRFC)](https://doi.org/10.5067/LIS/LIS-OTD/DATA302), V2.3.2015. NASA Global Hydrometeorology Resource Center DAAC, Huntsville, Alabama, U.S.A.
- **Earth: volcanoes.** Volcano positions: [Wikidata](https://www.wikidata.org/). CC0.
- **Earth: snow.** Hall, D. K. and Riggs, G. A. (2021). MODIS/Terra Snow Cover Monthly L3 Global 0.05Deg CMG, Version 61, March 2022. NASA National Snow and Ice Data Center Distributed Active Archive Center. [doi:10.5067/MODIS/MOD10CM.061](https://doi.org/10.5067/MODIS/MOD10CM.061)
- **Earth: colour from afar.** NASA Earth Observatory, [Blue Marble: Next Generation](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/), March 2004 (Reto Stöckli, NASA Goddard Space Flight Center).
- **Moon.** NASA’s Scientific Visualization Studio, [CGI Moon Kit](https://svs.gsfc.nasa.gov/4720): heights from the Lunar Orbiter Laser Altimeter, brightness from the Lunar Reconnaissance Orbiter Camera.
- **Mars.** Elevation: [Mars Orbiter Laser Altimeter (MOLA) gridded data](https://pds-geosciences.wustl.edu/missions/mgs/megdr.html), NASA Mars Global Surveyor, MOLA Science Team, via the NASA Planetary Data System. Colour: [Viking Orbiter global colour mosaic](https://astrogeology.usgs.gov/search/map/mars_viking_global_color_mosaic_925m), NASA/JPL/USGS Astrogeology Science Center.
- **Mars’s moons.** Phobos’s shape: [Gaskell Phobos Shape Model V1.0](https://doi.org/10.26033/xzv5-bw95), R.W. Gaskell (2020), NASA Planetary Data System, Small Bodies Node. Deimos’s shape: [Small Body Optical Shape Models V1.0](https://doi.org/10.26033/g5e0-kh52), P.C. Thomas and others (2021), NASA Planetary Data System, Small Bodies Node.
- **Apollo’s landers.** Landing sites: [Apollo Landing Site Coordinates](https://nssdc.gsfc.nasa.gov/planetary/lunar/lunar_sites.html), NASA Space Science Data Coordinated Archive, from Lunar Reconnaissance Orbiter images (Wagner and others, 2017). Where the flags stood: [Apollo Lunar Surface Journal](https://www.nasa.gov/wp-content/uploads/static/history/alsj/a11/a11Photogrammetry.html). The landers and flags are drawn for this game, far larger than life, as they stood during each mission.
- **Mars’s rovers.** Landing sites of Perseverance and Curiosity: [Mars24 Sunclock, “Mars Landers”](https://www.giss.nasa.gov/tools/mars24/help/landers.html), NASA Goddard Institute for Space Studies. Place names: [Gazetteer of Planetary Nomenclature](https://planetarynames.wr.usgs.gov/), USGS Astrogeology Science Center. The models are drawn for this game and are far larger than life.
- **Venus.** Elevation: [Magellan Global Topography Data Record](https://astrogeology.usgs.gov/search/map/venus_magellan_global_topography_4641m), NASA/JPL Magellan Team (P. Ford, G. Pettengill), via USGS Astrogeology Science Center. Feature names and positions: [Gazetteer of Planetary Nomenclature](https://planetarynames.wr.usgs.gov/), International Astronomical Union Working Group for Planetary System Nomenclature, hosted by USGS Astrogeology Science Center.
- **Mercury.** Elevation: [MESSENGER global digital elevation model](https://astrogeology.usgs.gov/search/map/mercury_messenger_global_dem_665m) (Becker et al. 2016), USGS Astrogeology Science Center, NASA, Johns Hopkins Applied Physics Laboratory, Carnegie Institution for Science, Arizona State University. Brightness: [MESSENGER MDIS global colour mosaic](https://astrogeology.usgs.gov/search/map/mercury_messenger_mdis_basemap_md3_color_global_mosaic_665m), NASA, Johns Hopkins Applied Physics Laboratory, Carnegie Institution for Science, Arizona State University, via USGS Astrogeology Science Center.
- **Stars and Milky Way.** [Deep Star Maps 2020](https://svs.gsfc.nasa.gov/4851), NASA/Goddard Space Flight Center Scientific Visualization Studio. Gaia DR2: ESA/Gaia/DPAC. Star brightness scale from Wikidata (CC0).
- **Inspiration.** Outer Wilds, by Mobius Digital. Pocket Solar System is a personal project and is not affiliated with its makers.
