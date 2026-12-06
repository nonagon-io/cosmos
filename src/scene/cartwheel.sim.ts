// A restricted N-body model of the Cartwheel: a big disk galaxy, a Hernquist sphere, hit nearly through its middle
// by a smaller one, a Plummer sphere, as Lynds & Toomre 1976 first modelled ring galaxies. The disk's stars are
// test particles that feel both. The pull of the passing galaxy draws them in, and as it leaves they swing back out
// together as a ring that runs outward through the disk. The intruder's mass, path and speed, the time and the view
// were fitted by the app to the ring's ellipse on a DES picture and to where G3 is and how fast it moves along our
// line of sight. Kpc, Myr, suns.

const G = 4.4985e-12;

export interface CartwheelSetup {
  /** The Cartwheel's mass and Hernquist scale, and the intruder's mass and Plummer scale. */
  mass: number;
  a: number;
  mass2: number;
  b: number;
  /** Where the intruder crosses the disk's plane, kpc from its middle, and which way it is going then, as the
   * angle from the disk's axis and the direction round it, degrees, and its speed, kpc/Myr. */
  hit: [number, number];
  tilt: number;
  turn: number;
  speed: number;
  /** The disk's exponential scale and where its stars stop. */
  h: number;
  rmax: number;
  /** When the stars start, Myr from the crossing, and the step. */
  from: number;
  dt: number;
}

export const SETUP: CartwheelSetup = {
  // Higdon 1993's mass inside the ring from the HI's turning; the intruder's as fitted, about a quarter of it
  mass: 3.5e11,
  a: 8,
  mass2: 9e10,
  b: 3,
  hit: [3.29, 0],
  tilt: 18.5,
  turn: 110.5,
  speed: 0.855,
  h: 6,
  rmax: 32,
  from: -300,
  dt: 0.5,
};

/** Now, Myr after the crossing, as fitted. */
export const NOW = 218;

/** The ring's tilt and position angle as the app measured them off a DES picture, and the turn of the model's frame
 * about the disk's axis that was fitted with the rest. Degrees. */
const INC = 42.8;
const PA = 128;
const SPIN_TURN = 18;

/** The model's frame, the disk in x-y and spinning about z, to the sky's east, north and away from us, as rows. */
export function viewMatrix(): number[][] {
  const i = (INC * Math.PI) / 180;
  const pa = (PA * Math.PI) / 180;
  const al = (SPIN_TURN * Math.PI) / 180;
  const major = [Math.sin(pa), Math.cos(pa), 0];
  const minor = [Math.cos(pa), -Math.sin(pa), 0];
  // the spin axis leans away from us, toward the ring's minor axis
  const n = [Math.sin(i) * minor[0], Math.sin(i) * minor[1], Math.cos(i)];
  const nm = cross(n, major);
  const e1 = [0, 1, 2].map((c) => Math.cos(al) * major[c] + Math.sin(al) * nm[c]);
  const e2 = cross(n, e1);
  return [0, 1, 2].map((r) => [e1[r], e2[r], n[r]]);
}

function cross(a: number[], b: number[]) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

/** Where each galaxy's middle is, as a share of the separation, the intruder's from the Cartwheel's. */
export function shares(s: CartwheelSetup): [number, number] {
  const q = s.mass2 / (s.mass + s.mass2);
  return [-q, 1 - q];
}

/** The intruder's place relative to the Cartwheel every `dt` from `from` to `to` Myr after the crossing. */
export function orbit(s: CartwheelSetup, to: number): Float64Array {
  const n = Math.round((to - s.from) / s.dt) + 1;
  const out = new Float64Array(n * 3);
  const M = s.mass + s.mass2;
  // the pull between them, softened so it stays finite as one goes through the other
  const eps = Math.hypot(s.a, s.b);
  const acc = (p: number[]) => {
    const r2 = p[0] * p[0] + p[1] * p[1] + p[2] * p[2] + eps * eps;
    const k = (-G * M) / (r2 * Math.sqrt(r2));
    return [k * p[0], k * p[1], k * p[2]];
  };
  const fine = s.dt / 10;
  const step = (p: number[], v: number[], dt: number) => {
    let a = acc(p);
    for (let c = 0; c < 3; c++) {
      v[c] += 0.5 * dt * a[c];
      p[c] += dt * v[c];
    }
    a = acc(p);
    for (let c = 0; c < 3; c++) {
      v[c] += 0.5 * dt * a[c];
    }
  };
  const t = (s.tilt * Math.PI) / 180;
  const f = (s.turn * Math.PI) / 180;
  // down through the disk, from above its spin
  const dir = [Math.sin(t) * Math.cos(f), Math.sin(t) * Math.sin(f), -Math.cos(t)];
  const p = [s.hit[0], s.hit[1], 0];
  const v = dir.map((d) => d * s.speed);
  const back = Math.round(-s.from / fine);
  for (let k = 0; k < back; k++) {
    step(p, v, -fine);
  }
  out.set(p, 0);
  for (let k = 1; k < n; k++) {
    for (let q = 0; q < 10; q++) {
      step(p, v, fine);
    }
    out.set(p, k * 3);
  }
  return out;
}

/** The Cartwheel's disk at `from`, in its own middle's frame moved to where that is, and each star's radius. */
export function disk(s: CartwheelSetup, sep: Float64Array, count: number, seed: number) {
  let state = seed >>> 0;
  const rand = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const pos = new Float64Array(count * 3);
  const vel = new Float64Array(count * 3);
  const r0 = new Float32Array(count);
  const [q] = shares(s);
  const cx = q * sep[0];
  const cy = q * sep[1];
  const cz = q * sep[2];
  const vx = (q * (sep[3] - sep[0])) / s.dt;
  const vy = (q * (sep[4] - sep[1])) / s.dt;
  const vz = (q * (sep[5] - sep[2])) / s.dt;
  for (let j = 0; j < count; j++) {
    let r = 0;
    do {
      r = -s.h * Math.log(rand() * rand());
    } while (r > s.rmax);
    const ph = rand() * 2 * Math.PI;
    const c = Math.cos(ph);
    const sn = Math.sin(ph);
    const vc = Math.sqrt(G * s.mass * r) / (r + s.a);
    pos.set([cx + r * c, cy + r * sn, cz + (rand() - 0.5) * 0.3], j * 3);
    vel.set([vx - vc * sn, vy + vc * c, vz], j * 3);
    r0[j] = r;
  }
  return { pos, vel, r0 };
}

/** One leapfrog step of `dt` for the stars from orbit step `k`. */
export function stepStars(
  s: CartwheelSetup,
  sep: Float64Array,
  k: number,
  dir: 1 | -1,
  pos: Float64Array,
  vel: Float64Array,
) {
  const dt = dir * s.dt;
  kick(s, sep, k, 0.5 * dt, pos, vel);
  for (let j = 0; j < pos.length; j++) {
    pos[j] += dt * vel[j];
  }
  kick(s, sep, k + dir, 0.5 * dt, pos, vel);
}

function kick(
  s: CartwheelSetup,
  sep: Float64Array,
  k: number,
  h: number,
  pos: Float64Array,
  vel: Float64Array,
) {
  const [q1, q2] = shares(s);
  const sx = sep[k * 3];
  const sy = sep[k * 3 + 1];
  const sz = sep[k * 3 + 2];
  const ax = q1 * sx;
  const ay = q1 * sy;
  const az = q1 * sz;
  const bx = q2 * sx;
  const by = q2 * sy;
  const bz = q2 * sz;
  const g1 = G * s.mass * h;
  const g2 = G * s.mass2 * h;
  const a = s.a;
  const b2 = s.b * s.b;
  for (let j = 0; j < pos.length; j += 3) {
    const x = pos[j];
    const y = pos[j + 1];
    const z = pos[j + 2];
    let dx = x - ax;
    let dy = y - ay;
    let dz = z - az;
    const r = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-6;
    let f = -g1 / (r * (r + a) * (r + a));
    let vx = f * dx;
    let vy = f * dy;
    let vz = f * dz;
    dx = x - bx;
    dy = y - by;
    dz = z - bz;
    const r2 = dx * dx + dy * dy + dz * dz + b2;
    f = -g2 / (r2 * Math.sqrt(r2));
    vx += f * dx;
    vy += f * dy;
    vz += f * dz;
    vel[j] += vx;
    vel[j + 1] += vy;
    vel[j + 2] += vz;
  }
}
