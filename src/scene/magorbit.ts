import type { Vec } from '../astro/kepler';

// Where the Magellanic Clouds have been and are going, from where they are and how fast they move now: their
// proper motions, line-of-sight speeds and distances are measured; the paths are integrated through a model of
// the Milky Way's gravity and the Large Cloud's, so they are only as good as the masses taken for those.

const G = 4.30091e-6; // kpc (km/s)^2 / Msun
export const MYR = 1 / 977.79; // a million years in kpc / (km/s)
const DEG = Math.PI / 180;
const R0 = 8.178;
const Z_SUN = 0.0208;
// the Sun's motion: going round at 233 km/s (Eilers 2019) and its own on top (Schönrich 2010)
const V_SUN: Vec = [11.1, 233 + 12.24, 7.25];

// equatorial J2000 to galactic (the IAU matrix)
const E2G = [
  [-0.0548755604, -0.8734370902, -0.4838350155],
  [0.4941094279, -0.44482963, 0.7469822445],
  [-0.867666149, -0.1980763734, 0.4559837762],
];
const toGal = (v: Vec): Vec =>
  [0, 1, 2].map((i) => E2G[i][0] * v[0] + E2G[i][1] * v[1] + E2G[i][2] * v[2]) as Vec;

interface Now {
  ra: number;
  dec: number;
  kpc: number;
  /** proper motion, mas/yr, μα cos δ and μδ */
  pm: [number, number];
  /** heliocentric line-of-sight speed, km/s */
  rv: number;
}

/** Galactocentric position (kpc) and velocity (km/s), axes as heliocentric galactic: x to the centre, z north. */
function start(o: Now): [Vec, Vec] {
  const a = o.ra * DEG;
  const d = o.dec * DEG;
  const r: Vec = [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
  const east: Vec = [-Math.sin(a), Math.cos(a), 0];
  const north: Vec = [-Math.sin(d) * Math.cos(a), -Math.sin(d) * Math.sin(a), Math.cos(d)];
  const k = 4.74047 * o.kpc;
  const v = [0, 1, 2].map((i) => o.rv * r[i] + k * o.pm[0] * east[i] + k * o.pm[1] * north[i]) as Vec;
  const p = toGal(r).map((x) => x * o.kpc) as Vec;
  const w = toGal(v);
  return [
    [p[0] - R0, p[1], p[2] + Z_SUN],
    [w[0] + V_SUN[0], w[1] + V_SUN[1], w[2] + V_SUN[2]],
  ];
}

// The Milky Way as Patel et al. 2017's model (a): a Hernquist bulge, a Miyamoto-Nagai disk and an NFW halo of 1e12 Msun
const BULGE = { m: 1e10, a: 0.7 };
const DISK = { m: 6.5e10, a: 3.5, b: 0.53 };
const HALO = { m: 1e12, c: 9.86, rvir: 261 };
const HALO_RS = HALO.rvir / HALO.c;
const HALO_NORM = HALO.m / (Math.log(1 + HALO.c) - HALO.c / (1 + HALO.c));
// the Large Cloud, a Hernquist sphere of 1.38e11 Msun with 1.7e10 inside 8.7 kpc (Erkal et al. 2019), so 16.1 kpc across
export const LMC = { m: 1.38e11, a: 16.1 };

export function milkyWay(p: Vec): Vec {
  const [x, y, z] = p;
  const r = Math.max(Math.hypot(x, y, z), 0.01);
  // bulge
  let g = (-G * BULGE.m) / (r * (r + BULGE.a) ** 2);
  // halo
  const s = r / HALO_RS;
  g += (-G * HALO_NORM * (Math.log(1 + s) - s / (1 + s))) / (r * r * r);
  const out: Vec = [g * x, g * y, g * z];
  // disk
  const zb = Math.hypot(z, DISK.b);
  const den = (x * x + y * y + (DISK.a + zb) ** 2) ** 1.5;
  const k = (-G * DISK.m) / den;
  out[0] += k * x;
  out[1] += k * y;
  out[2] += (k * z * (DISK.a + zb)) / zb;
  return out;
}

export function hernquist(p: Vec, c: Vec, m: number, a: number): Vec {
  const v: Vec = [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
  const r = Math.max(Math.hypot(...v), 0.01);
  const g = (-G * m) / (r * (r + a) ** 2);
  return [g * v[0], g * v[1], g * v[2]];
}

// Chandrasekhar's dynamical friction on the Large Cloud from the halo's dark matter, with ln Λ = 3 (Besla et al. 2007)
function friction(p: Vec, v: Vec): Vec {
  const r = Math.hypot(...p);
  const speed = Math.max(Math.hypot(...v), 1);
  const s = r / HALO_RS;
  const rho = HALO_NORM / (4 * Math.PI * HALO_RS ** 3 * s * (1 + s) ** 2);
  const vc = Math.sqrt((G * HALO_NORM * (Math.log(1 + s) - s / (1 + s))) / r);
  const X = speed / vc;
  const f = erf(X) - ((2 * X) / Math.sqrt(Math.PI)) * Math.exp(-X * X);
  const k = (-4 * Math.PI * G * G * LMC.m * 3 * rho * f) / speed ** 3;
  return [k * v[0], k * v[1], k * v[2]];
}

function erf(x: number) {
  const t = 1 / (1 + 0.3275911 * x);
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-x * x);
  return x < 0 ? -y : y;
}

// proper motions from Hubble (Kallivayalil et al. 2013), speeds along the line of sight from van der Marel et al.
// 2002 and Harris & Zaritsky 2006, distances from Pietrzyński et al. 2019 and Graczyk et al. 2020
export const LMC_NOW: Now = { ra: 80.894, dec: -69.756, kpc: 49.59, pm: [1.91, 0.229], rv: 262.2 };
export const SMC_NOW: Now = { ra: 13.187, dec: -72.829, kpc: 62.44, pm: [0.772, -1.117], rv: 145.6 };

/** Positions (galactocentric kpc) of both Clouds every million years from -range to +range. */
export function integrate(range: number) {
  const step = 0.25;
  const run = (dir: number) => {
    let [lp, lv] = start(LMC_NOW);
    let [sp, sv] = start(SMC_NOW);
    const lmc: Vec[] = [[...lp]];
    const smc: Vec[] = [[...sp]];
    const acc = (a: Vec, b: Vec, v: Vec): [Vec, Vec] => {
      const gl = milkyWay(a);
      const df = friction(a, v);
      const gs = milkyWay(b);
      const pull = hernquist(b, a, LMC.m, LMC.a);
      return [
        [gl[0] + df[0], gl[1] + df[1], gl[2] + df[2]],
        [gs[0] + pull[0], gs[1] + pull[1], gs[2] + pull[2]],
      ];
    };
    const n = Math.round(range / step);
    const h = dir * step * MYR;
    for (let i = 1; i <= n; i++) {
      // leapfrog, kick-drift-kick
      let [al, as] = acc(lp, sp, lv);
      lv = lv.map((x, j) => x + (al[j] * h) / 2) as Vec;
      sv = sv.map((x, j) => x + (as[j] * h) / 2) as Vec;
      lp = lp.map((x, j) => x + lv[j] * h) as Vec;
      sp = sp.map((x, j) => x + sv[j] * h) as Vec;
      [al, as] = acc(lp, sp, lv);
      lv = lv.map((x, j) => x + (al[j] * h) / 2) as Vec;
      sv = sv.map((x, j) => x + (as[j] * h) / 2) as Vec;
      if (i % Math.round(1 / step) === 0) {
        lmc.push([...lp]);
        smc.push([...sp]);
      }
    }
    return { lmc, smc };
  };
  const back = run(-1);
  const ahead = run(1);
  const join = (b: Vec[], a: Vec[]) => [...b.slice(1).reverse(), ...a];
  return { range, lmc: join(back.lmc, ahead.lmc), smc: join(back.smc, ahead.smc) };
}

export type Paths = ReturnType<typeof integrate>;

/** How far a Cloud has moved from where it is now, in kpc along the heliocentric galactic axes, at `myr`. */
export function moved(paths: Paths, which: 'lmc' | 'smc', myr: number): Vec {
  const list = paths[which];
  const u = Math.min(Math.max(myr + paths.range, 0), list.length - 1);
  const i = Math.min(Math.floor(u), list.length - 2);
  const f = u - i;
  const now = list[paths.range];
  return [0, 1, 2].map((j) => list[i][j] + (list[i + 1][j] - list[i][j]) * f - now[j]) as Vec;
}
