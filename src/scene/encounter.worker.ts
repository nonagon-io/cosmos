// Runs an encounter's stars from its start to the end of the timeline once, and hands back where they are every so
// often, for the page to step on from
import { ENCOUNTERS, type EncounterId } from './encounters';

export interface EncounterStart {
  model: EncounterId;
  stars: number;
  /** The span of the timeline, Myr either side of now, and how far apart the states it keeps. */
  range: number;
  every: number;
}

export interface EncounterKept {
  /** The orbit step each state is at, and the stars' positions then velocities, three each, for each state. */
  steps: number[];
  states: Float32Array[];
  gal: Uint8Array;
  /** Where each star started in its own disk, kpc from its middle, for its colour. */
  r0: Float32Array;
  /** Whether all the states are in, or only those up to now, sent ahead so the stars show sooner. */
  done: boolean;
}

self.onmessage = (e: MessageEvent<EncounterStart>) => {
  const { model, stars, range, every } = e.data;
  const m = ENCOUNTERS[model];
  const sep = m.orbit(m.now + range + 1);
  const st = m.stars(sep, stars);
  const n = st.gal.length;
  const first = Math.round((m.now - range - m.from) / m.dt);
  const last = Math.round((m.now + range - m.from) / m.dt);
  const gap = Math.round(every / m.dt);
  const steps: number[] = [];
  const states: Float32Array[] = [];
  const now = Math.round((m.now - m.from) / m.dt);
  for (let k = 0; k <= last; k++) {
    if (k === now) {
      // copies, as the rest are handed over at the end
      const ahead: EncounterKept = {
        steps: [...steps, k],
        states: [...states.map((f) => f.slice()), Float32Array.from([...st.pos, ...st.vel])],
        gal: st.gal.slice(),
        r0: st.r0.slice(),
        done: false,
      };
      (self as unknown as Worker).postMessage(ahead);
    }
    if (k >= first && (k - first) % gap === 0) {
      const f = new Float32Array(n * 6);
      f.set(st.pos, 0);
      f.set(st.vel, n * 3);
      steps.push(k);
      states.push(f);
    }
    if (k < last) {
      m.step(sep, k, 1, st.pos, st.vel);
    }
  }
  const out: EncounterKept = { steps, states, gal: st.gal, r0: st.r0, done: true };
  (self as unknown as Worker).postMessage(out, [...states.map((f) => f.buffer), st.gal.buffer, st.r0.buffer]);
};
