import type { SystemSpec } from './planets';

const R_SUN_AU = 0.00465047;
const R_EARTH_KM = 6371;
// BJD - 2,450,000 to MJD
const BJD_TO_MJD = 49999.5;
const LUMINOSITY = 0.000553;

// Agol et al. 2021: the star's radius and Teff, the planets' periods, transit times, sizes and orbits. The
// eccentricities, under 0.01, are left out. Inclinations are theirs; which way the orbits lie on the sky is
// not known, so they share one made-up node.
const PLANETS: [string, number, number, number, number, number, string][] = [
  // name, period (d), transit time (BJD - 2,450,000), radius (Earths), a (AU), inclination, colour (made up)
  ['b', 1.510826, 7257.55044, 1.116, 0.01154, 89.728, '#b98f74'],
  ['c', 2.421937, 7258.58728, 1.097, 0.0158, 89.778, '#c2a184'],
  ['d', 4.049219, 7257.06768, 0.788, 0.02227, 89.896, '#a9b4b8'],
  ['e', 6.101013, 7257.82771, 0.92, 0.02925, 89.793, '#8fa9c4'],
  ['f', 9.20754, 7257.07426, 1.045, 0.03849, 89.74, '#a7bfd6'],
  ['g', 12.352446, 7257.71462, 1.129, 0.04683, 89.742, '#c6d3df'],
  ['h', 18.772866, 7249.60676, 0.755, 0.06189, 89.805, '#d9dde3'],
];

/**
 * TRAPPIST-1: an ultracool red dwarf, hardly bigger than Jupiter, with seven Earth-sized planets all closer to
 * it than Mercury is to the Sun. They go round on the clock, timed so that each crosses the star, seen from
 * Earth, when it was seen to.
 */
export const TRAPPIST_1: SystemSpec = {
  id: 'trappist-1',
  starRadius: 0.1192 * R_SUN_AU,
  // a 2,570 K star
  starCentre: [1.0, 0.36, 0.1],
  starEdge: [0.35, 0.04, 0.01],
  light: [1.0, 0.72, 0.55],
  // absolute visual magnitude, from V = 18.8 at Gaia's distance: a red dwarf this cool gives out little visible
  // light. It is too faint for the star catalogue, so it is drawn here.
  mv: 18.3,
  pointColor: '#ffad78',
  planets: PLANETS.map(([letter, period, t0, radius, a, i, color]) => ({
    letter,
    orbit: {
      name: `TRAPPIST-1${letter}`,
      en: `TRAPPIST-1${letter}`,
      period,
      a,
      e: 0,
      // orbitAt puts the companion at 270 degrees past the node, in front of the star, at t0: a transit
      omega: 90,
      t0: t0 + BJD_TO_MJD,
      i,
      node: 0,
      share: 0,
      radiusKm: radius * R_EARTH_KM,
      color,
    },
  })),
  // the conservative habitable zone, Kopparapu et al. 2013's runaway and maximum greenhouse limits for a star
  // this cool: 0.91 and 0.22 times the light Earth gets
  zone: [Math.sqrt(LUMINOSITY / 0.91), Math.sqrt(LUMINOSITY / 0.22)],
  clockSpeed: 1,
  clockReach: 20,
  lookAbove: 30,
};
