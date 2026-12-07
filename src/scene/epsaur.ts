import { type DustDisk, dustHides } from './dustdisk';
import { LIGHT_CURVES } from './lightcurves';
import type { SystemSpec } from './planets';
import { type Companion, orbitAt } from './pulsar';

const R_SUN_AU = 0.00465047;
const DEG = Math.PI / 180;
// van Leeuwen 2007's Hipparcos distance, 653 pc, near what most of the work on it takes; Gaia DR3's parallax,
// 0.99 ± 0.18 mas, would put it at about 1 kpc, but the star is far brighter than Gaia measures well
const PC = 653;
const AU_PER_MAS = PC / 1000;
// V out of eclipse, about 3.0 (Stefanik et al. 2010), all of it the F star's, with no dimming by dust on the way
const V_OUT = 3.0;
const MV = V_OUT - (5 * Math.log10(PC) - 5);
// Kloppenborg et al. 2015's limb-darkened diameter from CHARA, 2.22 mas
const R_F = 1.11 * AU_PER_MAS;
// the B5 V star in the disk, as Hoard et al. 2010 fit its ultraviolet light: about 3.9 suns across, 15,000 K
const R_B = 3.9 * R_SUN_AU;
// its absolute V from that size and heat, with a bolometric correction of -1.3 for a star so hot
const MV_B = 4.74 - 2.5 * Math.log10(3.9 ** 2 * (15000 / 5772) ** 4) + 1.3;

// The dust round it, in the plane of the orbit (Kloppenborg et al. 2015 find it tilted out of it by under 4
// degrees). How far out and how thick it is are fitted to the eclipse of 2009 to 2011 as Karlsson 2012 measured
// it, 674 days from first contact to last and 0.69 mag deep in V: 6.4 mas, between the 6 their models share and
// the 7.2 of their ringed one, and 0.35 mas either side of the plane, thinning out past each. How much light gets
// straight through it face on is not known: here about 30 per cent, so the star inside shows from above.
const DISK: DustDisk = {
  radius: 6.4 * AU_PER_MAS,
  halfHeight: 0.35 * AU_PER_MAS,
  tauUp: 1.2,
  color: '#8a6a50',
};

// The F star's orbit from Stefanik et al. 2010, fitted to its radial velocities and the times of the eclipses;
// its tilt and node, and how far apart the two are (31.2 mas), from Kloppenborg et al. 2015. With the node at
// 297.6 rather than 117.6 the disk crosses toward the west-northwest and south of the star's centre, as they saw.
// Stefanik's a sin i for the F star, 12.27 AU, is its share of that.
const A = 31.2 * AU_PER_MAS;
const ORBIT: Companion = {
  name: 'Epsilon Aurigae B',
  en: 'Epsilon Aurigae B',
  period: 9896.0,
  a: A,
  e: 0.227,
  omega: 39.2,
  t0: 2434723 - 2400000.5,
  i: 88.89,
  node: 297.6,
  share: 12.27 / A,
  radiusKm: 0,
  color: '#ffb080',
};

/**
 * Epsilon Aurigae: a bright, cool supergiant-like F star and, going round it every 27.1 years, a hot B star hidden
 * in a thick disk of dust that we see nearly edge on, so once each orbit it passes in front of the F star and
 * hides about half of it for almost two years.
 */
export const EPS_AUR: SystemSpec = {
  id: 'epsilon-aurigae',
  starRadius: R_F,
  // about 7,750 K
  starCentre: [1.0, 0.95, 0.86],
  starEdge: [0.62, 0.5, 0.36],
  light: [1.0, 0.94, 0.84],
  mv: MV,
  pointColor: '#fff3e2',
  pair: {
    orbit: ORBIT,
    radius: R_B,
    centre: [0.72, 0.8, 1.0],
    edge: [0.45, 0.55, 0.9],
    paths: true,
    mv: MV_B,
    pointColor: '#cfdcff',
    disk: DISK,
  },
  planets: [],
  plane: { i: ORBIT.i, node: ORBIT.node, omega: ORBIT.omega },
  clockKind: 'giant',
  clockSpeed: 1,
  clockReach: 600,
  // a little above the orbit, which from Earth is seen edge on; close by, from Earth
  lookAbove: 12,
  earthWithin: 50,
};

// the disk's axis on the sky, from two points round the orbit
const P0 = orbitAt(ORBIT, 0, 0);
const P1 = orbitAt(ORBIT, 0, 90 * DEG);
const AXIS = (() => {
  const n = [P0[1] * P1[2] - P0[2] * P1[1], P0[2] * P1[0] - P0[0] * P1[2], P0[0] * P1[1] - P0[1] * P1[0]];
  const l = Math.hypot(...n);
  return n.map((v) => v / l) as [number, number, number];
})();

/** V on `day` since J2000: the share of the F star's light, darker to its edge, the disk is in front of. */
function shadowed(day: number) {
  const [n, e, z] = orbitAt(ORBIT, day);
  if (z > 0 || Math.hypot(n, e) > 1.1 * DISK.radius + R_F) {
    return V_OUT;
  }
  const lost = dustHides(DISK, [0, 0, -1e6], [0, 0, 0], R_F, 0.5, [n, e, z], AXIS, 40);
  return V_OUT - 2.5 * Math.log10(1 - lost);
}

// worked out every two days through each eclipse, once, and looked up after
const STEP = 2;
const TABLE = new Map<number, number>();
function epsAurMag(day: number) {
  const k = Math.floor(day / STEP);
  const at = (j: number) => {
    let v = TABLE.get(j);
    if (v === undefined) {
      v = shadowed(j * STEP);
      TABLE.set(j, v);
    }
    return v;
  };
  const f = day / STEP - k;
  return at(k) * (1 - f) + at(k + 1) * f;
}

// a span of about three eclipse lengths, so the whole of one shows when it is on
LIGHT_CURVES['epsilon-aurigae'] = { mag: epsAurMag, period: 900, range: [2.9, 3.85] };
