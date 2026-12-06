// A restricted N-body model of the Antennae, after Privon et al. 2013's Identikit match: two equal galaxies of
// 4e11 suns on a parabolic orbit, 5 kpc apart at first pericentre, their disks' stars test particles that feel
// both, each galaxy a Hernquist sphere. Friction brings them back for a second pass; once past it, the two
// centres are eased together, as a model of point-like galaxies would never merge. The disks' tilts, the time and
// the view were then fitted by the app to the tails' shape on the sky. Kpc, Myr, suns.

const G = 4.4985e-12;
const KMS = 1.0227e-3;

export interface AntennaeSetup {
  /** Each galaxy's mass and Hernquist scale. */
  mass: number;
  a: number;
  /** Distance at first pericentre. */
  rp: number;
  /** Each disk's tilt to the orbit and argument of pericentre, degrees, as Toomre & Toomre 1972 give them. */
  disks: [number, number][];
  /** Each disk's exponential scale and where its stars stop. */
  h: number;
  rmax: number;
  /** Dynamical friction's strength, tuned so the second pericentre comes when it should. */
  drag: number;
  /** How long the centres take to come together after the second pericentre. */
  merge: number;
  /** When the stars start, Myr from first pericentre, and the step. */
  from: number;
  dt: number;
}

export const SETUP: AntennaeSetup = {
  mass: 4e11,
  a: 4,
  rp: 5,
  // NGC 4038 and NGC 4039: Privon's (65, 345) and (70, 95), the first turned 40 degrees to match the tails
  disks: [
    [64, 306],
    [72, 96],
  ],
  h: 2.5,
  rmax: 10,
  drag: 7.3,
  merge: 50,
  from: -300,
  dt: 0.5,
};

/** Now, Myr after first pericentre, as fitted; Privon et al. found 260. */
export const NOW = 244;

/**
 * The fitted view: the quaternion turning the model's frame, pericentre along x and the orbit's spin along z, to
 * the sky's east, north and away from us.
 */
export const VIEW: [number, number, number, number] = [-0.7508, 0.3713, 0.3204, 0.4425];

/** VIEW as rows of a matrix. */
export function viewMatrix(): number[][] {
  const [w, x, y, z] = VIEW;
  const l = Math.hypot(w, x, y, z);
  const [a, b, c, d] = [w / l, x / l, y / l, z / l];
  return [
    [1 - 2 * (c * c + d * d), 2 * (b * c - a * d), 2 * (b * d + a * c)],
    [2 * (b * c + a * d), 1 - 2 * (b * b + d * d), 2 * (c * d - a * b)],
    [2 * (b * d - a * c), 2 * (c * d + a * b), 1 - 2 * (b * b + c * c)],
  ];
}

/** Spin axis of a disk at tilt `i` and pericentre argument `w`, in the orbit's frame: pericentre along x, z along its spin. */
export function spinOf(i: number, w: number, flip = false): [number, number, number] {
  const ri = (i * Math.PI) / 180;
  const rw = (w * Math.PI) / 180;
  const s = flip ? -1 : 1;
  return [s * Math.sin(ri) * Math.sin(rw), -s * Math.sin(ri) * Math.cos(rw), Math.cos(ri)];
}

function acc(x: number, y: number, z: number, m: number, a: number, out: number[], o: number) {
  const r = Math.sqrt(x * x + y * y + z * z) + 1e-6;
  const k = (-G * m) / (r * (r + a) * (r + a));
  out[o] += k * x;
  out[o + 1] += k * y;
  out[o + 2] += k * z;
}

/**
 * The separation of galaxy 0 from galaxy 1, every `dt` from `from` to `to` Myr after first pericentre: x, y, z
 * each. Each galaxy sits at ±half of it.
 */
export function orbit(s: AntennaeSetup, to: number): Float64Array {
  const n = Math.round((to - s.from) / s.dt) + 1;
  const out = new Float64Array(n * 3);
  const M = 2 * s.mass;
  // parabolic at pericentre in the combined Hernquist potential, on through the x-y plane anticlockwise
  const v0 = Math.sqrt((2 * G * M) / (s.rp + s.a));
  const accRel = (p: number[], v: number[], drag: boolean) => {
    const a = [0, 0, 0];
    acc(p[0], p[1], p[2], M, s.a, a, 0);
    if (drag && s.drag > 0) {
      const r = Math.hypot(p[0], p[1], p[2]);
      const sp = Math.hypot(v[0], v[1], v[2]) + 1e-9;
      // Chandrasekhar's form, the density each galaxy moves through that of the other's Hernquist sphere
      const rho = (s.mass * s.a) / (2 * Math.PI * (r + 1e-3) * (r + s.a) ** 3);
      const k = (s.drag * G * G * s.mass * rho) / (sp * sp * sp + (100 * KMS) ** 3);
      for (let c = 0; c < 3; c++) {
        a[c] -= k * v[c];
      }
    }
    return a;
  };
  const step = (p: number[], v: number[], dt: number, drag: boolean) => {
    let a = accRel(p, v, drag);
    for (let c = 0; c < 3; c++) {
      v[c] += 0.5 * dt * a[c];
      p[c] += dt * v[c];
    }
    a = accRel(p, v, drag);
    for (let c = 0; c < 3; c++) {
      v[c] += 0.5 * dt * a[c];
    }
  };
  const fine = s.dt / 10;
  // back from pericentre to the start, with no friction while they are far apart
  const p = [s.rp, 0, 0];
  const v = [0, v0, 0];
  const back = Math.round(-s.from / fine);
  for (let k = 0; k < back; k++) {
    step(p, v, -fine, false);
  }
  out.set(p, 0);
  for (let k = 1; k < n; k++) {
    for (let f = 0; f < 10; f++) {
      step(p, v, fine, true);
    }
    out.set(p, k * 3);
  }
  // from the second pericentre the two are drawn together
  const r = (k: number) => Math.hypot(out[k * 3], out[k * 3 + 1], out[k * 3 + 2]);
  const first = Math.round(-s.from / s.dt);
  let second = -1;
  for (let k = first + 20; k < n - 1 && second < 0; k++) {
    if (r(k) < r(k - 1) && r(k) <= r(k + 1)) {
      second = k;
    }
  }
  if (second > 0) {
    for (let k = second; k < n; k++) {
      const u = Math.min(1, ((k - second) * s.dt) / s.merge);
      const f = 1 - u * u * (3 - 2 * u);
      out[k * 3] *= f;
      out[k * 3 + 1] *= f;
      out[k * 3 + 2] *= f;
    }
  }
  return out;
}

/** Disk stars for both galaxies at `from`, positions and velocities, and which galaxy each is in. */
export function disks(s: AntennaeSetup, sep: Float64Array, perGalaxy: number, seed: number, flip = false) {
  let state = seed >>> 0;
  const rand = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const n = perGalaxy * 2;
  const pos = new Float64Array(n * 3);
  const vel = new Float64Array(n * 3);
  const gal = new Uint8Array(n);
  // the centres' velocity at the start, from the next step of the orbit
  const sx = sep[0];
  const sy = sep[1];
  const sz = sep[2];
  const vx = (sep[3] - sep[0]) / s.dt;
  const vy = (sep[4] - sep[1]) / s.dt;
  const vz = (sep[5] - sep[2]) / s.dt;
  for (let g = 0; g < 2; g++) {
    const sign = g === 0 ? 0.5 : -0.5;
    const [i, w] = s.disks[g];
    const ax = spinOf(i, w, flip);
    // two axes in the disk
    const t = Math.abs(ax[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    const e1 = norm(cross(t, ax));
    const e2 = cross(ax, e1);
    for (let k = 0; k < perGalaxy; k++) {
      const j = g * perGalaxy + k;
      // an exponential disk out to rmax
      let r = 0;
      do {
        r = -s.h * Math.log(rand() * rand());
      } while (r > s.rmax);
      const ph = rand() * 2 * Math.PI;
      const c = Math.cos(ph);
      const sn = Math.sin(ph);
      const vc = Math.sqrt(G * s.mass * r) / (r + s.a);
      for (let q = 0; q < 3; q++) {
        pos[j * 3 + q] = r * (c * e1[q] + sn * e2[q]) + sign * [sx, sy, sz][q];
        vel[j * 3 + q] = vc * (-sn * e1[q] + c * e2[q]) + sign * [vx, vy, vz][q];
      }
      gal[j] = g;
    }
  }
  return { pos, vel, gal };
}

function cross(a: number[], b: number[]) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function norm(a: number[]) {
  const l = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / l, a[1] / l, a[2] / l];
}

/** One leapfrog step of `dt` for the stars from orbit step `k`, the galaxies at ±half the separation. */
export function stepStars(
  s: AntennaeSetup,
  sep: Float64Array,
  k: number,
  dir: 1 | -1,
  pos: Float64Array,
  vel: Float64Array,
) {
  const dt = dir * s.dt;
  // kick at this step's centres, drift, kick at the next's
  kick(s, sep, k, 0.5 * dt, pos, vel);
  for (let j = 0; j < pos.length; j++) {
    pos[j] += dt * vel[j];
  }
  kick(s, sep, k + dir, 0.5 * dt, pos, vel);
}

// written out flat: this is nearly all the model's time
function kick(
  s: AntennaeSetup,
  sep: Float64Array,
  k: number,
  h: number,
  pos: Float64Array,
  vel: Float64Array,
) {
  const cx = 0.5 * sep[k * 3];
  const cy = 0.5 * sep[k * 3 + 1];
  const cz = 0.5 * sep[k * 3 + 2];
  const gm = G * s.mass * h;
  const a = s.a;
  for (let j = 0; j < pos.length; j += 3) {
    const x = pos[j];
    const y = pos[j + 1];
    const z = pos[j + 2];
    let dx = x - cx;
    let dy = y - cy;
    let dz = z - cz;
    let r = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-6;
    let f = -gm / (r * (r + a) * (r + a));
    let vx = f * dx;
    let vy = f * dy;
    let vz = f * dz;
    dx = x + cx;
    dy = y + cy;
    dz = z + cz;
    r = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-6;
    f = -gm / (r * (r + a) * (r + a));
    vx += f * dx;
    vy += f * dy;
    vz += f * dz;
    vel[j] += vx;
    vel[j + 1] += vy;
    vel[j + 2] += vz;
  }
}

export { G, KMS };
