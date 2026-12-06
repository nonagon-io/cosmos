// The galaxy encounters the app runs as restricted N-body models, in a form both the page and the worker use
import * as ant from './antennae.sim';
import * as cw from './cartwheel.sim';

export interface EncounterSim {
  /** When the stars start and the step, Myr, on the model's own clock, and now on it. */
  from: number;
  dt: number;
  now: number;
  /** Where each galaxy's middle is, as a share of the separation. */
  shares: [number, number];
  /** The share of the separation that stays where the app puts the region, at every time: the middle between the
   * two, or the Cartwheel itself, so it stays in view as the intruder comes and goes. */
  anchor: number;
  /** The separation every step from `from` to `to`, x, y, z each. */
  orbit(to: number): Float64Array;
  /** The disk stars at `from`, which galaxy each is in, and how far from its middle it started. */
  stars(
    sep: Float64Array,
    count: number,
  ): { pos: Float64Array; vel: Float64Array; gal: Uint8Array; r0: Float32Array };
  step(sep: Float64Array, k: number, dir: 1 | -1, pos: Float64Array, vel: Float64Array): void;
  /** Rows turning the model's frame to the sky's east, north and away from us. */
  view(): number[][];
}

const antennae: EncounterSim = {
  from: ant.SETUP.from,
  dt: ant.SETUP.dt,
  now: ant.NOW,
  shares: [0.5, -0.5],
  anchor: 0,
  orbit: (to) => ant.orbit(ant.SETUP, to),
  stars(sep, count) {
    const st = ant.disks(ant.SETUP, sep, count / 2, 4038);
    const r0 = new Float32Array(st.gal.length);
    for (let j = 0; j < r0.length; j++) {
      const g = st.gal[j] ? -0.5 : 0.5;
      r0[j] = Math.hypot(
        st.pos[j * 3] - g * sep[0],
        st.pos[j * 3 + 1] - g * sep[1],
        st.pos[j * 3 + 2] - g * sep[2],
      );
    }
    return { ...st, r0 };
  },
  step: (sep, k, dir, pos, vel) => ant.stepStars(ant.SETUP, sep, k, dir, pos, vel),
  view: ant.viewMatrix,
};

const cartwheel: EncounterSim = {
  from: cw.SETUP.from,
  dt: cw.SETUP.dt,
  now: cw.NOW,
  shares: cw.shares(cw.SETUP),
  anchor: cw.shares(cw.SETUP)[0],
  orbit: (to) => cw.orbit(cw.SETUP, to),
  stars(sep, count) {
    const st = cw.disk(cw.SETUP, sep, count, 3);
    return { ...st, gal: new Uint8Array(count) };
  },
  step: (sep, k, dir, pos, vel) => cw.stepStars(cw.SETUP, sep, k, dir, pos, vel),
  view: cw.viewMatrix,
};

export const ENCOUNTERS = { antennae, cartwheel };
export type EncounterId = keyof typeof ENCOUNTERS;
