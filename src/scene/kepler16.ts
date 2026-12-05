import type { SystemSpec } from './planets';

const R_SUN_AU = 0.00465047;
const R_JUP_KM = 71492;
const BJD_TO_MJD = -2400000.5;
const DEG = 180 / Math.PI;
// Sebastian et al. 2025's dynamical masses, from both stars' radial velocities
const M_A = 0.704;
const M_B = 0.2054;

/**
 * Kepler-16: an orange and a red dwarf eclipsing each other every 41 days, and a planet the size of Saturn going
 * round both, seen to cross both stars. Its orbits all lie within half a degree of one plane, edge on to us.
 */
export const KEPLER_16: SystemSpec = {
  id: 'kepler-16',
  // Doyle et al. 2011, from the eclipses
  starRadius: 0.6489 * R_SUN_AU,
  // about 4,400 K
  starCentre: [1.0, 0.72, 0.42],
  starEdge: [0.5, 0.18, 0.05],
  light: [1.0, 0.84, 0.68],
  // both stars, from V = 12.14 at 75.56 pc (Gaia DR4)
  mv: 7.75,
  pointColor: '#ffd2a8',
  pair: {
    orbit: {
      name: 'Kepler-16 B',
      en: 'Kepler-16 B',
      // Sebastian et al. 2025: period, time of periastron, eccentricity, the primary's argument of periastron and
      // the separation; the tilt is Doyle et al. 2011's from the eclipses. Which way the orbits lie on the sky
      // is not known
      period: 41.077777,
      a: 0.2257,
      e: 0.15962,
      omega: 4.60184 * DEG,
      t0: 2457573.0995 + BJD_TO_MJD,
      i: 90.304,
      node: 0,
      share: M_B / (M_A + M_B),
      radiusKm: 0,
      color: '#ffb38a',
    },
    // about 0.23 suns, from the eclipses
    radius: 0.2262 * R_SUN_AU,
    // about 3,300 K
    centre: [1.0, 0.5, 0.2],
    edge: [0.4, 0.08, 0.02],
  },
  planets: [
    {
      letter: 'b',
      orbit: {
        name: 'Kepler-16 b',
        en: 'Kepler-16 b',
        // Doyle et al. 2011, round the pair's centre of mass; its eccentricity, 0.007, left out, so it is in front
        // of the pair at the time it crossed star A
        period: 228.776,
        a: 0.7048,
        e: 0,
        omega: 90,
        t0: 2455212.12316 + BJD_TO_MJD,
        i: 90.0322,
        node: 0,
        share: 0,
        // measured from its transits, 0.7538 Jupiters
        radiusKm: 0.7538 * R_JUP_KM,
        // made up: a cold gas giant, maybe much like Saturn
        color: '#c9b48e',
      },
    },
  ],
  clockSpeed: 2,
  clockReach: 5,
  lookAbove: 25,
};
