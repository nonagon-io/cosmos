/** How each of the four galaxies' stars start, in the paper's order: the Milky Way, Andromeda, the LMC, Triangulum. */
export interface Setup {
  n: number;
  /** the disk's scale length and edge, kpc, and its stars' spread above and below */
  rd: number;
  cut: number;
  hz: number;
  /** the share of the stars in a bulge, and its Hernquist scale, kpc */
  bulge: number;
  ab: number;
  /** the stars and gas as one Hernquist sphere of scale `a`, its mass set by the circular speed `v` (km/s) at `r` */
  a: number;
  v: number;
  r: number;
}

// disks and bulges as quasar.ts and magellanic.ts draw them; circular speeds: the Milky Way's at the Sun (Eilers
// et al. 2019), Andromeda's 10.5 kpc out (Corbelli et al. 2010), the LMC's (van der Marel & Kallivayalil 2014),
// Triangulum's (Corbelli et al. 2014)
export const SETUPS: Setup[] = [
  { n: 16000, rd: 2.6, cut: 15, hz: 0.3, bulge: 0.15, ab: 0.34, a: 1.5, v: 233, r: 8.122 },
  { n: 20000, rd: 5.3, cut: 25, hz: 0.6, bulge: 0.25, ab: 0.55, a: 2.5, v: 248, r: 10.5 },
  { n: 3000, rd: 1.4, cut: 6, hz: 0.4, bulge: 0, ab: 0, a: 0.8, v: 76, r: 3 },
  { n: 5000, rd: 1.82, cut: 8.6, hz: 0.3, bulge: 0.05, ab: 0.19, a: 1, v: 120, r: 6 },
];

/**
 * The Sagittarius dwarf and its stream as Vasiliev, Belokurov & Erkal 2021's model has them now, from sagittarius.ts's
 * frames (`count` particles, `frames` of them `step` Myr apart from `from`, heliocentric galactic in `unit` kpc):
 * every `every`th particle, where it is and how it moves in the Galaxy's frame from the frames either side, and
 * the middle of what is still bound (`strip` 0) and how that moves (`core`, its path from now).
 */
export function sgrNow(
  m: {
    count: number;
    from: number;
    step: number;
    frames: number;
    unit: number;
    core: number[][];
    strip: number[];
  },
  f: Int16Array,
  every: number,
) {
  const now = Math.round(-m.from / m.step);
  const at = (frame: number, i: number, k: number) => f[(frame * m.count + i) * 3 + k] * m.unit;
  const picked: number[] = [];
  for (let i = 0; i < m.count; i += every) {
    picked.push(i);
  }
  const pos = new Float64Array(picked.length * 3);
  const vel = new Float64Array(picked.length * 3);
  picked.forEach((i, j) => {
    for (let k = 0; k < 3; k++) {
      pos[j * 3 + k] = at(now, i, k);
      vel[j * 3 + k] = (at(now + 1, i, k) - at(now - 1, i, k)) / (2 * m.step);
    }
  });
  const core = [0, 0, 0] as [number, number, number];
  let bound = 0;
  m.strip.forEach((s, i) => {
    if (s === 0) {
      bound++;
      for (let k = 0; k < 3; k++) {
        core[k] += at(now, i, k);
      }
    }
  });
  const coreVel = [0, 1, 2].map((k) => (m.core[now + 1][k] - m.core[now - 1][k]) / (2 * m.step)) as [
    number,
    number,
    number,
  ];
  return { pos, vel, core: core.map((c) => c / bound) as [number, number, number], coreVel };
}

/**
 * How much of the Sagittarius dwarf's mass is left `myr` from now on the future. The model keeps no track of what
 * is torn off it, so it is let go smoothly by the time its stars there are spread tens of kpc from its middle,
 * some 2 billion years on.
 */
export function sgrLeft(myr: number) {
  const x = Math.min(1, Math.max(0, myr / 2000));
  return 1 - x * x * (3 - 2 * x);
}
