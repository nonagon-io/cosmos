import {
  BufferAttribute,
  BufferGeometry,
  type Group,
  LineBasicMaterial,
  LineSegments,
  MathUtils,
} from 'three';
import type { Vec } from '../astro/kepler';

/** A faint sphere of lines of latitude and longitude, `radius` AU across from its centre. */
export function sphereLines(radius: number) {
  const pts: number[] = [];
  const seg = 96;
  const ring = (f: (a: number) => [number, number, number]) => {
    for (let i = 0; i < seg; i++) {
      pts.push(...f((i / seg) * 2 * Math.PI), ...f(((i + 1) / seg) * 2 * Math.PI));
    }
  };
  for (let k = 1; k < 6; k++) {
    const lat = (k / 6) * Math.PI - Math.PI / 2;
    ring((a) => [
      Math.cos(lat) * Math.cos(a) * radius,
      Math.cos(lat) * Math.sin(a) * radius,
      Math.sin(lat) * radius,
    ]);
  }
  for (let k = 0; k < 6; k++) {
    const lon = (k / 6) * Math.PI;
    ring((a) => [
      Math.cos(a) * Math.cos(lon) * radius,
      Math.cos(a) * Math.sin(lon) * radius,
      Math.sin(a) * radius,
    ]);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pts), 3));
  g.computeBoundingSphere();
  const l = new LineSegments(
    g,
    new LineBasicMaterial({ color: '#8fb4ff', transparent: true, opacity: 0.32, depthWrite: false }),
  );
  l.frustumCulled = false;
  return l;
}

/** The edge of a region drawn as such a sphere, for the Areas layer: a void, say, that has nothing else to show it. */
export class Area {
  private readonly lines: LineSegments;

  constructor(
    parent: Group,
    readonly id: string,
    private readonly radius: number,
  ) {
    this.lines = sphereLines(1);
    parent.add(this.lines);
  }

  /**
   * `scale` is how much bigger space is than now, for one that moves apart with it; `zoom` how far the camera is
   * from what it is centred on. Zoomed in on a star, a void hundreds of millions of light years off would still
   * fill part of the sky, but with nothing else at its scale in view it looks near, so it waits for the zoom.
   */
  update(pos: Vec, scale: number, camDist: number, zoom: number, show: boolean) {
    const r = this.radius * scale;
    this.lines.position.set(...pos);
    this.lines.scale.setScalar(r);
    const out = camDist / r;
    const k = Math.min(1, Math.max(0, (out - 0.6) / 0.8)) * MathUtils.smoothstep(zoom / r, 0.05, 0.2);
    this.lines.visible = show && out < 200 && k > 0;
    (this.lines.material as LineBasicMaterial).opacity = 0.32 * k;
  }
}
