/**
 * The Local Group's big four by the method of Sawala et al. 2025 (Nature Astronomy, arXiv:2408.00064, Methods),
 * shared by scripts/local-group-future.ts, which runs it for thousands of futures, and the app, which runs it again
 * for the one shown so the stars of each galaxy can follow it (scene/mergerstars.worker.ts).
 */

export type V3 = [number, number, number];

// kpc, million years and suns
export const G = 4.4985e-12;
export const KMS = 1.0227122e-3;
export const END = 10000;
export const DT = 1;
export const STEP = 50;
const SOFTENING = 20;
export const MERGE_KPC = 20;
// Planck 2018's critical density today, suns per kpc³
const RHO_CRIT = 127.0;

// The frame the paper works in: the Galactic Centre at (266.4051, −28.936175) and 8.122 kpc (GRAVITY 2018), the
// Sun moving at (12.9, 245.6, 7.78) km/s, and, as is usual, 20.8 pc above the plane. Its axes: x from the Sun to
// the centre, z toward the north galactic pole, then tipped so the Sun sits at that height.
const DEG = Math.PI / 180;
export const unit = (ra: number, dec: number): V3 => [
  Math.cos(dec * DEG) * Math.cos(ra * DEG),
  Math.cos(dec * DEG) * Math.sin(ra * DEG),
  Math.sin(dec * DEG),
];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const norm = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const R_SUN = 8.122;
export const Z_SUN = 0.0208;
export const V_SUN: V3 = [12.9, 245.6, 7.78];
const toCentre = unit(266.4051, -28.936175);
const pole0 = unit(192.85948, 27.12825);
const zAxis = (() => {
  const p = sub(pole0, scale(toCentre, dot(pole0, toCentre)));
  return scale(p, 1 / norm(p));
})();
const yAxis = cross(zAxis, toCentre);
const tip = Math.asin(Z_SUN / R_SUN);
/** ICRS to heliocentric galactic axes, then those to the paper's frame, tipped about y */
export const onAxes = (v: V3): V3 => [dot(v, toCentre), dot(v, yAxis), dot(v, zAxis)];
export const tipUp = ([x, y, z]: V3): V3 => [
  x * Math.cos(tip) + z * Math.sin(tip),
  y,
  -x * Math.sin(tip) + z * Math.cos(tip),
];
export const tipBack = ([x, y, z]: V3): V3 => [
  x * Math.cos(tip) - z * Math.sin(tip),
  y,
  x * Math.sin(tip) + z * Math.cos(tip),
];

/** Position (kpc) and velocity (km/s) in the paper's frame, from the sky: µas/yr proper motions. */
export function fromSky(ra: number, dec: number, kpc: number, pmra: number, pmdec: number, vlos: number) {
  const r = unit(ra, dec);
  const east: V3 = [-Math.sin(ra * DEG), Math.cos(ra * DEG), 0];
  const north = cross(r, east);
  const k = 4.740470463e-3 * kpc;
  const v = add(add(scale(r, vlos), scale(east, k * pmra)), scale(north, k * pmdec));
  return {
    pos: tipUp(sub(onAxes(scale(r, kpc)), [R_SUN, 0, 0])),
    vel: add(tipUp(onAxes(v)), V_SUN),
  };
}

/** An NFW halo of `m` suns within r200 and concentration `c`. */
export class Halo {
  readonly r200: number;
  readonly rs: number;
  private readonly norm: number;
  private readonly vmax: number;

  constructor(
    public m: number,
    readonly c: number,
  ) {
    this.r200 = Math.cbrt((3 * m) / (800 * Math.PI * RHO_CRIT));
    this.rs = this.r200 / c;
    const mu = (x: number) => Math.log(1 + x) - x / (1 + x);
    this.norm = m / (4 * Math.PI * mu(c));
    // the circular speed peaks at 2.163 scale radii
    this.vmax = Math.sqrt((((G * m) / this.r200) * ((c / 2.163) * mu(2.163))) / mu(c));
  }

  density(r: number) {
    return this.norm / (r * (r + this.rs) ** 2);
  }

  /** The one-dimensional velocity dispersion, by Zentner & Bullock 2003's fit, kpc/Myr. */
  sigma(r: number) {
    const x = r / this.rs;
    return (this.vmax * 1.4393 * x ** 0.354) / (1 + 1.1756 * x ** 0.725);
  }

  /** The softening a satellite of this halo has in the Coulomb logarithm, by Newton et al.'s fit. */
  get epsilon() {
    return this.rs > 8 ? 2.2 * this.rs - 14 : 0.45 * this.rs;
  }
}

function erf(x: number) {
  // Abramowitz & Stegun 7.1.26
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const p = t * (0.254829592 + t * (-0.284496735 + t * (1.421413741 + t * (-1.453152073 + t * 1.061405429))));
  const y = 1 - p * Math.exp(-x * x);
  return x < 0 ? -y : y;
}

export interface Start {
  halos: Halo[];
  pos: V3[];
  /** kpc/Myr */
  vel: V3[];
}

/** Something too light to pull on the galaxies: a dwarf, where it is and how fast it goes in the paper's frame. */
export interface Tracer {
  pos: V3;
  vel: V3;
}

export interface Future {
  /** each galaxy's place every STEP, from the Milky Way's centre */
  rel: V3[][];
  /** the Milky Way's every STEP, in the centre-of-mass frame */
  mw: V3[];
  /** each tracer's every STEP, from the Milky Way's centre */
  tracers: V3[][];
  /** when each galaxy went into another, Myr, or Infinity */
  gone: number[];
  /** what it went into */
  host: number[];
}

/** The Plummer-softened pull at `p` of the galaxies still there. */
export function pullAt(p: V3, pos: V3[], halos: Halo[], skip = -1): V3 {
  const a: V3 = [0, 0, 0];
  for (let j = 0; j < pos.length; j++) {
    if (j === skip || halos[j].m === 0) {
      continue;
    }
    const d = sub(pos[j], p);
    const k = (G * halos[j].m) / (dot(d, d) + SOFTENING ** 2) ** 1.5;
    a[0] += d[0] * k;
    a[1] += d[1] * k;
    a[2] += d[2] * k;
  }
  return a;
}

/**
 * Each pair's dynamical friction, where the smaller is inside the bigger's r200: the drag on the smaller through
 * the bigger's halo, shared between the two by mass so that momentum is kept, the paper's "proportional" way.
 */
export function friction(pos: V3[], vel: V3[], halos: Halo[]): V3[] {
  const N = pos.length;
  const f: V3[] = pos.map(() => [0, 0, 0]);
  for (let s = 0; s < N; s++) {
    for (let h = 0; h < N; h++) {
      const sat = halos[s];
      const host = halos[h];
      if (s === h || sat.m === 0 || host.m <= sat.m) {
        continue;
      }
      const r = norm(sub(pos[s], pos[h]));
      if (r > host.r200) {
        continue;
      }
      const dv = sub(vel[s], vel[h]);
      const v = Math.max(norm(dv), 1e-4);
      const x = v / (Math.SQRT2 * host.sigma(r));
      const share = erf(x) - (2 * x * Math.exp(-x * x)) / Math.sqrt(Math.PI);
      const lnL = Math.max(0, Math.log(r / sat.epsilon));
      const drag = (4 * Math.PI * G * G * sat.m * host.density(r) * lnL * share) / v ** 3;
      const total = sat.m + host.m;
      for (let k = 0; k < 3; k++) {
        f[s][k] -= (dv[k] * drag * host.m) / total;
        f[h][k] += (dv[k] * drag * sat.m) / total;
      }
    }
  }
  return f;
}

/** Called after each step, and at the start, with the galaxies as they are, and where they were before any merged
 * on this step. */
export type Step = (t: number, pos: V3[], vel: V3[], halos: Halo[], before: V3[]) => void;

export function run(start: Start, tracers: Tracer[] = [], onStep?: Step): Future {
  const N = start.pos.length;
  const halos = start.halos.map((h) => new Halo(h.m, h.c));
  const pos = start.pos.map((p) => [...p] as V3);
  const vel = start.vel.map((v) => [...v] as V3);
  const mass = halos.reduce((s, h) => s + h.m, 0);
  const drift = halos.reduce<V3>((s, h, i) => add(s, scale(vel[i], h.m / mass)), [0, 0, 0]);
  for (let i = 0; i < N; i++) {
    vel[i] = sub(vel[i], drift);
  }
  const tp = tracers.map((t) => [...t.pos] as V3);
  const tv = tracers.map((t) => sub(t.vel, drift));

  const accel = () => {
    const f = friction(pos, vel, halos);
    return pos.map((p, i) => add(pullAt(p, pos, halos, i), f[i]));
  };
  const out: Future = {
    rel: [],
    mw: [],
    tracers: [],
    gone: Array(N).fill(Infinity),
    host: [...Array(N).keys()],
  };
  const record = () => {
    out.rel.push(pos.map((p) => sub(p, pos[0])));
    out.mw.push([...pos[0]]);
    out.tracers.push(tp.map((p) => sub(p, pos[0])));
  };
  record();
  onStep?.(0, pos, vel, halos, pos);
  let a = accel();
  let ta = tp.map((p) => pullAt(p, pos, halos));
  for (let t = DT; t <= END; t += DT) {
    for (let i = 0; i < N; i++) {
      vel[i] = add(vel[i], scale(a[i], DT / 2));
      pos[i] = add(pos[i], scale(vel[i], DT));
    }
    for (let i = 0; i < tp.length; i++) {
      tv[i] = add(tv[i], scale(ta[i], DT / 2));
      tp[i] = add(tp[i], scale(tv[i], DT));
    }
    a = accel();
    ta = tp.map((p) => pullAt(p, pos, halos));
    for (let i = 0; i < N; i++) {
      vel[i] = add(vel[i], scale(a[i], DT / 2));
    }
    for (let i = 0; i < tp.length; i++) {
      tv[i] = add(tv[i], scale(ta[i], DT / 2));
    }
    const before = onStep ? pos.map((p) => [...p] as V3) : pos;
    // two that come within 20 kpc become one, at their centre of mass, with the bigger one's concentration
    for (let i = 0; i < N; i++) {
      for (let j = i + 1; j < N; j++) {
        if (halos[i].m === 0 || halos[j].m === 0 || norm(sub(pos[i], pos[j])) > MERGE_KPC) {
          continue;
        }
        const [big, small] = halos[i].m >= halos[j].m ? [i, j] : [j, i];
        const m = halos[big].m + halos[small].m;
        const w = halos[small].m / m;
        pos[big] = add(scale(pos[big], 1 - w), scale(pos[small], w));
        vel[big] = add(scale(vel[big], 1 - w), scale(vel[small], w));
        halos[big] = new Halo(m, halos[big].c);
        halos[small].m = 0;
        out.gone[small] = t;
        out.host[small] = big;
        a = accel();
      }
    }
    // what has merged goes where what took it in goes
    for (let i = 0; i < N; i++) {
      let k = i;
      while (out.host[k] !== k) {
        k = out.host[k];
      }
      pos[i] = [...pos[k]] as V3;
    }
    if (t % STEP === 0) {
      record();
    }
    onStep?.(t, pos, vel, halos, before);
  }
  return out;
}

/** When `a` and `b` have become one, in Myr, or Infinity: either took in the other, or a third took in both. */
export function mergedAt(f: Future, a: number, b: number) {
  // what each went into, in turn, and since when it has been part of that
  const chain = (i: number) => {
    const out: [number, number][] = [[i, 0]];
    let k = i;
    let t = 0;
    while (f.host[k] !== k) {
      t = Math.max(t, f.gone[k]);
      k = f.host[k];
      out.push([k, t]);
    }
    return out;
  };
  const cb = new Map(chain(b));
  for (const [k, t] of chain(a)) {
    const u = cb.get(k);
    if (u !== undefined) {
      return Math.max(t, u);
    }
  }
  return Infinity;
}
