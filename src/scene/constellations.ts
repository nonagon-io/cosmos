import {
  BufferAttribute,
  BufferGeometry,
  type Group,
  LineBasicMaterial,
  LineSegments,
  MathUtils,
} from 'three';
import { AU_PER_LY, type Stars3D } from './stars';

/**
 * The constellations' figures as lines between their stars at the stars' real distances: from the Sun they are
 * the familiar shapes, and they come apart as the camera flies off. Loaded the first time they are turned on.
 */
export class Constellations {
  private lines: LineSegments | null = null;
  private loading = false;
  private seg: number[] = [];
  private placedAt = 0;
  private readonly mat = new LineBasicMaterial({
    color: '#7f9fd8',
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
  });

  constructor(
    private readonly parent: Group,
    private readonly stars: Stars3D,
  ) {}

  private async load() {
    this.loading = true;
    const res = await fetch(`${import.meta.env.BASE_URL}data/constellations.json`);
    if (!res.ok) {
      return;
    }
    const figures = (await res.json()) as { id: string; seg: number[] }[];
    this.seg = figures.flatMap((f) => f.seg);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.place(), 3));
    this.lines = new LineSegments(g, this.mat);
    this.lines.frustumCulled = false;
    this.parent.add(this.lines);
  }

  private place() {
    return new Float32Array(this.seg.flatMap((i) => this.stars.position(i)));
  }

  /** `sunDist` the camera's from the Sun in AU; `myr` the Galaxy's clock, which carries the stars round. */
  update(on: boolean, sunDist: number, myr = 0) {
    if (on && !this.lines && !this.loading) {
      void this.load();
    }
    if (!this.lines) {
      return;
    }
    if (myr !== this.placedAt) {
      this.placedAt = myr;
      this.lines.geometry.setAttribute('position', new BufferAttribute(this.place(), 3));
    }
    // fainter as they come apart into a tangle, and gone a few thousand light years out
    const fade = 1 - 0.7 * MathUtils.smoothstep(Math.log10(Math.max(sunDist, 1) / AU_PER_LY), 1.5, 2.5);
    const gone = 1 - MathUtils.smoothstep(Math.log10(Math.max(sunDist, 1) / AU_PER_LY), 3, 3.5);
    this.lines.visible = on && gone > 0;
    this.mat.opacity = 0.3 * fade * gone;
  }
}
