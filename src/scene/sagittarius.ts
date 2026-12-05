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
import { toEcliptic } from './galaxy';
import { AU_PER_LY } from './stars';
import { haze } from './textures';

/** How far out the whole stream, some 200 kpc across, about fills the view. */
const STREAM_FILLS_LY = 300000;

interface Manifest {
  count: number;
  from: number;
  step: number;
  frames: number;
  unit: number;
  core: Vec[];
  strip: number[];
}

/**
 * The Sagittarius dwarf galaxy being torn apart by the Milky Way, as Vasiliev, Belokurov & Erkal 2021's N-body
 * model has it now, and each of its particles run back and on along the timeline (scripts/fetch-data.ts). A
 * point stands for some thousands of stars; the real stream is far too faint for any eye, so it is a faint haze
 * unless the viewer asks for it brightened.
 */
export class SgrStream {
  readonly group = new Group();
  private manifest: Manifest | null = null;
  private frames: Int16Array | null = null;
  private loading = false;
  private points: Points | null = null;
  private shownMyr = Number.NaN;
  private readonly mat = new PointsMaterial({
    map: haze(),
    vertexColors: true,
    size: 3,
    sizeAttenuation: false,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    opacity: 0,
  });

  /** How far the future's stars (mergerstars.ts) have taken over from this, 0 to 1. */
  byStars = 0;

  /** Settles once the dwarf's path is known, for `coreMoved`. */
  readonly ready: Promise<void>;

  constructor(parent: Group) {
    parent.add(this.group);
    this.ready = this.loadManifest();
  }

  private async loadManifest() {
    const res = await fetch(`${import.meta.env.BASE_URL}data/sgr-stream.json`);
    if (res.ok) {
      this.manifest = (await res.json()) as Manifest;
    }
  }

  private async load() {
    this.loading = true;
    const res = await fetch(`${import.meta.env.BASE_URL}data/sgr-stream.bin`);
    const m = this.manifest;
    if (!res.ok || !m) {
      return;
    }
    this.frames = new Int16Array(await res.arrayBuffer());
    const col = new Float32Array(m.count * 3);
    const old = new Color('#ffd9a8');
    const young = new Color('#fff2dc');
    m.strip.forEach((t, i) => {
      // the stream fainter the longer ago it was torn off. The dwarf is sampled more thinly than the stream
      // (scripts/fetch-data.ts), which leaves it not so much brighter as it is
      const k = t === 0 ? 0.8 : 0.5 + 0.5 * Math.exp(t / 1500);
      const c = old
        .clone()
        .lerp(young, t === 0 ? 1 : 0)
        .multiplyScalar(k);
      col.set([c.r, c.g, c.b], i * 3);
    });
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(m.count * 3), 3));
    g.setAttribute('color', new BufferAttribute(col, 3));
    this.points = new Points(g, this.mat);
    this.points.frustumCulled = false;
    this.group.add(this.points);
  }

  /** Where the frames put things at `myr`, by Catmull-Rom through the four round it. */
  private blend(myr: number) {
    const m = this.manifest as Manifest;
    const u = MathUtils.clamp((myr - m.from) / m.step, 0, m.frames - 1);
    const i = Math.min(Math.floor(u), m.frames - 2);
    const t = u - i;
    const idx = [i - 1, i, i + 1, i + 2].map((k) => MathUtils.clamp(k, 0, m.frames - 1));
    const t2 = t * t;
    const t3 = t2 * t;
    return [
      -0.5 * t3 + t2 - 0.5 * t,
      1.5 * t3 - 2.5 * t2 + 1,
      -1.5 * t3 + 2 * t2 + 0.5 * t,
      0.5 * t3 - 0.5 * t2,
    ].map((w, k) => [idx[k], w] as const);
  }

  /** How far the dwarf has moved from where it is now at `myr`, in AU in the scene's frame. */
  coreMoved(myr: number): Vec | null {
    const m = this.manifest;
    if (!m) {
      return null;
    }
    const d = [0, 0, 0];
    for (const [f, w] of this.blend(myr)) {
      for (let k = 0; k < 3; k++) {
        d[k] += m.core[f][k] * w;
      }
    }
    return toEcliptic(d[0], d[1], d[2]);
  }

  /**
   * `sunDist` the camera's from the Sun in AU; `shift` where the Galaxy has carried the Sun at `myr`; `bright` to
   * show its shape, or else a haze only a little brighter than it really is, which no eye could see.
   */
  update(myr: number, sunDist: number, shift: Vec, bright: boolean) {
    const ly = sunDist / AU_PER_LY;
    // inside the Galaxy's disk it would be all round, in front of everything; it comes in as the Galaxy does
    const k = MathUtils.smoothstep(ly, 8000, 40000) * (1 - MathUtils.smoothstep(ly, 2e6, 8e6));
    if (k > 0 && this.manifest && !this.frames && !this.loading) {
      void this.load();
    }
    this.group.visible = k > 0 && this.byStars < 1 && this.points !== null;
    this.group.position.set(-shift[0], -shift[1], -shift[2]);
    // each point holds its size on screen, so from further out they pile up on fewer pixels and the stream
    // looked brighter the further away it was. A patch of sky keeps the same brightness at any distance, so each
    // point gives less light as the points crowd together, past where the stream about fills the view
    const crowd = Math.min(1, (STREAM_FILLS_LY / ly) ** 2);
    this.mat.opacity = k * crowd * (bright ? 1 : 0.1) * (1 - this.byStars);
    this.mat.size = bright ? 3 : 4;
    const m = this.manifest;
    if (!this.group.visible || !m || !this.frames || !this.points || myr === this.shownMyr) {
      return;
    }
    this.shownMyr = myr;
    const pos = this.points.geometry.getAttribute('position') as BufferAttribute;
    const a = pos.array as Float32Array;
    const fr = this.blend(myr);
    const n = m.count;
    for (let i = 0; i < n; i++) {
      let x = 0;
      let y = 0;
      let z = 0;
      for (const [f, w] of fr) {
        const o = (f * n + i) * 3;
        x += this.frames[o] * w;
        y += this.frames[o + 1] * w;
        z += this.frames[o + 2] * w;
      }
      const p = toEcliptic(x * m.unit, y * m.unit, z * m.unit);
      a[i * 3] = p[0];
      a[i * 3 + 1] = p[1];
      a[i * 3 + 2] = p[2];
    }
    pos.needsUpdate = true;
  }
}
