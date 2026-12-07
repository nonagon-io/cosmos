import type { SystemSpec } from './planets';

const R_SUN_AU = 0.00465047;
const yearToMjd = (y: number) => 51544.5 + (y - 2000) * 365.25;
// Bond et al. 2017's adopted parallax, 0.3789 arcseconds
const PLX = 0.3789;

/**
 * Sirius A and B: the brightest star in the night sky, white and twice the Sun's mass, and a white dwarf of about
 * the Sun's mass in a ball the size of the Earth, going round each other every 50 years.
 */
export const SIRIUS: SystemSpec = {
  id: 'sirius',
  // Davis et al. 2011's interferometric diameter at Bond et al. 2017's parallax
  starRadius: 1.7144 * R_SUN_AU,
  // about 9,850 K
  starCentre: [0.82, 0.88, 1.0],
  starEdge: [0.5, 0.58, 0.85],
  light: [0.88, 0.92, 1.0],
  // V = -1.47
  mv: -1.47 + 5 + 5 * Math.log10(PLX),
  pointColor: '#e4ecff',
  pair: {
    orbit: {
      name: 'ซิริอุส B',
      en: 'Sirius B',
      // Bond et al. 2017's orbit of B round A, fitted to 2,354 measures from 1862 to 2016; its node is where B
      // goes away from us, as the radial velocities Joyce et al. 2018 predict from it have it. Here as A's argument
      // of periastron, opposite B's 149.161
      period: 50.1284 * 365.25,
      a: 7.4957 / PLX,
      e: 0.59142,
      omega: 149.161 - 180,
      t0: yearToMjd(1994.5715),
      i: 136.336,
      node: 45.4,
      // A's orbit round the centre of mass is 0.3303 of the whole (Bond et al. 2017)
      share: 0.3303,
      radiusKm: 0,
      color: '#cfdcff',
    },
    // Bond et al. 2017's 0.008098 suns from Barstow's fits, about the size of the Earth
    radius: 0.008098 * R_SUN_AU,
    // about 25,400 K
    centre: [0.74, 0.82, 1.0],
    edge: [0.55, 0.64, 1.0],
    paths: true,
    // V = 8.44
    mv: 8.44 + 5 + 5 * Math.log10(PLX),
    pointColor: '#d4e0ff',
  },
  planets: [],
  plane: { i: 136.336, node: 45.4, omega: 149.161 },
  clockSpeed: 4,
  clockReach: 400,
  lookAbove: 30,
};
