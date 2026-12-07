import { hidden, LIGHT_CURVES } from './lightcurves';
import type { SystemSpec } from './planets';
import { type Companion, orbitAt } from './pulsar';

const R_SUN_AU = 0.00465047;
const jdToMjd = (jd: number) => jd - 2400000.5;
// the orbital parallax, 34.7 mas (Zavala et al. 2010, Peterson et al. 2011)
const PLX = 0.0347;
const DM = 5 * Math.log10(1 / PLX) - 5;
// V at maximum light, 2.12 (GCVS), shared out as Kolbas et al. 2015 find from spectra: 0.915, 0.018, 0.067
const V_MAX = 2.12;
const SHARE = [0.915, 0.018, 0.067];
const absMag = (share: number) => V_MAX - 2.5 * Math.log10(share) - DM;
// Kolbas et al. 2015's radii
const R_A = 2.87 * R_SUN_AU;
const R_B = 3.43 * R_SUN_AU;

// Algol B round A: Baron et al. 2012's tilt and node from CHARA, the node where B goes away from us, as the radial
// velocities Zavala et al. 2010 used to place it have it; circular (Kolbas et al. 2015), as big as Kolbas's
// velocities make it, 13.66 suns. Period and a time of primary minimum fitted to TESS's eclipses of 2019 to 2024.
// With no periastron, B is set to pass in front of A at that time: as A's argument of periastron, 90
const INNER: Companion = {
  name: 'Algol B',
  en: 'Algol B',
  period: 2.8673511,
  a: 13.66 * R_SUN_AU,
  e: 0,
  omega: 90,
  t0: jdToMjd(2459820.49154),
  i: 98.7,
  node: 43.43,
  share: 0.77 / (3.39 + 0.77),
  radiusKm: 0,
  color: '#ffb47a',
};

// Algol C round A and B: Baron et al. 2012's orbit; their 310.02 is C's argument, so A and B's is opposite.
// Its share of the mass from Kolbas et al. 2015's three masses
const OUTER: Companion = {
  name: 'Algol C',
  en: 'Algol C',
  period: 680.168,
  a: 0.09343 / PLX,
  e: 0.227,
  omega: 310.02 - 180,
  t0: jdToMjd(2446927.22),
  i: 83.66,
  node: 132.66,
  share: 1.58 / (3.39 + 0.77 + 1.58),
  radiusKm: 0,
  color: '#fff4e0',
};

/**
 * Algol A, a hot blue-white star, and B, a cool orange subgiant bigger than it but far dimmer, going round each
 * other every 2.87 days on an orbit we see nearly edge on, so each passes in front of the other; C, a white star,
 * goes round the two every 680 days on an orbit nearly square to theirs.
 */
export const ALGOL: SystemSpec = {
  id: 'algol',
  starRadius: R_A,
  // about 12,550 K
  starCentre: [0.74, 0.82, 1.0],
  starEdge: [0.5, 0.58, 0.9],
  light: [0.85, 0.9, 1.0],
  mv: absMag(SHARE[0]),
  pointColor: '#dfe8ff',
  pair: {
    orbit: INNER,
    radius: R_B,
    // about 4,900 K
    centre: [1.0, 0.66, 0.4],
    edge: [0.5, 0.2, 0.06],
    paths: true,
    mv: absMag(SHARE[1]),
    pointColor: '#ffc896',
  },
  third: {
    orbit: OUTER,
    radius: 1.7 * R_SUN_AU,
    // about 7,550 K
    centre: [1.0, 0.96, 0.92],
    edge: [0.6, 0.5, 0.4],
    mv: absMag(SHARE[2]),
    pointColor: '#fff6ea',
  },
  planets: [],
  plane: { i: 83.66, node: 132.66, omega: 310.02 },
  clockKind: 'eclipse',
  clockSpeed: 1,
  clockReach: 400,
  // nearly from Earth, so B is seen to cross A as it does for us
  lookAbove: 6,
};

// typical linear limb darkening in V for stars this hot and this cool; nobody has fitted Algol's
const U_A = 0.4;
const U_B = 0.7;

/**
 * Algol's V magnitude on `day`, from the model: each star's share of the light hidden where the nearer covers
 * the further, the pair's clock running late by the light time across C's orbit. The K star's side lit by A, and
 * both stars drawn out by each other's pull, which brighten and dim it by a few hundredths more, are left out.
 */
function algolMag(day: number) {
  const rel = orbitAt(OUTER, day);
  const late = (-OUTER.share * rel[2] * 499.005) / 86400;
  const [n, e, z] = orbitAt(INNER, day - late);
  const d = Math.hypot(n, e);
  // z is B's distance beyond A: below zero B is in front
  const lost = z < 0 ? SHARE[0] * hidden(d, R_A, R_B, U_A) : SHARE[1] * hidden(d, R_B, R_A, U_B);
  return V_MAX - 2.5 * Math.log10(1 - lost);
}

LIGHT_CURVES.algol = { mag: algolMag, period: INNER.period };
