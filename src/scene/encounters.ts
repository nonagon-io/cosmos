// The galaxy encounters the app runs as restricted N-body models, in a form both the page and the worker use
import * as ant from './antennae.sim';
import * as bc from './bullet.sim';
import * as cw from './cartwheel.sim';
import * as sq from './quintet.sim';

export interface EncounterSim {
  /** When the stars start and the step, Myr, on the model's own clock, and now on it. */
  from: number;
  dt: number;
  now: number;
  /** How the galaxies' middles are weighted into the point that stays where the app puts the region, at every
   * time: the middle between the Antennae, or the Cartwheel itself, so it stays in view as the others come and go. */
  anchor: number[];
  /** The galaxies' paths every step from `from` to `to`, in whatever form `stars` and `step` take them. */
  orbit(to: number): Float64Array;
  /** Each galaxy's middle part way through step `at`. */
  centres(track: Float64Array, at: number): number[][];
  /** The disk stars at `from`, which galaxy each is in, and how far from its middle it started. */
  stars(
    track: Float64Array,
    count: number,
  ): { pos: Float64Array; vel: Float64Array; gal: Uint8Array; r0: Float32Array };
  step(track: Float64Array, k: number, dir: 1 | -1, pos: Float64Array, vel: Float64Array): void;
  /** Rows turning the model's frame to the sky's east, north and away from us. */
  view(): number[][];
}

const antennae: EncounterSim = {
  from: ant.SETUP.from,
  dt: ant.SETUP.dt,
  now: ant.NOW,
  anchor: [0.5, 0.5],
  orbit: (to) => ant.orbit(ant.SETUP, to),
  centres: (sep, at) => split(sep, at, [0.5, -0.5]),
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
  anchor: [1, 0],
  orbit: (to) => cw.orbit(cw.SETUP, to),
  centres: (sep, at) => split(sep, at, cw.shares(cw.SETUP)),
  stars(sep, count) {
    const st = cw.disk(cw.SETUP, sep, count, 3);
    return { ...st, gal: new Uint8Array(count) };
  },
  step: (sep, k, dir, pos, vel) => cw.stepStars(cw.SETUP, sep, k, dir, pos, vel),
  view: cw.viewMatrix,
};

/** Two galaxies' middles at their shares of the separation, part way through step `at`. */
function split(sep: Float64Array, at: number, shares: number[]) {
  const k = Math.max(0, Math.min(sep.length / 3 - 2, Math.floor(at)));
  const u = at - k;
  const s = [0, 1, 2].map((c) => (1 - u) * sep[k * 3 + c] + u * sep[k * 3 + 3 + c]);
  return shares.map((h) => s.map((x) => h * x));
}

const quintet: EncounterSim = {
  from: sq.FROM,
  dt: sq.DT,
  now: 0,
  // NGC 7319, the biggest, which moves least
  anchor: [1, 0, 0, 0],
  orbit: sq.orbit,
  centres: sq.centres,
  stars: (track, count) => sq.stars(track, count, 7319),
  step: sq.stepStars,
  view: sq.viewMatrix,
};

const bullet: EncounterSim = {
  from: bc.SETUP.from,
  dt: bc.SETUP.dt,
  now: 0,
  anchor: [1, 0],
  orbit: bc.orbit,
  centres: bc.centres,
  stars: (track, count) => bc.stars(track, count, 657),
  step: bc.stepStars,
  view: bc.viewMatrix,
};

export const ENCOUNTERS = { antennae, cartwheel, 'stephans-quintet': quintet, 'bullet-cluster': bullet };
export type EncounterId = keyof typeof ENCOUNTERS;
