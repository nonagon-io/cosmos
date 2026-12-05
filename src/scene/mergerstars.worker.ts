/**
 * The stars of the Local Group's four big galaxies through its next ten billion years, as test particles: each
 * starts on a near circular orbit in its own galaxy, then feels the pull of all four as they move along the
 * future the app shows, run again here at the 1 Myr step of scripts/local-group-future.ts. The stars pull on
 * nothing, not even each other, the way Toomre & Toomre (1972) first showed tidal tails.
 *
 * The Sagittarius dwarf and its stream go along too, from where Vasiliev, Belokurov & Erkal 2021's N-body model
 * has them now (sagittarius.ts): what is left of the dwarf a Plummer sphere going round the Milky Way, its stars
 * and the stream's test particles like the rest.
 */
import { END, fromSky, G, Halo, KMS, R_SUN, run, type Start, tipUp, type V3 } from '../astro/lgdynamics';
import { SETUPS, sgrLeft } from './mergerstars.setup';

export interface StartJson {
  m: number[];
  c: number[];
  pos: V3[];
  vel: V3[];
}

export type ToWorker =
  | {
      type: 'init';
      key: string;
      start: StartJson;
      /** each galaxy's spin in the paper's frame, after the Milky Way, whose is the Sun's */
      spins: (V3 | null)[];
      /** the paper's frame in kpc to the scene's ecliptic AU, row by row */
      toScene: number[];
      /** the Sagittarius dwarf's stars and stream now, heliocentric galactic kpc and kpc/Myr in the Galaxy's
       * frame, and its middle and how it moves */
      sgr: { pos: Float64Array; vel: Float64Array; core: V3; coreVel: V3 } | null;
    }
  | { type: 'at'; t: number };

export interface PathReply {
  type: 'path';
  key: string;
  /** every Myr, `Reply.moved` */
  moved: Float32Array;
  /** every Myr, `Reply.tide` */
  tide: Float32Array;
}

export interface Reply {
  type: 'stars';
  key: string;
  /** Myr */
  t: number;
  /** each star from the Milky Way's centre, in scene AU, the Sun first */
  pos: Float32Array;
  /** how far Andromeda, the LMC and Triangulum have moved from the Milky Way since now, then the Milky Way in the
   * Local Group's frame, then the Sagittarius dwarf from the Milky Way, scene AU */
  moved: Float64Array;
  /** how far the Sun is from the Milky Way's centre, kpc */
  sunKpc: number;
  /** for each galaxy, the strongest tide it has felt so far, as a share of its own pull at its edge: 1 once
   * merged away */
  tide: Float64Array;
}

const GAL = SETUPS.length;
const DTS = 2;
// a whole state kept every so often, to go back to on the timeline
const KEEP = 500;
const SOFT2 = 0.01;
const mu = (x: number) => Math.log(1 + x) - x / (1 + x);

let key = '';
let n = 0;
// where each galaxy's pull comes from every Myr
let centre = new Float64Array(0);
// each galaxy's own NFW halo as it starts, m/mu(c) and the scale radius: two merged pull as both together
const halo = new Float64Array(GAL * 2);
// The paper merges two galaxies when they come within 20 kpc, at once, at their centre of mass. Stars can't take
// their galaxy's middle jumping 10 kpc: it flings out half of them. So for the stars each galaxy is eased from where
// it was into the merged one over this many Myr
const EASE = 300;
const bary = new Float64Array(GAL);
// What is left of the Sagittarius dwarf, some 400 million suns all told (Vasiliev & Belokurov 2020), as a Plummer
// sphere of a made-up 1 kpc, let go as its stars are torn away (sgrLeft); no dynamical friction slows it
const SGR_MASS = 4e8;
const SGR_A2 = 1;
let sgrC = new Float64Array(0);
let sgrN = 0;
// the strongest tide each galaxy has felt so far, as a share of its own pull at its edge
let tide = new Float64Array(0);
let x = new Float64Array(0);
let v = new Float64Array(0);
let acc = new Float64Array(0);
let t = 0;
let kept = new Map<number, Float32Array>();
let toScene: number[] = [];
let wanted: number | null = null;
let wake: (() => void) | null = null;

// the pull at (px, py, pz) of the four galaxies at `at`, and of the Sagittarius dwarf unless `sgr` is false
function pull(px: number, py: number, pz: number, at: number, out: Float64Array, i3: number, sgr = true) {
  const c = at * GAL;
  let ax = 0;
  let ay = 0;
  let az = 0;
  for (let g = 0; g < GAL; g++) {
    const o = (c + g) * 3;
    const dx = px - centre[o];
    const dy = py - centre[o + 1];
    const dz = pz - centre[o + 2];
    const r2 = dx * dx + dy * dy + dz * dz + SOFT2;
    const r = Math.sqrt(r2);
    const xr = r / halo[g * 2 + 1];
    let m = halo[g * 2] * (Math.log(1 + xr) - xr / (1 + xr));
    const ra = r + SETUPS[g].a;
    m += (bary[g] * r2) / (ra * ra);
    const f = (G * m) / (r2 * r);
    ax -= f * dx;
    ay -= f * dy;
    az -= f * dz;
  }
  if (sgr && sgrN > 0) {
    const o = at * 3;
    const dx = px - sgrC[o];
    const dy = py - sgrC[o + 1];
    const dz = pz - sgrC[o + 2];
    const q = dx * dx + dy * dy + dz * dz + SGR_A2;
    const f = (G * SGR_MASS * sgrLeft(at)) / (q * Math.sqrt(q));
    ax -= f * dx;
    ay -= f * dy;
    az -= f * dz;
  }
  out[i3] = ax;
  out[i3 + 1] = ay;
  out[i3 + 2] = az;
}

function accel(at: number, out: Float64Array) {
  for (let s = 0; s < n; s++) {
    const i3 = s * 3;
    pull(x[i3], x[i3 + 1], x[i3 + 2], at, out, i3);
  }
}

// one step on, or with `dir` -1 one back: the leapfrog runs backwards as well as forwards, so going back a little
// on the timeline costs no more than going on
function step(dir = 1) {
  const dt = DTS * dir;
  const h = dt / 2;
  for (let i = 0; i < 3 * n; i++) {
    v[i] += acc[i] * h;
    x[i] += v[i] * dt;
  }
  t += dt;
  accel(t, acc);
  for (let i = 0; i < 3 * n; i++) {
    v[i] += acc[i] * h;
  }
  if (dir > 0 && t % KEEP === 0 && !kept.has(t)) {
    const s = new Float32Array(6 * n);
    s.set(x);
    s.set(v, 3 * n);
    kept.set(t, s);
  }
}

// the state last sent, kept while the worker runs on ahead with nothing asked, so the next time asked for, a little
// later as when playing, goes on from it, not back from the last state kept every KEEP Myr
let held: Float64Array | null = null;
let heldT = -1;
let sentT = -1;

function hold() {
  held ??= new Float64Array(6 * n);
  held.set(x);
  held.set(v, 3 * n);
  heldT = t;
}

function restoreHeld() {
  const s = held as Float64Array;
  x.set(s.subarray(0, 3 * n));
  v.set(s.subarray(3 * n));
  t = heldT;
  accel(t, acc);
}

function restore(at: number) {
  const s = kept.get(at) as Float32Array;
  for (let i = 0; i < 3 * n; i++) {
    x[i] = s[i];
    v[i] = s[3 * n + i];
  }
  t = at;
  accel(t, acc);
}

function init(msg: Extract<ToWorker, { type: 'init' }>) {
  key = msg.key;
  toScene = msg.toScene;
  const st: Start = {
    halos: msg.start.m.map((m, i) => new Halo(m, msg.start.c[i])),
    pos: msg.start.pos.map((p) => [...p] as V3),
    vel: msg.start.vel.map((p) => [...p] as V3),
  };
  centre = new Float64Array((END + 1) * GAL * 3);
  const halo0 = st.halos.map((h) => new Halo(h.m, h.c));
  halo0.forEach((h, g) => {
    halo[g * 2] = h.m / mu(h.c);
    halo[g * 2 + 1] = h.rs;
  });
  let vel0: V3[] = [];
  tide = new Float64Array((END + 1) * GAL);
  const jumps: { at: number; by: V3[] }[] = [];
  let alive = GAL;
  let mass = st.halos.map((h) => h.m);
  run(st, [], (at, pos, vel, halos, before) => {
    const left = halos.filter((h) => h.m > 0).length;
    if (left < alive) {
      alive = left;
      jumps.push({ at, by: before.map((b, g) => [0, 1, 2].map((k) => b[k] - pos[g][k]) as V3) });
    }
    for (let g = 0; g < GAL; g++) {
      let off = 0;
      for (let k = 0; k < 3; k++) {
        off = 0;
        for (const j of jumps) {
          off += j.by[g][k] * Math.exp(-(at - j.at) / EASE);
        }
        centre[(at * GAL + g) * 3 + k] = pos[g][k] + off;
      }
    }
    if (at === 0) {
      vel0 = vel.map((p) => [...p] as V3);
    }
    for (let g = 0; g < GAL; g++) {
      let most = at > 0 ? tide[(at - 1) * GAL + g] : 0;
      // merged away, or taken another in, as the LMC into the Milky Way: no longer the disk it started as
      if (halos[g].m <= 0 || halos[g].m > mass[g] * 1.001) {
        most = Math.max(most, 1);
      }
      for (let h = 0; h < GAL; h++) {
        if (h !== g && halos[h].m > 0 && halos[g].m > 0) {
          const d = Math.hypot(pos[h][0] - pos[g][0], pos[h][1] - pos[g][1], pos[h][2] - pos[g][2]);
          most = Math.max(most, ((halos[h].m / d ** 3) * SETUPS[g].cut ** 3) / halos[g].m);
        }
      }
      tide[at * GAL + g] = most;
    }
    mass = halos.map((h) => h.m);
  });
  const own = (g: number, r: number) => halo0[g].m * (mu(r / halo0[g].rs) / mu(halo0[g].c));
  for (let g = 0; g < GAL; g++) {
    const s = SETUPS[g];
    const need = ((s.v * KMS) ** 2 * s.r) / G - own(g, s.r);
    bary[g] = Math.max(0, (need * (s.r + s.a) ** 2) / s.r ** 2);
  }
  const vc = (g: number, r: number) =>
    Math.sqrt((G * (own(g, r) + (bary[g] * r * r) / (r + SETUPS[g].a) ** 2)) / r);

  let seed = 0x9e3779b9;
  const rand = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return ((seed >>> 0) + 0.5) / 4294967296;
  };
  const gauss = () => Math.sqrt(-2 * Math.log(rand())) * Math.cos(2 * Math.PI * rand());

  // the Sagittarius dwarf's middle, run on round the galaxies by itself
  const sg = msg.sgr;
  sgrN = sg ? sg.pos.length / 3 : 0;
  sgrC = new Float64Array((END + 1) * 3);
  const toPaper = (h: number[]): V3 => tipUp([h[0] - R_SUN, h[1], h[2]]);
  const velPaper = (u: number[]): V3 => {
    const w = tipUp([u[0], u[1], u[2]]);
    return [w[0] + vel0[0][0], w[1] + vel0[0][1], w[2] + vel0[0][2]];
  };
  if (sg) {
    const p = toPaper(sg.core);
    const u = velPaper(sg.coreVel);
    const a = new Float64Array(3);
    sgrC.set(p, 0);
    pull(p[0], p[1], p[2], 0, a, 0, false);
    for (let at = 1; at <= END; at++) {
      for (let k = 0; k < 3; k++) {
        u[k] += a[k] / 2;
        p[k] += u[k];
      }
      pull(p[0], p[1], p[2], at, a, 0, false);
      for (let k = 0; k < 3; k++) {
        u[k] += a[k] / 2;
      }
      sgrC.set(p, at * 3);
    }
  }

  n = 1 + SETUPS.reduce((a, s) => a + s.n, 0) + sgrN;
  x = new Float64Array(3 * n);
  v = new Float64Array(3 * n);
  acc = new Float64Array(3 * n);
  // the Sun, where it is and how it moves now
  const sun = fromSky(0, 0, 0, 0, 0, 0);
  x.set(sun.pos, 0);
  v.set(
    sun.vel.map((u, k) => u * KMS + vel0[0][k]),
    0,
  );
  const l = [
    sun.pos[1] * sun.vel[2] - sun.pos[2] * sun.vel[1],
    sun.pos[2] * sun.vel[0] - sun.pos[0] * sun.vel[2],
    sun.pos[0] * sun.vel[1] - sun.pos[1] * sun.vel[0],
  ];
  const spins: V3[] = [l as V3, ...msg.spins.slice(1).map((s) => s ?? ([0, 0, 1] as V3))];
  let at = 3;
  for (let g = 0; g < GAL; g++) {
    const s = SETUPS[g];
    const L = unitOf(spins[g]);
    // two directions in the disk's plane
    const e1 = unitOf(Math.abs(L[0]) < 0.9 ? cross3(L, [1, 0, 0]) : cross3(L, [0, 1, 0]));
    const e2 = cross3(L, e1);
    const c0 = centre.subarray(g * 3, g * 3 + 3);
    for (let i = 0; i < s.n; i++) {
      let p: V3;
      let u: V3;
      if (rand() < s.bulge) {
        let r = Number.POSITIVE_INFINITY;
        while (r > 10 * s.ab) {
          const q = Math.sqrt(rand());
          r = (s.ab * q) / (1 - q);
        }
        const z = 2 * rand() - 1;
        const ph = 2 * Math.PI * rand();
        const w = Math.sqrt(1 - z * z);
        p = [r * w * Math.cos(ph), r * w * Math.sin(ph), r * z];
        const sig = 0.55 * vc(g, Math.max(r, 0.05));
        u = [gauss() * sig, gauss() * sig, gauss() * sig];
      } else {
        let r = Number.POSITIVE_INFINITY;
        while (r > s.cut) {
          r = -s.rd * Math.log(rand() * rand());
        }
        const ph = 2 * Math.PI * rand();
        const z = gauss() * s.hz;
        const cs = Math.cos(ph);
        const sn = Math.sin(ph);
        p = [0, 1, 2].map((k) => r * (cs * e1[k] + sn * e2[k]) + z * L[k]) as V3;
        const w = vc(g, r);
        const along = w * (1 + 0.07 * gauss());
        const out = 0.1 * w * gauss();
        const up = 0.07 * w * gauss();
        u = [0, 1, 2].map(
          (k) => along * (-sn * e1[k] + cs * e2[k]) + out * (cs * e1[k] + sn * e2[k]) + up * L[k],
        ) as V3;
      }
      for (let k = 0; k < 3; k++) {
        x[at + k] = c0[k] + p[k];
        v[at + k] = vel0[g][k] + u[k];
      }
      at += 3;
    }
  }
  for (let i = 0; sg && i < sgrN; i++) {
    const i3 = i * 3;
    x.set(toPaper([sg.pos[i3], sg.pos[i3 + 1], sg.pos[i3 + 2]]), at);
    v.set(velPaper([sg.vel[i3], sg.vel[i3 + 1], sg.vel[i3 + 2]]), at);
    at += 3;
  }
  t = 0;
  kept = new Map();
  held = null;
  heldT = -1;
  sentT = -1;
  accel(0, acc);
  const s0 = new Float32Array(6 * n);
  s0.set(x);
  s0.set(v, 3 * n);
  kept.set(0, s0);
}

function unitOf(a: number[]): V3 {
  const l = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / l, a[1] / l, a[2] / l];
}
function cross3(a: number[], b: number[]): V3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

const MOVED = 15;
// how near the time asked for, Myr, the stars are shown on their way to it
const NEAR = 50;

/**
 * Into `out` at `o`, how far Andromeda, the LMC and Triangulum, as the app names its bodies, have moved from the
 * Milky Way since now at `when`; then the Milky Way itself; then the Sagittarius dwarf from it. Scene AU.
 */
function movedAt(when: number, out: Float32Array | Float64Array, o: number) {
  const m = toScene;
  const at = (g: number, w: number, k: number) => centre[(w * GAL + g) * 3 + k];
  [1, 2, 3, 0].forEach((g, j) => {
    const d = [0, 1, 2].map((k) =>
      g === 0 ? at(0, when, k) - at(0, 0, k) : at(g, when, k) - at(0, when, k) - (at(g, 0, k) - at(0, 0, k)),
    );
    for (let r = 0; r < 3; r++) {
      out[o + j * 3 + r] = m[r * 3] * d[0] + m[r * 3 + 1] * d[1] + m[r * 3 + 2] * d[2];
    }
  });
  const s = [0, 1, 2].map((k) => sgrC[when * 3 + k] - at(0, when, k) - (sgrC[k] - at(0, 0, k)));
  for (let r = 0; r < 3; r++) {
    out[o + 12 + r] = m[r * 3] * s[0] + m[r * 3 + 1] * s[1] + m[r * 3 + 2] * s[2];
  }
}

// The galaxies' paths are all worked out at the start, so where each is at any time goes at once, every Myr, and
// the page places them straight away, as it does everything else, whatever the stars have got to
function sendPath() {
  const moved = new Float32Array((END + 1) * MOVED);
  for (let w = 0; w <= END; w++) {
    movedAt(w, moved, w * MOVED);
  }
  const tides = new Float32Array(tide);
  const out: PathReply = { type: 'path', key, moved, tide: tides };
  self.postMessage(out, { transfer: [moved.buffer, tides.buffer] });
}

function reply() {
  const m = toScene;
  const c = t * GAL * 3;
  const mx = centre[c];
  const my = centre[c + 1];
  const mz = centre[c + 2];
  const pos = new Float32Array(3 * n);
  for (let i = 0; i < 3 * n; i += 3) {
    const dx = x[i] - mx;
    const dy = x[i + 1] - my;
    const dz = x[i + 2] - mz;
    pos[i] = m[0] * dx + m[1] * dy + m[2] * dz;
    pos[i + 1] = m[3] * dx + m[4] * dy + m[5] * dz;
    pos[i + 2] = m[6] * dx + m[7] * dy + m[8] * dz;
  }
  const moved = new Float64Array(MOVED);
  movedAt(t, moved, 0);
  sentT = t;
  const sunKpc = Math.hypot(x[0] - mx, x[1] - my, x[2] - mz);
  const out: Reply = { type: 'stars', key, t, pos, moved, sunKpc, tide: tide.slice(t * GAL, t * GAL + GAL) };
  self.postMessage(out, { transfer: [pos.buffer, moved.buffer] });
}

const chan = new MessageChannel();
chan.port1.onmessage = () => wake?.();
const pause = () =>
  new Promise<void>((r) => {
    wake = r;
    chan.port2.postMessage(0);
  });
let idle: (() => void) | null = null;

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const msg = e.data;
  if (msg.type === 'init') {
    init(msg);
    sendPath();
    wanted = 0;
  } else {
    wanted = Math.max(0, Math.min(END, Math.round(msg.t / DTS) * DTS));
  }
  idle?.();
};

async function loop() {
  for (;;) {
    if (n === 0) {
      await new Promise<void>((r) => {
        idle = r;
      });
      continue;
    }
    if (wanted !== null) {
      const goal = wanted;
      // start from whichever is fewest steps from the goal, either way: where it is, the state last sent, or one kept
      let best = Math.abs(goal - t);
      let start: (() => void) | null = null;
      if (heldT >= 0 && Math.abs(goal - heldT) < best) {
        best = Math.abs(goal - heldT);
        start = restoreHeld;
      }
      for (const k of kept.keys()) {
        if (Math.abs(goal - k) < best) {
          best = Math.abs(goal - k);
          start = () => restore(k);
        }
      }
      start?.();
      const dir = goal > t ? 1 : -1;
      while (t !== goal && wanted === goal) {
        for (let i = 0; i < 5 && t !== goal; i++) {
          step(dir);
        }
        await pause();
      }
      // playing, the time asked for moves on every frame before it is quite reached, so the stars never showed and
      // stood still: so near it, whatever there is goes, if it is on the way from what is shown. A long way off,
      // as when the needle is dragged, nothing on the way is shown
      const next = wanted;
      if (
        next !== null &&
        next !== goal &&
        t !== sentT &&
        Math.abs(next - t) <= NEAR &&
        (t - sentT) * (next - t) >= 0
      ) {
        reply();
      }
      if (wanted === goal && t === goal) {
        reply();
        wanted = null;
      }
      continue;
    }
    // with nothing asked, keep going to have a state kept all the way along
    const top = Math.max(...kept.keys());
    if (top < END) {
      if (t === sentT && heldT !== t) {
        hold();
      }
      if (t < top) {
        restore(top);
      }
      for (let i = 0; i < 5 && t < END; i++) {
        step();
      }
      await pause();
      continue;
    }
    await new Promise<void>((r) => {
      idle = r;
    });
  }
}
loop();
