// A restricted N-body model of Stephan's Quintet, after Renaud, Appleton & Xu 2010's sequence of encounters: NGC
// 7320C swings past NGC 7319 some 250 Myr ago, NGC 7318A passes it about 100 Myr ago and draws out the young tail,
// and NGC 7318B falls in from behind at nearly 1,000 km/s and is going past NGC 7318A now. Each galaxy is a
// Hernquist sphere with Hwang et al. 2012's masses; the disks' stars are test particles that feel all four. Rather
// than Renaud et al.'s starting point, which without their live halos' friction leads elsewhere, the app starts from
// now: where each galaxy is on the sky and how fast along our line of sight, from NED (NGC 7320C's from SITELLE's map
// of its gas), with the depths and the motions across the sky fitted so the encounters come when Renaud et al. found,
// and NGC 7319's spin so its tail runs as on the Pan-STARRS picture. x east, y north, z toward us. Kpc, Myr, suns.

const G = 4.4985e-12;
const KMS = 1.0227e-3;
/** Kpc per arcsecond at the app's distance. */
export const KPA = 83.3e3 * 4.8481e-6;

export interface Member {
  name: string;
  mass: number;
  /** Hernquist scale. */
  a: number;
  /** On the sky from NGC 7319, arcsec east and north, and line of sight speed from it, km/s, away from us. */
  east: number;
  north: number;
  los: number;
  /** As fitted: kpc toward us from NGC 7319, and km/s east and north across the sky. */
  z: number;
  ve: number;
  vn: number;
}

// masses: Hwang et al. 2012's halos, the model they made both tails with
export const MEMBERS: Member[] = [
  { name: 'NGC 7319', mass: 1.26e11, a: 6, east: 0, north: 0, los: 0, z: 0, ve: 0, vn: 0 },
  { name: 'NGC 7320C', mass: 2.4e10, a: 2.5, east: 209.3, north: 33.5, los: -157, z: 30, ve: 310, vn: 60 },
  { name: 'NGC 7318A', mass: 8.2e10, a: 4, east: -84.7, north: -36.3, los: -84, z: 13, ve: -296, vn: 6 },
  { name: 'NGC 7318B', mass: 7.1e10, a: 4, east: -64.2, north: -34.8, los: -973, z: 13, ve: 340, vn: 35 },
];

export interface Disk {
  gal: number;
  /** Share of the stars, exponential scale and edge, kpc, and the spin axis. */
  share: number;
  h: number;
  rmax: number;
  spin: [number, number, number];
}

export const DISKS: Disk[] = [
  { gal: 0, share: 0.78, h: 2.5, rmax: 15, spin: [-0.399, -0.287, -0.871] },
  { gal: 3, share: 0.22, h: 2.5, rmax: 11, spin: [0.39, 0, 0.92] },
];

/** When the stars start and the step, Myr from now. */
export const FROM = -700;
export const DT = 0.5;

function acc(p: Float64Array, out: Float64Array) {
  const n = MEMBERS.length;
  out.fill(0);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (j === i) {
        continue;
      }
      const dx = p[j * 3] - p[i * 3];
      const dy = p[j * 3 + 1] - p[i * 3 + 1];
      const dz = p[j * 3 + 2] - p[i * 3 + 2];
      const r = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-6;
      const k = (G * MEMBERS[j].mass) / (r * (r + MEMBERS[j].a) ** 2);
      out[i * 3] += k * dx;
      out[i * 3 + 1] += k * dy;
      out[i * 3 + 2] += k * dz;
    }
  }
}

/** The members' middles every DT from FROM to `to`, four x, y, z each step. */
export function orbit(to: number): Float64Array {
  const n = MEMBERS.length;
  const steps = Math.round((to - FROM) / DT) + 1;
  const out = new Float64Array(steps * n * 3);
  const now = Math.round(-FROM / DT);
  const sub = 5;
  const run = (dir: 1 | -1, count: number) => {
    const p = new Float64Array(n * 3);
    const v = new Float64Array(n * 3);
    MEMBERS.forEach((g, i) => {
      p.set([g.east * KPA, g.north * KPA, g.z], i * 3);
      // receding faster than NGC 7319 is away from us
      v.set([g.ve * KMS, g.vn * KMS, -g.los * KMS], i * 3);
    });
    const a = new Float64Array(n * 3);
    acc(p, a);
    out.set(p, now * n * 3);
    const h = (dir * DT) / sub;
    for (let k = 1; k <= count; k++) {
      for (let s = 0; s < sub; s++) {
        for (let c = 0; c < n * 3; c++) {
          v[c] += 0.5 * h * a[c];
          p[c] += h * v[c];
        }
        acc(p, a);
        for (let c = 0; c < n * 3; c++) {
          v[c] += 0.5 * h * a[c];
        }
      }
      out.set(p, (now + dir * k) * n * 3);
    }
  };
  run(-1, now);
  run(1, steps - 1 - now);
  return out;
}

/** Each member's middle part way through step `at`. */
export function centres(track: Float64Array, at: number): number[][] {
  const n = MEMBERS.length;
  const last = track.length / (n * 3) - 2;
  const k = Math.max(0, Math.min(last, Math.floor(at)));
  const u = at - k;
  return MEMBERS.map((_, g) =>
    [0, 1, 2].map((c) => (1 - u) * track[(k * n + g) * 3 + c] + u * track[((k + 1) * n + g) * 3 + c]),
  );
}

/** The disks' stars at FROM, which member each is in, and how far from its middle it started. */
export function stars(track: Float64Array, count: number, seed: number) {
  let state = seed >>> 0;
  const rand = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const n = MEMBERS.length;
  const pos = new Float64Array(count * 3);
  const vel = new Float64Array(count * 3);
  const gal = new Uint8Array(count);
  const r0 = new Float32Array(count);
  let j = 0;
  DISKS.forEach((d, di) => {
    const m = MEMBERS[d.gal];
    const c = [0, 1, 2].map((q) => track[d.gal * 3 + q]);
    const cv = [0, 1, 2].map((q) => (track[(n + d.gal) * 3 + q] - track[d.gal * 3 + q]) / DT);
    const ax = norm(d.spin);
    const e1 = norm(cross(Math.abs(ax[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], ax));
    const e2 = cross(ax, e1);
    const many = di === DISKS.length - 1 ? count - j : Math.round(count * d.share);
    for (let k = 0; k < many; k++, j++) {
      let r = 0;
      do {
        r = -d.h * Math.log(rand() * rand());
      } while (r > d.rmax);
      const ph = rand() * 2 * Math.PI;
      const co = Math.cos(ph);
      const sn = Math.sin(ph);
      const vc = Math.sqrt(G * m.mass * r) / (r + m.a);
      for (let q = 0; q < 3; q++) {
        pos[j * 3 + q] = c[q] + r * (co * e1[q] + sn * e2[q]);
        vel[j * 3 + q] = cv[q] + vc * (-sn * e1[q] + co * e2[q]);
      }
      gal[j] = d.gal;
      r0[j] = r;
    }
  });
  return { pos, vel, gal, r0 };
}

/** One leapfrog step of DT for the stars from step `k`. */
export function stepStars(track: Float64Array, k: number, dir: 1 | -1, pos: Float64Array, vel: Float64Array) {
  const dt = dir * DT;
  kick(track, k, 0.5 * dt, pos, vel);
  for (let j = 0; j < pos.length; j++) {
    pos[j] += dt * vel[j];
  }
  kick(track, k + dir, 0.5 * dt, pos, vel);
}

function kick(track: Float64Array, k: number, h: number, pos: Float64Array, vel: Float64Array) {
  const n = MEMBERS.length;
  const o = k * n * 3;
  for (let g = 0; g < n; g++) {
    const cx = track[o + g * 3];
    const cy = track[o + g * 3 + 1];
    const cz = track[o + g * 3 + 2];
    const gm = G * MEMBERS[g].mass * h;
    const a = MEMBERS[g].a;
    for (let j = 0; j < pos.length; j += 3) {
      const dx = pos[j] - cx;
      const dy = pos[j + 1] - cy;
      const dz = pos[j + 2] - cz;
      const r = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-6;
      const f = -gm / (r * (r + a) * (r + a));
      vel[j] += f * dx;
      vel[j + 1] += f * dy;
      vel[j + 2] += f * dz;
    }
  }
}

/** The model's frame, east, north and toward us, as rows for the sky's east, north and away. */
export function viewMatrix(): number[][] {
  return [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, -1],
  ];
}

function cross(a: number[], b: number[]) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function norm(a: number[]) {
  const l = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / l, a[1] / l, a[2] / l];
}
