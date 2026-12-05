/**
 * The Local Group's next ten billion years, by the method of Sawala et al. 2025 (Nature Astronomy,
 * arXiv:2408.00064, Methods): the Milky Way, Andromeda, Triangulum and the Large Magellanic Cloud as point masses
 * with a 20 kpc softening, each in an NFW halo that drags on the smaller ones by Chandrasekhar's dynamical
 * friction, stepped by leapfrog in the centre-of-mass frame, merged when two come within 20 kpc. Every
 * measurement of their Extended Data Table 1 is drawn from a normal cut at two sigma, for each future.
 *
 * The Local Group's dwarfs go along as test particles, or with the galaxy they orbit (see `dwarfs`), which the
 * paper does not do.
 *
 * Writes public/data/lg-future.json and .bin: for the first SHOWN futures, where each galaxy is from where it is
 * now, every STEP, along the heliocentric galactic axes, and when it merges; how the three futures the app lets you
 * pick start, for it to run them again with stars; and lg-future-dwarfs.bin, the dwarfs in those three.
 *
 *   npx tsx scripts/local-group-future.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  dot,
  END,
  type Future,
  fromSky,
  Halo,
  KMS,
  mergedAt,
  norm,
  onAxes,
  R_SUN,
  run,
  STEP,
  type Start,
  scale,
  sub,
  type Tracer,
  tipBack,
  tipUp,
  unit,
  V_SUN,
  type V3,
} from '../src/astro/lgdynamics';

const DATA = join(import.meta.dirname, '..', 'public', 'data');

// kpc, million years and suns
const SAMPLES = 2500;
const SHOWN = 300;
// positions to the nearest 0.1 kpc, and the dwarfs, some of which go a long way, to 0.5
const UNIT = 0.1;
const DWARF_UNIT = 0.5;

// Extended Data Table 1: mass (1e10 suns), halo concentration, distance modulus, proper motion (µas/yr) and
// line-of-sight velocity (km/s), each ± its error; the sky positions are SIMBAD's
type Pm = [number, number];
interface Galaxy {
  id: string;
  mass: Pm;
  conc: Pm;
  sky?: { ra: number; dec: number; dmod: Pm; pmra: Pm; pmdec: Pm; vlos: Pm };
}
const GALAXIES: Galaxy[] = [
  { id: 'milky-way', mass: [100, 20], conc: [10, 2] },
  {
    id: 'andromeda',
    mass: [130, 40],
    conc: [10, 2],
    sky: {
      ra: 10.684708,
      dec: 41.26875,
      dmod: [24.407, 0.032],
      pmra: [48.9, 10.5],
      pmdec: [-36.9, 8.1],
      vlos: [-301, 1],
    },
  },
  {
    id: 'lmc',
    mass: [15, 5],
    conc: [10, 2],
    sky: {
      ra: 80.894167,
      dec: -69.756111,
      dmod: [18.477, 0.026],
      pmra: [1910, 20],
      pmdec: [229, 47],
      vlos: [262.2, 3.4],
    },
  },
  {
    id: 'triangulum',
    mass: [30, 10],
    conc: [10, 2],
    sky: {
      ra: 23.462042,
      dec: 30.660222,
      dmod: [24.67, 0.07],
      pmra: [31, 19],
      pmdec: [-29, 16],
      vlos: [-179.2, 1.8],
    },
  },
];

let seed = 0x2545f491;
const uniform = () => {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return (seed >>> 0) / 4294967296;
};
/** A value of `[mean, sigma]`, drawn from the normal cut at two sigma, or the mean itself. */
function sample([mean, sigma]: Pm, random: boolean) {
  while (random) {
    const z = Math.sqrt(-2 * Math.log(1 - uniform())) * Math.cos(2 * Math.PI * uniform());
    if (Math.abs(z) <= 2) {
      return mean + z * sigma;
    }
  }
  return mean;
}

function draw(random: boolean): Start {
  const halos: Halo[] = [];
  const pos: V3[] = [];
  const vel: V3[] = [];
  for (const g of GALAXIES) {
    halos.push(new Halo(sample(g.mass, random) * 1e10, sample(g.conc, random)));
    const s = g.sky;
    if (!s) {
      pos.push([0, 0, 0]);
      vel.push([0, 0, 0]);
      continue;
    }
    const kpc = 10 ** (sample(s.dmod, random) / 5 - 2);
    const at = fromSky(
      s.ra,
      s.dec,
      kpc,
      sample(s.pmra, random),
      sample(s.pmdec, random),
      sample(s.vlos, random),
    );
    pos.push(at.pos);
    vel.push(scale(at.vel, KMS));
  }
  return { halos, pos, vel };
}

const sgrA = fromSky(266.4051, -28.936175, R_SUN, 0, 0, 0);
console.log('Sgr A* lands at', sgrA.pos.map((x) => x.toFixed(3)).join(', '));
const m31 = draw(false);
console.log(
  'M31 at',
  m31.pos[1].map((x) => x.toFixed(1)).join(', '),
  'kpc, moving',
  m31.vel[1].map((x) => (x / KMS).toFixed(1)).join(', '),
  'km/s',
);

const likelyStart = draw(false);
const likely = run(likelyStart);
const starts: Start[] = [];
const futures: Future[] = [];
for (let s = 0; s < SAMPLES; s++) {
  starts.push(draw(true));
  futures.push(run(starts[s]));
}
const share = (a: number, b: number, by: number) =>
  futures.filter((f) => mergedAt(f, a, b) <= by).length / SAMPLES;
const median = (xs: number[]) => [...xs].sort((p, q) => p - q)[Math.floor(xs.length / 2)];
const when = (a: number, b: number) => median(futures.map((f) => mergedAt(f, a, b)).filter(Number.isFinite));
console.log(`MW and M31 merged within 10 Gyr: ${(share(0, 1, END) * 100).toFixed(1)}% (paper 54%)`);
console.log(
  `M33 into M31: ${(share(3, 1, END) * 100).toFixed(1)}% (paper ~86%), LMC into the MW: ${(share(2, 0, END) * 100).toFixed(1)}%`,
);
console.log(
  `median times, Gyr: MW-M31 ${(when(0, 1) / 1000).toFixed(2)} (paper 7.6), LMC ${(when(2, 0) / 1000).toFixed(2)} (1.3), M33 ${(when(3, 1) / 1000).toFixed(2)} (3.3)`,
);
const closest = (f: Future) => Math.min(...f.rel.map((r) => norm(r[1])).filter((d) => d > 0.5));
const gyr = (t: number) => (Number.isFinite(t) ? Math.round(t) / 1000 : null);
console.log(
  `most likely: LMC in at ${gyr(mergedAt(likely, 2, 0))}, M33 at ${gyr(mergedAt(likely, 3, 1))}, MW-M31 at ${gyr(mergedAt(likely, 0, 1))} Gyr`,
);

// a future to stand for each outcome, among those written out: of those that merge, the one merging nearest the
// middle time; of those that don't, the one whose closest pass is the middle one
const pool = futures.slice(0, SHOWN).map((f, i) => ({ f, i: i + 1 }));
const merging = pool.filter(({ f }) => Number.isFinite(mergedAt(f, 0, 1)));
const missing = pool.filter(({ f }) => !Number.isFinite(mergedAt(f, 0, 1)));
const nearest = (xs: typeof pool, key: (f: Future) => number, to: number) =>
  xs.reduce((b, x) => (Math.abs(key(x.f) - to) < Math.abs(key(b.f) - to) ? x : b)).i;
const merge = nearest(merging, (f) => mergedAt(f, 0, 1), median(merging.map(({ f }) => mergedAt(f, 0, 1))));
const miss = nearest(missing, closest, median(missing.map(({ f }) => closest(f))));
for (const [name, f] of [
  ['most likely', likely],
  ['merging', futures[merge - 1]],
  ['missing', futures[miss - 1]],
] as const) {
  const d = f.rel.map((r) => norm(r[1]));
  const passes = d
    .map((x, i) => [i * STEP, x] as const)
    .filter(([, x], i) => i > 0 && i < d.length - 1 && x > 0.5 && x < d[i - 1] && x <= d[i + 1]);
  console.log(
    `${name}: LMC ${gyr(mergedAt(f, 2, 0))}, M33 ${gyr(mergedAt(f, 3, 1))}, MW-M31 ${gyr(mergedAt(f, 0, 1))} Gyr; close passes ${passes.map(([t, x]) => `${t / 1000} Gyr ${x.toFixed(0)} kpc`).join(', ')}; at the end ${d[d.length - 1].toFixed(0)} kpc`,
  );
}

// The dwarfs the app draws (localgroup.json, from the same table). The Milky Way's and Andromeda's satellites
// ride with them, as the LMC's and Triangulum's do with those; their own orbits round them are not followed. The
// rest are test particles: from their measured line-of-sight speed, and their proper motion when it is known to
// better than 50 km/s across the sky, else moving straight toward or away from the Galaxy's centre, the usual
// guess; with no speed measured at all, at rest in the Galaxy's frame.
const LVDB = 'https://raw.githubusercontent.com/apace7/local_volume_database/v1.1.2/data/dwarf_all.csv';
const RIDE: Record<string, number> = { mw: 0, m_031: 1, lmc: 2, m_033: 3 };
const kinds = new Map<string, number>();
async function dwarfs() {
  const [head, ...lines] = (await (await fetch(LVDB)).text()).trim().split('\n');
  const keys = head.split(',');
  const num = (v: string | undefined) => {
    const x = v === undefined || v === '' ? Number.NaN : Number(v);
    return Number.isNaN(x) ? null : x;
  };
  const out: { name: string; ride: number | null; tracer: Tracer | null }[] = [];
  for (const line of lines) {
    const cells =
      line.match(/("([^"]|"")*"|[^,]*)(,|$)/g)?.map((c) => c.replace(/,$/, '').replace(/^"|"$/g, '')) ?? [];
    const row = Object.fromEntries(keys.map((k, i) => [k, cells[i]]));
    const kpc = num(row.distance);
    // picked as scripts/fetch-data.ts picks them, so the order is the same
    if (row.confirmed_real !== '1' || row.key === 'lmc' || row.key === 'smc' || !kpc || kpc > 3000) {
      continue;
    }
    if (row.host in RIDE) {
      out.push({ name: row.name, ride: RIDE[row.host], tracer: null });
      continue;
    }
    const ra = Number(row.ra);
    const dec = Number(row.dec);
    const vlos = num(row.vlos_systemic);
    const pmra = num(row.pmra);
    const pmdec = num(row.pmdec);
    const pmErr = Math.max(
      ...[row.pmra_em, row.pmra_ep, row.pmdec_em, row.pmdec_ep].map((v) => num(v) ?? Infinity),
    );
    const at = fromSky(ra, dec, kpc, 0, 0, 0);
    let vel: V3 = [0, 0, 0];
    const kind =
      vlos === null
        ? 'no speed'
        : pmra !== null && pmdec !== null && 4.74 * kpc * pmErr < 50
          ? 'measured'
          : 'radial';
    kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
    if (kpc > 1000) {
      kinds.set('past 1 Mpc', (kinds.get('past 1 Mpc') ?? 0) + 1);
    }
    if (kind === 'measured' && pmra !== null && pmdec !== null && vlos !== null) {
      vel = fromSky(ra, dec, kpc, pmra * 1000, pmdec * 1000, vlos).vel;
      console.log(`  measured: ${row.name}`);
    } else if (vlos !== null) {
      // along the line from the centre, at the speed that gives the line-of-sight speed seen
      const out = scale(at.pos, 1 / norm(at.pos));
      const sight = tipUp(onAxes(unit(ra, dec)));
      vel = scale(out, (vlos + dot(V_SUN, sight)) / dot(out, sight));
    }
    out.push({ name: row.name, ride: null, tracer: { pos: at.pos, vel: scale(vel, KMS) } });
  }
  return out;
}
const lg = await dwarfs();
const drawn = JSON.parse(readFileSync(join(DATA, 'localgroup.json'), 'utf8')) as [string][];
if (drawn.length !== lg.length || drawn.some((r, i) => r[0] !== lg[i].name)) {
  throw new Error('localgroup.json is not the table read here; run npm run fetch-data first');
}
const tracers = lg.flatMap((d) => (d.tracer ? [d.tracer] : []));
console.log(`${lg.length} dwarfs, ${tracers.length} followed as test particles:`, Object.fromEntries(kinds));
const picked = [likelyStart, starts[merge - 1], starts[miss - 1]].map((s) => run(s, tracers));

// offsets from where each is now, along the heliocentric galactic axes the app uses
const write = (arr: Int16Array, from: number, track: V3[], unitKpc: number) => {
  let at = from;
  for (const p of track) {
    const d = tipBack(sub(p, track[0]));
    for (let k = 0; k < 3; k++) {
      arr[at++] = Math.max(-32767, Math.min(32767, Math.round(d[k] / unitKpc)));
    }
  }
  return at;
};
const shown = [likely, ...futures.slice(0, SHOWN)];
const frames = shown[0].rel.length;
// Andromeda, the LMC and Triangulum from the Milky Way; then the Milky Way itself in the centre-of-mass frame
const bodies = [1, 2, 3];
const main = new Int16Array(shown.length * (bodies.length + 1) * frames * 3);
let o = 0;
for (const f of shown) {
  for (const b of bodies) {
    o = write(
      main,
      o,
      f.rel.map((r) => r[b]),
      UNIT,
    );
  }
  o = write(main, o, f.mw, UNIT);
}
writeFileSync(join(DATA, 'lg-future.bin'), Buffer.from(main.buffer));
// the dwarfs that move apart from the Milky Way, in each of the three futures
const moving = lg.map((d, i) => ({ d, i })).filter(({ d }) => d.ride !== 0);
const dw = new Int16Array(picked.length * moving.length * frames * 3);
o = 0;
for (const f of picked) {
  let t = 0;
  for (const { d } of moving) {
    const k = t;
    o = write(
      dw,
      o,
      d.ride === null ? f.tracers.map((r) => r[k]) : f.rel.map((r) => r[d.ride as number]),
      DWARF_UNIT,
    );
    t += d.ride === null ? 1 : 0;
  }
}
writeFileSync(join(DATA, 'lg-future-dwarfs.bin'), Buffer.from(dw.buffer));
writeFileSync(
  join(DATA, 'lg-future.json'),
  `${JSON.stringify({
    bodies: [...bodies.map((b) => GALAXIES[b].id), 'milky-way'],
    futures: shown.length,
    frames,
    step: STEP / 1000,
    unit: UNIT,
    // when the LMC goes into the Milky Way, Triangulum into Andromeda, and Andromeda and the Milky Way into one
    merged: shown.map((f) => [mergedAt(f, 2, 0), mergedAt(f, 3, 1), mergedAt(f, 0, 1)].map(gyr)),
    // where Andromeda, the LMC and Triangulum start from the Milky Way, kpc, for distances on the timeline
    now: shown.map((f) => bodies.map((b) => tipBack(f.rel[0][b]).map((x) => Math.round(x * 10) / 10))),
    // the most likely future is 0; these stand for those that merge and those that don't
    merge,
    miss,
    // the rows of localgroup.json that move apart from the Milky Way, in lg-future-dwarfs.bin for those three
    dwarfs: moving.map(({ i }) => i),
    dwarfUnit: DWARF_UNIT,
    // where the three futures start, in the paper's frame, for the app to run again with each galaxy's stars
    starts: [likelyStart, starts[merge - 1], starts[miss - 1]].map((s) => ({
      m: s.halos.map((h) => h.m),
      c: s.halos.map((h) => h.c),
      pos: s.pos,
      vel: s.vel,
    })),
    // the share of all the futures where Andromeda and the Milky Way have merged, every 500 million years
    share: Array.from({ length: 21 }, (_, i) => Math.round(share(0, 1, i * 500) * 1000) / 1000),
    samples: SAMPLES,
  })}\n`,
);
console.log(`wrote ${shown.length} futures of ${frames} frames, and ${moving.length} dwarfs`);
