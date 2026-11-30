import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  MathUtils,
  Points,
  type Scene,
  ShaderMaterial,
  Vector3,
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
import { AU_PER_LY } from './stars';

// As the dust (dust.ts): each layer a tile of points repeated through space, TILE spacings across, of which the
// camera only sees those within 2 zoom distances, less than half a tile, so the repeats never show
const TILE = 26;
const COUNT = 20000;
const SPACING = TILE / Math.cbrt(COUNT);

const vert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
uniform float tile;
uniform vec3 shift;
uniform float zoom;
uniform float weight;
uniform float scale;
uniform float n;
uniform float exposure;
varying vec3 vColor;
varying float vAlpha;

// an old population, faintest first: share, absolute magnitude from and to, B-V from and to
const int KINDS = 8;
const float SHARE[8] = float[8](0.18, 0.55, 0.17, 0.08, 0.01, 0.001, 0.003, 0.006);
const vec2 MAG[8] = vec2[8](vec2(15.0, 11.0), vec2(14.0, 8.5), vec2(8.5, 6.0), vec2(6.0, 3.8), vec2(3.8, 2.5),
  vec2(3.5, 1.5), vec2(1.0, 0.3), vec2(2.5, -2.5));
const vec2 BV[8] = vec2[8](vec2(0.4, -0.1), vec2(1.8, 1.35), vec2(1.35, 0.8), vec2(0.8, 0.55), vec2(1.0, 0.7),
  vec2(0.45, 0.1), vec2(0.2, -0.2), vec2(1.8, 1.0));

vec3 starColour(float bv) {
  float b = clamp(bv, -0.4, 2.0);
  float t = 4600.0 * (1.0 / (0.92 * b + 1.7) + 1.0 / (0.92 * b + 0.62));
  // a rough blackbody: red falls off below about 6,500 K, blue below about 10,000 K
  float r = t < 6500.0 ? 1.0 : pow(t / 6500.0, -0.25);
  float g = t < 6500.0 ? pow(t / 6500.0, 0.45) : pow(t / 6500.0, -0.12);
  float bl = t < 10000.0 ? pow(t / 10000.0, 1.6) : 1.0;
  return vec3(r, g, bl);
}

varying float vSize;
${STAR_SIZE}
void main() {
  vec3 h = fract(position * vec3(97.13, 57.71, 31.37) + position.yzx * vec3(13.7, 71.3, 43.1));
  vec3 rel = tile * (fract(position - shift + 0.5) - 0.5);
  float d = length(rel) / zoom;
  // fewer than one star a cell: only that share of them; more: the brightest of the n, its place among all of
  // them the largest of n draws
  bool keep = n >= 1.0 || h.x < n;
  float q = pow(h.y, 1.0 / max(n, 1.0));
  float mag = MAG[0].x;
  float bv = BV[0].x;
  float c = 0.0;
  for (int i = 0; i < KINDS; i++) {
    if (q <= c + SHARE[i] || i == KINDS - 1) {
      float t = clamp((q - c) / SHARE[i], 0.0, 1.0);
      mag = mix(MAG[i].x, MAG[i].y, t);
      bv = mix(BV[i].x, BV[i].y, h.z);
      break;
    }
    c += SHARE[i];
  }
  vec4 mv = modelViewMatrix * vec4(rel, 1.0);
  float pc = max(length(mv.xyz) / 206264.806, 1e-7);
  float m = mag + 5.0 * log(pc) / log(10.0) - 5.0 - exposure;
  float flux = pow(10.0, -0.4 * m);
  vSize = starSize(flux);
  gl_PointSize = vSize * scale;
  vAlpha = keep ? weight * clamp(0.1 + flux * 3.0, 0.1, 1.0) * (1.0 - smoothstep(6.2, 7.0, m))
    * smoothstep(0.03, 0.15, d) * (1.0 - smoothstep(1.1, 2.0, d)) : 0.0;
  vColor = starColour(bv);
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
  gl_FragColor = vec4(vColor, starGlare(d, vSize) * vAlpha * opacity);
  #include <colorspace_fragment>
}
`;

function rng(seed: number) {
  let s = seed;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

/**
 * Made-up stars of the Milky Way's halo round the camera, at every zoom, where the disk's stars (localstars.ts)
 * are all but gone. Each layer spaces its points to a few times less than the camera's distance from what it
 * looks at; a point stands for all the halo's stars in its share of space, at their measured density, drawn as
 * the brightest of them, as only the brightest would show from that far. So zooming out the near dwarfs give
 * way to giants further off, as they would.
 */
export class HaloStars {
  private readonly layers: { points: Points; mat: ShaderMaterial }[] = [];

  constructor(scene: Scene) {
    for (const seed of [0x2545f491, 0x9e3779b1]) {
      const r = rng(seed);
      const p = new Float32Array(COUNT * 3);
      for (let i = 0; i < p.length; i++) {
        p[i] = r();
      }
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(p, 3));
      const mat = new ShaderMaterial({
        vertexShader: vert,
        fragmentShader: frag,
        uniforms: {
          tile: { value: 1 },
          shift: { value: new Vector3() },
          zoom: { value: 1 },
          weight: { value: 0 },
          scale: { value: 1 },
          n: { value: 0 },
          exposure: { value: 0 },
          opacity: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      });
      const points = new Points(g, mat);
      points.frustumCulled = false;
      points.visible = false;
      scene.add(points);
      this.layers.push({ points, mat });
    }
  }

  /**
   * `cam` the camera, `zoom` its distance from what it looks at, both in AU; `density` the halo's stars per
   * cubic light year round it, `exposure` as the catalogued stars', `on` 0..1.
   */
  update(cam: Vec, zoom: number, pixelRatio: number, density: number, exposure: number, on: number) {
    // out where the whole Galaxy shows, its own model has the halo
    const o = on * (1 - MathUtils.smoothstep(Math.log10(zoom / AU_PER_LY), 4.2, 4.6));
    const g = Math.log2(zoom / 3);
    const j0 = Math.floor(g);
    const f = MathUtils.smoothstep(g - j0, 0, 1);
    for (const l of this.layers) {
      l.points.visible = false;
    }
    for (const [j, w] of [
      [j0, 1 - f],
      [j0 + 1, f],
    ]) {
      const { points, mat } = this.layers[((j % 2) + 2) % 2];
      points.visible = o * w > 0.005;
      if (!points.visible) {
        continue;
      }
      const tile = 2 ** j * TILE;
      const u = mat.uniforms;
      u.tile.value = tile;
      u.shift.value.set(...cam.map((c) => c / tile - Math.floor(c / tile)));
      u.zoom.value = zoom;
      u.weight.value = w;
      u.scale.value = pixelRatio;
      u.n.value = density * ((2 ** j * SPACING) / AU_PER_LY) ** 3;
      u.exposure.value = exposure;
      u.opacity.value = o;
      points.position.set(...cam);
    }
  }
}
