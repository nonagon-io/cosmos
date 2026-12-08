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
const FAR = 2.5e9 * AU_PER_LY;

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

interface Data {
  /** superstructure (1-5), RA, Dec, comoving Mpc and M200 in 1e14 suns, five to a cluster */
  members: number[][];
  names: string[];
  /** pairs of member indices */
  links: number[];
}

/**
 * The clusters of the five superstructures, each a dot growing with its mass, strung on the shortest links
 * that join each structure. They sit among the survey galaxies, placed by redshift the same way.
 */
export class Superstructures {
  private readonly group = new Group();
  private readonly dots: ShaderMaterial;
  private readonly lines: ShaderMaterial;
  private loaded = false;

  constructor(parent: Group) {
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

  async load(url: string) {
    const res = await fetch(url);
    if (!res.ok) {
      return;
    }
    const data = (await res.json()) as Data;
    const n = data.members.length;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const size = new Float32Array(n);
    const set = new Float32Array(n);
    const c = new Color();
    data.members.forEach(([ss, ra, dec, mpc, m200], i) => {
      const d = eclipticDir(ra, dec);
      for (let k = 0; k < 3; k++) {
        pos[i * 3 + k] = d[k] * mpc * AU_PER_MPC;
      }
      c.set(SUPERSTRUCTURES[ss - 1].color);
      col.set([c.r, c.g, c.b], i * 3);
      // 2 to 9 pixels over the catalogue's 0.3 to 12 times 1e14 suns
      size[i] = 2.4 * Math.cbrt(m200) + 1.5;
      set[i] = ss - 1;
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
    lines.setIndex(data.links);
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
    const k = Cosmicflows.presence(sunDist) * Math.min(1, (FAR / sunDist) ** 2);
    this.group.visible = on && this.loaded && k > 0.01;
    const f = SUPERSTRUCTURES.findIndex((s) => s.id === focus);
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
