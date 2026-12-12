# Cosmos

The Solar System and everything past it in 3D. Planets, moons, comets and spacecraft are where they really were or will be on each date from 1900 to 2100, and you can zoom out past the Oort cloud, the nearby stars, the Milky Way and millions of galaxies to the microwave background at the edge of the observable universe. The app is Thai first (as เอกภพ), with an English version.

Live at https://cosmos.nonagon.info. To help with the data or the code, see [CONTRIBUTING.md](CONTRIBUTING.md).

```
npm install
npm run dev               # http://localhost:5173
npm run check             # type check, lint and data check, as CI runs on pull requests
npm run build             # check, then build to dist/
npm run validate          # check the data files only
npm run og                # take link previews missing from public/og (needs npm run dev)
npm run fetch-data        # download everything in public/data and public/textures again
npm run check-ephemeris   # compare positions with JPL Horizons on a few dates
```

`npm run fetch-data -- moons spacecraft` runs only those steps. The steps are smallBodies, named, moons, planets, spacecraft, stars and textures. Everything comes from public APIs and takes a few minutes.

Keys: space plays, `+` and `-` zoom, the arrows turn the camera, `[` and `]` jump to the previous or next event, `f` flies to the selected body, `c` makes it (or a nebula, cluster or galaxy, or what an event is about) the center, turning to it from where the camera is, `v` turns the camera to face where the center body is heading, Esc closes the card, Cmd/Ctrl+F searches. The button next to the search opens everything by category: planets, moons by planet, small bodies, spacecraft, regions, clusters, nebulae, galaxies and events (`src/browse.ts`).

## How it works

What is measured, what is a model, and how each part is drawn:

- [The Solar System](docs/solar-system.md): where positions come from, the small bodies, Oort cloud and comet tails, textures, spacecraft models
- [Stars and the Milky Way](docs/stars-and-milky-way.md): the HYG star field, the Galaxy model and its timeline
- [Nebulae](docs/nebulae.md): shapes, colours and photos
- [Black holes and pulsars](docs/black-holes-and-pulsars.md): Sgr A* and the lensing, the nuclear cluster, the bulge and the Galaxy's dust, TON 618 and 3C 273, the Crab Pulsar
- [Galaxies and beyond](docs/galaxies-and-beyond.md): the Local Group, the Local Volume, Cosmicflows-4, 2MRS, 6dF, SDSS, DESI and Quaia, the expansion, the CMB and the Boötes Void

## Code style

Formatting and lint come from [Biome](https://biomejs.dev/) (`biome.json`): 2 spaces, single quotes, semicolons, trailing commas, 110 columns, plus a few rules on top of the recommended set (block statements, no `forEach`, no `any`, naming). `npm run format` fixes what it can, `npm run lint` only reports. `npm run check` runs it together with `tsc` and the data check, and pull requests run the same in CI. For VS Code, install the Biome extension; `.vscode/settings.json` formats on save.

## Editing the data

All data lives in `data/` as YAML and is checked against `src/data/schema.ts` on load and by `npm run validate`.

Every body, region and event has its own page at `/<id>/` (Thai) and `/en/<id>/` (English). `npm run build` writes them with `scripts/pages.ts`, each with its own title, description and link preview, along with `sitemap.xml`. So ids are URLs: rename one only with a redirect page from the old id, or shared links and search results break.

- `bodies.yaml`: every named body. `orbit` says where its position comes from (`engine`, `jupiter`, `moon`, `named`, `craft`); a new `moon`, `named` or `craft` body also needs an entry in `scripts/fetch-data.ts` and a fetch.
- `regions.yaml`: belts, the heliosphere and the Oort cloud, plus star clusters, nebulae and galaxies placed with `at`.
- `views.yaml`: the zoom stops in the scale panel. `tilt` views the Galaxy from that many degrees above its plane, and `also` centres the view halfway between `focus` and a second object. `ladder` groups the stops by what the camera is on: `solar` for anything in the Solar System, a region's id for stops of its own (Sgr A* has them, from the shadow out to the S-stars), and `region` for the one stop that frames any other region under its own name. Stops with no ladder are shared from the Galaxy out; on a deep-sky object they keep it in the centre.
- `events.yaml`: timeline events. `importance: 3` stops playback when that box is ticked, 2 shows a toast. `uncertain` adds a note for dates that are estimates.
- `timeline.yaml`: the date range, the slider's stretch and the starting camera.
- `i18n/en/`: English text keyed by id. Names come from the `en` field. UI text is in `src/i18n/th.ts` and `en.ts`.

## License

The code is MIT, © 2026 Nonagon Co., Ltd. (see `LICENSE`). Fixes and additions are welcome, the data especially; see [CONTRIBUTING.md](CONTRIBUTING.md).

The data, maps, models and photos are not ours and keep their own licenses, credited in `docs/`, on the page and on each card. The star files in `public/data` are converted from HYG and stay under CC BY-SA 4.0. Planet maps from Solar System Scope and the photos from ESA/Hubble, ESA/Webb, ESO and NOIRLab are CC BY 4.0; NASA's are public domain. The Veil, Eskimo and Pacman photos are from Wikimedia Commons, CC0 and CC BY-SA 4.0 as their cards say.

The live site counts visits with Cloudflare Web Analytics, which sets no cookies and doesn't track people across sites. It's only added to the production build.
