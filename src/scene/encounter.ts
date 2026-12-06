import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  MathUtils,
  Points,
  PointsMaterial,
  ShaderMaterial,
} from 'three';
import type { Vec } from '../astro/kepler';
import { WIDE_RANGE } from '../store';
import type { EncounterKept, EncounterStart } from './encounter.worker';
import { ENCOUNTERS, type EncounterId, type EncounterSim } from './encounters';
import { skyAxes } from './hole';
import { rng } from './particles';
import { starFrag, starVert } from './quasar';
import { haze } from './textures';

const AU_PER_KPC = 3261.56 * 63241;
// how far apart the states the worker keeps, Myr: the page steps on from the nearest
const EVERY = 50;
// most steps taken in a frame; a long jump finishes over the next few
const BUDGET = 20;
// how long the stars take to fade in once they are ready, ms
const FADE_MS = 700;
// the grid a squeezed disk is counted on: cells each way across, and the span, kpc
const CELLS = 40;
const CELL_SPAN = 80;

const OLD = new Color('#ffe0b8');

/** A ball of stars carried with one galaxy's middle: a bulge, or a whole small galaxy. */
interface Ball {
  gal: number;
  count: number;
  /** Hernquist scale, kpc, cut at five of them. */
  a: number;
  color: Color;
}

/** A galaxy near by that the model leaves out, shown as it is only near now: sky offset, arcsec east and north. */
interface Bystander {
  east: number;
  north: number;
  count: number;
  a: number;
  color: Color;
}

/** How an encounter looks: how many stars, how its disk stars are coloured, and what else is drawn with it. */
export interface EncounterLook {
  model: EncounterId;
  stars: number;
  /** How far the model reaches from its middle now, kpc. */
  reach: number;
  /** Disk stars' scale for their brightness up close, kpc. */
  full: number;
  balls: Ball[];
  /** Seeds for the balls' places and the stars' colours, kept from when there was only the Antennae. */
  seeds: [number, number];
  /** Colours disk star `r0` kpc out at first, of kind `gal`, into `c`, and gives its size if it is not the usual. */
  paint(r0: number, rand: () => number, c: Color, gal: number): number | undefined;
  /** The far smudge's radius, kpc, and colour. */
  dot: [number, string];
  bystanders?: { kpcPerArcsec: number; list: Bystander[] };
  /** For a disk the wave runs through: its exponential scale and edge, kpc. Stars are lit by how squeezed the disk
   * is where they are, as that is where gas would be squeezed into making new stars. */
  squeeze?: { h: number; rmax: number };
}

const PINK = new Color('#ff7fae');
const BLUE = new Color('#9cc0ff');
const DISK = new Color('#e6ecff');
const DARK = new Color('#5f86ff');
const GAS = new Color('#ff6fa8');

export const LOOKS: Record<EncounterId, EncounterLook> = {
  antennae: {
    model: 'antennae',
    stars: 40000,
    reach: 55,
    full: 2.5 * 4,
    balls: [
      { gal: 0, count: 6000, a: 0.8, color: OLD },
      { gal: 1, count: 6000, a: 0.8, color: OLD },
    ],
    seeds: [4039, 4038],
    // old stars inside, younger and bluer out along the disk, and here and there a knot of new stars or glowing gas
    paint(r, rand, c) {
      c.copy(OLD).lerp(DISK, MathUtils.smoothstep(r, 1, 6));
      let glow = 0.5 + rand() * 0.4;
      let size: number | undefined;
      if (r < 8 && rand() < 0.06) {
        c.copy(rand() < 0.5 ? PINK : BLUE);
        glow *= 1.6;
        size = 2.4;
      }
      c.multiplyScalar(glow);
      return size;
    },
    dot: [6, '#ffe2c0'],
  },
  cartwheel: {
    model: 'cartwheel',
    stars: 40000,
    reach: 45,
    full: 6 * 3,
    balls: [
      { gal: 0, count: 6000, a: 0.8, color: OLD },
      // the intruder, a small galaxy carried whole
      { gal: 1, count: 6000, a: 2.5, color: new Color('#f4e6d4') },
    ],
    seeds: [350, 40],
    // the ring the wave sweeps up is where new stars are made, so the disk out there is bluer, with more knots; and
    // as the gas that makes them spreads further than the old stars, the outer disk's stars each stand for more light
    paint(r, rand, c) {
      c.copy(OLD).lerp(DISK, MathUtils.smoothstep(r, 2, 8));
      let glow = (0.45 + rand() * 0.4) * Math.exp(r / 12);
      let size: number | undefined;
      if (r > 10 && rand() < 0.1) {
        c.copy(rand() < 0.35 ? PINK : BLUE);
        glow *= 1.6;
        size = 2.4;
      }
      c.multiplyScalar(glow);
      return size;
    },
    dot: [20, '#dfe6ff'],
    squeeze: { h: 6, rmax: 32 },
    // G1 and G2, measured off the DES picture
    bystanders: {
      kpcPerArcsec: 0.565,
      list: [
        { east: 28.9, north: 50.5, count: 4000, a: 2.2, color: new Color('#cfdcff') },
        { east: 49.5, north: 39.4, count: 5000, a: 1.8, color: OLD },
      ],
    },
  },
  'stephans-quintet': {
    model: 'stephans-quintet',
    stars: 20000,
    reach: 95,
    full: 10,
    balls: [
      { gal: 0, count: 6000, a: 1, color: OLD },
      // NGC 7320C and NGC 7318A, carried whole, the second an elliptical
      { gal: 1, count: 3000, a: 1.5, color: new Color('#e8e4ff') },
      { gal: 2, count: 7000, a: 2, color: OLD },
      { gal: 3, count: 3000, a: 0.8, color: OLD },
    ],
    seeds: [7318, 7320],
    paint(r, rand, c) {
      c.copy(OLD).lerp(DISK, MathUtils.smoothstep(r, 2, 8));
      let glow = (0.5 + rand() * 0.4) * Math.exp(r / 15);
      let size: number | undefined;
      if (r > 4 && rand() < 0.05) {
        c.copy(rand() < 0.4 ? PINK : BLUE);
        glow *= 1.6;
        size = 2.4;
      }
      c.multiplyScalar(glow);
      return size;
    },
    dot: [25, '#ffe8cc'],
    // NGC 7317, from NED
    bystanders: {
      kpcPerArcsec: 0.404,
      list: [{ east: -145.3, north: -110.8, count: 5000, a: 1.6, color: OLD }],
    },
  },
  'bullet-cluster': {
    model: 'bullet-cluster',
    stars: 20000,
    reach: 1500,
    full: 1500,
    balls: [
      // the brightest galaxies, and the crowd round them
      { gal: 0, count: 3000, a: 12, color: OLD },
      { gal: 1, count: 1500, a: 8, color: OLD },
    ],
    seeds: [657, 56],
    // galaxies, then dark matter in blue as in the pictures that map it, then hot gas in pink; the matter and gas
    // each the brighter the denser it was, as the lensing and X-ray maps go with how much there is along the way
    paint(r, rand, c, kind) {
      const main = kind % 2 === 0;
      if (kind < 2) {
        c.copy(OLD).multiplyScalar((0.5 + rand() * 0.5) * (0.25 + 0.75 / (1 + (r / 300) ** 2)));
        return 2;
      }
      if (kind < 4) {
        c.copy(DARK).multiplyScalar(0.045 * (0.02 + 0.6 / (1 + (r / (main ? 220 : 150)) ** 2)));
        return 20;
      }
      c.copy(GAS).multiplyScalar(0.05 * (0.015 + 0.7 / (1 + (r / (main ? 250 : 60)) ** 2) ** 1.5));
      return 20;
    },
    dot: [500, '#f2cfe4'],
  },
};

/**
 * A galaxy encounter as a restricted N-body model: the disk stars moved by it, worked out in a worker and stepped on
 * here, and the bulges carried with the galaxies' middles, moving with the deep timeline, which runs further here.
 */
export class Encounter {
  readonly id: string;
  readonly group = new Group();
  private readonly points: Points;
  private readonly dot: Points;
  private readonly pos: Float32Array;
  private readonly toScene: number[];
  private readonly basis: number[][];
  private base: Float32Array | null = null;
  private readonly sep: Float64Array;
  private readonly bulge: Float32Array;
  private worker: Worker | null = null;
  private kept: EncounterKept | null = null;
  private state: Float64Array | null = null;
  private vel: Float64Array | null = null;
  private step = -1;
  private drawn = Number.NaN;
  private myr = 0;
  private readyAt = -1;
  /** How far it reaches now, AU. */
  readonly reach: number;
  private readonly sim: EncounterSim;
  private readonly look: EncounterLook;
  private readonly side: Points | null = null;

  constructor(parent: Group, pos: Vec, ra: number, dec: number, look: EncounterLook) {
    this.id = look.model;
    this.look = look;
    this.sim = ENCOUNTERS[look.model];
    this.reach = look.reach * AU_PER_KPC;
    this.group.position.set(...pos);
    parent.add(this.group);
    const [north, east, away] = skyAxes(ra, dec);
    const R = this.sim.view();
    // the model's frame to the sky's east, north and away, then to the scene's
    const basis = [east, north, away];
    this.basis = basis;
    this.toScene = [];
    for (let c = 0; c < 3; c++) {
      for (let j = 0; j < 3; j++) {
        this.toScene.push(
          AU_PER_KPC * (basis[0][c] * R[0][j] + basis[1][c] * R[1][j] + basis[2][c] * R[2][j]),
        );
      }
    }
    this.sep = this.sim.orbit(this.sim.now + WIDE_RANGE + 1);
    const balls = look.balls.reduce((a, b) => a + b.count, 0);
    const n = look.stars + balls;
    this.pos = new Float32Array(n * 3);
    const rand = rng(look.seeds[0]);
    this.bulge = new Float32Array(balls * 3);
    let i = 0;
    for (const b of look.balls) {
      for (let k = 0; k < b.count; k++, i++) {
        this.bulge.set(ball(b.a, rand), i * 3);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.pos, 3));
    g.setAttribute('aColor', new BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aSize', new BufferAttribute(new Float32Array(n).fill(1.5), 1));
    g.setAttribute('aFull', new BufferAttribute(new Float32Array(n), 1));
    g.setAttribute(
      'aPick',
      new BufferAttribute(
        Float32Array.from({ length: n }, () => rand()),
        1,
      ),
    );
    this.points = new Points(
      g,
      new ShaderMaterial({
        vertexShader: starVert,
        fragmentShader: starFrag,
        uniforms: {
          ppa: { value: 1 },
          dist: { value: 1 },
          boost: { value: 1 },
          pr: { value: 1 },
          gain: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    );
    this.points.frustumCulled = false;
    this.points.visible = false;
    this.group.add(this.points);
    // a smudge of light from afar, till there is room for the stars
    if (look.bystanders) {
      this.side = this.bystanders(look.bystanders);
      this.group.add(this.side);
    }
    this.dot = new Points(
      new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(3), 3)),
      new PointsMaterial({
        color: look.dot[1],
        map: haze(),
        size: 4,
        sizeAttenuation: false,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    );
    this.dot.frustumCulled = false;
    this.group.add(this.dot);
  }

  /** Galaxies near by that the model leaves out, fixed where they are on the sky, at its distance. */
  private bystanders(b: NonNullable<EncounterLook['bystanders']>) {
    const count = b.list.reduce((a, g) => a + g.count, 0);
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const rand = rng(1);
    const [east, north, away] = this.basis;
    let i = 0;
    for (const g of b.list) {
      const at = [0, 1, 2].map((c) => (g.east * east[c] + g.north * north[c]) * b.kpcPerArcsec * AU_PER_KPC);
      for (let k = 0; k < g.count; k++, i++) {
        const [x, y, z] = ball(g.a, rand);
        // round in the sky, a little flattened along the line of sight
        for (let c = 0; c < 3; c++) {
          pos[i * 3 + c] = at[c] + (x * east[c] + y * north[c] + 0.6 * z * away[c]) * AU_PER_KPC;
        }
        const glow = 0.5 + rand() * 0.4;
        col.set([g.color.r * glow, g.color.g * glow, g.color.b * glow], i * 3);
      }
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new BufferAttribute(col, 3));
    geo.setAttribute('aSize', new BufferAttribute(new Float32Array(count).fill(1.5), 1));
    geo.setAttribute('aFull', new BufferAttribute(new Float32Array(count).fill(4 * AU_PER_KPC), 1));
    geo.setAttribute(
      'aPick',
      new BufferAttribute(
        Float32Array.from({ length: count }, () => rand()),
        1,
      ),
    );
    const p = new Points(geo, (this.points.material as ShaderMaterial).clone());
    p.frustumCulled = false;
    p.visible = false;
    return p;
  }

  /** As it is `myr` million years from now, on the deep timeline. */
  setMyr(myr: number) {
    this.myr = MathUtils.clamp(myr, -WIDE_RANGE, WIDE_RANGE);
  }

  /** Starts working out the stars, if not already: as soon as the camera sets off for it. */
  prepare() {
    if (!this.worker) {
      this.start();
    }
  }

  private start() {
    const w = new Worker(new URL('./encounter.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<EncounterKept>) => {
      if (!this.kept) {
        this.colour(e.data);
      }
      this.kept = e.data;
      if (e.data.done) {
        w.terminate();
      }
    };
    w.postMessage({
      model: this.look.model,
      stars: this.look.stars,
      range: WIDE_RANGE,
      every: EVERY,
    } satisfies EncounterStart);
    this.worker = w;
  }

  private colour(k: EncounterKept) {
    const g = this.points.geometry;
    const col = g.getAttribute('aColor') as BufferAttribute;
    const size = g.getAttribute('aSize') as BufferAttribute;
    const full = g.getAttribute('aFull') as BufferAttribute;
    const rand = rng(this.look.seeds[1]);
    const c = new Color();
    const stars = this.look.stars;
    for (let j = 0; j < stars; j++) {
      const s = this.look.paint(k.r0[j], rand, c, k.gal[j]);
      if (s !== undefined) {
        size.setX(j, s);
      }
      col.setXYZ(j, c.r, c.g, c.b);
      full.setX(j, this.look.full * AU_PER_KPC);
    }
    this.base = Float32Array.from((col.array as Float32Array).subarray(0, stars * 3));
    let j = stars;
    for (const b of this.look.balls) {
      for (let i = 0; i < b.count; i++, j++) {
        c.copy(b.color).multiplyScalar(0.5 + rand() * 0.4);
        col.setXYZ(j, c.r, c.g, c.b);
        full.setX(j, b.a * 5 * AU_PER_KPC);
      }
    }
    col.needsUpdate = size.needsUpdate = full.needsUpdate = true;
  }

  /** Steps the stars toward the time shown, a few at a time. */
  private advance() {
    const k = this.kept;
    if (!k) {
      return;
    }
    const m = this.sim;
    const want = (m.now + this.myr - m.from) / m.dt;
    const goal = Math.floor(want);
    // from the nearest kept state, when that is nearer than where the stars are
    let best = this.state ? Math.abs(goal - this.step) : Number.POSITIVE_INFINITY;
    let from = -1;
    k.steps.forEach((s, i) => {
      if (Math.abs(goal - s) < best) {
        best = Math.abs(goal - s);
        from = i;
      }
    });
    if (from >= 0) {
      const f = k.states[from];
      const n = f.length / 2;
      this.state = Float64Array.from(f.subarray(0, n));
      this.vel = Float64Array.from(f.subarray(n));
      this.step = k.steps[from];
    }
    const p = this.state as Float64Array;
    const v = this.vel as Float64Array;
    for (let i = 0; i < BUDGET && this.step !== goal; i++) {
      const dir = goal > this.step ? 1 : -1;
      m.step(this.sep, this.step, dir, p, v);
      this.step += dir;
    }
  }

  /** Writes where the stars are, part way into the step they are at, and the bulges round the middles. */
  private place() {
    const p = this.state;
    const v = this.vel;
    if (!p || !v) {
      return;
    }
    const sim = this.sim;
    const want = (sim.now + this.myr - sim.from) / sim.dt;
    const frac = MathUtils.clamp(want - this.step, -1, 1) * sim.dt;
    const at = this.step + frac / sim.dt;
    if (at === this.drawn) {
      return;
    }
    this.drawn = at;
    const cs = sim.centres(this.sep, at);
    const m = this.toScene;
    const out = this.pos;
    const [ox, oy, oz] = [0, 1, 2].map((c) => cs.reduce((q, g, i) => q + sim.anchor[i] * g[c], 0));
    const put = (o: number, px: number, py: number, pz: number) => {
      const x = px - ox;
      const y = py - oy;
      const z = pz - oz;
      out[o] = m[0] * x + m[1] * y + m[2] * z;
      out[o + 1] = m[3] * x + m[4] * y + m[5] * z;
      out[o + 2] = m[6] * x + m[7] * y + m[8] * z;
    };
    const stars = this.look.stars;
    for (let j = 0; j < stars; j++) {
      const o = j * 3;
      put(o, p[o] + frac * v[o], p[o + 1] + frac * v[o + 1], p[o + 2] + frac * v[o + 2]);
    }
    let i = 0;
    for (const ball of this.look.balls) {
      const g = cs[ball.gal];
      for (let k = 0; k < ball.count; k++, i++) {
        const b = i * 3;
        put((stars + i) * 3, g[0] + this.bulge[b], g[1] + this.bulge[b + 1], g[2] + this.bulge[b + 2]);
      }
    }
    (this.points.geometry.getAttribute('position') as BufferAttribute).needsUpdate = true;
    if (this.look.squeeze) {
      this.light(p, frac, cs[0], this.look.squeeze);
    }
  }

  /** Brightens and blues the disk's stars by how much denser the disk is round them than it was at first. */
  private light(p: Float64Array, frac: number, mid: number[], sq: NonNullable<EncounterLook['squeeze']>) {
    const base = this.base;
    const v = this.vel;
    if (!base || !v) {
      return;
    }
    const stars = this.look.stars;
    const cells = new Float32Array(CELLS * CELLS);
    const idx = new Int32Array(stars);
    const rad = new Float32Array(stars);
    for (let j = 0; j < stars; j++) {
      const o = j * 3;
      // in the disk's own plane, round its middle
      const x = p[o] + frac * v[o] - mid[0];
      const y = p[o + 1] + frac * v[o + 1] - mid[1];
      const cx = Math.floor((x / CELL_SPAN + 0.5) * CELLS);
      const cy = Math.floor((y / CELL_SPAN + 0.5) * CELLS);
      rad[j] = Math.hypot(x, y);
      if (cx < 0 || cy < 0 || cx >= CELLS || cy >= CELLS) {
        idx[j] = -1;
        continue;
      }
      idx[j] = cy * CELLS + cx;
      cells[idx[j]]++;
    }
    // how many there were in a cell that far out at first, for a disk cut at rmax
    const cut = 1 - (1 + sq.rmax / sq.h) * Math.exp(-sq.rmax / sq.h);
    const area = (CELL_SPAN / CELLS) ** 2;
    const was = (r: number) => (stars / cut / (2 * Math.PI * sq.h * sq.h)) * Math.exp(-r / sq.h) * area;
    const col = this.points.geometry.getAttribute('aColor') as BufferAttribute;
    const a = col.array as Float32Array;
    for (let j = 0; j < stars; j++) {
      const o = j * 3;
      let lit = 0;
      // the old middle is left as it is
      if (idx[j] >= 0 && rad[j] > 5 && rad[j] < sq.rmax) {
        // the cell and its neighbours, against what they held at first
        const i = idx[j];
        let n = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            n += cells[Math.min(CELLS * CELLS - 1, Math.max(0, i + dy * CELLS + dx))];
          }
        }
        lit = MathUtils.smoothstep(n / (9 * was(rad[j])), 1.3, 3);
      }
      const g = 0.6 + 2.4 * lit;
      a[o] = base[o] * g * (1 - 0.25 * lit);
      a[o + 1] = base[o + 1] * g * (1 - 0.1 * lit);
      a[o + 2] = base[o + 2] * g;
    }
    col.needsUpdate = true;
  }

  update(toCam: Vec, pxPerAu: number, pr: number) {
    const camDist = Math.hypot(...toCam);
    const span = 2 * this.reach * pxPerAu * pr;
    this.group.visible = span > 0.2;
    // started while it is still a dot on the way in: the run takes a second or two, and begun only once there was
    // room for the stars it finished after the camera had arrived, and they all popped in at once
    if (span > 0.2 && !this.worker) {
      this.start();
    }
    const ready = this.kept !== null;
    // and if they come in after all, faded in over a moment
    const now = performance.now();
    if (ready && this.readyAt < 0) {
      this.readyAt = now;
    }
    const fresh = ready ? MathUtils.smoothstep(now - this.readyAt, 0, FADE_MS) : 0;
    const grown = MathUtils.smoothstep(span, 24, 160) * fresh;
    if (ready && grown > 0) {
      this.advance();
      this.place();
    }
    this.points.visible = ready && grown > 0.001;
    const u = (this.points.material as ShaderMaterial).uniforms;
    u.ppa.value = pxPerAu * pr;
    u.dist.value = camDist;
    u.pr.value = pr;
    u.boost.value = 5;
    u.gain.value = grown;
    if (this.side) {
      // only near now: where they were and will be, the model does not know
      const near = 1 - MathUtils.smoothstep(Math.abs(this.myr), 15, 40);
      const su = (this.side.material as ShaderMaterial).uniforms;
      su.ppa.value = pxPerAu * pr;
      su.dist.value = camDist;
      su.pr.value = pr;
      su.boost.value = 5;
      su.gain.value = grown * near;
      this.side.visible = ready && grown * near > 0.001;
    }
    const dot = this.dot.material as PointsMaterial;
    const px = 2 * this.look.dot[0] * AU_PER_KPC * pxPerAu * pr;
    dot.size = MathUtils.clamp(px * 1.5, 4, 48);
    dot.opacity = 0.9 * MathUtils.smoothstep(px, 0.1, 2) * (1 - grown);
  }
}

/** A point in a Hernquist sphere of scale `a`, cut at five scales. */
function ball(a: number, rand: () => number): [number, number, number] {
  // the radius holding a share u of it
  const u = Math.sqrt(rand() * 0.69);
  const r = (a * u) / (1 - u);
  const z = rand() * 2 - 1;
  const f = rand() * 2 * Math.PI;
  const s = Math.sqrt(1 - z * z);
  return [r * s * Math.cos(f), r * s * Math.sin(f), r * z];
}
