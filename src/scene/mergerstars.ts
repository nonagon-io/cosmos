import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  MathUtils,
  Points,
  PointsMaterial,
} from 'three';
import type { Vec } from '../astro/kepler';
import { tipBack, type V3 } from '../astro/lgdynamics';
import type { FuturePath } from '../store';
import { toEcliptic } from './galaxy';
import type { FutureBody } from './lgfuture';
import { SETUPS, sgrNow } from './mergerstars.setup';
import type { PathReply, Reply, StartJson, ToWorker } from './mergerstars.worker';
import { rng } from './particles';
import { haze } from './textures';

// the paper's order
export const STAR_GALAXIES = ['milky-way', 'andromeda', 'lmc', 'triangulum'] as const;
// old stars and young, as each galaxy's model is coloured
const TINTS: [string, string][] = [
  ['#ffe2b8', '#e4ebff'],
  ['#ffd9b0', '#e8ecff'],
  ['#f4e8d8', '#c4d6ff'],
  ['#efe6dc', '#c8d8ff'],
];

// the numbers in each Myr of PathReply.moved
const MOVED = 15;
// one in so many of the Sagittarius stream's particles
const SGR_EVERY = 4;
const SGR_TINT: [string, string] = ['#ffd9a8', '#fff2dc'];

/**
 * The stars of the Milky Way, Andromeda, Triangulum and the LMC, and the Sagittarius dwarf's, on the Local Group's future, worked out in a worker
 * (mergerstars.worker.ts) for the path chosen, and the Sun among them.
 */
export class MergerStars {
  readonly group = new Group();
  private worker: Worker | null = null;
  private key = '';
  private asked = -1;
  private last: Reply | null = null;
  private path: PathReply | null = null;
  private shownT = -1;
  private readonly parts: Points[] = [];
  private readonly sun: Points;
  private sgr: ReturnType<typeof sgrNow> | null = null;
  private sgrLoading: Promise<void> | null = null;
  private sgrRead = false;
  /** Called as each lot of stars comes in. */
  onStars: (() => void) | null = null;

  constructor(parent: Group) {
    parent.add(this.group);
    this.group.visible = false;
    SETUPS.forEach((s, g) => {
      this.addPart(s.n, TINTS[g]);
    });
    this.sun = new Points(
      new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(3), 3)),
      new PointsMaterial({
        color: '#ffd54a',
        size: 7,
        sizeAttenuation: false,
        depthTest: false,
        transparent: true,
      }),
    );
    this.sun.frustumCulled = false;
    this.sun.renderOrder = 1000;
    this.group.add(this.sun);
  }

  private addPart(n: number, tint: [string, string]) {
    const rand = rng(77 + this.parts.length);
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3));
    const col = new Float32Array(n * 3);
    const [a, b] = tint.map((c) => new Color(c));
    const c = new Color();
    for (let i = 0; i < n; i++) {
      c.copy(a).lerp(b, rand());
      col.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new BufferAttribute(col, 3));
    const p = new Points(
      geo,
      new PointsMaterial({
        map: haze(),
        vertexColors: true,
        size: 2,
        sizeAttenuation: false,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        opacity: 0,
      }),
    );
    p.frustumCulled = false;
    this.parts.push(p);
    this.group.add(p);
  }

  // the Sagittarius dwarf and its stream as sagittarius.ts has them now, once read
  private async loadSgr() {
    try {
      const base = import.meta.env.BASE_URL;
      const [j, b] = await Promise.all([
        fetch(`${base}data/sgr-stream.json`),
        fetch(`${base}data/sgr-stream.bin`),
      ]);
      if (j.ok && b.ok) {
        this.sgr = sgrNow(await j.json(), new Int16Array(await b.arrayBuffer()), SGR_EVERY);
        this.addPart(this.sgr.pos.length / 3, SGR_TINT);
      }
    } finally {
      this.sgrRead = true;
    }
  }

  /** The latest stars for the path shown, if any have come. */
  private get now() {
    return this.last && this.last.key === this.key ? this.last : null;
  }

  get ready() {
    return this.now !== null;
  }

  /** The Myr into the run's whole path for `path` at `gyr`, if it has come. */
  private atMyr(path: FuturePath, gyr: number) {
    const p = this.path;
    return p && p.key === path
      ? Math.max(0, Math.min(p.tide.length / SETUPS.length - 1, Math.round(gyr * 1000)))
      : null;
  }

  /** `moved` from the run's path for `path` at Myr `w`: see Reply.moved. */
  private movedAt(w: number, j: number): Vec {
    const m = (this.path as PathReply).moved;
    const o = w * MOVED + j * 3;
    return [m[o], m[o + 1], m[o + 2]];
  }

  /** How far each galaxy has moved at `gyr`, as LocalGroupFuture.offsets has it, on the run the stars are on. */
  offsets(path: FuturePath, gyr: number): Record<FutureBody, Vec> | null {
    const w = this.atMyr(path, gyr);
    if (w === null) {
      return null;
    }
    const at = (j: number) => this.movedAt(w, j);
    return { andromeda: at(0), lmc: at(1), triangulum: at(2), 'milky-way': at(3) };
  }

  /**
   * How far each galaxy has been pulled out of shape at `gyr`, 0 to 1, in the paper's order: while nothing has come
   * near enough, its stars are still the disk they started as, and its drawn model, with its spiral arms, shows
   * better.
   */
  disturbed(path: FuturePath, gyr: number): number[] {
    const w = this.atMyr(path, gyr);
    const tide = this.path?.tide;
    return SETUPS.map((_, g) =>
      w !== null && tide ? MathUtils.smoothstep(tide[w * SETUPS.length + g], 0.03, 0.15) : 0,
    );
  }

  /** How far the Sagittarius dwarf has moved from the Milky Way's centre at `gyr` since now, scene AU. */
  sgrMoved(path: FuturePath, gyr: number): Vec | null {
    const w = this.atMyr(path, gyr);
    return w !== null && this.sgr ? this.movedAt(w, 4) : null;
  }

  get sunShown() {
    return this.group.visible && this.sun.visible;
  }

  /** How far the Sun is from the Milky Way's centre, kpc, and where it is drawn from it, AU. */
  get sunNow() {
    const r = this.now;
    return r ? { kpc: r.sunKpc, at: [r.pos[0], r.pos[1], r.pos[2]] as Vec } : null;
  }

  /**
   * `start` how the path begins and each galaxy's spin in the scene; `centre` where the Milky Way's centre is drawn;
   * `shown` how much of each galaxy's stars to show, in the paper's order, then the Sagittarius dwarf's; `sunOn`
   * whether to mark the Sun.
   */
  update(
    on: boolean,
    path: FuturePath,
    gyr: number,
    start: () => { start: StartJson; spins: (Vec | null)[] } | null,
    centre: Vec,
    shown: number[],
    share: number[] = [],
    sunOn = (shown[0] ?? 0) > 0.01,
  ) {
    if (!on) {
      this.group.visible = false;
      return;
    }
    this.sgrLoading ??= this.loadSgr();
    if (path !== this.key && this.sgrRead) {
      const s = start();
      if (!s) {
        this.group.visible = false;
        return;
      }
      this.key = path;
      this.asked = -1;
      this.shownT = -1;
      this.worker ??= this.makeWorker();
      // the paper's frame to the scene's, and back for the spins
      const cols = [0, 1, 2].map((k) => toEcliptic(...tipBack([+(k === 0), +(k === 1), +(k === 2)])));
      const toScene = [0, 1, 2].flatMap((r) => [cols[0][r], cols[1][r], cols[2][r]]);
      // a turn and a scale, so back is the transpose, scaled
      const spins = s.spins.map((v) =>
        v ? ([0, 1, 2].map((k) => cols[k][0] * v[0] + cols[k][1] * v[1] + cols[k][2] * v[2]) as V3) : null,
      );
      const msg: ToWorker = { type: 'init', key: path, start: s.start, spins, toScene, sgr: this.sgr };
      this.worker.postMessage(msg);
    }
    const t = Math.round(gyr * 500) * 2;
    if (t !== this.asked && this.worker) {
      this.asked = t;
      this.worker.postMessage({ type: 'at', t } satisfies ToWorker);
    }
    const r = this.now;
    this.group.visible = r !== null;
    if (!r || this.key !== path) {
      return;
    }
    this.group.position.set(...centre);
    if (r.t !== this.shownT) {
      this.shownT = r.t;
      let from = 3;
      for (const p of this.parts) {
        const attr = p.geometry.getAttribute('position') as BufferAttribute;
        const len = attr.array.length;
        (attr.array as Float32Array).set(r.pos.subarray(from, from + len));
        attr.needsUpdate = true;
        from += len;
      }
      (this.sun.geometry.getAttribute('position') as BufferAttribute).set(r.pos.subarray(0, 3));
      this.sun.geometry.getAttribute('position').needsUpdate = true;
    }
    // till the stars for the time shown have come, each galaxy's are carried along with it from where they were
    const now = this.atMyr(path, gyr);
    const was = this.atMyr(path, r.t / 1000);
    // the parts are the four galaxies in the paper's order, then the Sagittarius dwarf's; `moved` has Andromeda,
    // the LMC, Triangulum, then the dwarf at 4, each from the Milky Way, whose own stars it is all drawn round
    const row = [-1, 0, 1, 2, 4];
    this.parts.forEach((p, g) => {
      const j = row[g] ?? -1;
      if (j < 0 || now === null || was === null) {
        p.position.set(0, 0, 0);
      } else {
        const a = this.movedAt(now, j);
        const b = this.movedAt(was, j);
        p.position.set(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      }
      const o = shown[g] ?? 0;
      (p.material as PointsMaterial).opacity = o;
      p.visible = o > 0.01;
      // the stars were drawn in no order, so any first share of them is a fair sample
      p.geometry.setDrawRange(0, Math.ceil(p.geometry.getAttribute('position').count * (share[g] ?? 1)));
    });
    this.sun.visible = sunOn;
  }

  private makeWorker() {
    const w = new Worker(new URL('./mergerstars.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<Reply | PathReply>) => {
      if (e.data.type === 'path') {
        this.path = e.data;
        return;
      }
      this.last = e.data;
      this.onStars?.();
    };
    return w;
  }
}
