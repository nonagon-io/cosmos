import { Color } from 'three';
import type { Vec } from '../astro/kepler';
import { rng } from './particles';
import { AU_PER_LY, eclipticDir } from './stars';

const KPC = 3261.56 * AU_PER_LY;
const DEG = Math.PI / 180;
// km/s in pc per million years
const KMS = 1.0227;

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec, b: Vec, k = 1): Vec => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mul = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k];
const unit = (a: Vec): Vec => mul(a, 1 / Math.hypot(...a));
const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** Toward us, east and north on the sky at the direction of `c`. */
function skyFrame(c: Vec) {
  const d = unit(c);
  const east = unit(cross(eclipticDir(0, 90), d));
  return { toward: mul(d, -1), east, north: cross(d, east) };
}

/** A direction on the sky `pa` degrees east of north. */
const along = (f: ReturnType<typeof skyFrame>, pa: number): Vec =>
  add(mul(f.north, Math.cos(pa * DEG)), f.east, Math.sin(pa * DEG));

export const COLORS = {
  old: new Color('#ffe2b8'),
  disk: new Color('#efe8dc'),
  young: new Color('#c4d6ff'),
  hii: new Color('#ff8fb8'),
};

export interface Satellite {
  /** Stars per cubic light year at `p` (heliocentric ecliptic AU), as a share of those round the Sun. */
  density(p: Vec): number;
  /** Points relative to the centre, in AU: kind 0 stars, 1 young stars, 2 glowing gas. */
  points: { p: Vec; c: Color; kind: 0 | 1 | 2; still?: boolean }[];
  /** What it turns round, relative to the centre, and how fast at `p` (relative), in rad per million years. */
  turn: { hub: Vec; axis: Vec; rate: (p: Vec) => number } | null;
  /** How bright each point is drawn, against the Large Cloud's. */
  light: number;
}

/**
 * The Large Magellanic Cloud: an exponential disk 1.4 kpc long, tilted 34° to the line of sight with its line
 * of nodes at PA 130° (Gaia Collaboration, Luri et al. 2021), the north-east side nearer (van der Marel & Cioni
 * 2001), centred on the outer isophotes. The bar is 2.13 kpc in half length at PA 121°, 0.54 as wide as long
 * (Rathore et al. 2025), its densest point west-south-west of the disk's centre (van der Marel & Kallivayalil
 * 2014). The glowing gas is at the measured places of 30 Doradus, N11, N44 and the rest. The arm's path, the
 * thickness and the star counts are modelled.
 */
function lmc(c: Vec, rand: () => number, gauss: () => number, tarantula: Vec | null): Satellite {
  const f = skyFrame(c);
  const inc = 34.08 * DEG;
  const nodes = 309.92 - 180;
  const a = along(f, nodes);
  const b = add(mul(along(f, nodes - 90), Math.cos(inc)), f.toward, Math.sin(inc));
  const n = unit(cross(a, b));
  // a place on the sky, where its line of sight meets the disk
  const onDisk = (ra: number, dec: number): Vec => {
    const s = eclipticDir(ra, dec);
    return sub(mul(s, dot(c, n) / dot(s, n)), c);
  };
  const shift = onDisk(82.25, -69.5);
  const barMid = onDisk(81.28, -69.78);
  // PA 121° on the sky, carried into the disk
  const barDir = unit(
    sub(
      onDisk(
        81.28 + (0.5 * Math.sin(121.26 * DEG)) / Math.cos(69.78 * DEG),
        -69.78 + 0.5 * Math.cos(121.26 * DEG),
      ),
      barMid,
    ),
  );
  const barHalf = 2.13 * KPC;
  const barWide = 0.54 * barHalf;
  const barSide = cross(n, barDir);
  // out of the bar's west end and round the north, as the young stars trace it (Luri et al. 2021), path guessed
  const Arm = [
    [76.0, -69.2],
    [74.6, -67.6],
    [75.6, -66.3],
    [79.5, -65.6],
    [84.5, -65.9],
    [88.6, -67.2],
    [90.5, -68.9],
  ].map(([ra, dec]) => onDisk(ra, dec));
  // the brightest of the gas that glows, from Henize's catalogue: ra, dec, radius in light years, weight
  const Hii: [number, number, number, number][] = [
    [84.66, -69.1, 650, 3],
    [74.19, -66.47, 450, 1.2],
    [80.53, -67.95, 250, 0.7],
    [84.95, -69.75, 120, 0.5],
    [72.98, -69.38, 500, 0.5],
    [82.85, -71.07, 450, 0.5],
    [87.22, -70.07, 160, 0.35],
    [81.54, -67.5, 200, 0.4],
  ];

  const points: Satellite['points'] = [];
  const h = 1.4 * KPC;
  const hz = 0.3 * KPC;
  const inPlane = (x: number, y: number, z: number) => add(add(add(shift, a, x), b, y), n, z);
  for (let i = 0; i < 90000; i++) {
    const r = -h * Math.log(Math.max(rand() * rand(), 1e-9));
    if (r > 7 * KPC) {
      continue;
    }
    const t = rand() * 2 * Math.PI;
    const z = hz * Math.log(Math.max(rand(), 1e-9)) * (rand() < 0.5 ? -1 : 1) * 0.5;
    const young = rand() < 0.25;
    points.push({
      p: inPlane(r * Math.cos(t), r * Math.sin(t), z),
      c: young ? COLORS.young : COLORS.disk,
      kind: young ? 1 : 0,
    });
  }
  for (let i = 0; i < 18000; i++) {
    const s = (rand() * 2 - 1) * barHalf * (0.6 + 0.4 * rand());
    const p = add(add(add(barMid, barDir, s), barSide, gauss() * 0.5 * barWide), n, gauss() * 0.2 * KPC);
    points.push({ p, c: COLORS.old, kind: 0, still: true });
  }
  for (let i = 0; i < 25000; i++) {
    const u = rand() * (Arm.length - 1);
    const k = Math.floor(u);
    const q = add(Arm[k], sub(Arm[k + 1], Arm[k]), u - k);
    const w = 0.35 * KPC * (0.6 + u / Arm.length);
    const p = add(add(add(q, a, gauss() * w), b, gauss() * w), n, gauss() * 0.12 * KPC);
    points.push({ p, c: COLORS.young, kind: 1 });
  }
  for (const [ra, dec, r, w] of Hii) {
    let at = onDisk(ra, dec);
    // 30 Doradus is drawn on its own at its measured distance; the disk's glow there goes with it
    if (ra === 84.66 && tarantula) {
      at = sub(tarantula, c);
    }
    for (let i = 0; i < 1500 * w; i++) {
      const p = add(
        add(add(at, a, gauss() * r * AU_PER_LY), b, gauss() * r * AU_PER_LY),
        n,
        gauss() * r * 0.5 * AU_PER_LY,
      );
      points.push({ p, c: COLORS.hii, kind: 2 });
    }
  }
  // smaller knots of glowing gas along the arm and over the disk
  for (let k = 0; k < 40; k++) {
    const u = rand() * (Arm.length - 1);
    const j = Math.floor(u);
    const at =
      rand() < 0.35 ? add(Arm[j], sub(Arm[j + 1], Arm[j]), u - j) : inPlane(gauss() * h, gauss() * h, 0);
    const r = (40 + rand() * 120) * AU_PER_LY;
    for (let i = 0; i < 120; i++) {
      points.push({ p: add(add(at, a, gauss() * r), b, gauss() * r), c: COLORS.hii, kind: 2 });
    }
  }

  const Peak = 3;
  // clockwise on our sky, rising to 76 km/s at 1.18 kpc and flat beyond (van der Marel & Kallivayalil 2014);
  // the bar barely turns at all (Jiménez-Arranz et al. 2024), so it is held still
  const toward = dot(n, f.toward) < 0 ? n : mul(n, -1);
  const turn = {
    hub: shift,
    axis: toward,
    rate: (p: Vec) => {
      const v = sub(p, shift);
      const z = dot(v, n);
      const r = Math.hypot(...sub(v, mul(n, z))) / KPC;
      return (76 * KMS) / (Math.max(r, 1.18) * 1000);
    },
  };
  return {
    points,
    turn,
    light: 1,
    density(p) {
      const v = sub(p, c);
      const z = dot(v, n);
      const d = sub(v, shift);
      const r = Math.hypot(dot(d, a), dot(d, b));
      const s = dot(sub(v, barMid), barDir);
      const q = dot(sub(v, barMid), barSide);
      return (
        Peak * Math.exp(-r / h - Math.abs(z) / hz) +
        2 * Math.exp(-0.5 * ((s / barHalf) ** 4 + (q / (0.5 * barWide)) ** 2 + (z / (0.2 * KPC)) ** 2))
      );
    },
  };
}

/**
 * The Small Magellanic Cloud: no disk to speak of, torn by the Large Cloud into a cloud several kpc deep along
 * our line of sight (4.3 kpc from its RR Lyrae, Muraveva et al. 2018), the north-east nearer than the
 * south-west (Graczyk et al. 2020). The Wing, round N83 and N84, reaches off east toward the Large Cloud and
 * nearer us. How far nearer, and the shape on the sky, are modelled.
 */
function smc(c: Vec, rand: () => number, gauss: () => number): Satellite {
  const f = skyFrame(c);
  // the long axis: mostly away from us, leaning south-west
  const long = unit(add(mul(f.toward, -3), along(f, 225)));
  const wide = along(f, 135);
  const third = unit(cross(long, wide));
  const L = 1.8 * KPC;
  const W = 0.45 * KPC;
  const T = 0.6 * KPC;
  const onSky = (ra: number, dec: number, ly: number) => sub(mul(eclipticDir(ra, dec), ly * AU_PER_LY), c);
  const wing = onSky(18.6, -73.3, 190000);
  // Its hydrogen turns as a disk tilted 51°, its receding side at PA 66° to the north-east, rising to 56 km/s at
  // 1.1 kpc, round (15.24°, -72.27°) (Di Teodoro et al. 2019). Its stars show little of that, and whether it is
  // a turning disk at all or two pieces the Large Cloud pulled apart is still argued; it is turned as the gas is
  const nodes = along(f, 66);
  const away = mul(f.toward, -1);
  const tilt = 51 * DEG;
  let axis = unit(add(mul(f.toward, Math.cos(tilt)), along(f, 66 - 90), Math.sin(tilt)));
  // the north-east end of the nodes moves away from us
  if (dot(axis, cross(nodes, away)) < 0) {
    axis = mul(axis, -1);
  }
  const hub = onSky(15.237, -72.273, 200000);
  const turn = {
    hub,
    axis,
    rate: (p: Vec) => {
      const v = sub(p, hub);
      const r = Math.hypot(...sub(v, mul(axis, dot(v, axis)))) / KPC;
      return (56 * KMS) / (Math.max(r, 1.1) * 1000);
    },
  };
  const points: Satellite['points'] = [];
  for (let i = 0; i < 50000; i++) {
    const p = add(add(mul(long, gauss() * L), wide, gauss() * W), third, gauss() * T);
    const young = rand() < 0.2;
    points.push({ p, c: young ? COLORS.young : COLORS.disk, kind: young ? 1 : 0 });
  }
  for (let i = 0; i < 8000; i++) {
    const p = add(
      wing,
      add(add(mul(long, gauss() * 0.4 * KPC), wide, gauss() * 0.5 * KPC), third, gauss() * 0.3 * KPC),
    );
    points.push({ p, c: COLORS.young, kind: 1 });
  }
  // NGC 346 and the Wing's N83/N84
  for (const [ra, dec, ly, r, w] of [
    [14.77, -72.176, 200000, 150, 1.2],
    [18.6, -73.32, 190000, 120, 0.5],
  ]) {
    const at = onSky(ra, dec, ly);
    for (let i = 0; i < 1500 * w; i++) {
      const p = add(
        at,
        add(
          add(mul(long, gauss() * r * AU_PER_LY), wide, gauss() * r * AU_PER_LY),
          third,
          gauss() * r * AU_PER_LY,
        ),
      );
      points.push({ p, c: COLORS.hii, kind: 2 });
    }
  }
  return {
    points,
    // packed into a smaller patch of sky than the Large Cloud, with a tenth of its stars
    light: 0.4,
    turn,
    density(p) {
      const v = sub(p, c);
      const w = sub(v, wing);
      return (
        0.8 * Math.exp(-Math.hypot(dot(v, long) / L, dot(v, wide) / W, dot(v, third) / T)) +
        0.3 *
          Math.exp(
            -Math.hypot(dot(w, long) / (0.4 * KPC), dot(w, wide) / (0.5 * KPC), dot(w, third) / (0.3 * KPC)),
          )
      );
    },
  };
}

/** A model for one of the Magellanic Clouds, by region id and centre; null for any other galaxy. */
export function satellite(id: string, c: Vec, others: Map<string, Vec>): Satellite | null {
  const rand = rng(id.length * 7919 + 17);
  const gauss = () => Math.sqrt(-2 * Math.log(Math.max(rand(), 1e-9))) * Math.cos(2 * Math.PI * rand());
  if (id === 'lmc') {
    return lmc(c, rand, gauss, others.get('tarantula-nebula') ?? null);
  }
  if (id === 'smc') {
    return smc(c, rand, gauss);
  }
  return null;
}
