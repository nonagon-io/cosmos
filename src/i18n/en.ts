import type { Dict } from './th';

const n = (x: number, digits = 0) =>
  x.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: 0 });
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const en: Dict = {
  title: 'Cosmos',
  metaTitle: 'Cosmos · a 3D map from Earth to the edge of the universe',
  metaDesc:
    'Fly from Earth out to the edge of the observable universe. Planets, moons and spacecraft sit where NASA/JPL orbit data puts them on any date, among real stars, nebulae and galaxies, with a timeline back to the early universe.',
  loading: 'Loading the cosmos…',
  loadingData: 'Loading orbits…',
  language: 'Language',
  close: 'Close',

  layers: 'Layers',
  orbits: 'Orbits',
  labels: 'Names',
  smallBodies: 'Asteroids',
  smallBodiesTip:
    'About 61,000 objects from JPL; positions are truest around the present and drift away from it',
  oort: 'Oort cloud',
  constellations: 'Constellation lines',
  streamBright: 'Brighten star streams',
  streamBrightTip:
    'The stream the Milky Way tore from the Sagittarius dwarf is far too faint for any eye. Off, it is a faint haze, still a little brighter than real so you can tell where it is; on, it is brightened to show its shape',
  constellationsTip:
    'The constellation figures joining their stars at their real distances: fly away and they come apart',
  area: 'Areas',
  areaTip:
    'A faint sphere round where something happened, like the neutron star merger, and the wall of the Local Bubble',
  spacecraft: 'Spacecraft',
  trueSize: 'True size',
  sdssTip:
    'About 2.4 million galaxies from the Sloan Digital Sky Survey, out to about 8.5 billion light years',
  desiTip: 'About 2.4 million galaxies and quasars from DESI, out to about 20 billion light years',
  quaiaTip:
    'About 1.2 million quasars over the whole sky from the Gaia satellite, out to about 20 billion light years; their distances are rougher than the others',
  trueSizeTip:
    'Stop enlarging bodies past their real size. Far away, each one shrinks to a point about a pixel wide.',

  scale: 'Scale',
  craftWhole: 'The whole craft',
  craftWith: (name: string) => `With ${name}`,
  craftSun: 'With the Sun',
  camera: 'Camera',
  from: (name: string) => `from ${name}`,

  timeline: 'Timeline',
  holeClock: 'Time at the Galactic Centre',
  quasarClock: (name: string) => `${name} as seen from Earth`,
  lightCurve: 'Brightness seen from Earth (magnitude), worked out from the model',
  lightCurveMeasured: 'Brightness measured from Earth (V magnitude); gaps are where nothing was measured',
  lightNow: 'now',
  daysAgo: (d: number) => `${d < 10 ? d.toFixed(1) : Math.round(d).toLocaleString('en')} days ago`,
  daysAhead: (d: number) => `in ${d < 10 ? d.toFixed(1) : Math.round(d).toLocaleString('en')} days`,
  mergerClock: (name: string) => `${name}, on the clock it was detected by on Earth`,
  holeSpeeds: ['Real time', '1 min/s', '1 hr/s', '1 day/s', '1 yr/s', '10 yr/s'],
  pulsarSpeeds: ['1/1000×', '1/100×', '1/10×', 'Real time'],
  diskSpeeds: ['Real time', '1 yr/s', '10 yr/s', '100 yr/s', '1,000 yr/s'],
  orbitSpeeds: ['Real time', '1 day/s', '1 wk/s', '1 mo/s', '1 yr/s', '10 yr/s'],
  mergerSpeeds: ['Auto', '1/100×', '1/10×', 'Real time', '1 min/s', '1 hr/s', '1 day/s', '1 mo/s', '1 yr/s'],
  mergerSlider: 'Time from the merger',
  mergerMarks: {
    heard: 'LIGO starts to hear it, at 24 cycles a second',
    merge: 'Merger',
    collapse: 'The merged star falls in to a black hole',
    gamma: 'Fermi sees the gamma rays',
    found: 'The kilonova is found',
    afterglow: "The jet's afterglow at its brightest",
  },
  mergerTicks: ['-100 s', '-1 s', 'merger', '1 s', '1 hr', '1 day', '1 mo', '10 yr'],
  giantSpeeds: ['Real time', '1 mo/s', '1 yr/s', '10 yr/s'],
  eclipseSpeeds: ['Real time', '1 hr/s', '1 day/s', '1 wk/s'],
  binarySpeeds: ['1/1000×', '1/100×', '1/10×', 'Real time', '1 min/s', '1 hr/s', '1 day/s', '1 wk/s'],
  play: 'Play',
  pause: 'Pause',
  reverse: 'Reverse',
  now: 'Now',
  nowTip: 'Back to the current date and time',
  prevEvent: 'Previous event',
  nextEvent: 'Next event',
  stopAtEvents: 'Stop at major events',
  speed: 'Speed',
  speeds: [
    'Real time',
    '15 min/s',
    '30 min/s',
    '1 hr/s',
    '1 day/s',
    '1 week/s',
    '1 month/s',
    '1 yr/s',
    '10 yr/s',
  ],
  leoSpeeds: ['Real time', '1 min/s', '5 min/s', '10 min/s', '15 min/s'],
  deepSpeeds: ['100,000 yr/s', '1 Myr/s', '10 Myr/s'],
  myr: (m: number) =>
    Math.abs(m) < 0.05
      ? 'Present day'
      : m < 0
        ? `${n(-m, -m < 10 ? 1 : 0)} million years ago`
        : `${n(m, m < 10 ? 1 : 0)} million years from now`,
  myrTick: (v: number) => (v === 0 ? 'now' : `${v < 0 ? '−' : '+'}${Math.abs(v)}`),
  deepNote: 'Galaxy scale · millions of years',
  cosmicSpeeds: ['100 Myr/s', '500 Myr/s', '2 Gyr/s'],
  gyr: (g: number) => (Math.abs(g) < 0.005 ? 'Present day' : `${n(-g * 1000, 0)} million years ago`),
  gyrTick: (v: number) => (v === 0 ? 'now' : `−${Math.abs(v)}`),
  cosmicNote: (age: number, size: number) =>
    `${n(age, age < 1 ? 2 : 1)} billion years old · ${n(size * 100, size < 0.1 ? 1 : 0)}% of its size now`,
  futureIn: '10 billion years ahead',
  futureInTip:
    'What becomes of the Milky Way and Andromeda over the next 10 billion years, by Sawala et al. 2025',
  futureOut: 'Back to millions of years',
  futureOutTip: "Back to the Galaxy's timeline of millions of years",
  futurePath: 'Which future',
  futurePaths: { likely: 'Most likely', merge: 'They merge', miss: "They don't" },
  futurePathTips: {
    likely: 'The path from the most likely value of every measurement',
    merge: 'One standing for the half of the futures where Andromeda merges with the Milky Way',
    miss: "One standing for the other half, where they don't within 10 billion years",
  },
  futureSpeeds: ['50 Myr/s', '100 Myr/s', '250 Myr/s'],
  futureTick: (v: number) => (v === 0 ? 'now' : `+${v} Gyr`),
  fgyr: (g: number) => (g < 0.005 ? 'Present day' : `${n(g * 1000, 0)} million years from now`),
  futureNote: (ly: number | null, share: number, sun: number | null) =>
    [
      ly === null
        ? 'Andromeda and the Milky Way have merged'
        : `Andromeda ${n(ly / 1e6, 2)} million light years off`,
      sun === null ? '' : `the Sun ${n(Math.round(sun / 1000) * 1000)} light years from the centre`,
      `merged in ${n(share * 100, 0)}% of futures`,
    ]
      .filter(Boolean)
      .join(' · '),
  futurePair: 'The Milky Way and Andromeda',
  futureNear: 'See the merging close up',
  futureNearTip:
    'Keeps the camera on the Milky Way and Andromeda, as close as both fit in the picture, to see the stars torn out as they merge. Zooming by hand turns it off',
  futurePins: {
    lmc: 'The LMC merges with the Milky Way',
    m33: 'M33 merges with Andromeda',
    m31: 'The Milky Way and Andromeda merge',
  },
  futureCard: 'See the next 10 billion years',
  futureDots:
    'The small rings are not stars. They are where the galaxies would be in 300 other futures, with the measurements off within their errors: pink Andromeda, blue M33, pale green the LMC. Each starts where the galaxy is drawn, as only how differently they move is shown, not how far each would start off, mostly nearer or further from us. They spread out as time goes on, as the uncertainty builds up.',
  futureDwarfs:
    "Most dwarf galaxies move by guesswork, not measurement, and this part is not in the paper. The 105 satellites of the Milky Way, Andromeda, the LMC and M33 just ride along with them, not orbiting them. The 65 further out move under the pull of the four big galaxies, but only 5 (NGC 6822, Cetus, Leo T, the Pegasus dIrr and Tucana) have their motion across the sky measured well enough. For 49 only the line-of-sight speed is known, so they are taken to move straight toward or away from the Galaxy's centre, and 11 have no speed measured at all, so they are held still. 52 of them are more than 3.3 million light years off, many not true members of the Local Group, and there is no dark energy in the model to make the universe expand, so their paths can be far from the truth.",
  futureSun: 'The Sun',
  futureStars:
    "Once something big has come near enough to pull a galaxy out of shape, or has merged into it, its drawn model, close up, gives way to its stars: a test-particle (restricted N-body) simulation, the way Toomre & Toomre (1972) first explained the tails of colliding galaxies. 44,000 stars (16,000 in the Milky Way, 20,000 in Andromeda, 5,000 in M33 and 3,000 in the LMC) start on near circular orbits in their galaxy's disk and bulge, then feel the pull of all four galaxies, dark matter halo and stars and gas, each taken as one sphere, while the galaxies' centres follow the model above. It is worked out in the browser every 2 million years. The stars pull on nothing, not even each other, so tails and bridges come out close to the truth, but the shape of a merged galaxy is only a sketch, with no gas, no new stars and no spiral arms. A galaxy that takes in another, as the Milky Way the LMC, is shown by its stars from then on. Here the Milky Way's disk swells some ten times thicker as the LMC falls in and tips some 40 degrees, likely more than it would: the LMC pulls here as a whole till it merges, where the real one would be stripped on the way in. The full simulations of Cautun et al. 2019 find the Galaxy's halo of stars grows five times, mostly from the LMC's own stars, with a good many thrown out of the disk. The Sagittarius dwarf and its stream go along too: 5,000 of the particles of Vasiliev, Belokurov & Erkal 2021's model of it, from where they are now, round what is left of the dwarf, some 400 million suns (Vasiliev & Belokurov 2020), taken as one sphere going round the Milky Way. Its stars are torn away, and within some 1.5 billion years the dwarf is a ring of stars round the Galaxy. The model doesn't follow the mass torn off with them, so the sphere's is let go smoothly over 2 billion years, by when its stars are spread tens of thousands of light years from its middle, and no dynamical friction slows it on the way. The real stream is far too faint for any eye; turn on Brighten star streams to see it. Where the model above moves two merging centres together at once, which would fling stars out far too much, the stars' galaxies are eased together over some 300 million years instead. The yellow point is the Sun, starting from where it is and how it moves. But one star's path through a collision can't be foretold: start it a little differently and it ends somewhere else. What says more is the 700 or so stars starting as far from the centre as the Sun. In 10 billion years, on the merging path, half are more than 52,000 light years from the centre, 85% further than now and 6% beyond 160,000, close to what the full simulations of van der Marel et al. 2012 find (85% and about 10%). On the most likely path, which passes as close as 85,000 light years before merging, half end beyond 220,000 light years, far more than they find, likely in part because here nothing pulls back as the stars and dark matter would on each other. On the path where they don't merge the Sun stays about where it is.",
  futureStory: {
    likely:
      'The most likely path, from the most likely value of every measurement. It is not the average of all the paths: the futures split in two, and their average is like neither. On this one the Large Magellanic Cloud falls into the Milky Way in 1.2 billion years and Triangulum (M33) into Andromeda in 2.4 billion. In 5.7 billion years Andromeda first passes the Milky Way, some 380,000 light years off, swings out, and comes back to merge with it in about 8.1 billion.',
    merge:
      'They merge, as in about half of all the futures. This one merges nearest the middle time of those. The LMC falls into the Milky Way in 1.8 billion years. In 5.5 billion years Andromeda first passes the Milky Way, some 180,000 light years off, and soon after takes in M33; they all merge as they come together the second time, in 7.9 billion years, as most of the merging futures do.',
    miss: "They don't, as in about the other half. This one's closest pass is the middle one of those. The LMC falls into the Milky Way in 1.9 billion years and M33 into Andromeda in 3.2 billion. In 6.2 billion years Andromeda comes closest, some 910,000 light years off, then draws away, to some 1.9 million light years by 10 billion years from now. What keeps them apart is a faster sideways motion of Andromeda on the sky, still not well measured, and the LMC pulling the Milky Way off its path.",
  },
  futureModel:
    'A model, worked out by the method of Sawala et al. 2025 from the same measurements, drawn at random within their errors 2,500 times: 55% merge within 10 billion years (the paper has 54%). The Milky Way, Andromeda, M33 and the LMC are each one mass in a dark matter halo, pulling on each other and slowed by dynamical friction; no stars are followed, so the galaxies drawn neither bend out of shape nor turn on this timeline. Everything moves about the group\'s centre of mass, the Milky Way carrying the Sun with it, so the view of the Local Group stays on a point fixed in the group, and galaxies further off are taken to stay put. "Merged" means their centres have come within 65,000 light years (20 kpc); after that the smaller fades away, while Andromeda and the Milky Way, merged, are drawn one over the other, not as the new galaxy they would make. It is shown out to some 8 million light years from the Sun, and zoomed in closer than a whole galaxy, where none of this could show, the view goes back to now.',
  dateSlider: 'Date',

  search: 'Search',
  searchHint: 'Search planets, moons, craft or events',
  browseTip: 'Everything, by category',
  browseTitle: 'Everything',
  searchNone: 'Nothing found',

  kinds: {
    star: 'Star',
    planet: 'Planet',
    dwarf: 'Dwarf planet',
    moon: 'Moon',
    asteroid: 'Asteroid',
    comet: 'Comet',
    interstellar: 'Interstellar object',
    spacecraft: 'Spacecraft',
  },
  moonOf: (parent: string) => `Moon of ${parent}`,
  region: 'Region',
  event: 'Event',
  nearStar: 'Nearby star',
  // keyed by the catalogue name in stars.json
  starNames: new Map<string, string>([
    ['Ran', 'Epsilon Eridani'],
    ['τ Cet', 'Tau Ceti'],
    ['Toliman', 'Alpha Centauri B'],
    ['Rigil Kentaurus', 'Alpha Centauri A'],
  ]),
  model: 'Model',
  illustrated: 'Illustrated surface; no real images exist yet',
  dsoKinds: {
    cluster: 'Star cluster',
    nebula: 'Nebula',
    galaxy: 'Galaxy',
    blackhole: 'Supermassive black hole',
    quasar: 'Quasar',
    agn: 'Active galactic nucleus',
    binary: 'Binary star',
    planetary: 'Planetary system',
    disk: 'Planet-forming disk',
    star: 'Red supergiant',
    pulsar: 'Pulsar',
    void: 'Cosmic void',
    supercluster: 'Superstructure',
    claimed: 'Unconfirmed structure',
  },
  arms: new Map([
    ['scutum-centaurus', 'Scutum–Centaurus Arm'],
    ['sagittarius-carina', 'Sagittarius–Carina Arm'],
    ['local', 'Orion Arm (where the Sun is)'],
    ['perseus', 'Perseus Arm'],
    ['outer', 'Outer Arm'],
  ]),
  blackholeModel:
    'A film-style simulation: the disk is traced with light bending around the black hole, so its far side shows above and below the shadow. The shadow is the real size the EHT measured, and the disk is tilted so that from Earth it looks roughly like the EHT image, brighter where the gas moves toward us. The real Sgr A* is fed so little gas that it has no bright disk like this. The gas turns at its real speed with the timeline: the inner edge laps every 33 minutes or so, so play at 1 hour/s to see it move; faster than that it smears into an even glow, like a long exposure. The S-star orbits are the measured ones, though the depth along our line of sight is less certain than the rest.',
  pulsarModels: {
    'crab-pulsar':
      "A model, not a picture. The star is its real size, about 20 km across, and turns at its real rate, 29.6 times a second. Its clock runs from a thousandth of real time up, since in real time on a screen showing 60 frames a second it can seem to stand still or turn backward, like a wheel in a film. The spin axis is turned the way the rings and jets round it show (Ng & Romani 2004). The magnetic axis is set 60 degrees off it, a middling value, since estimates run from 45 to 70. The field is drawn as a plain dipole out to the light cylinder (the dashed green rings), some 1,600 km out, where turning with the star would take the speed of light; lines reaching further are open and cut there. The beams are cones from the magnetic poles, the textbook lighthouse; in the Crab the pulses are thought to come from further out, near the light cylinder. When a beam sweeps past the camera the point of light flashes. The field lines and the light cylinder are guides, not things that glow. The ring, torus and jets of its wind are placed and sized after Chandra's X-ray pictures but drawn faint, since in visible light only faint wisps of them show; their detail is made up. Back in time the star moves back to where it went off in 1054, by its measured proper motion (Kaplan et al. 2008); its wind's rings and jets shrink with its age, an estimate; and before the supernova's light arrived in 1054 there is no neutron star to see.",
    'vela-pulsar':
      'A model, not a picture. The star is its real size, about 20 km across, and turns at its real rate, 11.2 times a second, but steadily: its glitches are not modelled. The spin axis is turned the way its two X-ray rings show (Ng & Romani 2004), 130.6 degrees round the sky from north and 63.6 off our line of sight. The magnetic axis is set 70 degrees off it, which fits the radio pulses with that axis best (Ng & Romani 2008); estimates run from 43 to 75. The field is drawn as a plain dipole out to the light cylinder (the dashed green rings), some 4,300 km out, where turning with the star would take the speed of light. The beams are the textbook cones from the magnetic poles; the radio pulses are thought to come from near the poles, the gamma rays from further out. The two rings, 0.1 light years across the middle, sit either side of the equator where Chandra sees them, and the jets are as long as Chandra shows; the outer jet really bends and changes shape from month to month (Pavlov et al. 2003), but is drawn straight. They are drawn faint and their detail is made up. The supernova remnant round it, about 100 light years across, is not modelled.',
    'psr-b1257-12':
      "A model, not a picture. The star is its real size and turns at its real rate, 161 times a second. The planets' orbits are the measured ones (Konacki & Wolszczan 2003): their periods, sizes, shapes and where each is along its orbit at any date. Their tilts to our line of sight are measured too, but each could be the mirror image (53 or 127 degrees for B), and which way the orbits lie round our line of sight is not known at all, so that is a guess, as is the tilt of A, taken to match. The planets' sizes are guessed from their masses, rocky like Earth, and drawn at real size; their colours are made up. The pulsar's spin axis is put along the orbits' axis, the way a pulsar spun up by a companion turns, and its magnetic tilt is not known. Play at 1 day/s to see the planets go round. At real time or faster a screen's 60 frames a second cannot keep up with 161 turns a second: it seems to stand still, crawl or turn backwards, like a wheel in a film; slow time 100 or 1,000 times to see it turn.",
    'double-pulsar':
      "A model, not a picture. Both stars are their real size and turn at their real rates. The orbit is the measured one (Kramer et al. 2021), with the masses that set how far each swings, and its closest point moves on as measured, 16.9 degrees a year. We see it nearly edge on, at 89.35 degrees (or 90.65), but which way it lies round our line of sight is not known, so that is a guess. A's spin is along the orbit's axis to within 3 degrees and its magnetic axis is near 90 degrees off its spin (Ferdman et al. 2013). B's spin is 40.6 degrees off the orbit's axis and its magnetic axis 61.2 off its spin (Lower et al. 2024); its spin really wobbles round about 5 degrees a year, which is not drawn. The fields are plain dipoles out to each light cylinder (dashed green): A's some 1,100 km out, B's some 132,000 km, about a seventh of the way to A, and in reality A's wind blows B's back into a long tail. The beams are textbook cones. Play at 1 min/s to see them go round. At real time or faster a screen's 60 frames a second cannot keep up with A's 44 turns a second: it seems to stand still, crawl or turn backwards, like a wheel in a film; slow time 100 or 1,000 times to see it turn.",
    'psr-j0437-4715':
      "A model, not a picture. The star is drawn 20 km across (NICER measured about 23) and turns at its real rate, 174 times a second. The white dwarf's orbit is the measured one in full, tilt and the way it lies on the sky (Reardon et al. 2024), with the masses that set how far the pulsar swings the other way; the white dwarf's size, about 14,000 km across, is an estimate for its mass. The pulsar's spin axis is put along the orbit's axis, the way a pulsar spun up by a companion turns, and its magnetic tilt is not known: the hot spots NICER mapped are not opposite each other, as a plain dipole's would be. The bow shock is the shape fitted to its glow and its scintillation (Reardon et al. 2025), tipped 23 degrees away from us so we see it a little from behind, drawn faint; its detail is made up. Play at 1 hr/s to see the orbit. At real time or faster a screen's 60 frames a second cannot keep up with 174 turns a second: it seems to stand still, crawl or turn backwards, like a wheel in a film; slow time 100 or 1,000 times to see it turn.",
    geminga:
      "A model, not a picture. The star is drawn 20 km across and turns at its real rate, about 4 times a second, slow enough to follow at real time. The tails are traced from Chandra's X-ray image (Posselt et al. 2017) and drawn in the plane of the sky, as no one knows how they lie along our line of sight; their colour is made up. Taking the two lateral tails as its polar jets swept back by its motion, as Posselt et al. favour, puts the spin axis along where they start and nearly across our line of sight; read the other way, with the middle tail as a jet, the axis would point along its motion. The magnetic axis is drawn 50 degrees off the spin, one fit to its gamma-ray pulses, which other fits put anywhere from 10 to 90. The halo is HAWC's model of particles spreading out from it, density erfc(r / rd) / r with rd about 24 parsecs, drawn in violet. No eye could see it and gamma rays have no colour: floating right there you would see nothing at all. Pictures from gamma-ray telescopes such as HAWC are counts of rays from each direction, coloured afterwards. Violet is our choice to mark this part as gamma rays, apart from the nebulae, which are real light, and the X-ray tails in blue. The distance, 250 parsecs, is known only roughly: anywhere from about 190 to 370.",
    'psr-j0337-1715':
      "A model, not a picture. The star is its real size and turns at its real rate, 366 times a second. Both orbits are the measured ones as they were in 2012 (Ransom et al. 2014): their sizes, shapes and tilt, 39.25 degrees, and where each star is along them on any date, with the masses that set how far each swings. The outer white dwarf tugs the inner orbit a little out of shape from one orbit to the next, which is not followed, so far from 2012 the positions drift. Which way the orbits lie round our line of sight cannot be measured, only that they lie within 0.01 degrees of each other, so that is a guess; they could also be the mirror image. The inner white dwarf's size is from its spectrum, the outer's an estimate for its mass, and they are drawn at real size. The pulsar's spin axis is put along the orbits' axis, the way a pulsar spun up by a companion turns, and its magnetic tilt is not known. Play at 1 hr/s to see the inner orbit and at 1 wk/s the outer. At real time or faster a screen's 60 frames a second cannot keep up with 366 turns a second: it seems to stand still, crawl or turn backwards, like a wheel in a film; slow time 100 or 1,000 times to see it turn.",
    'psr-j0030-0451':
      "A model, not a picture. The star is drawn 20 km across (NICER found about 25) and turns at its real rate, 205 times a second. The hot spots are those of Riley et al. 2019's favoured model: a small round spot and a thin arc, both in the hemisphere turned away from us, set round the star and at the angle to us, 54 degrees off the spin axis, that it gives. From Earth they are round the far side, the arc out of sight the whole turn: NICER sees them only because the star's gravity bends their light round to us. The camera starts from that far side, 140 degrees from the spin axis's north, to show them. Where the spin axis points round our line of sight is not known, so that is a guess. The other team (Miller et al. 2019) fit three oval spots instead, also all in that hemisphere, and later re-analyses of the same data (Vinciguerra et al. 2024) found the answer depends on what is assumed, so the spots' shapes are not settled; that they are not opposite each other is. A plain dipole cannot put hot spots like these at its poles: the field drawn here is a dipole through the round spot, only to show where its beams sweep, and the real field must be far more tangled. Its beams are drawn as textbook cones. At real time a screen's 60 frames a second cannot keep up with 205 turns a second: it seems to stand still, crawl or turn backwards, like a wheel in a film; slowed 100 or 1,000 times it turns smoothly.",
    'sgr-1806-20':
      "A model, not a picture. The star is drawn 20 km across and turns at its real rate, once every 7.6 seconds. Which way its spin and magnetic axes point is not known, so both are guesses, and its field is drawn as a plain dipole out to the light cylinder (dashed green), some 360,000 km out; a magnetar's field near the star is thought to be twisted, which is not drawn. It has no radio beams, so none are drawn. On 27 December 2004 at 21:30:26 UTC, as seen from Earth, comes the giant flare: a flash for the spike, then a fireball held near the star by its field, turning with it and fading over 380 seconds. The timing is RHESSI's (Hurley et al. 2005); the fireball's place and size and how the brightness falls are made up to show the idea, and the one second precursor 142 seconds before is drawn faintly. Its distance, 8.7 kiloparsecs (Bibby et al. 2008), is one of several estimates from 6 to 19.",
    'psr-b1913-16':
      "A model, not a picture. Both stars are drawn 20-odd km across, the orbit at its real size and shape and the pulsar turning at its real rate, once every 59 milliseconds. The orbit is Weisberg & Huang's 2016 timing, its closest point swinging on by 4.2 degrees a year; its slow shrinking, a few millimetres a turn, is not drawn. Timing gives only how far the orbit is tipped, not which way it lies on the sky, so that is a guess. The pulsar's spin axis is 21 degrees off the orbit's and turns round it once in about 300 years (geodetic precession), with the beam 22.5 degrees off the spin axis: Weisberg & Taylor 2002's fit to how its pulses have changed shape, one of two that fit equally well. Move the timeline through the decades and the beam drifts off the line to Earth. Here the beam is a plain cone 10 degrees wide, so from Earth it stops sweeping past around 2013; the real beam is a different shape, and Kramer's 1998 model put the end around 2025. Whether it has gone dark yet has not been reported. The companion is a neutron star too, drawn like the pulsar but with no field or beams, as no pulses have ever been seen from it. A pulsar is not a different kind of thing: it is a neutron star still beaming, whose beam happens to sweep past Earth. The companion may fail that for either of two reasons. It may have gone dark: the pulsar we see was born first and spun up by matter from its partner, which left its field weak, about 2 × 10¹⁰ gauss, so it slows very slowly and beams for a long time; the companion, born later in the second supernova, would be an ordinary pulsar with a much stronger field, and those usually slow until they switch off within some tens of millions of years, while the pulsar we see is reckoned about 100 million years old. Or its beam may never point our way. Compare the Double Pulsar, J0737−3039, where both are seen.",
    'psr-j0952-0607':
      "A model, not a picture. The pulsar is drawn 20-odd km across and turns at its real rate, 707 times a second, far too fast to see at real time: slow the clock a thousandfold to watch it turn. The orbit is from LOFAR timing (Nieder et al. 2019) and is circular; its tilt of 59.8 degrees, the companion's mass and the temperatures of its two sides are from Romani et al. 2022's fit to its light curve. Which way the orbit lies on the sky is unknown, so that is a guess. The spin axis is drawn square to the orbit, as for a pulsar spun up by its companion. The magnetic tilt has never been measured; it is drawn at 60 degrees so a 10-degree beam sweeps past Earth, as it must, since we see the pulses. The companion is drawn as a sphere about 140,000 km in radius, reckoned from its filling some 0.79 of its Roche lobe; it is likely drawn out a little into a teardrop by the pulsar's pull. It keeps the same face to the pulsar, drawn in the colour of a star at about 6,200 K, and its far side in that of one near 3,100 K, much darker: really some 16 times fainter for the same area, the gap narrowed here so the dark side still shows. No gas blown off the companion is drawn: it never blocks the pulsar's radio signal, so there is little of it. The distance is the one from the companion's light, about 20,000 light years, much further than the radio signal gives; that far, it is well above the Galaxy's disk, and the stars round it are very thin.",
    'rx-j1856-3754':
      "A model, not a picture. The star is drawn 20-odd km across (measurements give a radius of about 12 to 15 km) and turns at its real rate, once every 7.06 seconds (van Kerkwijk & Kaplan 2008). The magnetic poles are drawn brighter, being hotter. We see it only 14 degrees off its spin axis, with the magnetic axis just 3.1 degrees off that, from one of Mignani et al. 2017's fits to the polarisation of its light, which is why its X-rays barely pulse; other fits put our view anywhere from about 15 to 50 degrees off. Which way the spin axis points on the sky is not known; it is drawn along the polarisation angle, a guess. It has never been seen in radio, so no beams are drawn. The field lines reach out to the light cylinder, some 340,000 km. The surface is drawn in the colour of something at about 700,000 K, a blue-white to the eye, though most of its light is X-rays no eye can see. The nebula ahead of it is drawn as a parabola at the size van Kerkwijk & Kulkarni 2001 measured: the apex some 120 AU ahead and about 250 AU wide to each side at the star, its axis along the star's motion on the sky and 60 degrees off our line of sight, though whether toward us or away is not known. The real tail runs on at least 3,000 AU behind; it is drawn shorter. What makes the nebula glow is still unsettled: the energy the star loses as its spin slows is far too little for a bow shock of its wind.",
    'psr-b2224-65':
      "A model, not a picture. The pulsar is drawn 20-odd km across and turns at its real rate, once every 0.68 seconds. The magnetic axis is 15.2 degrees off the spin axis and we look 3.3 degrees off the magnetic axis, from Basu, Mitra & Rankin 2015's beam model. Which way the spin axis points on the sky is not known; it is drawn along the way it moves, a guess. The distance of 2,700 light years and the motion are from Deller et al. 2019's VLBI. The nebula is drawn as a shell turned about the line of its motion, which lies nearly in the plane of the sky. The tip of the shock is some 80 AU ahead of the pulsar (de Vries et al. 2022); the narrow conical head is about 2 arcseconds in radius and closes some 15.5 arcseconds back; the body's two bubbles are at the sizes van Kerkwijk & Ingle 2008 measured, while the neck's width is our own estimate. The body's lumpy, uneven outline is drawn to look like the real images, but each bulge and dent is made up, and the real thing's look changes with the gas it passes through. The narrow parts are drawn in coarser grains than they should be so they still show from far off. The X-ray filament is drawn in the plane of the sky, about 2.5 arcminutes to the north-west, some 115 degrees off the way it moves, with a fainter one about 40 arcseconds the other way, both about 20 arcseconds wide (de Vries et al. 2022). The clumps along it are made up. Its violet-blue is our choice to mark X-rays, which no eye can see.",
    'psr-j1748-2446ad':
      "A model, not a picture. The pulsar is drawn 20-odd km across; its spin, orbit and position are from Corcoran et al. 2026's timing. No one has measured the orbit's tilt: we use 60 degrees, the likeliest, which makes the companion about 0.16 suns. Nor its size: Hessels et al. 2006 thought it bloated and maybe filling its Roche lobe, so it is drawn filling it exactly, about 1.1 solar radii. Its colour and its heated face are guesses. The gas round it is drawn some 5 to 6 solar radii across, the size of what hides the pulsar for about 40% of the orbit, but its real shape is not known, and no eye would see it: its pale brown is our choice. The magnetic tilt is a guess too. Every star of Terzan 5 here is made up, laid out on a King profile with Lanzoni et al. 2010's core and tidal radii at Baumgardt & Vasiliev 2021's 6.62 kpc and 1.09 million suns, about 2.4 million stars. The pulsar is 13.9 arcseconds from the centre on the sky; how far in front or behind is not known, and it is drawn level with it. Inside the cluster the stars are dimmed by how crowded they are, so the neighbours look about as bright as the Sun's do to it.",
  } as Record<string, string>,
  remnantModels: {
    gw170817:
      "A model. Measured: the time of the merger and the gravitational waves' rising pitch; the total mass, 2.73 suns (how it splits between the two is less certain); neutron stars about 12 km in radius; the gamma rays 1.7 seconds after; the remnant falling in to a black hole within about a second; the debris at 0.27 (blue) and 0.15 (red) of light speed; the kilonova near -16 within half a day, then fading about 1.1 magnitudes a day; the jet about 20 degrees off our line of sight, moving on the sky at PA 86 degrees, under 5 degrees wide, its afterglow at its height about day 150; the distance, 40.7 Mpc, and where it is in its galaxy. Guessed: the orbit comes from the lowest-order formula, so the last few milliseconds are off; the two sinking in to one over about a millisecond after they touch; the gravitational waves on a grid in the orbit's plane (their pitch, and their going out at the speed of light, follow the same orbit as the stars, but how strong they look is hugely exaggerated: by the time they reached Earth they changed the length of LIGO's 4 km arms by less than the width of a proton); the shapes of the debris and the cocoon round the jet; the jet's speed, set so that it moves on the sky as measured; the afterglow's brightness to the eye (about -7); and the galaxy's shape, shells and dust lane. The jet is placed allowing for light travel time, so it is seen crossing the sky faster than light, as it was measured. The jet's stop looks from the side, since from Earth it comes nearly straight at us and hardly moves on the screen.",
    'sn-1987a':
      "A model. Measured: the distance, 49.59 kpc (Pietrzyński et al. 2019); the rings' sizes on the sky (0.8 arcseconds the inner, 2.4 the outer) and tilts (43, 45 and 38 degrees), the inner ring's north side nearer us; the first hot spot, north-east, in 1995; the ring at its brightest about day 8,300 and fading since; the spots outside it that came later. Guessed: how far above and below the inner ring's plane the outer rings lie (1.8 arcseconds here, so that on the sky they loop across the inner ring as in Hubble's pictures), which way the long axis lies (east-west, as Hubble shows it), the number and timing of the spots, the shape of the ejecta, and how bright each part is over time. Light travel time across it is left out, though it can show the far side up to three years after the near. The neutron star at its centre is not drawn, as it has never been seen directly.",
  } as Record<string, string>,
  habitableZone: 'Habitable zone',
  planetaryModels: {
    'hl-tau':
      "A model. The disk is drawn from ALMA's picture at about 1 mm, light no eye sees, so its colours are false, like ALMA's own. The radii of the seven dark rings, the disk's 46.7-degree tilt, how it lies on the sky and how far each ring's centre sits off the star are ALMA Partnership 2015's, at 140 pc; the offsets were measured for four rings (1, 2, 5 and 6) and are filled in for the rest. How dark each gap is was measured only for the first (46 per cent fainter than the bright ring beside it) and the fifth (15 per cent); the others are guesses, and the brightness with radius is rough. The clumps in the disk are made up, there to show it turning: it goes round at the Keplerian speed about a star of 1.3 suns, the inner rings in about 40 years, the outer in about 750. The jet to the north-east comes toward us, which puts the disk's south-western side nearer. Its knots fly out at about 150 km/s as measured (Movsessian et al. 2012), but how far apart they are is made up, and the jet's bend is not drawn. The envelope round it, its size and shape and the width of the cone-shaped cavity the jet has cleared, is rough, not measured; it turns so slowly, once in tens of thousands of years, that it takes a thousand years a second to see.",
    betelgeuse:
      "A model. Its size, mass and distance (172 pc) are MacLeod et al. 2024's; other measurements differ by up to about 20 per cent. The cells on its surface are made up, after the look of interferometric pictures and convection models, not drawn from real pictures cell by cell. Its brightness from 1999 to April 2022 is as measured night by night by Ogane et al. 2022, its own pulsations included; from then to April 2023, the median of each night of AAVSO observers' V, from the file MacLeod et al. 2024 published; and on to August 2026, 30-day medians of AAVSO's V as summarised by the betelgeuse-observatory project, so the later pulsations show only roughly. Both agree with Ogane's to within 0.02 mag. The graph in the clock's panel shows these measurements, with gaps where there are none. Each year from about May to August the star is too near the Sun to measure well, and in the scene those gaps are joined with straight lines; outside the years measured it is held at their median, magnitude 0.55. Through the Great Dimming the southern half of the side facing us darkens after Montargès et al. 2021's pictures, though the shape of the dark area is rough. The companion Siwarha goes round with MacLeod et al. 2024's period, time in front of the star and tilt (98 degrees), but the orbit is turned on the sky to where Howell et al. 2025 saw it, a detection that is not yet firm. Siwarha's size and colour are made up. The orbits of Earth, Mars, Jupiter and Saturn drawn round the star are there for scale. The faint glow of its outer atmosphere is rough.",
    '51-pegasi':
      "A model. The period, distance and when the planet passes in front of the star are Birkby et al. 2017's, from 20 years of the star's radial velocity, on a circular orbit. It doesn't cross the star; the 76-degree tilt is the middle of the 70 to 82 degrees the same paper found from the planet's own orbital speed, though a 2026 measurement puts it nearer 50, and which way the orbit lies on the sky is made up. The planet's size, 1.2 Jupiters, is typical of a hot Jupiter of its mass, not measured, and its colour is made up. The green band is the conservative habitable zone (Kopparapu et al. 2013).",
    fomalhaut:
      "A model. The outer ring's inner edge at 136 AU, its 13.5 AU width, 0.12 eccentricity, 65.6-degree tilt and how it lies on the sky are MacGregor et al. 2017's from ALMA; how soft its edges are is made up, and the pictures can't tell which side is nearer us. The inner dust from about 10 AU, the gap at about 78 AU and the belt at about 80 to 90 AU are from JWST's pictures (Gáspár et al. 2023). That belt is tilted some 7 degrees from the outer ring and its shape is only roughly known, so here it lies in the ring's plane with the ring's eccentricity. How bright each belt looks is made up, the real dust being far fainter, and so is the grain in it, there to show it going round at Kepler's speeds. The dust cloud Fomalhaut b is not drawn.",
    'kepler-16':
      "A model. The pair's period, eccentricity, time of periastron and separation are Sebastian et al. 2025's from both stars' radial velocities, as are their masses; the stars' sizes, the tilt and the planet's orbit are Doyle et al. 2011's from the eclipses and transits. The planet goes round the pair's centre of mass on a circle; the real orbit's 0.007 eccentricity and the small wobble the pair's pull gives it are left out. The orbits lie almost exactly in one plane, edge on to us, but which way they lie on the sky is not known. The planet's colour is made up. Go to about 15:00 UTC on 15 January 2010 to see star B eclipse star A as the planet crosses A too.",
    'barnards-star':
      "A model. The planets' periods, distances and timing are Basant et al. 2025's, on circular orbits; how they are tilted is not known, so they are drawn at 60 degrees, the middle of what a random tilt gives, and which way they lie on the sky is made up. Their sizes are not measured either: they are worked out from the masses at that tilt for a rocky make-up, and their colours are made up. The star moves on its own way through space over the years, as Gaia DR4 measures it, 10.4 arcseconds a year across our sky and 111 km/s toward us; flying to it you go where it is on the date shown.",
    'proxima-centauri':
      "A model. The planets' periods, distances from the star and when each passes in front of it as seen from Earth are Suárez Mascareño et al. 2025's, from the star's wobble. They do not cross the star, so their tilt is not known; they are drawn at 47 degrees, the tilt of the star's spin axis (Klein et al. 2021), as if they went round over its equator, and which way the orbits lie on the sky is made up. The planets' sizes are guessed from their masses for rocky worlds, not measured, and their colours are made up. The habitable zone is Kopparapu et al. 2013's conservative one.",
    'hr-8799':
      "A model. The orbits' sizes and shapes, their 26.8-degree tilt and how they lie on the sky are Wang et al. 2018's, fitted to GPI's pictures with all four in one plane and stable for 40 million years. Where b and c are on their orbits is so loosely given in their table that it is fitted here to GPI's positions, within that paper's errors, which puts all four within about 10 milliarcseconds of where they were seen. The pictures can't tell which side of the orbits is nearer us. The planets' size, 1.2 Jupiters, is from models, not measured, and their colours are made up. The dust lies in three belts in the planets' plane. The cold outer belt, densest at about 170 to 210 AU, has the profile Faramaz et al. 2021 fitted to ALMA's picture; the warm inner belt at 6 to 15 AU and the halo of fine grains at 300 to 1,000 AU are from Su et al. 2009's fit to the infrared spectrum. How sharp those two belts' edges are and how bright each belt looks are made up, the real dust being far fainter, and so is the grain in it, there to show it going round at Kepler's speeds. The fifth body proposed in 2026 is not drawn.",
    algol:
      "A model. B's orbit round A takes its tilt and direction from CHARA's images (Baron et al. 2012) and its size from the velocities Kolbas et al. 2015 measure, and is circular; C's orbit is Baron's throughout. The three stars' sizes, colours and shares of the light are Kolbas's. The period and the time of a primary eclipse are fitted to the eclipses TESS caught from 2019 to 2024, not taken from a paper. The light curve in the clock's panel is worked out from the model itself, from how much of the further star the nearer one hides, not measured; the stars' edges darken by typical values for stars this hot and this cool, as nobody has fitted Algol's. The model's primary eclipse reaches about 3.3; the real one, 3.4. The secondary is only about 0.01 deep. B's side lit by A, and both stars drawn out into eggs by each other's pull, which change the light by a few hundredths more, are left out, and all three are drawn round, though B is really a little drawn out. The eclipses shift by the extra way their light has to come as C swings the pair about, some seven minutes. It plays at 1 day/s, a turn in about 3 seconds; to watch an eclipse slowly, try 1 hr/s.",
    'epsilon-aurigae':
      "A model. The orbit is Stefanik et al. 2010's, fitted to the F star's radial velocities and the times of the eclipses; its tilt, which way it lies on the sky and how far apart the two are, 31.2 milliarcseconds, are Kloppenborg et al. 2015's from CHARA and other interferometers. The distance is taken as Hipparcos's 653 parsecs, which makes that 20.4 AU and the two stars about 4.6 and 6.9 suns; at Gaia's 1,000 parsecs everything would be half as big again and far heavier, which fits neither side of the argument over its mass. The F star's size is CHARA's 2.22 milliarcseconds at that distance; the B star's, 3.9 suns, is only what is usual for its type. The disk's radius and thickness are not measured directly but fitted to the 2009 to 2011 eclipse as Karlsson 2012 measured it, 674 days long and 0.69 mag deep, which gives dust out to about 4.2 AU and about half an AU thick, thinning away past those. Edge on, as we see it, it lets no light through; how much it lets through face on is not known, and here it is about 30 per cent, so the B star shows through from above. Its clumps are made up, for the look of it, and so is its colour; the eclipse is worked out from the dust spread smoothly. It lies in the plane of the orbit, though it is really tilted out of it by a degree or so and warmer on the side toward the F star. The light curve in the clock's panel is worked out from the model, from how much of the F star the disk hides, not measured. It leaves out the slight brightening in the middle of each eclipse and the F star's own unsteady flickers of about a tenth of a magnitude, every 60 to 70 days or so. It plays at 1 mo/s, an eclipse in about 22 seconds; the next starts about October 2036, ten years on, some 2 minutes at that speed or 10 seconds at 1 yr/s.",
    'trappist-1':
      "A model. The planets' periods, sizes and distances from the star, and when each crosses the star as seen from Earth, are Agol et al. 2021's from Spitzer and other telescopes; the star's size and colour come from the same paper. Their orbits are drawn as perfect circles: the real ones are off by less than 1 per cent, and the planets tug each other, so a crossing can come some minutes early or late. Which way the orbits lie on the sky is not known, only that we see them almost edge on. The planets' colours are made up: no picture of their surfaces exists. The green band is the conservative habitable zone (Kopparapu et al. 2013), where a planet like Earth could keep liquid water.",
  } as Record<string, string>,
  binaryModels: {
    'eta-carinae':
      "A model. The Homunculus's shape is Smith 2006's from molecular hydrogen: about 2,100 AU across its equator out to some 22,000 AU at latitude 70 degrees, a shell only a few per cent thick, its axis 41 degrees from our line of sight with the south-east lobe toward us, expanding steadily since about the end of 1844. The star's brightness follows the record Smith & Frew 2011 put together up to 1859; after that the figures are rough. Guessed: the pattern of the dust on the lobes, the size and age of the equatorial skirt (its age is disputed; 1885 here), and the Little Homunculus's shape (the big one's, smaller). The orbit has the measured 2,022.7-day period and 0.9 eccentricity, but its size, the masses and how it lies are not settled.",
    'cygnus-x-1':
      "A model. The orbit is Miller-Jones et al. 2021's, its period Brocksopp et al. 1999's, the time of periastron worked out from the two. Its lie on the sky is as Miller-Jones et al. fitted it from VLBA radio positions, with the line of nodes square to the jet. The giant is drawn round, but it all but fills its Roche lobe (96%), so it is really drawn out into a teardrop toward the hole. The gas flowing across from the star and round into the hole is an illustration; no telescope resolves it. How far out it starts to circle (about 0.025 AU) and the way it flows are made up, and it circles in the plane of the orbit. The jet is drawn about 33 AU long, as far as Stirling et al. 2001 saw it; the side coming toward us bright, the side going away dimmed by its near-light speed. The hole itself is only some 120 km across, so from afar only the gas going in shows where it is; zoom in and its shadow and the inner edge of the disk show, light bent round it as at Sgr A*, at the true size for 21.2 suns, coloured for some ten million degrees at the inner edge, though it really shines mostly in X-rays, and tipped with the orbit, which is an assumption. The pattern of the gas is made up. The 5-parsec ring of gas its jet blew (Gallo et al. 2005) is not drawn.",
    'ss-433':
      "A model. The jets follow Cherepashchuk et al. 2025's fit to 45 years of the moving lines: 0.2591 of the speed of light, a cone 19.64 degrees from its axis, the axis 78.92 degrees from our line of sight, round in 162.310 days. The axis lies at position angle 98.2 on the sky (Stirling et al. 2002), the eastern jet the one nearer us, and the cone turns as Hjellming & Johnston 1981 fit the radio jets. Each blob is shot out in a pair, one each way at the same speed as Blundell & Bowler 2004 find, and flies straight on; the times they set off are scattered at random by 3 days, as much as Blundell & Bowler 2005 measure, but not their speeds, which change by some 5 per cent from one ejection to the next in a way not followed here. The jets' smaller nodding every 6.3 days is left out. They are drawn as they are in space; what we see is a little different, the near jet's blobs seen later in their flight than the far one's for the time their light takes, which bunches the eastern jet into a zigzag in the radio pictures. The blobs fade away after a few hundred days, some 20,000 AU out; the jets go on unseen to where they light up again in X-rays some 25 parsecs out, which is not drawn. The pair's masses are Picchi et al. 2020's, others find the compact object twice as heavy; the orbit is taken as circular, square to the jets' axis, the star filling its Roche lobe, and which way it goes round on the sky is not known. The disk is made up: no telescope resolves it. W50's outline on the sky is traced from GLEAM's radio picture at 170 to 231 MHz, reaching about 114 parsecs east and 83 west at 5.5 kpc, near Bowler & Keppens 2018's 121 and 86; how deep it is along our line of sight is not known, so each slice of it is taken as round about its long axis. Its streaks and colour are made up. From further off the star shows as a point, dimmed by the 7.8 magnitudes of dust between it and us (Fabrika 2004), taken as spread evenly along the way. On the Galaxy's timeline it goes round the centre with the Galaxy's stars, at 233 km/s, 5.3 kiloparsecs out. The distance is 5.5 kpc; Gaia DR3's parallax would put it at about 8 kpc, others' at 4 to 5. It plays at 1 wk/s, the jets round in about 23 seconds.",
    'gaia-bh1':
      "A model. The orbit is Gaia DR4's (2026), from Gaia's positions and radial velocities. The star is drawn at its true size of 0.99 suns, too small to see from where the orbit shows, so a point of light marks it. The hole itself is only some 51 km across and nothing falls in to make it shine, so nothing is drawn there, as the real one cannot be seen at all; only the star going round it shows, and the light from behind it bends, worked out as for Sgr A*. Zoomed in on the hole, looking along the plane of the orbit, every 185 days the star passes right behind it and its light is bent into a ring round it.",
    'gaia-bh3':
      "A model. The orbit is Gaia DR4's (2026), from Gaia's positions and radial velocities with those taken from the ground. The star is drawn at its true size of 4.9 suns, too small to see from where the orbit shows, so a point of light marks it. The hole itself is only some 180 km across and nothing falls in to make it shine, so nothing is drawn there, as the real one cannot be seen at all; only the star going round it shows, and the light from behind it bends, worked out as for Sgr A*. The orbit is tipped 20 degrees from edge on to us, so from Earth the star never passes behind the hole. On the Galaxy's timeline it does not go round with the disk: a halo star on an orbit of its own, it is left where it is as the disk turns. It plays at 1 yr/s, round in 12 seconds.",
    'wr-140':
      "A model. The two stars' orbit is as Thomas et al. 2021 measured it by interferometry and radial velocities, sized for Gaia's 1.64 kpc. The stars are far too small to see from where the orbit shows, so points of light mark them; their sizes come from Lau et al. 2023's luminosities and temperatures. The dust follows Han et al. 2022's geometric model: it forms on the cone where the winds meet, 40 degrees in half-opening, from 135 degrees before periastron to 135 after, most at the start and the end, thickest on the cone's trailing side, and flies out at a steady 2,600 km/s as JWST measured. The early acceleration Han et al. found is not drawn. Each speck of dust is made up. The colour is false, like JWST's picture, as warm dust glows in infrared light no eye sees. The outer shells fade with distance only roughly, not worked out from the dust's temperature. The shells drawn go back about 180 years, more than the 17 JWST sees.",
  } as Record<string, string>,
  clusterModels: {
    pleiades:
      "The cluster's stars are real ones from the catalogue, but its members' distances are changed: the catalogue has them from Hipparcos, which put this cluster about 50 light years too near and, through its errors, spread it some 40 light years deep. Here the stars where the cluster is are moved out to Gaia's 443 light years (Gaia Collaboration 2018), their spread in depth cut to a fifth. The blue dust is a model: fine, near-parallel streaks as Hubble shows them by Merope, brightest round Merope, which sits nearest the dust (Gibson & Nordsieck 2003), then Maia, Electra and Alcyone. The shape of each streak and the depth of the dust are made up.",
    'omega-centauri':
      "Every star of the cluster here is made up; none is a real one. They are laid out on a King profile with the values in Harris's catalogue (2010 edition), a core of 2.37 arcminutes and a tidal radius of 48.4, at Baumgardt & Vasiliev 2021's 5.43 kpc, and Baumgardt's mass of 3.94 million suns, about 8.7 million stars. It is flattened by 17% along position angle 100 on the sky (van de Ven et al. 2006), drawn as flattened in the plane of the sky; its true three-dimensional shape, tilted about 50 degrees, is not drawn. Most of its horizontal-branch stars are blue, as measured, but its several generations of stars with different amounts of heavy elements are not drawn apart. The intermediate-mass black hole at its centre is not drawn, its mass not yet known well.",
    m13: "Every star of the cluster here is made up; none is a real one. They are laid out on a King profile with the values in Harris's catalogue (2010 edition), a core of 0.62 arcminutes and a tidal radius of 21.0, at Baumgardt & Vasiliev 2021's 7.42 kpc, and Baumgardt's mass of 484,000 suns, about 1.1 million stars. It is flattened by 11% as Harris gives it, its long axis as Chen & Chen 2010 measured the outer envelope (about 78 degrees from north). Its horizontal-branch stars are almost all blue, as measured. Its 9 pulsars are not drawn yet.",
    '47-tucanae':
      "Every star of the cluster here is made up; none is a real one. They are laid out on a King profile with the values in Harris's catalogue (2010 edition), a core of 0.36 arcminutes and a tidal radius of 42.3, at Baumgardt & Vasiliev 2021's 4.52 kpc, and Baumgardt's mass of 853,000 suns, about 1.9 million stars. It is flattened by 9% as Harris gives it, but which way its long axis lies was not found, so it is guessed square to its measured rotation axis (about 135 degrees). Its horizontal-branch stars are almost all red, as measured. Its 42 pulsars are not drawn yet.",
  } as Record<string, string>,
  quasarModels: {
    'ton-618':
      "A model, not a picture: no telescope can make out anything round TON 618, which shows only as a point of light. The shadow is the size its mass gives it, 66 billion suns from the width of its hydrogen lines (Shemmer et al. 2004; other estimates are nearer 40 billion). The disk is traced with light bending round the hole as at Sgr A*, but coloured by its temperature, about 20,000 K at the inner edge and cooler outward, bluer where the gas comes toward us. Nobody knows how the disk is turned; it is tipped 20 degrees off our line of sight, since a quasar with broad lines is seen down the opening of its dust. The pink clouds are the broad-line region, at the 2.4 light years the radius-luminosity relation gives for its brightness, going round at the speed the mass sets; the ring of dust starts at about 26 light years, where the light no longer boils dust away, and its clumps go round on orbits tipped every way a little, which is what keeps it thick. The fainter dust over the poles is blown out along the walls of a cone, as seen round nearby active galaxies. Their shapes and each cloud are made up. Its light left about 10.8 billion years ago, so this is the quasar as it was then, placed where it would be now. As we see it its time runs 3.2 times slow, stretched by the expansion like its light: the inner edge laps in about 3 years, so play at 1 year/s. Light from behind is bent only as far as it is on screen, as at Sgr A*. Its galaxy has never been seen in starlight: the quasar outshines it. What is drawn round it is the nebula of glowing hydrogen Keck found (Cai et al. 2019), more than 124 kpc (400,000 light years) across, running off the edge of the instrument's view, so it may be bigger; 0.52 as wide as long, turned near perpendicular to the cold gas ALMA sees going north-east (Li et al. 2021), and pink as hydrogen glows to the eye, though it was mapped in ultraviolet Lyman alpha. Its depth and lumps are made up. The smudge 550,000 light years to the north-east is a gas-rich galaxy ALMA found (Li et al. 2023); its look is made up, and it is placed level with the quasar since its distance along our line of sight is not known.",
    m87: "A model. The shadow is the size 6.5 billion suns make, the Event Horizon Telescope's 2019 mass. The ring round it is ray traced as for Sgr A*, but the gas round M87* is thin and very hot, not the thin disk drawn; the real picture was taken in radio waves, and the orange is made up, as in the EHT's. The jet points to position angle 288 degrees on the sky, 17 degrees off our line of sight (Walker et al. 2018, Mertens et al. 2016), the disk square to it; it is as long as the part seen in visible light, some 20 arcseconds on the sky, and the bright knots in it are made up. The galaxy is nearly round, with half its light within some 23,000 light years, though estimates differ by two times, as its edge fades out so slowly. The inner edge of the disk laps in a few weeks: try speeding up the clock. Light from behind is bent only for what is on screen, as at Sgr A*.",
    '3c-273':
      "A model, not a picture. The broad-line region is the one part measured: GRAVITY resolved it in 2018 as a thick disk of clouds about 145 light days in radius, turning at the speed 260 million suns give, seen 12 degrees off its axis, and it is drawn that way. The disk inside it is too small for any telescope to see. It is traced with light bending round the hole as at Sgr A* and coloured by its temperature, which for a hole this small runs past 40,000 K, so it is bluer than TON 618's. Jets go out both ways along the same axis at nearly the speed of light, which bunches their light ahead of them: the one coming toward us looks far brighter, and the one going away some 100,000 times fainter, so faint that no telescope has found it. Each is drawn as bright as that makes it from where the camera is, with the flow slowing outward, so seen from the side both fade. Even the bright one is faint in visible light; the core outshines it hundreds of times and only its outer knots show in pictures. It is as long as it would have to be to reach the 22 arcseconds it shows in pictures, about 950,000 light years, but the angle of its outer part is not known and it may well bend. The ring of dust starts at about 7 light years, worked out from its brightness, its clumps on orbits tipped a little every way; over the poles fainter dust is blown out along a cone, as seen round nearby active galaxies. Their shapes and every cloud are made up. Its light left about 2 billion years ago; it is placed where it would be now. As we see it its time runs 16% slow, and the inner edge of the disk laps in about a day and a half, so it plays at 1 day/s. Its galaxy is a giant elliptical of some 200 billion stars, drawn as a glow at the size and shape Hubble measures (half its light within about 19,000 light years, 0.6 as wide as it is long); how deep it is along our line of sight is not known, and the stars are not real ones. Hubble also finds small blobs and faint filaments near the middle, not drawn.",
    'phoenix-a':
      "A model, not a picture. Nobody has weighed the hole; it is drawn at about 18 billion suns, McDonald et al. 2012's estimate from the galaxy's mass of stars, which they call highly uncertain. The disk is traced with light bending round the hole as at Sgr A* and coloured by its temperature, about 30,000 K at the inner edge for a hole feeding at a fifth or so of the most it could (Ueda et al. 2013). It is a quasar hidden in dust from where we are, so its axis is tipped 70 degrees off our line of sight, a guess; the jets run north-south on the sky, as the VLA sees them (McDonald et al. 2019). The broad-line region and the ring of dust are placed where its brightness puts them; their shapes and every cloud are made up. The galaxy is drawn as a glow at the size Hubble measures (half its light within about 17 kpc), near round as in pictures, its long axis not measured; the stars are not real ones. The purple is the jets' radio glow in the two cavities about 17 kpc out, in false colour as radio pictures are. The pink round the middle is the glowing hydrogen nebula, its filaments running about 60 kpc north, a little west, and 40 south, as Hubble sees them in oxygen light (McDonald et al. 2019), with blue young stars along them; their bends, widths and lumps are made up. Every size is the measured angle on the sky at the app's distance, about 8% smaller than papers give. The orange smudges round it are the 31 other galaxies whose redshifts make them members (Bayliss et al. 2016), where they are on the sky, sized and lit by their magnitudes; how far each lies along our line of sight is not known (their differing redshifts are mostly their motion), so that is made up, spread as widely as they are across the sky. Fainter members, and those outside the field with spectra, are not drawn. The blue is the cluster's hot gas glowing in X-rays, in false colour as in Chandra's pictures, out to R500, about 1.3 Mpc. No fitted profile is published, so it is a beta model with a 30 kpc core and beta 0.6, set to fall off as steeply as measured near the middle (McDonald et al. 2013). The older cavities about 100 kpc out are not drawn. As we see it its time runs 1.6 times slow; the inner edge of the disk laps in about 150 days, so it plays at 1 day/s.",
  } as Record<string, string>,
  galaxyModel:
    'Simulated: nobody has seen the Milky Way from outside, because we are in it. This is a model built from points, like the other galaxies here, with the Sun the measured 26,700 light years from the centre. The arms on our side follow maser distances; the far side, hidden behind dust, carries the same arms on. Whether the Galaxy has two major arms or four is still argued. The points are not real stars. Zoomed out to the Galaxy, the timeline counts millions of years: the Sun goes round the centre about once in 220 million years and bobs through the plane every 70 million or so. The spiral pattern is a wave that turns slower than the Sun (how much slower is still argued), so it turns as a whole rather than faster inside like the stars themselves. Orbits hundreds of millions of years back are estimates, nobody knows what the arms looked like then, and the Magellanic Clouds are held still though they move too.',
  clusters: {
    virgo: 'Virgo Cluster',
    fornax: 'Fornax Cluster',
    centaurus: 'Centaurus Cluster',
    hydra: 'Hydra Cluster',
    norma: 'Norma Cluster',
    perseus: 'Perseus Cluster',
    coma: 'Coma Cluster',
    leo: 'Leo Cluster',
  },
  spiralModel:
    "Simulated: built from points like the Milky Way. The size, distance and tilt on our sky are measured, so from Earth it leans the way it does in photographs, but the arms are only sketched to look like them. The 170 small fuzzy dwarf galaxies around come from the Local Volume Database (Pace et al. 2024, November 2026 release), which includes recent discoveries, at their measured positions, distances and sizes; very faint ones are still being found. On the million-year timeline Andromeda and its satellites fall toward the Milky Way's centre at the measured 109 km/s, and the spiral patterns turn as a whole, Andromeda's once in about 350 million years and Triangulum's in about 590. Nobody has measured their pattern speeds, so they are set at 70% of the orbital speed, the Milky Way's share at the Sun. Andromeda's sideways motion is still too uncertain to include on this timeline of millions of years. Whether the two will merge is not certain: the latest work gives about even odds within 10 billion years, which the timeline's \"10 billion years ahead\" shows.",
  voidNotes: {
    'hercules-void':
      "The see-through shell drawn is the surface in Tully et al. 2019's Cosmicflows-3 model where the density is 70 per cent below average, from Daniel Pomarède's 3D model (CC BY 4.0). At that level it breaks into several pieces; only those at least 15 per cent the size of the biggest are drawn, the smaller left out to keep it clear, and its distance is given from the middle of those drawn. The emptiest point (\"Hercules−6.5\") is some 283 million light years away. The model's surface is coarse triangles, so the app made it finer and smoothed it, to look better; what is drawn may not match the original model everywhere.",
    'sculptor-void':
      "The see-through shell drawn is the surface in Tully et al. 2019's Cosmicflows-3 model where the density is 70 per cent below average, from Daniel Pomarède's 3D model (CC BY 4.0). At that level it is some 670 million light years long, far bigger than SSRS2 void 5 as El-Ad & Piran 1997 measured it (about 150 million), as it takes in less empty parts too; so its size depends on where its edge is drawn. The model's surface is coarse triangles, so the app made it finer and smoothed it, to look better; what is drawn may not match the original model everywhere.",
    'giant-void':
      "The sphere drawn is the largest one with no galaxy cluster in it (Kopylov & Kopylova 2002 and 2024), about 650 million light years across on the app's scale. The 1 to 1.3 billion light years often quoted come from working at H0 = 50. This void is found from rich clusters, not single galaxies, and lies too deep for the SDSS void catalogue to outline it.",
    'eridanus-supervoid':
      'The sphere drawn is centred on the CMB Cold Spot, at the distance and size DES found (Kovács et al. 2022), a redshift of about 0.15 and a radius of 200 h⁻¹ Mpc; Szapudi et al. 2015 put it further, at about 0.22, with 220 h⁻¹ Mpc. There is no table of its shape. The cold spot on the Planck map drawn here, this way, is the real one.',
    'local-void':
      "The see-through shell drawn is the surface in Tully et al. 2019's Cosmicflows-3 model where the density is 70 per cent below average, the level the paper sizes it by, from Daniel Pomarède's 3D model (CC BY 4.0). The centre its distance is given from is the middle of that surface; the emptiest point (\"Lacerta−2.4\") is some 106 million light years away towards Lacerta. A void has no sharp edge: another level would give another shape, and behind the Milky Way's plane the data are thin. The model's surface is coarse triangles, so the app made it finer and smoothed it, to look better; what is drawn may not match the original model everywhere.",
  } as Record<string, string>,
  // a region centred on us, given a distance of a light year or less
  aroundUs: 'Centred on us',
  claimNotes: {
    'kbc-void':
      'The sphere drawn is centred on us, with a radius of about 910 million light years (300 Mpc at H0 = 70, after Keenan et al. 2013). Every paper takes it as roughly round with us near the middle; only Mazurenko et al. 2024 put us some 140 to 200 Mpc off centre, and they give no direction. There is no table of its shape. How empty it is varies widely between papers, from about 4 per cent (Camarena et al. 2022) to 46 per cent (Haslbauer et al. 2020).',
    'dipole-repeller':
      "No one has seen this void in a galaxy survey: it is worked out from how galaxies move. The sphere drawn is at Hoffman et al. 2017's place, with a radius of their ±4,500 km/s uncertainty in distance, not its size, which the paper doesn't give. Newer data (Cosmicflows-3 and -4) move it some 20 degrees and merge it with another region of repulsion towards the CMB Cold Spot. The dark round it here is mostly for want of data: this direction lies low by the Milky Way, where no redshift survey drawn here reaches this far, so it is no evidence of a void.",
    'hercules-corona-borealis-wall':
      "The structure itself isn't drawn, as no one has seen it. What is drawn are the 44 gamma-ray bursts the claim rests on, from Horváth et al. 2015's table, between z of 1.6 and 2.1: their places on the sky and redshifts are measured, and they are placed by redshift the way the survey quasars are. The big dots are the 25 inside the 51.3 degree circle that gave the paper's strongest result, the small ones the other 19. The cone is that circle seen from Earth, cut by the shell of redshifts counted in: the claim is that more bursts fall inside it than chance would put there, not that they are strung together, so no lines join them. The paper gives no centre for that circle; the app found it again from their table, where it counts the same 25, so where this region is and how big are estimates. Each dot is a single star that blew up some 10 billion years ago, not a galaxy or a cluster.",
  } as Record<string, string>,
  superNote:
    "Each dot is a galaxy cluster seen in X-rays, from ROSAT's CLASSIX catalogue, that Böhringer et al. 2025 count as a member: its place on the sky and its redshift are measured, its size goes with a mass worked out from its X-ray light, good to about 40 per cent. It is placed by its redshift the way the survey galaxies are, on the app's H0 = 75 scale; the paper uses 70, so what is drawn is about 7 per cent shorter than the lengths on the card. The lines are the paper's friends-of-friends links, drawn between every two members closer than the linking length, which grows with distance as the survey sees fewer clusters further out. The paper gives only its range, 26 to 56 Mpc, so the app works it out with CLASSIX IV's recipe at the nominal flux limit, leaving out the patches of sky where the limit is higher; a few lines may differ from the paper's, but each of the five holds together as one, as it does there. They are statistical links, not filaments of matter seen.",
  voidNote:
    'Its place and size are from the survey that found it (Kirshner et al. 1981). A void has no sharp edge: galaxies thin out from its walls toward the middle. In the catalogues used here a sphere about 100 million light years in radius at its centre holds about a fifth of the galaxies the same sphere does elsewhere at that distance. It is not quite empty either: some 60 galaxies have been found inside.',
  galaxyField:
    "The directions on the sky are precise, but each galaxy's distance can be off by about 20%. Used as they are, clusters would stretch into long streaks pointing at us, so galaxies in one group all take the group's mean distance; lone galaxies keep their error, which blurs the picture a little along our line of sight. The galaxies from 2MRS have no measured distance, only the speed they recede at (their redshift), divided by the expansion rate of the universe. A cluster's members would spread along our line of sight by their own orbital speeds, so they too take their group's mean. The empty band across it is where the Milky Way's own dust and stars hide what lies behind (the zone of avoidance), not empty space. And galaxies thin out with distance because only the brighter ones could be measured, not because the universe empties. The 6dFGS galaxies in the southern sky are placed by redshift the same way, but with no group data to correct them yet, so their clusters still show as short streaks pointing at us. Further out the galaxies come from the SDSS survey, which covered about a third of the sky, so the map becomes two fans; the gaps around them were not surveyed, not empty. The most distant are placed where they are now, but the light we see left them billions of years ago, when they were closer: the universe expanded on the way. Light from the farthest SDSS galaxies travelled about 6.4 billion years, and they are now some 8.5 billion light years off. Beyond are galaxies and quasars from DESI, a random half of those it has. The farthest points are quasars whose light travelled about 11 billion years; they are now some 20 billion light years away. At that range a survey catches only the very brightest, so they are scattered too thinly to trace the web. The faint layer all round is quasars from Quaia, which the Gaia satellite picked out over the whole sky: the one map this deep that goes all the way round. Its redshifts come from low-resolution spectra and some are off by 10% or more; where DESI has the quasar too, DESI's is used. Zoomed out past about a billion light years, the timeline counts billions of years and runs the expansion back: every distance between galaxies shrinks with the size of the universe at the time (from Planck's numbers, which give an age of 13.8 billion years), while the Milky Way and its neighbours, bound by gravity, keep theirs. The galaxies are still today's, though; when each formed or merged is not modelled, so far back the picture fades rather than losing them one by one, and the early web was never as sharp as it looks here.",
  cmbNote: 'The gap between the galaxies and this sphere is not yet mapped, not empty.',
  galaxyNote:
    'Distances can be off by about 20%, and it thins out with distance because the data is incomplete.',
  starField:
    "Every star is at its real position, from distances measured by parallax (the HYG database). But the catalogue is only complete for stars bright enough to measure from Earth, so farther out only the very bright ones are left. That makes the stars look crowded around the Sun and thinning out, which is not true; stars in this part of the galaxy are spread about evenly. Distances beyond about a thousand light years can be well off. Seen from outside the Solar System, the stars are brightened as a long exposure would, or you would hardly see any. Beyond about 2,000 light years, where the catalogue has almost nothing left, the stars within some 75 light years of the camera are made up, not real stars that are there: drawn at random in the numbers and brightnesses of the stars near the Sun (about 0.12 per cubic parsec, most of them red dwarfs), with the density scaled by where you are in the Galaxy's disk, to show that the sky out there is just as full of stars. The band of the Milky Way behind them is the Galaxy model. The faint specks drifting past as you zoom are not real either: they are there to show the camera moving at every zoom, since for light years between the stars there is nothing the eye could see, only gas and dust far too thin, about one atom per cubic centimetre. Out in the Milky Way's halo, thousands of light years above its disk, the stars thin out a long way, after Jurić et al. 2008, and there is next to no dust, so no specks are drawn; instead made-up halo stars show at every zoom. Each stands for all the stars in its share of space at the measured density, drawn as the brightest of them, since only the brightest would show from far off, so zooming out the near dwarfs give way to distant giants. Inside the globular cluster Terzan 5 the stars round the camera are made up too, packed as densely as the cluster's measured structure says, only a few thousand AU apart near its centre, and old: no hot blue stars, only dwarfs, red giants and white dwarfs. Round the camera every star is drawn; farther out every giant and other bright star still is, while the millions of faint ones are a sample that adds up to a soft glow. From outside it keeps one exposure, since a cluster's light per patch of sky does not change with distance. Its density thins away to nothing at its edge, as King's (1962) profile has it, and made-up stars of the Milky Way surround it for some 300 light years, coming into view as the camera closes in, so it never shows as a ball with a hard edge. Inside the cluster the near stars are dimmed a long way, or the whole sky would be white glare.",
  lightKind: 'Which picture',
  eyeLight: 'Rough colours to the eye',
  webbLight: "Webb's infrared colours",
  spitzerLight: "Spitzer's infrared colours",
  photoIrLight: "The infrared picture's colours",
  photoKind: { visible: 'Visible light', infrared: 'Infrared' },
  photoPart: {
    part: 'Part only',
    centre: 'Centre only',
    core: 'Core only',
    ring: 'Part of the ring only',
    bar: 'The Orion Bar only',
    cliffs: 'The Cosmic Cliffs at the edge of NGC 3324 only',
    mexico: 'The "Mexico" part only',
    xray: 'With X-rays overlaid in purple',
  },
  photoMapped: (rgb: string[]) =>
    `Assigned colours, not true: red ${rgb[0]} · green ${rgb[1]} · blue ${rgb[2]}`,
  photoNote:
    'Real pictures from telescopes; tap one for the original. These are processed too: visible-light pictures often use filters for each gas, given colours of their own, and are far brighter than the eye would see.',
  irLight: 'Infrared-style colours',
  eyeNote:
    'The colours of the light each gas really gives off, but far brighter than the eye would see them, like a long-exposure photograph. To the eye it would be fainter and paler.',
  pillarsEyeNote:
    'After a picture from Kitt Peak through broad colour filters, close to the colours the eye would see: red from hydrogen, with the pillars as dark shadows. To the eye itself it would be far fainter. The famous Hubble pictures are not true colour; each colour there stands for the light of a different gas.',
  irNote:
    "Worked out from the same model by the way near-infrared pictures like Webb's usually look, not copied from an infrared picture of this nebula: infrared gets through dust, so the dust that hides things turns see-through and glows gold, and gas glowing red or teal shows blue. All of these colours stand in for light the eye can't see.",
  eagleEyeNote:
    "After ESO's picture, close to the colours the eye would see but far brighter: red from hydrogen, paler pink and lilac in the middle where oxygen glows and dust scatters the cluster's blue light.",
  eagleIrNote:
    "In the colours of Webb's picture of the Pillars, so the two match as you fly in: no picture of the whole nebula like it exists. Infrared light the eye can't see is turned into colours; the glowing gas shows blue and the dust gold. ESO's near-infrared picture on this card covers only the middle and uses colours of its own.",
  naEyeNote:
    'After a picture from Kitt Peak through broad colour filters, close to the colours the eye would see but far brighter: pink from hydrogen, the dark cloud in front drawing the outline of the continent.',
  naIrNote:
    "After Spitzer's infrared picture, which turns infrared light the eye can't see into colours. Dust that hides the gas in visible light glows red there itself, so the dark cloud that draws the continent all but disappears.",
  eyePhotoNote:
    'After the visible-light picture on this card, which keeps each gas in its own colour, close to what the eye would see, but far brighter. To the eye itself it would be much fainter and paler.',
  webbPhotoNote:
    "After Webb's infrared picture on this card, which turns infrared light the eye can't see into colours, so these are not the colours you would see. The shape stays the visible-light model's, so what infrared alone shows may be missing.",
  spitzerPhotoNote:
    "After Spitzer's infrared picture on this card, which turns infrared light the eye can't see into colours, so these are not the colours you would see. Dust that hides things in visible light glows there itself. The shape stays the visible-light model's.",
  otherIrPhotoNote:
    "After the infrared picture on this card, which turns infrared light the eye can't see into colours, so these are not the colours you would see. The shape stays the visible-light model's.",
  webbNote:
    "After Webb's infrared picture (NIRCam), which turns infrared light the eye can't see into colours, so these are not the colours you would see. Infrared gets through dust better, so the pillars look see-through; the wavy red edges at their tips are gas struck by jets from stars still forming.",
  nebulaGlow:
    'The glow is a simple stand-in, with the color and size roughly as photographed, not the real shape of the nebula.',
  guessShape:
    'Simulated: no telescope has resolved this nucleus, only the cloud of gas and dust around it. The app shows a dark, lumpy ball of ice and rock like the comet nuclei spacecraft have photographed, sized at the middle of the estimates.',
  modelShape:
    'Simulated: no telescope has ever seen this object’s shape. The shape, size and spin shown come from a model fitted to how its brightness changed.',

  distSun: 'From the Sun',
  distCentre: 'Centre from the Sun',
  distEarth: 'From Earth',
  speedSun: 'Speed relative to the Sun',
  radius: 'Radius',
  size: 'Approximate size',
  tumbling: 'tumbling',
  tailModel:
    'The tails and coma are a model. Their directions follow the physics: the blue ion tail points straight away from the Sun and the dust tail curves back along the orbit. Tail length, coma size and brightness are estimates scaled from what was observed and from the distance to the Sun, and they fade out far from the Sun.',
  unmapped:
    'The surface is New Horizons’ own imagery (2015), but most of the southern hemisphere was in seasonal darkness during the flyby and has never been photographed. That part is painted a plain color.',
  catalogDensity:
    'Each dot is drawn about 2 pixels wide to show where the objects are and how many, which makes them hundreds of thousands of times bigger than they really are. So the belt looks far more crowded than it is. In reality these objects sit millions of kilometers apart, spacecraft fly through without dodging anything, and from inside the belt you would hardly see a single one with the naked eye. Turn on "True size" at the top for a view closer to reality.',
  oortDensity:
    'Nobody has ever seen an object in the Oort cloud directly. These dots are placed at random to follow the model, not real objects, and each is millions of times bigger than a real comet. Estimates put about a trillion kilometer-sized bodies there, but spread through such a vast volume that they sit about 10–20 AU apart on average, roughly the distance from the Sun to Uranus. With "True size" on, the cloud fades until you can barely see it, which is closer to the truth.',
  catalogDrift:
    'Every dot is a real, discovered object, but its position comes from one set of current orbital elements from JPL, without the planets’ pull. Dots are closest to true around the present and drift further off the further you move in time, near-Earth asteroids most of all. The shape of the belt as a whole stays right. Named objects with their own card follow JPL positions accurate across the whole range.',
  dimensionsM: (d: number[]) => `${d.map((x) => Math.round(x)).join(' × ')} m`,
  dimensionsKm: (d: number[]) => `${d.map((x) => x.toFixed(1)).join(' × ')} km`,
  mass: 'Mass',
  orbitPeriod: 'Orbital period',
  day: 'Rotation',
  moons: 'Moons',
  moonsNote: 'known as of 2025',
  launched: 'Launched',
  notLaunched: 'Not launched yet',
  shownUntil: 'Shown until',
  altitude: 'Height above the ground',
  speedEarth: 'Speed relative to Earth',
  span: 'Distance from the Sun',
  lightTime: (s: string) => `light takes ${s}`,
  timeKind: {
    seen: 'Time as seen from Earth',
    instant: 'Time as it is at that moment',
    happened: 'Time when it really happened',
  },
  clockSeen: (lt: string) =>
    `Time in the app here is when its light reaches Earth. What is shown is how it was when that light set out, ${lt} before, so by now the real thing has moved on by as much. Everything outside the Solar System in the app counts time this way, except events said to be placed when they happened.`,
  clockInstant:
    'Positions in the app are worked out for that very moment, with no allowance for the time light takes to reach Earth. In the Solar System that is only minutes to hours. Things outside the Solar System the app shows as seen from Earth.',
  clockHappened: (lt: string) =>
    `This event is placed on the timeline when it really happened, not when we saw it. Its light takes ${lt} to reach Earth, so we saw it that much later. That is unlike everything else outside the Solar System in the app, which is shown as seen from Earth.`,
  clockYears: (y: number) =>
    y >= 1e6
      ? `about ${n(y / 1e6, y < 1e7 ? 1 : 0)} million years`
      : `about ${n(y < 100 ? y : Math.round(y / 10) * 10, y < 10 ? 1 : 0)} years`,
  retrograde: 'retrograde',
  coasting: 'After 2050, where JPL’s trajectory ends, the position is carried on under the Sun’s gravity.',
  twoBody: 'Outside the JPL data; this position comes from a two-body orbit.',
  goTo: 'Go there',
  sources: 'Sources',
  seeAlso: 'See also',
  photos: 'Photos',
  categories: {
    planets: {
      name: 'Planets',
      intro:
        'The eight planets of the Solar System, from Mercury, nearest the Sun, out to Neptune, each on its real orbit for the date. Open one to see its size, mass, year and day.',
    },
    moons: {
      name: 'Moons',
      intro:
        'The main moons of Earth, Mars, Jupiter, Saturn, Uranus, Neptune and Pluto, from our own Moon to Titan with its thick air and Enceladus spraying ice from under its crust.',
    },
    'dwarf-planets': {
      name: 'Dwarf planets',
      intro:
        'Dwarf planets such as Pluto, Eris and Ceres, and far bodies beyond Neptune such as Sedna and Farfarout that take centuries to thousands of years to go round the Sun once.',
    },
    'asteroids-comets': {
      name: 'Asteroids and comets',
      intro:
        'Large asteroids such as Vesta and Pallas, ones spacecraft have visited and ones that will pass close to Earth, famous comets such as Halley’s, and the three objects known to have come from outside the Solar System.',
    },
    spacecraft: {
      name: 'Spacecraft',
      intro:
        'The craft that have gone farthest, Pioneer, Voyager and New Horizons, along with the International Space Station and the Hubble and James Webb space telescopes.',
    },
    stars: {
      name: 'Stars',
      intro:
        'The Sun, the nearest star Proxima Centauri, the red supergiant Betelgeuse, planetary systems such as TRAPPIST-1, and binaries hiding black holes.',
    },
    'star-clusters': {
      name: 'Star clusters',
      intro:
        'Open clusters such as the Pleiades and the Hyades, whose stars were born together, and globular clusters such as Omega Centauri with millions of stars.',
    },
    nebulae: {
      name: 'Nebulae',
      intro:
        'Nebulae where stars are being born such as the Orion Nebula, planetary nebulae from dying stars, and supernova remnants such as the Crab Nebula, placed at their real positions and distances.',
    },
    'neutron-stars': {
      name: 'Pulsars and neutron stars',
      intro:
        'Pulsars, magnetars and neutron stars, the cores left when stars blow up as supernovae. Some spin hundreds of times a second.',
    },
    galaxies: {
      name: 'Galaxies',
      intro:
        'The Milky Way, neighbours such as Andromeda and the Magellanic Clouds, colliding galaxies, supermassive black holes, and quasars billions of light-years away.',
    },
    'cosmic-voids': {
      name: 'Cosmic voids',
      intro:
        'Regions hundreds of millions of light-years across with hardly any galaxies, such as the Boötes Void, and voids that have been proposed but not confirmed.',
    },
    superclusters: {
      name: 'Large-scale structures',
      intro:
        'The largest structures in the universe, groups of galaxy clusters hundreds of millions of light-years long, out to the cosmic microwave background at the edge of what we can see.',
    },
    'solar-system-regions': {
      name: 'Regions of the Solar System',
      intro:
        'The asteroid belt, the Jupiter trojans, the Kuiper belt, the heliosphere, and the Oort cloud reaching out more than a light-year.',
    },
    events: {
      name: 'Events',
      intro:
        'Moments in astronomy and space exploration, from supernovae written down a thousand years ago and the Apollo 11 landing to comets still to come back. Open one to see the sky on that day.',
    },
  },
  companionGalaxy: 'Companion galaxy',
  centerOn: 'Center on it',
  centerNow: 'Centered on',
  l2: 'Lagrange point L2',
  voidEye:
    'Zooming is the observer growing or shrinking. Zoomed out to frame the void, they are big enough to see the galaxies round it; zoomed in, they are small and the same galaxies are far off for their size, so those past about three times the zoom distance dim with the square of the distance. Deep in the void they dim only so far and stay faintly in view, as through a small telescope. The nearest galaxies to the middle are about 20 million light years off, and a naked eye makes out one like Andromeda only to about 10 million. Had the Milky Way been here, we would still see its stars fill the sky, but other galaxies would be too faint for the naked eye.',
  centerTipPlace: 'Turn to this and orbit it, from where the camera is now (C)',
  centerTip: 'Turn to, orbit and follow this body, from where the camera is now (C key)',
  chase: 'Face direction of travel',
  fieldNote:
    'The stars look crowded around the Sun because the catalogue is incomplete, not because they are.',
  madeUpNote:
    'The stars and specks round the camera here are made up: there is no star-by-star data this far out.',
  more: 'More',
  chaseTip:
    'The camera sits behind the body in the center and looks where it is heading. Moons use their heading around their planet. When fast playback swings the heading too quickly, the camera holds still and catches up once it slows. Drag to change the angle (V key). Only while time is playing.',
  showOnTimeline: 'See event',
  remnantNotYet: (y: number) =>
    `In ${y} this supernova's light has not reached Earth yet, so there is nothing to see. Press "Now" on the timeline to see it as it is today.`,
  remnantYoung: (y: number) =>
    `In ${y} this remnant is far smaller than now; the app grows it with age as an estimate. Press "Now" on the timeline to see it as it is today.`,
  yearSlider: 'Year',
  eventGo: 'Go to event',

  km: (x: number) => (x < 1 ? `${n(x * 1000)} m` : `${n(x)} km`),
  m: (x: number) => `${n(x)} m`,
  au: (x: number, digits: number) => `${n(x, digits)} AU`,
  ly: (x: number, digits: number) => `${n(x, digits)} light years`,
  kmps: (x: number) => `${n(x, 1)} km/s`,
  kg: (mantissa: string, exp: number) => `${mantissa} × 10^${exp} kg`,
  days: (x: number) => `${n(x, x < 10 ? 2 : 1)} days`,
  years: (x: number) => `${n(x, x < 100 ? 2 : 0)} years`,
  hours: (x: number) => `${n(x, 2)} hours`,
  seconds: (x: number) => `${n(x, 1)} s`,
  minutes: (x: number) => `${n(x, 1)} min`,
  lightHours: (x: number) => `${n(x, 1)} hours`,
  lightDays: (x: number) => `${n(x, 1)} days`,
  lightYears: (x: number) => `${n(x, 2)} years`,

  date: (d: Date) => `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`,
  dateShort: (d: Date) => `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()].slice(0, 3)} ${d.getUTCFullYear()}`,
  dateAlt: () => '',
  clock: (d: Date) =>
    `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC`,
  year: (y: number) => String(y),
  yearOnly: (y: number) => `Year ${y}`,
  monthYear: (d: Date) => `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`,

  dataError: (k: number) => `${k} problem${k === 1 ? '' : 's'} in the data`,
  dataErrorHint: 'Fix the files in data/ and this page reloads by itself.',
  loadError: 'Could not load the orbit data. Try reloading the page.',
  codeLicense: 'code MIT',
  photoLicense: 'CC BY 4.0',
  credits:
    'Data: NASA/JPL Horizons, JPL SBDB, astronomy-engine, HYG (CC BY-SA 4.0, converted), constellation lines d3-celestial (Olaf Frohn, BSD), CelesTrak · Textures: Solar System Scope (CC BY 4.0), NASA/JHUAPL/SwRI · Spacecraft models: NASA 3D Resources · Dwarf galaxies: Local Volume Database (Pace 2024) · Nearby galaxies: UNGC (Karachentsev 2013), PGC (Paturel 2003) · Galaxy distances: Cosmicflows-4 (Tully 2023), 2MRS (Huchra 2012), 6dFGS (Jones 2009), groups (Tully 2015, Tempel 2017), SDSS DR17, DESI DR1, Quaia (Storey-Fisher 2024), superstructures (Böhringer 2025, CC BY 4.0), shapes of the Local, Hercules and Sculptor voids: "Cosmicflows-3: Cosmography of the Local Void" by Daniel Pomarède (CC BY 4.0, smoothed), GRBs (Horváth 2015) · CMB: Planck 2018 (ESA)',
};
