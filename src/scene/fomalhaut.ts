import type { SystemSpec } from './planets';

const R_SUN_AU = 0.00465047;

/**
 * Fomalhaut: a young A star ringed by belts of icy debris, like a wider, younger Kuiper belt. No planet round it
 * is confirmed: "Fomalhaut b" turned out to be a spreading cloud of dust.
 */
export const FOMALHAUT: SystemSpec = {
  id: 'fomalhaut',
  // Mamajek 2012
  starRadius: 1.842 * R_SUN_AU,
  // about 8,600 K
  starCentre: [0.86, 0.91, 1.0],
  starEdge: [0.42, 0.48, 0.7],
  light: [0.9, 0.94, 1.0],
  // from V = 1.16 at Hipparcos's 129.81 mas
  mv: 1.73,
  pointColor: '#e4ecff',
  planets: [],
  // the outer ring's, MacGregor et al. 2017 from ALMA; which side of it is nearer us is not known
  plane: { i: 65.6, node: 337.9, omega: 22.5 },
  debris: {
    mass: 1.92,
    belts: [
      // the inner disk, from about 10 AU, where JWST's picture saturates, out to a gap at about 78 AU, and the
      // belt beyond the gap (Gáspár et al. 2023). That belt is tilted some 7 degrees from the outer ring and its
      // shape only roughly known; here it lies in the ring's plane with the ring's eccentricity
      { peak: [10, 65], soft: [3, 6], slope: -0.6, bright: 0.2, color: [1, 0.86, 0.7] },
      { peak: [83, 90], soft: [3, 5], slope: 0, e: 0.12, bright: 0.35, color: [0.95, 0.85, 0.72] },
      // the outer ring: inner edge 136.3 AU, 13.5 AU wide, eccentricity 0.12 (MacGregor et al. 2017); how soft
      // its edges are is a guess
      { peak: [136.3, 149.8], soft: [2, 2.5], slope: 0, e: 0.12, bright: 1, color: [0.9, 0.84, 0.76] },
    ],
  },
  clockSpeed: 5,
  clockReach: 3000,
  lookAbove: 0,
};
