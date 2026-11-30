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
import { AU_PER_LY, Stars3D, starColor } from './stars';

const AU_PER_PC = 206264.806;
const CELL = 0.03 * AU_PER_PC;
const REACH = 3;
const REACH_AU = (REACH + 0.5) * CELL;
// the faint stars drawn for the whole cluster from afar, each standing for many
const SAMPLE = 40000;
// kept clear round the pulsar, so no made-up star sits in its own views
const CLEAR = 500;
const EXPOSURE = 2;

// An old cluster's stars by share of their number: no young hot stars, a turnoff near the Sun's brightness,
// red giants and a red horizontal branch, a few blue stragglers, and many white dwarfs
const KINDS: [share: number, mag: [number, number], bv: [number, number]][] = [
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
    vAlpha = min(flux * 2.0, 0.6);
  } else {
    // no bigger than the cluster's size on screen allows, so from far off it is a single point of light
    gl_PointSize = clamp(1.0 + 2.2 * pow(flux, 0.25), 1.0, cap) * scale;
    vAlpha = clamp(0.05 + flux * 3.0, 0.05, 1.0) * (1.0 - smoothstep(6.2, 7.0, mag));
  }
  // the stars drawn one for one round the camera hand over to the sample of the whole further out
  float s = smoothstep(0.55, 1.0, length(position - eye) / reach);
  vAlpha *= mix(1.0 - s, s, far);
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
  /** The cluster's centre from the pulsar on the sky, in AU east and north; how far along our line of sight
   * it is from the pulsar is not known, and is taken as none. */
  east: number;
  north: number;
  /** Core and tidal radius in parsecs, and how many stars in all. */
  rc: number;
  rt: number;
  stars: number;
}

/**
 * Made-up stars of a globular cluster: as many as it holds and spread as its measured profile says, density
 * falling as (1 + (r/rc)^2)^-1.5 out to its tidal radius, but none of them real. Round the camera they are
 * drawn one for one, from cells that always get the same stars; the whole is a smaller sample, each star made
 * brighter to stand for those left out.
 */
export class Cluster {
  private readonly local: Points;
  private readonly far: Points;
  private readonly localGroup = new Group();
  private readonly mats: ShaderMaterial[] = [];
  private readonly n0: number;
  private readonly rc: number;
  private readonly rt: number;
  private cell = '';
  shown = 0;

  constructor(
    parent: Group,
    private readonly centre: Vec,
    private readonly pulsar: Vec,
    spec: ClusterSpec,
  ) {
    this.rc = spec.rc * AU_PER_PC;
    this.rt = spec.rt * AU_PER_PC;
    const x = this.rt / this.rc;
    const mass = (X: number) => Math.asinh(X) - X / Math.sqrt(1 + X * X);
    this.n0 = spec.stars / (4 * Math.PI * this.rc ** 3 * mass(x));
    for (const far of [0, 1]) {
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

    // the sample of the whole, by the cumulative share of stars within each radius
    const steps = 1024;
    const cdf: number[] = [];
    for (let i = 0; i <= steps; i++) {
      cdf.push(mass((x * i) / steps) / mass(x));
    }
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
    const bright = KINDS.slice(3, 7);
    const faint = [...KINDS.slice(0, 3), KINDS[7]];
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
    this.far = new Points(g, this.mats[1]);
    this.far.frustumCulled = false;
    this.far.position.set(...centre);
    parent.add(this.far);
  }

  private density(p: Vec) {
    const d = Math.hypot(p[0] - this.centre[0], p[1] - this.centre[1], p[2] - this.centre[2]);
    return d > this.rt ? 0 : this.n0 * (1 + (d / this.rc) ** 2) ** -1.5;
  }

  private build(ix: number, iy: number, iz: number) {
    const pos: number[] = [];
    const col: number[] = [];
    const abs: number[] = [];
    const o: Vec = [ix * CELL, iy * CELL, iz * CELL];
    const q = this.pulsar;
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
            const [m, bv] = star(r);
            if (Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < CLEAR) {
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
  update(cam: Vec, sunDist: number, pixelRatio: number, on: number) {
    const d = Math.hypot(cam[0] - this.centre[0], cam[1] - this.centre[1], cam[2] - this.centre[2]);
    // shrinking to a point of light with distance, and gone by about the Sun's distance from it, where in truth
    // dust hides it
    const k = on * (1 - MathUtils.smoothstep(Math.log10(d / AU_PER_LY), 3.9, 4.3));
    // roughly how many pixels across its tidal radius is
    const px = (this.rt / Math.max(d, 1)) * 900;
    this.shown = k * (1 - MathUtils.smoothstep(d / this.rt, 1, 3));
    this.far.visible = k > 0.01;
    this.local.visible = this.far.visible && d < this.rt + REACH_AU;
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
    const eyes = [[cam[0] - l.x, cam[1] - l.y, cam[2] - l.z], cam.map((c, i) => c - this.centre[i])];
    for (const [i, u] of this.mats.map((m) => m.uniforms).entries()) {
      u.scale.value = pixelRatio;
      u.cap.value = MathUtils.clamp(px / 40, 1, 7);
      u.opacity.value = k;
      u.exposure.value = exposure;
      u.eye.value = eyes[i];
    }
  }
}
