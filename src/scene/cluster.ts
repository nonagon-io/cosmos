import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Group,
  MathUtils,
  Points,
  ShaderMaterial,
} from 'three';
import type { Vec } from '../astro/kepler';
import { LOGDEPTH_FRAG, LOGDEPTH_FRAG_PARS, LOGDEPTH_VERT, LOGDEPTH_VERT_PARS } from './glsl';
import { KINDS as FIELD, REACH_AU as FIELD_REACH } from './localstars';
import { AU_PER_LY, Stars3D, starColor } from './stars';

const AU_PER_PC = 206264.806;
const CELL = 0.03 * AU_PER_PC;
const REACH = 3;
const REACH_AU = (REACH + 0.5) * CELL;
// the faint stars drawn for the whole cluster from afar, each standing for many
const SAMPLE = 40000;
// kept clear round a pulsar in it, so no made-up star sits in its own views
const CLEAR = 500;
const EXPOSURE = 1.2;
// how far out the Galaxy's stars round the cluster are drawn with it, in parsecs
const FIELD_PC = 90;

// An old cluster's stars by share of their number: no young hot stars, a turnoff near the Sun's brightness,
// red giants and a red horizontal branch, a few blue stragglers, and many white dwarfs
type Kind = [share: number, mag: [number, number], bv: [number, number]];
const KINDS: Kind[] = [
  [0.55, [8.5, 14], [1.35, 1.8]],
  [0.17, [6, 8.5], [0.8, 1.35]],
  [0.08, [3.8, 6], [0.55, 0.8]],
  [0.01, [2.5, 3.8], [0.7, 1.0]],
  [0.006, [-2.5, 2.5], [1.0, 1.8]],
  [0.003, [0.3, 1.0], [0.9, 1.1]],
  [0.001, [1.5, 3.5], [0.1, 0.45]],
  [0.18, [11, 15], [-0.1, 0.4]],
];

const vert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
attribute vec3 aColor;
attribute float aAbs;
attribute float aGlow;
uniform float scale;
uniform float cap;
uniform float exposure;
uniform float reach;
uniform float far;
uniform float handoff;
uniform vec3 eye;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float pc = max(length(mv.xyz) / 206264.806, 1e-7);
  float mag = aAbs + 5.0 * log(pc) / log(10.0) - 5.0 - exposure;
  float flux = pow(10.0, -0.4 * mag);
  if (aGlow > 0.5) {
    // the light of the many faint stars, too faint one by one but adding up to the glow between the bright
    gl_PointSize = 1.5 * scale;
    vAlpha = min(flux * 2.0, 0.25);
  } else {
    // no bigger than the cluster's size on screen allows, so from far off it is a single point of light
    gl_PointSize = clamp(1.0 + 2.2 * pow(flux, 0.25), 1.0, cap) * scale;
    // held short of full, so where thousands overlap in the core they build to white gradually, not at once
    vAlpha = clamp(0.05 + flux * 3.0, 0.05, 0.6) * (1.0 - smoothstep(6.2, 7.0, mag));
  }
  // the stars drawn one for one round the camera hand over to the sample of the whole further out
  float s = smoothstep(0.55, 1.0, length(position - eye) / reach);
  vAlpha *= mix(1.0, mix(1.0 - s, s, far), handoff);
  // too faint to see from here: not drawn at all (the fragment shader would drop it anyway)
  if (vAlpha < 0.004) {
    gl_PointSize = 0.0;
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vColor = aColor;
  gl_Position = projectionMatrix * mv;
  ${LOGDEPTH_VERT}
}
`;

const frag = /* glsl */ `
${LOGDEPTH_FRAG_PARS}
uniform float opacity;
varying vec3 vColor;
varying float vAlpha;
void main() {
  ${LOGDEPTH_FRAG}
  if (vAlpha < 0.004) discard;
  float d = length(gl_PointCoord - 0.5) * 2.0;
  gl_FragColor = vec4(vColor, exp(-d * d * 5.0) * vAlpha * opacity);
  #include <colorspace_fragment>
}
`;

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

function poisson(mean: number, r: () => number) {
  if (mean > 30) {
    return Math.max(
      0,
      Math.round(
        mean + Math.sqrt(mean) * Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r()),
      ),
    );
  }
  const l = Math.exp(-mean);
  let k = 0;
  let p = r();
  while (p > l) {
    k++;
    p *= r();
  }
  return k;
}

function star(r: () => number, kinds = KINDS): [abs: number, bv: number] {
  let u = r() * kinds.reduce((t, k) => t + k[0], 0);
  let kind = kinds[0];
  for (const k of kinds) {
    kind = k;
    if (u < k[0]) {
      break;
    }
    u -= k[0];
  }
  return [MathUtils.lerp(kind[1][0], kind[1][1], r()), MathUtils.lerp(kind[2][0], kind[2][1], r())];
}

export interface ClusterSpec {
  /** For a pulsar's cluster, its centre from the pulsar on the sky, in AU east and north; how far along our
   * line of sight it is from the pulsar is not known, and is taken as none. */
  east?: number;
  north?: number;
  /** Core and tidal radius in parsecs, and how many stars in all. */
  rc: number;
  rt: number;
  stars: number;
  /** Flattening (1 - short axis over long) as seen on the sky, and the position angle of the long axis in
   * degrees: drawn as squashed along a short axis lying in the plane of the sky. */
  flat?: number;
  pa?: number;
  /** The share of its horizontal branch that is blue rather than red. */
  blueHB?: number;
  /** Over what distance from it, as log10 light years, it fades from view: dust hides some sooner. */
  fade?: [number, number];
}

/** Globular clusters drawn in made-up stars, by their region's id. */
// Shape from Harris's catalogue (2010 edition: concentration, core radius, flattening), at Baumgardt & Vasiliev
// 2021's distances, with Baumgardt's masses at about 2.2 stars a sun, as for Terzan 5
export const GLOBULARS: Record<string, ClusterSpec> = {
  // core 2.37', tidal radius 48.4' at 5.43 kpc; flattened 0.17 along position angle 100 (van de Ven et al. 2006);
  // 3.94 million suns; its horizontal branch mostly blue, the hottest known (D'Cruz et al. 2000)
  'omega-centauri': { rc: 3.74, rt: 76.5, stars: 8670000, flat: 0.17, pa: 100, blueHB: 0.8, fade: [5, 5.3] },
  // core 0.36', tidal radius 42.3' at 4.52 kpc; flattened 0.09, along a position angle not found and guessed
  // square to its rotation axis (about 135); 853,000 suns; its horizontal branch almost all red
  // core 0.62', tidal radius 21.0' at 7.42 kpc; flattened 0.11 (Harris), its outer envelope's long axis at 162
  // from the north galactic pole (Chen & Chen 2010), 78 from celestial north; 484,000 suns; its horizontal
  // branch almost all blue (index +0.97, Mackey & van den Bergh 2005)
  m13: { rc: 1.34, rt: 45.3, stars: 1065000, flat: 0.11, pa: 78, blueHB: 0.97, fade: [5, 5.3] },
  '47-tucanae': { rc: 0.473, rt: 55.6, stars: 1880000, flat: 0.09, pa: 45, blueHB: 0.01, fade: [5, 5.3] },
};

/**
 * Made-up stars of a globular cluster: as many as it holds and spread as its measured King profile says,
 * but none of them real. Round the camera they are
 * drawn one for one, from cells that always get the same stars; the whole is a smaller sample, each star made
 * brighter to stand for those left out.
 */
export class Cluster {
  private readonly local: Points;
  private readonly far: Points;
  private readonly localGroup = new Group();
  private readonly mats: ShaderMaterial[] = [];
  private readonly n0: number;
  private readonly xt: number;
  private field: Points | null = null;
  private readonly rc: number;
  private readonly rt: number;
  private readonly fade: [number, number];
  // squashed by q along axis
  private readonly q: number;
  private readonly axis: Vec;
  private readonly kinds: Kind[];
  private cell = '';
  shown = 0;
  /** 0..1, set from outside: the share of the cluster's own stars drawn. */
  thin = 1;
  private nBright = 0;

  constructor(
    parent: Group,
    readonly centre: Vec,
    private readonly clear: Vec | null,
    spec: ClusterSpec,
    axes: [Vec, Vec, Vec],
  ) {
    this.fade = spec.fade ?? [3.9, 4.3];
    this.q = 1 - (spec.flat ?? 0);
    const pa = ((spec.pa ?? 0) + 90) * MathUtils.DEG2RAD;
    const [north, east] = axes;
    this.axis = north.map((n, i) => Math.cos(pa) * n + Math.sin(pa) * east[i]) as Vec;
    const b = spec.blueHB ?? 0;
    const hb = KINDS[5];
    this.kinds = [
      ...KINDS.slice(0, 5),
      [hb[0] * (1 - b), hb[1], hb[2]],
      ...KINDS.slice(6),
      // a blue horizontal branch, hotter and in visual light fainter the hotter it is
      [hb[0] * b, [0.3, 3], [-0.25, 0.2]],
    ];
    this.rc = spec.rc * AU_PER_PC;
    this.rt = spec.rt * AU_PER_PC;
    this.xt = this.rt / this.rc;
    // stars within each radius, by King's profile summed outward, as a share of all
    const steps = 4096;
    const cdf = [0];
    for (let i = 1; i <= steps; i++) {
      const x = (this.xt * (i - 0.5)) / steps;
      cdf.push(cdf[i - 1] + this.king(x) * x * x);
    }
    const total = cdf[steps];
    this.n0 = spec.stars / (4 * Math.PI * this.rc ** 3 * total * (this.xt / steps));
    for (let i = 0; i <= steps; i++) {
      cdf[i] /= total;
    }
    for (const far of [0, 1, 1]) {
      this.mats.push(
        new ShaderMaterial({
          vertexShader: vert,
          fragmentShader: frag,
          uniforms: {
            scale: { value: 1 },
            cap: { value: 7 },
            opacity: { value: 0 },
            exposure: { value: 0 },
            reach: { value: REACH_AU },
            far: { value: far },
            handoff: { value: 1 },
            eye: { value: [0, 0, 0] },
          },
          transparent: true,
          depthWrite: false,
          blending: AdditiveBlending,
        }),
      );
    }
    this.local = new Points(new BufferGeometry(), this.mats[0]);
    this.local.frustumCulled = false;
    this.localGroup.add(this.local);
    parent.add(this.localGroup);

    const r = rng(0x5eed7e2);
    const pos: number[] = [];
    const col: number[] = [];
    const abs: number[] = [];
    const glow: number[] = [];
    const radius = () => {
      const u = r();
      let j = 1;
      while (j < steps && cdf[j] < u) {
        j++;
      }
      return ((j - 1 + (u - cdf[j - 1]) / Math.max(cdf[j] - cdf[j - 1], 1e-12)) / steps) * this.rt;
    };
    // the giants, subgiants and the like, the stars that show one by one in pictures of a cluster
    const bright = this.kinds.filter((k) => k[1][0] < 3);
    const faint = this.kinds.filter((k) => k[1][0] >= 3);
    const share = (ks: typeof KINDS) => ks.reduce((t, k) => t + k[0], 0);
    // the giants, subgiants and the like, the stars that show one by one in pictures of a cluster, all of them;
    // the rest a sample, each made brighter to stand for those left out
    const nBright = Math.round(spec.stars * share(bright));
    const boost = 2.5 * Math.log10((spec.stars * share(faint)) / SAMPLE);
    for (let i = 0; i < nBright + SAMPLE; i++) {
      const rad = radius();
      const z = 2 * r() - 1;
      const phi = 2 * Math.PI * r();
      const s = Math.sqrt(1 - z * z);
      const a = this.axis;
      const p: Vec = [rad * s * Math.cos(phi), rad * s * Math.sin(phi), rad * z];
      const along = (1 - this.q) * (p[0] * a[0] + p[1] * a[1] + p[2] * a[2]);
      pos.push(p[0] - along * a[0], p[1] - along * a[1], p[2] - along * a[2]);
      const isBright = i < nBright;
      const [m, bv] = star(r, isBright ? bright : faint);
      const c = starColor(bv);
      col.push(c.r, c.g, c.b);
      abs.push(isBright ? m : m - boost);
      glow.push(isBright ? 0 : 1);
    }
    // the glow first, then the stars, so that a share of the stars can be drawn (thin)
    const turn = (a: number[], k: number) =>
      new Float32Array([...a.slice(k * nBright), ...a.slice(0, k * nBright)]);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(turn(pos, 3), 3));
    g.setAttribute('aColor', new BufferAttribute(turn(col, 3), 3));
    g.setAttribute('aAbs', new BufferAttribute(turn(abs, 1), 1));
    g.setAttribute('aGlow', new BufferAttribute(turn(glow, 1), 1));
    this.nBright = nBright;
    this.far = new Points(g, this.mats[1]);
    this.far.frustumCulled = false;
    this.far.position.set(...centre);
    parent.add(this.far);
  }

  /** Moves it all to where `centre`, shared with its region, now is. */
  place() {
    const c = this.centre;
    const f = this.far.position;
    const d = [c[0] - f.x, c[1] - f.y, c[2] - f.z];
    if (d[0] === 0 && d[1] === 0 && d[2] === 0) {
      return;
    }
    for (const o of [this.far, this.field, this.localGroup]) {
      o?.position.set(o.position.x + d[0], o.position.y + d[1], o.position.z + d[2]);
    }
  }

  /** King's (1962) density at `x` core radii, against the centre's: it falls smoothly to nothing at the tidal
   * radius, where a cut-off profile would leave the cluster an edge. */
  private king(x: number) {
    if (x >= this.xt) {
      return 0;
    }
    const f = (z: number) => (Math.acos(z) / z - Math.sqrt(1 - z * z)) / (z * z);
    const zt = 1 / Math.sqrt(1 + this.xt ** 2);
    return f(Math.sqrt(1 + x * x) * zt) / f(zt);
  }

  private density(p: Vec) {
    const v = p.map((x, i) => x - this.centre[i]);
    const a = v[0] * this.axis[0] + v[1] * this.axis[1] + v[2] * this.axis[2];
    // as far out as it would be in the cluster before it was squashed, the same number in less room
    const d = Math.sqrt(Math.max(0, v[0] ** 2 + v[1] ** 2 + v[2] ** 2 - a * a + (a / this.q) ** 2));
    return (this.n0 / this.q) * this.king(d / this.rc);
  }

  /**
   * The Galaxy's own stars round the cluster, `n` a cubic AU there, thinning out by FIELD_PC: from afar they
   * come into view along with the cluster, so it never shows as a ball with nothing round it. Close by, the
   * made-up stars round the camera (localstars.ts) take over from them.
   */
  surround(n: number, parent: Group) {
    const rf = FIELD_PC * AU_PER_PC;
    const w = (r: number) => 1 - MathUtils.smoothstep(r / rf, 0.3, 1);
    const steps = 1024;
    const cdf = [0];
    for (let i = 1; i <= steps; i++) {
      const r = (rf * (i - 0.5)) / steps;
      cdf.push(cdf[i - 1] + w(r) * r * r);
    }
    const count = n * 4 * Math.PI * cdf[steps] * (rf / steps);
    const r = rng(0xf1e1d);
    const radius = () => {
      const u = r() * cdf[steps];
      let j = 1;
      while (j < steps && cdf[j] < u) {
        j++;
      }
      return ((j - 1 + (u - cdf[j - 1]) / Math.max(cdf[j] - cdf[j - 1], 1e-12)) / steps) * rf;
    };
    // the A and B stars and the giants one for one, the rest a sample adding up to a glow
    const bright = FIELD.slice(4, 7);
    const faint = [...FIELD.slice(0, 4), FIELD[7]];
    const share = (ks: typeof FIELD) => ks.reduce((t, k) => t + k[0], 0);
    const nBright = Math.round(count * share(bright));
    const boost = 2.5 * Math.log10((count * share(faint)) / SAMPLE);
    const pos: number[] = [];
    const col: number[] = [];
    const abs: number[] = [];
    const glow: number[] = [];
    for (let i = 0; i < nBright + SAMPLE; i++) {
      const rad = radius();
      const z = 2 * r() - 1;
      const phi = 2 * Math.PI * r();
      const s = Math.sqrt(1 - z * z);
      pos.push(rad * s * Math.cos(phi), rad * s * Math.sin(phi), rad * z);
      const isBright = i < nBright;
      const [m, bv] = star(r, isBright ? bright : faint);
      const c = starColor(bv);
      col.push(c.r, c.g, c.b);
      abs.push(isBright ? m : m - boost);
      glow.push(isBright ? 0 : 1);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('aColor', new BufferAttribute(new Float32Array(col), 3));
    g.setAttribute('aAbs', new BufferAttribute(new Float32Array(abs), 1));
    g.setAttribute('aGlow', new BufferAttribute(new Float32Array(glow), 1));
    this.field = new Points(g, this.mats[2]);
    this.field.frustumCulled = false;
    this.field.position.set(...this.centre);
    this.mats[2].uniforms.reach.value = FIELD_REACH;
    parent.add(this.field);
  }

  private build(ix: number, iy: number, iz: number) {
    const pos: number[] = [];
    const col: number[] = [];
    const abs: number[] = [];
    const o: Vec = [ix * CELL, iy * CELL, iz * CELL];
    const q = this.clear;
    for (let x = -REACH; x <= REACH; x++) {
      for (let y = -REACH; y <= REACH; y++) {
        for (let z = -REACH; z <= REACH; z++) {
          const cx = ix + x;
          const cy = iy + y;
          const cz = iz + z;
          const r = rng(Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663) ^ Math.imul(cz, 83492791) ^ 0x7e25);
          const n = poisson(
            this.density([(cx + 0.5) * CELL, (cy + 0.5) * CELL, (cz + 0.5) * CELL]) * CELL ** 3,
            r,
          );
          for (let i = 0; i < n; i++) {
            const p: Vec = [(cx + r()) * CELL, (cy + r()) * CELL, (cz + r()) * CELL];
            const [m, bv] = star(r, this.kinds);
            if (q && Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < CLEAR) {
              continue;
            }
            pos.push(p[0] - o[0], p[1] - o[1], p[2] - o[2]);
            const c = starColor(bv);
            col.push(c.r, c.g, c.b);
            abs.push(m);
          }
        }
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('aColor', new BufferAttribute(new Float32Array(col), 3));
    g.setAttribute('aAbs', new BufferAttribute(new Float32Array(abs), 1));
    g.setAttribute('aGlow', new BufferAttribute(new Float32Array(abs.length), 1));
    this.local.geometry.dispose();
    this.local.geometry = g;
    this.localGroup.position.set(...o);
  }

  /** The camera and its distance from the Sun, in AU; `on` 0..1 from outside. */
  update(cam: Vec, sunDist: number, pixelRatio: number, on: number, localShown: number) {
    const d = Math.hypot(cam[0] - this.centre[0], cam[1] - this.centre[1], cam[2] - this.centre[2]);
    // shrinking to a point of light with distance, and gone by about the Sun's distance from it, where in truth
    // dust hides it
    const k = on * (1 - MathUtils.smoothstep(Math.log10(d / AU_PER_LY), ...this.fade));
    // roughly how many pixels across its tidal radius is
    const px = (this.rt / Math.max(d, 1)) * 900;
    this.shown = k * (1 - MathUtils.smoothstep(d / this.rt, 1, 3));
    this.far.visible = k > 0.01;
    if (this.field) {
      this.field.visible = this.far.visible;
    }
    this.local.visible = this.far.visible && d < this.rt + REACH_AU;
    this.far.geometry.setDrawRange(0, SAMPLE + Math.ceil(this.nBright * this.thin));
    if (!this.far.visible) {
      return;
    }
    if (this.local.visible) {
      const ix = Math.floor(cam[0] / CELL);
      const iy = Math.floor(cam[1] / CELL);
      const iz = Math.floor(cam[2] / CELL);
      const key = `${ix},${iy},${iz}`;
      if (key !== this.cell) {
        this.cell = key;
        this.build(ix, iy, iz);
      }
    }
    // Inside, hundreds of neighbours outshine Venus. Dimmed by as much as they are nearer than the Sun's
    // neighbours are to it (0.12 stars a cubic parsec, RECONS), so the sky is not one white glare
    const n = this.density(cam) * AU_PER_PC ** 3;
    // From outside, its light per patch of sky is the same however far off it is, so it gets an exposure of its
    // own, held where the core shows its stars rather than one white glare
    const exposure = Math.min(
      Stars3D.exposure(sunDist) - (5 / 3) * Math.log10(Math.max(1, n / 0.12)),
      EXPOSURE,
    );
    const l = this.localGroup.position;
    const fromCentre = cam.map((c, i) => c - this.centre[i]);
    const eyes = [[cam[0] - l.x, cam[1] - l.y, cam[2] - l.z], fromCentre, fromCentre];
    for (const [i, u] of this.mats.map((m) => m.uniforms).entries()) {
      u.scale.value = pixelRatio;
      u.cap.value = MathUtils.clamp(px / 40, 1, 7);
      u.opacity.value = k;
      u.eye.value = eyes[i];
    }
    this.mats[0].uniforms.exposure.value = exposure;
    this.mats[1].uniforms.exposure.value = exposure;
    // the field round it at the cluster's exposure from afar, so it adds to the cluster rather than outshining
    // it, and at the made-up stars' as they take over from it close by
    const f = this.mats[2].uniforms;
    const base = Stars3D.exposure(sunDist);
    f.exposure.value = MathUtils.lerp(Math.min(base, EXPOSURE), base, localShown);
    f.handoff.value = localShown;
    // the field is the Milky Way's, not the cluster's
    f.opacity.value = k * Stars3D.backdrop;
    f.cap.value = MathUtils.clamp((((FIELD_PC * AU_PER_PC) / Math.max(d, 1)) * 900) / 40, 1, 7);
  }
}
