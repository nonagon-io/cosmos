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
import { NOW, orbit, SETUP, stepStars, viewMatrix } from './antennae.sim';
import type { AntennaeKept, AntennaeStart } from './antennae.worker';
import { skyAxes } from './hole';
import { rng } from './particles';
import { starFrag, starVert } from './quasar';
import { haze } from './textures';

const AU_PER_KPC = 3261.56 * 63241;
// each galaxy's disk stars, moved by the model, and its bulge's, carried with its middle
const PER = 20000;
const BULGE = 6000;
const BULGE_A = 0.8;
// how far apart the states the worker keeps, Myr: the page steps on from the nearest
const EVERY = 50;
// most steps taken in a frame; a long jump finishes over the next few
const BUDGET = 20;
// how far the model reaches from its middle now, kpc: the tails
const REACH = 55;
// how long the stars take to fade in once they are ready, ms
const FADE_MS = 700;

/**
 * The Antennae, NGC 4038 and NGC 4039, as antennae.sim.ts models them: two disks of stars drawn out into tails as
 * the galaxies pass and fall back together, moving with the deep timeline, which runs further here.
 */
export class Antennae {
  readonly id = 'antennae';
  readonly group = new Group();
  private readonly points: Points;
  private readonly dot: Points;
  private readonly pos: Float32Array;
  private readonly toScene: number[];
  private readonly sep: Float64Array;
  private readonly bulge: Float32Array;
  private worker: Worker | null = null;
  private kept: AntennaeKept | null = null;
  private state: Float64Array | null = null;
  private vel: Float64Array | null = null;
  private step = -1;
  private drawn = Number.NaN;
  private myr = 0;
  private readyAt = -1;
  private readonly reach = REACH * AU_PER_KPC;

  constructor(parent: Group, pos: Vec, ra: number, dec: number) {
    this.group.position.set(...pos);
    parent.add(this.group);
    const [north, east, away] = skyAxes(ra, dec);
    const R = viewMatrix();
    // the model's frame to the sky's east, north and away, then to the scene's
    const basis = [east, north, away];
    this.toScene = [];
    for (let c = 0; c < 3; c++) {
      for (let j = 0; j < 3; j++) {
        this.toScene.push(
          AU_PER_KPC * (basis[0][c] * R[0][j] + basis[1][c] * R[1][j] + basis[2][c] * R[2][j]),
        );
      }
    }
    this.sep = orbit(SETUP, NOW + WIDE_RANGE + 1);
    const n = 2 * PER + 2 * BULGE;
    this.pos = new Float32Array(n * 3);
    const rand = rng(4039);
    this.bulge = new Float32Array(2 * BULGE * 3);
    for (let i = 0; i < 2 * BULGE; i++) {
      // a Hernquist sphere's radius holding a share u of it, cut at five scales
      const u = Math.sqrt(rand() * 0.69);
      const r = (BULGE_A * u) / (1 - u);
      const z = rand() * 2 - 1;
      const f = rand() * 2 * Math.PI;
      const s = Math.sqrt(1 - z * z);
      this.bulge.set([r * s * Math.cos(f), r * s * Math.sin(f), r * z], i * 3);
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
    this.dot = new Points(
      new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(3), 3)),
      new PointsMaterial({
        color: '#ffe2c0',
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
    const w = new Worker(new URL('./antennae.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<AntennaeKept>) => {
      if (!this.kept) {
        this.colour(e.data);
      }
      this.kept = e.data;
      if (e.data.done) {
        w.terminate();
      }
    };
    w.postMessage({ perGalaxy: PER, range: WIDE_RANGE, every: EVERY } satisfies AntennaeStart);
    this.worker = w;
  }

  private colour(k: AntennaeKept) {
    const g = this.points.geometry;
    const col = g.getAttribute('aColor') as BufferAttribute;
    const size = g.getAttribute('aSize') as BufferAttribute;
    const full = g.getAttribute('aFull') as BufferAttribute;
    const rand = rng(4038);
    const old = new Color('#ffe0b8');
    const disk = new Color('#e6ecff');
    const pink = new Color('#ff7fae');
    const blue = new Color('#9cc0ff');
    const c = new Color();
    for (let j = 0; j < 2 * PER; j++) {
      const r = k.r0[j];
      // old stars inside, younger and bluer out along the disk, and here and there a knot of new stars or glowing gas
      c.copy(old).lerp(disk, MathUtils.smoothstep(r, 1, 6));
      let glow = 0.5 + rand() * 0.4;
      if (r < 8 && rand() < 0.06) {
        c.copy(rand() < 0.5 ? pink : blue);
        glow *= 1.6;
        size.setX(j, 2.4);
      }
      c.multiplyScalar(glow);
      col.setXYZ(j, c.r, c.g, c.b);
      full.setX(j, SETUP.h * 4 * AU_PER_KPC);
    }
    for (let j = 2 * PER; j < 2 * PER + 2 * BULGE; j++) {
      c.copy(old).multiplyScalar(0.5 + rand() * 0.4);
      col.setXYZ(j, c.r, c.g, c.b);
      full.setX(j, BULGE_A * 5 * AU_PER_KPC);
    }
    col.needsUpdate = size.needsUpdate = full.needsUpdate = true;
  }

  /** Steps the stars toward the time shown, a few at a time. */
  private advance() {
    const k = this.kept;
    if (!k) {
      return;
    }
    const want = (NOW + this.myr - SETUP.from) / SETUP.dt;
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
      stepStars(SETUP, this.sep, this.step, dir, p, v);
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
    const want = (NOW + this.myr - SETUP.from) / SETUP.dt;
    const frac = MathUtils.clamp(want - this.step, -1, 1) * SETUP.dt;
    const at = this.step + frac / SETUP.dt;
    if (at === this.drawn) {
      return;
    }
    this.drawn = at;
    const m = this.toScene;
    const out = this.pos;
    const put = (o: number, x: number, y: number, z: number) => {
      out[o] = m[0] * x + m[1] * y + m[2] * z;
      out[o + 1] = m[3] * x + m[4] * y + m[5] * z;
      out[o + 2] = m[6] * x + m[7] * y + m[8] * z;
    };
    for (let j = 0; j < 2 * PER; j++) {
      const o = j * 3;
      put(o, p[o] + frac * v[o], p[o + 1] + frac * v[o + 1], p[o + 2] + frac * v[o + 2]);
    }
    // each middle at ±half the separation, between orbit steps
    const k0 = Math.max(0, Math.min(this.sep.length / 3 - 2, Math.floor(at)));
    const u = at - k0;
    const sx = (1 - u) * this.sep[k0 * 3] + u * this.sep[k0 * 3 + 3];
    const sy = (1 - u) * this.sep[k0 * 3 + 1] + u * this.sep[k0 * 3 + 4];
    const sz = (1 - u) * this.sep[k0 * 3 + 2] + u * this.sep[k0 * 3 + 5];
    for (let i = 0; i < 2 * BULGE; i++) {
      const h = i < BULGE ? 0.5 : -0.5;
      const b = i * 3;
      put((2 * PER + i) * 3, h * sx + this.bulge[b], h * sy + this.bulge[b + 1], h * sz + this.bulge[b + 2]);
    }
    (this.points.geometry.getAttribute('position') as BufferAttribute).needsUpdate = true;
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
    const dot = this.dot.material as PointsMaterial;
    const px = 2 * 6 * AU_PER_KPC * pxPerAu * pr;
    dot.size = MathUtils.clamp(px * 1.5, 4, 48);
    dot.opacity = 0.9 * MathUtils.smoothstep(px, 0.1, 2) * (1 - grown);
  }
}
