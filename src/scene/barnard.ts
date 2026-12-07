import type { SystemSpec } from './planets';

const R_SUN_AU = 0.00465047;
const R_EARTH_KM = 6371;
// BJD - 2,450,000 to MJD
const BJD_TO_MJD = 49999.5;
// González Hernández et al. 2024
const LUMINOSITY = 0.003558;

// Basant et al. 2025's joint fit to MAROON-X and ESPRESSO: periods, distances and times of conjunction. Their
// eccentricities are all consistent with none, so the orbits are taken as circular. Nothing transits and the tilt
// is not known: 60 degrees, the middle of what a random tilt gives, is taken, which puts the true masses at
// 1.15 times the minimum ones. Which way the orbits lie on the sky is made up.
const INCLINATION = 60;
const NODE = 0;
const PLANETS: [string, number, number, number, number, string][] = [
  // name, period (d), conjunction (BJD - 2,450,000), a (AU), radius (Earths: not measured, from the mass at 60
  // degrees and a rocky make-up), colour (made up)
  ['d', 2.3402, 10243.7, 0.0188, 0.72, '#a88b78'],
  ['b', 3.1542, 10243.38, 0.0229, 0.75, '#9c8f84'],
  ['c', 4.1244, 10242.92, 0.0274, 0.77, '#8f969c'],
  ['e', 6.7392, 10245.3, 0.0381, 0.67, '#a3a9b0'],
];

/**
 * Barnard's Star: the nearest star on its own, a dim old red dwarf crossing our sky faster than any other, with
 * four small planets found by the wobble they give it, all well inside where water could be liquid.
 */
export const BARNARD: SystemSpec = {
  id: 'barnards-star',
  // Schweitzer et al. 2019
  starRadius: 0.185 * R_SUN_AU,
  // about 3,200 K
  starCentre: [1.0, 0.52, 0.22],
  starEdge: [0.42, 0.08, 0.02],
  light: [1.0, 0.79, 0.62],
  // V 9.511 (Koen et al. 2010) at Gaia DR4's 1.8282 pc
  mv: 13.2,
  pointColor: '#ffb98c',
  planets: PLANETS.map(([letter, period, tc, a, radius, color]) => ({
    letter,
    orbit: {
      name: `Barnard ${letter}`,
      en: `Barnard ${letter}`,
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
  // Kopparapu et al. 2013's runaway and maximum greenhouse limits for a star of about 3,200 K
  zone: [Math.sqrt(LUMINOSITY / 0.92), Math.sqrt(LUMINOSITY / 0.23)],
  // Gaia DR4's nearest-star solution: proper motion, with the radial velocity from 1,118 spectra, at J2017.5
  motion: { pmRa: -801.955, pmDec: 10368.156, rv: -111.142, epoch: 6391.875 },
  clockSpeed: 1,
  clockReach: 20,
  lookAbove: 30,
};
