import type { SystemSpec } from './planets';

const R_SUN_AU = 0.00465047;
// Julian years to MJD
const yearToMjd = (y: number) => 51544.5 + (y - 2000) * 365.25;
// Akeson et al. 2021's masses, from the orbit, the stars' radial velocities and the parallax
const M_A = 1.0788;
const M_B = 0.9092;

/**
 * Alpha Centauri A and B: a yellow star a little bigger than the Sun and an orange one a little smaller, going round
 * each other every 80 years on an orbit tipped nearly edge on to us. Proxima, far out round both, has its own.
 */
export const ALPHA_CEN: SystemSpec = {
  id: 'alpha-centauri',
  // Kervella et al. 2017's interferometric diameters at Akeson et al. 2021's parallax
  starRadius: 1.2175 * R_SUN_AU,
  // about 5,800 K
  starCentre: [1.0, 0.86, 0.74],
  starEdge: [0.55, 0.34, 0.18],
  light: [1.0, 0.93, 0.85],
  // V = 0.01 and 1.33 (Kervella et al. 2016) at 750.81 mas
  mv: 4.39,
  pointColor: '#fff1d6',
  pair: {
    orbit: {
      name: 'Alpha Centauri B',
      en: 'Alpha Centauri B',
      // Akeson et al. 2021's orbit of B round A, its node and periastron set by the radial velocities; here as
      // A's argument of periastron, opposite B's 231.519
      period: 79.762 * 365.25,
      a: 17.493 / 0.75081,
      e: 0.51947,
      omega: 231.519 - 180,
      t0: yearToMjd(1955.564),
      i: 79.243,
      node: 205.073,
      share: M_B / (M_A + M_B),
      radiusKm: 0,
      color: '#ffcf9e',
    },
    radius: 0.8591 * R_SUN_AU,
    // about 5,200 K
    centre: [1.0, 0.72, 0.5],
    edge: [0.5, 0.24, 0.1],
    paths: true,
    mv: 5.71,
    pointColor: '#ffd9b0',
  },
  planets: [],
  // Proxima's orbit round the pair: Akeson et al. 2021's size, shape, period, tilt and argument of periastron, but
  // with their node of 165 degrees the orbit misses where Proxima is by some 4,500 AU, and the paper does not say
  // how its angles are measured. Turned to 185.6, the node that takes it through Proxima's place, within 5 AU;
  // Proxima is then 168.9 degrees past periastron at J2000, next there in some 296,000 years (they give 278,000)
  wide: {
    name: 'Proxima Centauri',
    en: 'Proxima Centauri',
    period: 511000 * 365.25,
    a: 8200,
    e: 0.497,
    omega: 151 - 180,
    t0: yearToMjd(2000 - 215127),
    i: 124.9,
    node: 185.55,
    share: 0,
    radiusKm: 0,
    color: '#ffb084',
  },
  wideId: 'proxima-centauri',
  plane: { i: 79.243, node: 205.073, omega: 231.519 },
  clockSpeed: 4,
  clockReach: 400,
  lookAbove: 30,
};
