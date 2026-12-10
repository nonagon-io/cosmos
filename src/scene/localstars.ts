import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Group as G,
  type Group,
  MathUtils,
  Points,
  ShaderMaterial,
} from 'three';
import type { Vec } from '../astro/kepler';
import {
  LOGDEPTH_FRAG,
  LOGDEPTH_FRAG_PARS,
  LOGDEPTH_VERT,
  LOGDEPTH_VERT_PARS,
  STAR_GLARE,
  STAR_SIZE,
} from './glsl';
import { AU_PER_LY, Stars3D, starColor } from './stars';

const CELL = 25 * AU_PER_LY;
// cells out from the camera's own each way: stars reach about 75 light years
const REACH = 3;
export const REACH_AU = (REACH + 0.5) * CELL;
const LY_PER_KPC = 3261.56;
// stars per cubic light year near the Sun, white dwarfs included (about 0.12 per cubic parsec, RECONS)
const DENSITY = 0.0034;
// kept clear round a pulsar, so no made-up star sits in its views
const CLEAR = 3 * AU_PER_LY;

// The mix of stars near the Sun by share: absolute magnitude and B-V ranges for each kind
export const KINDS: [share: number, mag: [number, number], bv: [number, number]][] = [
  [0.72, [9, 16], [1.4, 1.9]], // M dwarfs
  [0.12, [6, 9], [0.85, 1.4]], // K
  [0.06, [4.4, 6], [0.58, 0.82]], // G
  [0.03, [2.5, 4.4], [0.3, 0.58]], // F
  [0.006, [0.6, 2.5], [0, 0.3]], // A
  [0.0006, [-3, 0.6], [-0.25, 0]], // B
  [0.005, [-0.5, 1.5], [0.95, 1.5]], // giants
  [0.0584, [11, 15], [-0.1, 0.4]], // white dwarfs
];

const vert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
attribute vec3 aColor;
attribute float aAbs;
uniform float scale;
uniform float exposure;
uniform float floor;
uniform float reach;
uniform vec3 eye;
varying vec3 vColor;
varying float vAlpha;
varying float vSize;
${STAR_SIZE}
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  // as the catalogued stars (stars.ts), fading out toward the edge of the made-up field
  float pc = max(length(mv.xyz) / 206264.806, 1e-7);
  float mag = aAbs + 5.0 * log(pc) / log(10.0) - 5.0 - exposure;
  float flux = pow(10.0, -0.4 * mag);
  vSize = starSize(flux);
  gl_PointSize = vSize * scale;
  vAlpha = clamp(floor + flux * 3.0, floor, 1.0) * (1.0 - smoothstep(6.2, 7.0, mag));
  vAlpha *= 1.0 - smoothstep(0.55, 1.0, length(position - eye) / reach);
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
varying float vSize;
${STAR_GLARE}
void main() {
  ${LOGDEPTH_FRAG}
  if (vAlpha < 0.004) discard;
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = starGlare(d, vSize);
  gl_FragColor = vec4(vColor, a * vAlpha * opacity);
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

/**
 * Made-up stars round the camera, out where the catalogue (stars.ts) has nothing: as many and as bright as
 * near the Sun, scaled by where the camera is in the Galaxy's disk, but none of them real. Each cell of space
 * always gets the same ones, so they hold still as the camera moves among them.
 */
export class LocalStars {
  private readonly group = new G();
  private readonly mat: ShaderMaterial;
  private readonly points: Points;
  private cell = '';
  shown = 0;

  constructor(
    parent: Group,
    private readonly centre: Vec,
    private readonly normal: Vec,
    private readonly clear: () => Vec[],
    private readonly satellites: (p: Vec) => number = () => 0,
  ) {
    this.mat = new ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      uniforms: {
        scale: { value: 1 },
        opacity: { value: 0 },
        exposure: { value: 0 },
        floor: { value: 0.25 },
        reach: { value: REACH_AU },
        eye: { value: [0, 0, 0] },
      },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    this.points = new Points(new BufferGeometry(), this.mat);
    this.points.frustumCulled = false;
    this.group.add(this.points);
    parent.add(this.group);
  }

  /** Distance from the Galaxy's axis and height off its plane, in kpc. */
  private where(p: Vec): [number, number] {
    const c = this.centre;
    const n = this.normal;
    const v = [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
    const z = v[0] * n[0] + v[1] * n[1] + v[2] * n[2];
    const r = Math.hypot(v[0] - z * n[0], v[1] - z * n[1], v[2] - z * n[2]);
    const kpc = AU_PER_LY * LY_PER_KPC;
    return [r / kpc, Math.abs(z) / kpc];
  }

  /** Disk stars per cubic light year at `p`: an exponential disk, 2.6 kpc long and 300 pc thick. */
  disk(p: Vec) {
    const [r, z] = this.where(p);
    // held below what the inner disk would give: the bulge and bar there are not a disk like ours
    return DENSITY * (Math.min(Math.exp(-(r - 8.178) / 2.6 - (z - 0.0208) / 0.3), 5) + this.satellites(p));
  }

  /** Halo stars per cubic light year at `p`, after Jurić et al. 2008: 0.51% of the disk's at the Sun, flattened
   * 0.64, falling as r^-2.77, held level inside 1 kpc. Drawn by halostars.ts. */
  halo(p: Vec) {
    const [r, z] = this.where(p);
    return DENSITY * 0.0051 * (Math.max(Math.hypot(r, z / 0.64), 1) / 8.178) ** -2.77;
  }

  /** All the stars per cubic light year at `p`. */
  density(p: Vec) {
    return this.disk(p) + this.halo(p);
  }

  private build(ix: number, iy: number, iz: number) {
    const pos: number[] = [];
    const col: number[] = [];
    const abs: number[] = [];
    const clear = this.clear();
    const o: Vec = [ix * CELL, iy * CELL, iz * CELL];
    for (let x = -REACH; x <= REACH; x++) {
      for (let y = -REACH; y <= REACH; y++) {
        for (let z = -REACH; z <= REACH; z++) {
          const cx = ix + x;
          const cy = iy + y;
          const cz = iz + z;
          const r = rng(Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663) ^ Math.imul(cz, 83492791));
          const mid: Vec = [(cx + 0.5) * CELL, (cy + 0.5) * CELL, (cz + 0.5) * CELL];
          const n = poisson(this.disk(mid) * (CELL / AU_PER_LY) ** 3, r);
          for (let i = 0; i < n; i++) {
            const p: Vec = [(cx + r()) * CELL, (cy + r()) * CELL, (cz + r()) * CELL];
            let u = r();
            let kind = KINDS[0];
            for (const k of KINDS) {
              kind = k;
              if (u < k[0]) {
                break;
              }
              u -= k[0];
            }
            const m = MathUtils.lerp(kind[1][0], kind[1][1], r());
            const bv = MathUtils.lerp(kind[2][0], kind[2][1], r());
            if (clear.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < CLEAR)) {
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
    this.points.geometry.dispose();
    this.points.geometry = g;
    this.group.position.set(...o);
  }

  /** 0..1: how empty of stars it is round `p`, from like the Sun's neighbourhood to the halo's. */
  sparse(p: Vec) {
    return 1 - MathUtils.smoothstep(Math.log10(this.density(p) / DENSITY), -2, -0.5);
  }

  /** 0..1: how far the camera is out past the catalogue, and not in the bulge. */
  away(cam: Vec, sunDist: number) {
    // the bulge is nothing like the disk round the Sun, and round Sgr A* has its own stars
    return (
      MathUtils.smoothstep(Math.log10(sunDist / AU_PER_LY), 3.3, 3.6) *
      MathUtils.smoothstep(this.where(cam)[0], 0.3, 0.8)
    );
  }

  /** `opacity` 0..1 from outside; the camera `cam` and its distance from the Sun, both in AU. */
  update(cam: Vec, sunDist: number, camDist: number, pixelRatio: number, opacity: number) {
    // the catalogue thins out from about a thousand light years and is all but gone by a few thousand
    const k = opacity * this.away(cam, sunDist);
    this.shown = k;
    this.points.visible = k > 0.01;
    if (!this.points.visible) {
      return;
    }
    const ix = Math.floor(cam[0] / CELL);
    const iy = Math.floor(cam[1] / CELL);
    const iz = Math.floor(cam[2] / CELL);
    const key = `${ix},${iy},${iz}`;
    if (key !== this.cell) {
      this.cell = key;
      this.build(ix, iy, iz);
    }
    const u = this.mat.uniforms;
    u.scale.value = pixelRatio;
    u.opacity.value = k * Stars3D.backdrop;
    u.exposure.value = Stars3D.exposure(sunDist);
    u.floor.value = 0.25 * (1 - 0.65 * Stars3D.presence(camDist));
    const g = this.group.position;
    u.eye.value = [cam[0] - g.x, cam[1] - g.y, cam[2] - g.z];
  }
}
