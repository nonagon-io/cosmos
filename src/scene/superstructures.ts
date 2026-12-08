import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  LineSegments,
  NormalBlending,
  Points,
  ShaderMaterial,
} from 'three';
import type { Vec } from '../astro/kepler';
import { Cosmicflows, SEEN } from './cosmicflows';
import { LOGDEPTH_FRAG, LOGDEPTH_FRAG_PARS, LOGDEPTH_VERT, LOGDEPTH_VERT_PARS } from './glsl';
import { AU_PER_LY, eclipticDir } from './stars';

const AU_PER_MPC = 3.26156e6 * AU_PER_LY;
// about where Quipu, the biggest, is framed from: further out the clusters crowd into fewer pixels, so their light
// goes down with the square of the distance instead of piling up
export const SUPER_FAR = 2.5e9 * AU_PER_LY;

/** Böhringer et al. 2025's superstructures in their table's order, by region id. */
export const SUPERSTRUCTURES = [
  { id: 'quipu', color: '#ffb454' },
  { id: 'shapley-superstructure', color: '#ff7a9a' },
  { id: 'serpens-corona-borealis', color: '#7cd3ff' },
  { id: 'hercules-superstructure', color: '#a6f08c' },
  { id: 'sculptor-pegasus', color: '#c9a2ff' },
];

// as the galaxy points: full out to `reach` times the zoom, then down with the square of the distance
const VERT = /* glsl */ `
${LOGDEPTH_VERT_PARS}
attribute vec3 aColor;
attribute float aSize;
attribute float aSet;
uniform float zoom;
uniform float reach;
uniform float scale;
uniform float lit;
uniform float focus;
varying vec3 vColor;
varying float vA;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float r = reach * zoom / length(mv.xyz);
  vA = min(1.0, r * r) * (focus < 0.0 || abs(aSet - focus) < 0.5 ? 1.0 : lit);
  vColor = aColor;
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * scale;
  ${LOGDEPTH_VERT}
}
`;

const DOT_FRAG = /* glsl */ `
${LOGDEPTH_FRAG_PARS}
uniform float opacity;
varying vec3 vColor;
varying float vA;
void main() {
  ${LOGDEPTH_FRAG}
  float r = length(gl_PointCoord - 0.5) * 2.0;
  if (r > 1.0) discard;
  gl_FragColor = vec4(vColor, opacity * vA * smoothstep(1.0, 0.6, r));
  #include <colorspace_fragment>
}
`;

const LINE_FRAG = /* glsl */ `
${LOGDEPTH_FRAG_PARS}
uniform float opacity;
varying vec3 vColor;
varying float vA;
void main() {
  ${LOGDEPTH_FRAG}
  gl_FragColor = vec4(vColor, opacity * vA);
  #include <colorspace_fragment>
}
`;

/** A point to draw: which set it is in, RA and Dec in degrees, comoving Mpc, and its size in pixels. */
export interface WebPoint {
  set: number;
  ra: number;
  dec: number;
  mpc: number;
  size: number;
}

/** Böhringer et al. 2025's table: superstructure (1-5), RA, Dec, comoving Mpc and M200 in 1e14 suns, with the
 * friends-of-friends links as pairs of member indices. */
export async function superstructurePoints(url: string) {
  const res = await fetch(url);
  if (!res.ok) {
    return null;
  }
  const data = (await res.json()) as { members: number[][]; links: number[] };
  const points = data.members.map(
    ([ss, ra, dec, mpc, m200]): WebPoint => ({
      set: ss - 1,
      ra,
      dec,
      mpc,
      // 2 to 9 pixels over the catalogue's 0.3 to 12 times 1e14 suns
      size: 2.4 * Math.cbrt(m200) + 1.5,
    }),
  );
  return { points, links: data.links };
}

/**
 * Points out among the survey galaxies, placed by redshift the same way, each set with its region and colour,
 * and links between them if any: the clusters of the five superstructures, each a dot growing with its mass,
 * with the friends-of-friends links that make each one; or the bursts behind a claimed one. Past `far` AU from
 * the Sun they dim with the square of the distance.
 */
export class Superstructures {
  private readonly group = new Group();
  private readonly dots: ShaderMaterial;
  private readonly lines: ShaderMaterial;
  private loaded = false;

  constructor(
    parent: Group,
    private readonly sets: { id: string; color: string }[],
    private readonly far: number,
  ) {
    const uniforms = (opacity: number) => ({
      zoom: SEEN.zoom,
      reach: SEEN.reach,
      scale: { value: 1 },
      lit: { value: 0.35 },
      focus: { value: -1 },
      opacity: { value: opacity },
    });
    const mat = (frag: string) =>
      new ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: frag,
        uniforms: uniforms(0),
        transparent: true,
        depthWrite: false,
        blending: NormalBlending,
      });
    this.dots = mat(DOT_FRAG);
    this.lines = mat(LINE_FRAG);
    this.group.visible = false;
    parent.add(this.group);
  }

  load(points: WebPoint[], links: number[] = []) {
    const n = points.length;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const size = new Float32Array(n);
    const set = new Float32Array(n);
    const c = new Color();
    points.forEach((q, i) => {
      const d = eclipticDir(q.ra, q.dec);
      for (let k = 0; k < 3; k++) {
        pos[i * 3 + k] = d[k] * q.mpc * AU_PER_MPC;
      }
      c.set(this.sets[q.set].color);
      col.set([c.r, c.g, c.b], i * 3);
      size[i] = q.size;
      set[i] = q.set;
    });
    const dots = new BufferGeometry();
    dots.setAttribute('position', new BufferAttribute(pos, 3));
    dots.setAttribute('aColor', new BufferAttribute(col, 3));
    dots.setAttribute('aSize', new BufferAttribute(size, 1));
    dots.setAttribute('aSet', new BufferAttribute(set, 1));
    const lines = new BufferGeometry();
    lines.setAttribute('position', dots.getAttribute('position'));
    lines.setAttribute('aColor', dots.getAttribute('aColor'));
    lines.setAttribute('aSize', dots.getAttribute('aSize'));
    lines.setAttribute('aSet', dots.getAttribute('aSet'));
    lines.setIndex(links);
    const p = new Points(dots, this.dots);
    const l = new LineSegments(lines, this.lines);
    p.frustumCulled = l.frustumCulled = false;
    this.group.add(l, p);
    this.loaded = true;
  }

  /** Back on the universe's timeline, as the survey galaxies: `a` its size then against now. */
  setExpansion(a: number) {
    this.group.scale.setScalar(a);
  }

  setTime(shift: Vec) {
    this.group.position.set(-shift[0], -shift[1], -shift[2]);
  }

  /** `focus` the region id in view, which shows brighter than the rest. */
  update(sunDist: number, pixelRatio: number, on: boolean, focus: string | undefined) {
    const k = Cosmicflows.presence(sunDist) * Math.min(1, (this.far / sunDist) ** 2);
    this.group.visible = on && this.loaded && k > 0.01;
    const f = this.sets.findIndex((s) => s.id === focus);
    for (const [m, a] of [
      [this.dots, 0.9],
      [this.lines, 0.4],
    ] as const) {
      m.uniforms.opacity.value = a * k;
      m.uniforms.scale.value = pixelRatio;
      m.uniforms.focus.value = f;
    }
  }
}

/** The bursts behind the claimed Hercules-Corona Borealis Great Wall, its only set. */
export const HERCULES_WALL = { id: 'hercules-corona-borealis-wall', color: '#9fb4ff' };
// framed whole from about twice as far out as the superstructures, so they dim from further
export const HERCULES_WALL_FAR = 2.5e10 * AU_PER_LY;

/** Horváth et al. 2015's 44 bursts between z of 1.6 and 2.1: RA, Dec, comoving Mpc, and 1 for the 25 inside
 * the circle their strongest count used, drawn bigger. With that circle as a cone from us cut by the shell of
 * those redshifts: its near and far rims, and lines between them. */
export async function wallPoints(url: string) {
  const res = await fetch(url);
  if (!res.ok) {
    return null;
  }
  const data = (await res.json()) as {
    bursts: number[][];
    cone: { ra: number; dec: number; radius: number; near: number; far: number };
  };
  const points = data.bursts.map(
    ([ra, dec, mpc, inside]): WebPoint => ({ set: 0, ra, dec, mpc, size: inside ? 6 : 3.5 }),
  );
  const links: number[] = [];
  const { ra, dec, radius, near, far } = data.cone;
  const r = Math.PI / 180;
  const seg = 96;
  const rim = (mpc: number) => {
    const start = points.length;
    for (let i = 0; i < seg; i++) {
      // the point `radius` from the centre, `i` of the way round, on the sky
      const a = (i / seg) * 2 * Math.PI;
      const sd =
        Math.sin(dec * r) * Math.cos(radius * r) + Math.cos(dec * r) * Math.sin(radius * r) * Math.cos(a);
      const d = Math.asin(sd);
      const dra = Math.atan2(
        Math.sin(a) * Math.sin(radius * r) * Math.cos(dec * r),
        Math.cos(radius * r) - Math.sin(dec * r) * sd,
      );
      points.push({ set: 0, ra: ra + dra / r, dec: d / r, mpc, size: 0 });
      links.push(start + i, start + ((i + 1) % seg));
    }
    return start;
  };
  const a = rim(near);
  const b = rim(far);
  for (let i = 0; i < seg; i += seg / 12) {
    links.push(a + i, b + i);
  }
  return { points, links };
}
