// Runs the Antennae's stars from before the first pass to the end of the timeline once, and hands back where they
// are every so often, for the page to step on from
import { disks, NOW, orbit, SETUP, stepStars } from './antennae.sim';

export interface AntennaeStart {
  perGalaxy: number;
  /** The span of the timeline, Myr either side of now, and how far apart the states it keeps. */
  range: number;
  every: number;
}

export interface AntennaeKept {
  /** The orbit step each state is at, and the stars' positions then velocities, three each, for each state. */
  steps: number[];
  states: Float32Array[];
  gal: Uint8Array;
  /** Where each star started in its own disk, kpc from its middle, for its colour. */
  r0: Float32Array;
}

self.onmessage = (e: MessageEvent<AntennaeStart>) => {
  const { perGalaxy, range, every } = e.data;
  const s = SETUP;
  const sep = orbit(s, NOW + range + 1);
  const st = disks(s, sep, perGalaxy, 4038);
  const n = st.gal.length;
  const r0 = new Float32Array(n);
  for (let j = 0; j < n; j++) {
    const g = st.gal[j] ? -0.5 : 0.5;
    r0[j] = Math.hypot(
      st.pos[j * 3] - g * sep[0],
      st.pos[j * 3 + 1] - g * sep[1],
      st.pos[j * 3 + 2] - g * sep[2],
    );
  }
  const first = Math.round((NOW - range - s.from) / s.dt);
  const last = Math.round((NOW + range - s.from) / s.dt);
  const gap = Math.round(every / s.dt);
  const steps: number[] = [];
  const states: Float32Array[] = [];
  for (let k = 0; k <= last; k++) {
    if (k >= first && (k - first) % gap === 0) {
      const f = new Float32Array(n * 6);
      f.set(st.pos, 0);
      f.set(st.vel, n * 3);
      steps.push(k);
      states.push(f);
    }
    if (k < last) {
      stepStars(s, sep, k, 1, st.pos, st.vel);
    }
  }
  const out: AntennaeKept = { steps, states, gal: st.gal, r0 };
  (self as unknown as Worker).postMessage(out, [...states.map((f) => f.buffer), st.gal.buffer, r0.buffer]);
};
