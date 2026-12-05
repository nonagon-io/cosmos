import type { SystemSpec } from './planets';

const R_SUN_AU = 0.00465047;
const R_EARTH_KM = 6371;
// BJD - 2,450,000 to MJD
const BJD_TO_MJD = 49999.5;
// Ribas et al. 2017
const LUMINOSITY = 0.00151;

// Suárez Mascareño et al. 2025: periods, distances and times of inferior conjunction from radial velocities, on
// circular orbits. Nothing transits, so the tilt is taken from the star's spin axis, 47 degrees to our line of sight
// (Klein et al. 2021), and which way the orbits lie on the sky is made up.
const INCLINATION = 47;
const NODE = 0;
const PLANETS: [string, number, number, number, number, string][] = [
  // name, period (d), conjunction (BJD - 2,450,000), a (AU), radius (Earths: not measured, from the mass at 47
  // degrees and a rocky make-up), colour (made up)
  ['d', 5.12338, 10557.55, 0.02881, 0.75, '#b39a86'],
  ['b', 11.18465, 10548.59, 0.04848, 1.1, '#9fb1c2'],
];

/**
 * Proxima Centauri: the nearest star to the Sun, a red dwarf going round Alpha Centauri A and B, with an Earth-mass
 * planet in its habitable zone and a smaller one closer in, found by the wobble they give it.
 */
export const PROXIMA: SystemSpec = {
  id: 'proxima-centauri',
  // Boyajian et al. 2012, by interferometry
  starRadius: 0.141 * R_SUN_AU,
  // about 2,900 K
  starCentre: [1.0, 0.45, 0.16],
  starEdge: [0.38, 0.06, 0.015],
  light: [1.0, 0.76, 0.58],
  // from V = 11.13 at Gaia DR4's 768.085 mas
  mv: 15.56,
  pointColor: '#ffb084',
  planets: PLANETS.map(([letter, period, tc, a, radius, color]) => ({
    letter,
    orbit: {
      name: `Proxima ${letter}`,
      en: `Proxima ${letter}`,
      period,
      a,
      e: 0,
      // orbitAt puts the companion at 270 degrees past the node, in front of the star, at t0: inferior conjunction
      omega: 90,
      t0: tc + BJD_TO_MJD,
      i: INCLINATION,
      node: NODE,
      share: 0,
      radiusKm: radius * R_EARTH_KM,
      color,
    },
  })),
  // Kopparapu et al. 2013's runaway and maximum greenhouse limits for a star of 2,900 K: 0.92 and 0.23 times the
  // light Earth gets
  zone: [Math.sqrt(LUMINOSITY / 0.92), Math.sqrt(LUMINOSITY / 0.23)],
  clockSpeed: 1,
  clockReach: 20,
  lookAbove: 30,
};
