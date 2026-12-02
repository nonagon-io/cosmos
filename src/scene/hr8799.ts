import type { SystemSpec } from './planets';

const R_SUN_AU = 0.00465047;
const R_JUP_KM = 71492;
const M_STAR = 1.47;

// Wang et al. 2018's stable coplanar orbits from GPI: a (AU), e, the planet's argument of periastron and the
// shared node and tilt. Their epoch of periastron (tau, a fraction of the period after MJD 50,000) is so loose for
// the near-circular b and c that the table's medians miss the planets; tau is fitted to their GPI positions here,
// within the table's errors, which puts all four within about 10 mas of where they were seen.
const NODE = 67.9;
const INCLINATION = 26.8;
const PLANETS: [string, number, number, number, number, string][] = [
  // name, a, e, omega, tau, colour (made up: young planets near 1,000 K, glowing a dull red of their own)
  ['b', 70.8, 0.018, 87, 0.282, '#b8775a'],
  ['c', 43.1, 0.022, 67, 0.5437, '#c47f5c'],
  ['d', 26.2, 0.129, 17, 0.8477, '#c98a66'],
  ['e', 16.2, 0.118, 110, 0.1279, '#d0946e'],
];

/**
 * HR 8799: a young A star in Pegasus with four giant planets, each several times Jupiter's mass, the first planets
 * whose pictures were taken going round. They go round on the clock where the orbits fitted to those pictures put
 * them.
 */
export const HR_8799: SystemSpec = {
  id: 'hr-8799',
  // Baines et al. 2012, by interferometry
  starRadius: 1.44 * R_SUN_AU,
  // about 7,400 K, white
  starCentre: [1.0, 0.97, 0.92],
  starEdge: [0.72, 0.55, 0.4],
  light: [1.0, 0.97, 0.93],
  // absolute visual magnitude from V = 5.96 at Gaia's distance; the catalogue has it 5 light years nearer, at
  // Hipparcos's, so that point is taken out and this one drawn instead
  mv: 2.9,
  pointColor: '#f4f1ff',
  planets: PLANETS.map(([letter, a, e, omega, tau, color]) => {
    const period = Math.sqrt(a ** 3 / M_STAR) * 365.25;
    return {
      letter,
      orbit: {
        name: `HR 8799 ${letter}`,
        en: `HR 8799 ${letter}`,
        period,
        a,
        e,
        // orbitAt takes the far body's periastron, as a pulsar's timing gives it
        omega: omega - 180,
        t0: 50000 + tau * period,
        i: INCLINATION,
        node: NODE,
        share: 0,
        // not measured; models of planets this young and massive give about 1.2 Jupiters
        radiusKm: 1.2 * R_JUP_KM,
        color,
      },
    };
  }),
  clockSpeed: 4,
  clockReach: 3000,
  lookAbove: 0,
  // its dust, in the planets' plane, as Faramaz et al. 2021 assumed in fitting it. The cold belt's profile is
  // their preferred fit to ALMA's picture; the warm belt and the halo of fine grains are from Su et al. 2009's
  // fit to the infrared spectrum, their edges and slopes inside a guess. How bright each looks is made up, so
  // the faint ones can be seen at all
  debris: {
    mass: M_STAR,
    belts: [
      { peak: [6, 15], soft: [1.5, 2], slope: -1, bright: 0.7, color: [1, 0.78, 0.55] },
      { peak: [172, 206], soft: [37, 118], slope: 1.2, bright: 1, color: [0.9, 0.8, 0.68] },
      { peak: [300, 1000], soft: [60, 150], slope: -1.5, bright: 0.07, color: [0.7, 0.72, 0.85] },
    ],
  },
};
