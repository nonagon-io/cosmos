import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  Line,
  LineBasicMaterial,
  MathUtils,
  Points,
  PointsMaterial,
} from 'three';
import type { Vec } from '../astro/kepler';
import type { FuturePath } from '../store';
import { LY_PER_KPC, toEcliptic } from './galaxy';
import type { StartJson } from './mergerstars.worker';
import { haze } from './textures';

/** The galaxies whose futures are worked out, as scripts/local-group-future.ts writes them: the first three from
 * the Milky Way, the Milky Way itself in the frame of the Local Group's centre of mass. */
export type FutureBody = 'andromeda' | 'lmc' | 'triangulum' | 'milky-way';
type Moved = Exclude<FutureBody, 'milky-way'>;
const MOVED: Moved[] = ['andromeda', 'lmc', 'triangulum'];
const PATHS: FuturePath[] = ['likely', 'merge', 'miss'];

interface Manifest {
  bodies: FutureBody[];
  futures: number;
  frames: number;
  /** Gyr between frames */
  step: number;
  unit: number;
  /** per future: when the LMC falls into the Milky Way, Triangulum into Andromeda, Andromeda and the Milky Way merge */
  merged: (number | null)[][];
  /** per future, where each is now from the Milky Way's centre, kpc */
  now: Vec[][];
  merge: number;
  miss: number;
  /** the rows of localgroup.json that move apart from the Milky Way, in lg-future-dwarfs.bin for the three paths */
  dwarfs: number[];
  dwarfUnit: number;
  /** how the three paths start, in the paper's frame, for the stars to be run along them */
  starts: StartJson[];
  /** the share of all the futures run where Andromeda and the Milky Way have merged, every 0.5 Gyr */
  share: number[];
  samples: number;
}

const COLORS: Record<FutureBody, string> = {
  andromeda: '#ffb3c8',
  triangulum: '#9cc8ff',
  lmc: '#d8e6c4',
  'milky-way': '#ffe2a8',
};
// which merger each galaxy goes out in: the LMC into the Milky Way, Triangulum into Andromeda
const OUT: Record<Moved, number> = { lmc: 0, triangulum: 1, andromeda: 2 };
// over how long a merged galaxy fades into the one that took it in, Gyr
const FADE = 0.25;

/**
 * The Local Group's next ten billion years, from Sawala et al. 2025's model run again for three hundred futures
 * (scripts/local-group-future.ts): where Andromeda, Triangulum and the Large Magellanic Cloud go, from where
 * they are now, in the future chosen to follow, with every other future a faint point beside it.
 */
export class LocalGroupFuture {
  readonly group = new Group();
  private m: Manifest | null = null;
  private frames: Int16Array | null = null;
  private dwarfFrames: Int16Array | null = null;
  private loading: Promise<void> | null = null;
  private dots: Points | null = null;
  private readonly trails = new Group();
  private trailsFor = '';
  private shownAt = '';
  private readonly dotMat = new PointsMaterial({
    map: haze(),
    vertexColors: true,
    size: 4,
    sizeAttenuation: false,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    opacity: 0.7,
  });

  constructor(parent: Group) {
    parent.add(this.group);
    this.group.add(this.trails);
    this.group.visible = false;
  }

  get ready() {
    return this.m !== null && this.frames !== null;
  }

  load() {
    this.loading ??= (async () => {
      const base = import.meta.env.BASE_URL;
      const [j, b, d] = await Promise.all([
        fetch(`${base}data/lg-future.json`),
        fetch(`${base}data/lg-future.bin`),
        fetch(`${base}data/lg-future-dwarfs.bin`),
      ]);
      if (!j.ok || !b.ok || !d.ok) {
        return;
      }
      this.dwarfFrames = new Int16Array(await d.arrayBuffer());
      this.frames = new Int16Array(await b.arrayBuffer());
      this.m = (await j.json()) as Manifest;
    })();
    return this.loading;
  }

  /** The share of all the futures run where Andromeda and the Milky Way have merged by `gyr`. */
  shareMerged(gyr: number) {
    const s = this.m?.share;
    if (!s) {
      return 0;
    }
    const u = MathUtils.clamp(gyr / 0.5, 0, s.length - 1);
    const i = Math.min(Math.floor(u), s.length - 2);
    return MathUtils.lerp(s[i], s[i + 1], u - i);
  }

  get samples() {
    return this.m?.samples ?? 0;
  }

  // where `b` starts in future `f`, the Milky Way's centre drawn at `mw`: each future from its own draw of the
  // measurements, so they start a little apart
  private startOf3(f: number, b: FutureBody, mw: Vec): Vec {
    const m = this.m as Manifest;
    const i = m.bodies.indexOf(b);
    if (b === 'milky-way' || i < 0) {
      return mw;
    }
    const s = toEcliptic(...m.now[f][i]);
    return [mw[0] + s[0], mw[1] + s[1], mw[2] + s[2]];
  }

  /** Where Andromeda, the LMC and Triangulum start on `path`, from the Milky Way's centre, ecliptic AU. */
  startAt(path: FuturePath): Record<Moved, Vec> | null {
    const m = this.m;
    if (!m) {
      return null;
    }
    const f = this.index(path);
    const out = {} as Record<Moved, Vec>;
    for (const b of MOVED) {
      out[b] = toEcliptic(...m.now[f][m.bodies.indexOf(b)]);
    }
    return out;
  }

  /** How a path's future starts. */
  startOf(path: FuturePath) {
    return this.m?.starts[PATHS.indexOf(path)] ?? null;
  }

  /** Which future a path follows. */
  index(path: FuturePath) {
    return path === 'merge' ? (this.m?.merge ?? 0) : path === 'miss' ? (this.m?.miss ?? 0) : 0;
  }

  /** When each merger comes in a path's future, Gyr from now: the LMC's, Triangulum's and Andromeda's. */
  mergers(path: FuturePath): (number | null)[] {
    return this.m?.merged[this.index(path)] ?? [null, null, null];
  }

  // kpc from where `body` is now, along the galactic axes, in future `f` at `gyr`
  private kpc(f: number, body: number, gyr: number): Vec {
    const m = this.m as Manifest;
    return this.track(this.frames as Int16Array, f * m.bodies.length + body, gyr, m.unit);
  }

  private track(fr: Int16Array, row: number, gyr: number, unit: number): Vec {
    const m = this.m as Manifest;
    const u = MathUtils.clamp(gyr / m.step, 0, m.frames - 1);
    const i = Math.min(Math.floor(u), m.frames - 2);
    const t = u - i;
    const o = (row * m.frames + i) * 3;
    return [0, 1, 2].map((k) => MathUtils.lerp(fr[o + k], fr[o + 3 + k], t) * unit) as Vec;
  }

  /** How far each dwarf that leaves the Milky Way's side has moved from it, by row of localgroup.json, in
   * ecliptic AU, on `path` at `gyr`. */
  dwarfOffsets(path: FuturePath, gyr: number): Map<number, Vec> {
    const out = new Map<number, Vec>();
    const m = this.m;
    if (!m || !this.dwarfFrames) {
      return out;
    }
    const p = PATHS.indexOf(path);
    m.dwarfs.forEach((row, i) => {
      out.set(
        row,
        toEcliptic(...this.track(this.dwarfFrames as Int16Array, p * m.dwarfs.length + i, gyr, m.dwarfUnit)),
      );
    });
    return out;
  }

  /** How far Andromeda is from the Milky Way on `path` at `gyr`, in light years. */
  distanceLy(path: FuturePath, gyr: number) {
    const m = this.m;
    if (!m || !this.frames) {
      return null;
    }
    const f = this.index(path);
    const at = m.now[f][0];
    const d = this.kpc(f, 0, gyr);
    return Math.hypot(at[0] + d[0], at[1] + d[1], at[2] + d[2]) * LY_PER_KPC;
  }

  /** How far each galaxy has moved from where it is now, in ecliptic AU, on `path` at `gyr`. */
  offsets(path: FuturePath, gyr: number): Record<FutureBody, Vec> | null {
    const m = this.m;
    if (!m || !this.frames) {
      return null;
    }
    const f = this.index(path);
    const out = {} as Record<FutureBody, Vec>;
    m.bodies.forEach((b, i) => {
      out[b] = toEcliptic(...this.kpc(f, i, gyr));
    });
    return out;
  }

  /** How far each smaller galaxy has gone into the one that took it in, 0 to 1, on `path` at `gyr`. */
  gone(path: FuturePath, gyr: number): Record<'lmc' | 'triangulum', number> {
    const t = this.mergers(path);
    const k = (at: number | null) => (at === null ? 0 : MathUtils.smoothstep(gyr, at, at + FADE));
    return { lmc: k(t[OUT.lmc]), triangulum: k(t[OUT.triangulum]) };
  }

  /**
   * `now` where each galaxy is drawn at present; shows every future as a point at `gyr`, gone once that galaxy
   * has merged in it, and the path followed as a line, with `paths`.
   */
  update(
    on: boolean,
    path: FuturePath,
    gyr: number,
    now: Record<FutureBody, Vec>,
    mwMoved: Vec,
    paths = true,
  ) {
    this.group.visible = on && this.ready;
    // all starting on the galaxy, the 300 pile up into a bright streak along whichever way the motions are least
    // sure, so they come in only as they spread apart
    this.dotMat.opacity = 0.7 * MathUtils.smoothstep(gyr, 0.2, 1.5);
    const m = this.m;
    if (!this.group.visible || !m) {
      return;
    }
    const n = m.futures * MOVED.length;
    if (!this.dots) {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3));
      g.setAttribute('color', new BufferAttribute(new Float32Array(n * 3), 3));
      this.dots = new Points(g, this.dotMat);
      this.dots.frustumCulled = false;
      this.group.add(this.dots);
    }
    const key = `${path}${gyr}`;
    if (key !== this.shownAt) {
      this.shownAt = key;
      const pos = this.dots.geometry.getAttribute('position') as BufferAttribute;
      const col = this.dots.geometry.getAttribute('color') as BufferAttribute;
      const a = pos.array as Float32Array;
      const c = col.array as Float32Array;
      const followed = this.index(path);
      for (let f = 0; f < m.futures; f++) {
        MOVED.forEach((b, i) => {
          const at = m.merged[f][OUT[b]];
          const j = (f * MOVED.length + i) * 3;
          // the path followed is the galaxy itself, and the one most likely is Sawala et al.'s own, not a draw
          const shown = f !== followed && f !== 0 && (at === null || gyr < at);
          const p = toEcliptic(...this.kpc(f, i, gyr));
          // each future's own start is mostly off along our line of sight, where the distances are least sure, so
          // drawn there they made a streak through the galaxy at the start. They go from where the galaxy is drawn,
          // to show how far apart they move
          const from = this.startOf3(followed, b, now['milky-way']);
          for (let k = 0; k < 3; k++) {
            a[j + k] = from[k] + p[k];
          }
          const col3 = new Color(COLORS[b]).multiplyScalar(shown ? 1 : 0);
          c.set([col3.r, col3.g, col3.b], j);
        });
      }
      pos.needsUpdate = true;
      col.needsUpdate = true;
    }
    // the paths are drawn as they go through the Local Group, which stays put as the Milky Way moves through it
    this.trails.visible = paths;
    this.trails.position.set(-mwMoved[0], -mwMoved[1], -mwMoved[2]);
    const tkey = `${path}${now.andromeda.join()}`;
    if (tkey !== this.trailsFor) {
      this.trailsFor = tkey;
      for (const l of this.trails.children) {
        (l as Line).geometry.dispose();
      }
      this.trails.clear();
      const f = this.index(path);
      const mw = m.bodies.indexOf('milky-way');
      m.bodies.forEach((b, i) => {
        const end = b === 'milky-way' ? null : m.merged[f][OUT[b]];
        const pts: number[] = [];
        for (let k = 0; k < m.frames; k++) {
          const g = k * m.step;
          if (end !== null && g > end) {
            break;
          }
          const p = toEcliptic(...this.kpc(f, i, g));
          const w = b === 'milky-way' ? [0, 0, 0] : toEcliptic(...this.kpc(f, mw, g));
          const s = this.startOf3(f, b, now['milky-way']);
          pts.push(s[0] + p[0] + w[0], s[1] + p[1] + w[1], s[2] + p[2] + w[2]);
        }
        const line = new Line(
          new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(pts), 3)),
          new LineBasicMaterial({ color: COLORS[b], transparent: true, opacity: 0.45, depthWrite: false }),
        );
        line.frustumCulled = false;
        this.trails.add(line);
      });
    }
  }
}
