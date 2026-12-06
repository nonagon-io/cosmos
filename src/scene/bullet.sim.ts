// A restricted model of the Bullet Cluster: two clusters with Lage & Farrar 2014's masses, impact parameter and
// infall speed, each a rigid NFW halo cut at its virial radius, falling together on their mutual pull. The bullet's
// concentration is theirs; the main cluster's is 3, Springel & Farrar 2007's best match, as Lage & Farrar's 1.17 was
// for a stretched halo and a round one that loose has no middle to see. Galaxies, dark matter and hot gas are test
// particles that feel both halos. Gas is not worked out as a fluid: each parcel of one cluster's gas is slowed by the
// other's as by a wind, by that gas's density over its own cluster's, with the strength set so the gas trails its dark
// matter as far as Chandra shows and as Mastropietro & Burkert 2008's simulation with gas found, some 180 kpc for
// each. Now is when the two are as far apart on the sky as the brightest galaxies, and the bullet's galaxies recede
// from the main cluster's at 616 km/s as Barrena et al. 2002 measured. x is the way the bullet first came, y the side
// it was offset to. Kpc, Myr, suns.

const G = 4.4985e-12;
const KMS = 1.0227e-3;

export interface Halo {
  mass: number;
  r200: number;
  c: number;
  /** Gas: its share of the mass and its core, as a beta model with beta of two thirds. */
  gas: number;
  rc: number;
}

export const HALOS: Halo[] = [
  { mass: 1.91e15, r200: 2320, c: 3, gas: 0.19, rc: 250 },
  { mass: 2.59e14, r200: 1190, c: 5.45, gas: 0.17, rc: 60 },
];

export const SETUP = {
  /** Impact parameter, kpc, and the infall speed as a share of the free fall's, when the virial radii touch. */
  b: 256,
  infall: 0.891,
  /** How strongly gas drags on gas, and over what depth of each cluster's own gas, kpc: the main cluster's gas is
   * pushed as a whole, the bullet's through its small core. */
  drag: 1,
  depth: [1600, 1800],
  /** When the particles start and the step, Myr from now. */
  from: -1280,
  dt: 1,
  /** Myr from the halos' first touch to now, as fitted. */
  now: 1285,
};

/** The share of each kind of particle: galaxies, dark matter and gas, the main cluster's then the bullet's. */
export const KINDS = [0.06, 0.02, 0.3, 0.12, 0.32, 0.18];

export function ranges(n: number) {
  const out: number[] = [0];
  let s = 0;
  for (let i = 0; i < KINDS.length; i++) {
    s += KINDS[i];
    out.push(i === KINDS.length - 1 ? n : Math.round(n * s));
  }
  return out;
}

const f = (x: number) => Math.log(1 + x) - x / (1 + x);

function menc(h: Halo, r: number) {
  return (h.mass * f((Math.min(r, h.r200) * h.c) / h.r200)) / f(h.c);
}

/** Each halo's gas density at `r`, suns per kpc cubed. */
const gasNorm = HALOS.map((h) => {
  // the integral of 4 pi r^2 / (1 + (r/rc)^2) out to r200
  const x = h.r200 / h.rc;
  return (h.gas * h.mass) / (4 * Math.PI * h.rc ** 3 * (x - Math.atan(x)));
});

function gasRho(g: number, r: number) {
  const q = r / HALOS[g].rc;
  return gasNorm[g] / (1 + q * q);
}

/** Separation of the bullet from the main cluster every DT from FROM to `to`, then each centre: x, y, z each. */
export function orbit(to: number): Float64Array {
  const [a, b] = HALOS;
  const total = a.mass + b.mass;
  const d0 = a.r200 + b.r200;
  const v0 = SETUP.infall * Math.sqrt((2 * G * total) / d0);
  let p = [Math.sqrt(d0 * d0 - SETUP.b ** 2), SETUP.b, 0];
  let v = [-v0, 0, 0];
  const acc = (q: number[]) => {
    const r = Math.hypot(q[0], q[1], q[2]);
    const k = (-G * (menc(a, r) + menc(b, r))) / r ** 3;
    return q.map((x) => k * x);
  };
  const fine = SETUP.dt / 10;
  const stepRel = () => {
    let ac = acc(p);
    v = v.map((x, i) => x + 0.5 * fine * ac[i]);
    p = p.map((x, i) => x + fine * v[i]);
    ac = acc(p);
    v = v.map((x, i) => x + 0.5 * fine * ac[i]);
  };
  // from first touch to where the particles start
  for (let t = 0; t < SETUP.now + SETUP.from; t += fine) {
    stepRel();
  }
  const steps = Math.round((to - SETUP.from) / SETUP.dt) + 1;
  const out = new Float64Array(steps * 6);
  const ma = b.mass / total;
  const mb = a.mass / total;
  for (let k = 0; k < steps; k++) {
    for (let c = 0; c < 3; c++) {
      out[k * 6 + c] = -ma * p[c];
      out[k * 6 + 3 + c] = mb * p[c];
    }
    for (let s = 0; s < 10; s++) {
      stepRel();
    }
  }
  return out;
}

/** Both centres part way through step `at`. */
export function centres(track: Float64Array, at: number): number[][] {
  const k = Math.max(0, Math.min(track.length / 6 - 2, Math.floor(at)));
  const u = at - k;
  return [0, 1].map((g) =>
    [0, 1, 2].map((c) => (1 - u) * track[k * 6 + g * 3 + c] + u * track[(k + 1) * 6 + g * 3 + c]),
  );
}

/** Radii and their spread of speeds, for particles laid out as `rho` in halo `h`, from the Jeans equation. */
function jeans(h: Halo, rho: (r: number) => number) {
  const n = 400;
  const rs = Float64Array.from({ length: n }, (_, i) => h.r200 * 10 ** (-3 + (3 * i) / (n - 1)));
  const sig = new Float64Array(n);
  let acc = 0;
  for (let i = n - 2; i >= 0; i--) {
    const r0 = rs[i];
    const r1 = rs[i + 1];
    const g = (r: number) => (rho(r) * G * menc(h, r)) / (r * r);
    acc += 0.5 * (g(r0) + g(r1)) * (r1 - r0);
    sig[i] = Math.sqrt(acc / rho(r0));
  }
  // and how much lies inside each radius, to draw them from
  const cum = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    const r0 = rs[i - 1];
    const r1 = rs[i];
    cum[i] = cum[i - 1] + 0.5 * (rho(r0) * r0 * r0 + rho(r1) * r1 * r1) * (r1 - r0);
  }
  return { rs, sig, cum };
}

/** The particles at FROM, which kind each is, and how far from its cluster's middle it started. */
export function stars(track: Float64Array, count: number, seed: number) {
  let state = seed >>> 0;
  const rand = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand());
  const pos = new Float64Array(count * 3);
  const vel = new Float64Array(count * 3);
  const gal = new Uint8Array(count);
  const r0 = new Float32Array(count);
  const rg = ranges(count);
  for (let kind = 0; kind < KINDS.length; kind++) {
    const g = kind % 2;
    const h = HALOS[g];
    const rs = h.r200 / h.c;
    const rho = kind < 4 ? (r: number) => 1 / ((r / rs) * (1 + r / rs) ** 2) : (r: number) => gasRho(g, r);
    const t = jeans(h, rho);
    const c = [0, 1, 2].map((q) => track[g * 3 + q]);
    const cv = [0, 1, 2].map((q) => (track[6 + g * 3 + q] - track[g * 3 + q]) / SETUP.dt);
    const top = t.cum[t.cum.length - 1];
    for (let j = rg[kind]; j < rg[kind + 1]; j++) {
      const u = rand() * top;
      let i = 1;
      while (i < t.cum.length - 1 && t.cum[i] < u) {
        i++;
      }
      const w = (u - t.cum[i - 1]) / (t.cum[i] - t.cum[i - 1] || 1);
      const r = t.rs[i - 1] + w * (t.rs[i] - t.rs[i - 1]);
      const s = t.sig[i - 1] + w * (t.sig[i] - t.sig[i - 1]);
      const z = rand() * 2 - 1;
      const ph = rand() * 2 * Math.PI;
      const q = Math.sqrt(1 - z * z);
      const dir = [q * Math.cos(ph), q * Math.sin(ph), z];
      for (let k = 0; k < 3; k++) {
        pos[j * 3 + k] = c[k] + r * dir[k];
        vel[j * 3 + k] = cv[k] + s * gauss();
      }
      gal[j] = kind;
      r0[j] = r;
    }
  }
  return { pos, vel, gal, r0 };
}

/** One step of DT for the particles from step `k`. */
export function stepStars(track: Float64Array, k: number, dir: 1 | -1, pos: Float64Array, vel: Float64Array) {
  const dt = dir * SETUP.dt;
  kick(track, k, 0.5 * dt, pos, vel);
  for (let j = 0; j < pos.length; j++) {
    pos[j] += dt * vel[j];
  }
  kick(track, k + dir, 0.5 * dt, pos, vel);
  wind(track, k + dir, dt, pos, vel);
}

function kick(track: Float64Array, k: number, h: number, pos: Float64Array, vel: Float64Array) {
  const o = k * 6;
  for (let g = 0; g < 2; g++) {
    const halo = HALOS[g];
    const cx = track[o + g * 3];
    const cy = track[o + g * 3 + 1];
    const cz = track[o + g * 3 + 2];
    const rs = halo.r200 / halo.c;
    const gm = (G * halo.mass * h) / f(halo.c);
    const edge = halo.r200;
    const outer = G * halo.mass * h;
    for (let j = 0; j < pos.length; j += 3) {
      const dx = pos[j] - cx;
      const dy = pos[j + 1] - cy;
      const dz = pos[j + 2] - cz;
      const r = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-3;
      let m: number;
      if (r < edge) {
        const x = r / rs;
        m = gm * (Math.log(1 + x) - x / (1 + x));
      } else {
        m = outer;
      }
      const a = -m / (r * r * r);
      vel[j] += a * dx;
      vel[j + 1] += a * dy;
      vel[j + 2] += a * dz;
    }
  }
}

// each gas parcel slowed toward the other cluster's gas, which moves with that cluster's middle: the ram pressure of
// the other's gas, over the parcel's own density times a depth
function wind(track: Float64Array, k: number, dt: number, pos: Float64Array, vel: Float64Array) {
  const n = pos.length / 3;
  const rg = ranges(n);
  const o = k * 6;
  const kn = Math.max(0, Math.min(track.length / 6 - 2, k));
  for (let g = 0; g < 2; g++) {
    const other = 1 - g;
    const own = [0, 1, 2].map((c) => track[o + g * 3 + c]);
    const oc = [0, 1, 2].map((c) => track[o + other * 3 + c]);
    const ov = [0, 1, 2].map(
      (c) => (track[(kn + 1) * 6 + other * 3 + c] - track[kn * 6 + other * 3 + c]) / SETUP.dt,
    );
    const s = SETUP.drag / SETUP.depth[g];
    for (let j = rg[4 + g]; j < rg[5 + g]; j++) {
      const p = j * 3;
      const ro = Math.hypot(pos[p] - oc[0], pos[p + 1] - oc[1], pos[p + 2] - oc[2]);
      const rn = Math.hypot(pos[p] - own[0], pos[p + 1] - own[1], pos[p + 2] - own[2]);
      const ratio = gasRho(other, ro) / gasRho(g, Math.min(rn, 2 * HALOS[g].rc));
      if (ratio < 1e-3) {
        continue;
      }
      const dx = vel[p] - ov[0];
      const dy = vel[p + 1] - ov[1];
      const dz = vel[p + 2] - ov[2];
      const sp = Math.sqrt(dx * dx + dy * dy + dz * dz);
      // solved for the end of the step, so it cannot overshoot
      const keep = dt > 0 ? 1 / (1 + s * ratio * sp * dt) : 1 - s * ratio * sp * dt;
      vel[p] = ov[0] + dx * keep;
      vel[p + 1] = ov[1] + dy * keep;
      vel[p + 2] = ov[2] + dz * keep;
    }
  }
}

/** The fitted view: rows turning the model's frame to the sky's east, north and away from us. */
export const VIEW: number[][] = [
  [0.946, 0.2826, 0.1588],
  [-0.283, 0.9589, -0.0208],
  [-0.1581, -0.0253, 0.9871],
];

export function viewMatrix(): number[][] {
  return VIEW;
}

export { G, KMS };
