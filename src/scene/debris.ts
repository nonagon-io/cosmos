import { AdditiveBlending, DoubleSide, Mesh, RingGeometry, ShaderMaterial, Vector3 } from 'three';
import { LOGDEPTH_FRAG, LOGDEPTH_FRAG_PARS, LOGDEPTH_VERT, LOGDEPTH_VERT_PARS } from './glsl';

/**
 * A belt of dust in a planet system's plane, its density across it as Faramaz et al. 2021 fit HR 8799's: a
 * Gaussian rise to `peak[0]` AU, a power law of index `slope` to `peak[1]`, then a Gaussian fall, the Gaussians
 * `soft` AU wide. `bright` is its share of the brightest belt's glow. An eccentric belt, `e`, is a set of
 * ellipses sharing a focus at the star and their periapsis, along the plane's x axis, its radii semi-major axes.
 */
export interface Belt {
  peak: [number, number];
  soft: [number, number];
  slope: number;
  e?: number;
  bright: number;
  color: [number, number, number];
}

const MAX = 4;

const vert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
varying vec2 vPos;
void main() {
  vPos = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  ${LOGDEPTH_VERT}
}
`;

const frag = /* glsl */ `
${LOGDEPTH_FRAG_PARS}
#define MAX ${MAX}
#define LIFE 40.0
uniform int count;
// per belt: two peaks, two softnesses, slope, brightness
uniform float shape[MAX * 6];
uniform float ecc[MAX];
uniform vec3 colors[MAX];
uniform float opacity;
uniform float years;
uniform float omega1;
varying vec2 vPos;
float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  ${LOGDEPTH_FRAG}
  float rho = length(vPos);
  vec3 col = vec3(0.0);
  for (int k = 0; k < MAX; k++) {
    if (k >= count) break;
    // the semi-major axis of the ellipse of this belt's shape through here
    float e = ecc[k];
    float r = rho * (1.0 + e * vPos.x / max(rho, 1e-6)) / (1.0 - e * e);
    float r1 = shape[k * 6];
    float r2 = shape[k * 6 + 1];
    float s1 = shape[k * 6 + 2];
    float s2 = shape[k * 6 + 3];
    float g = shape[k * 6 + 4];
    float d = r < r1 ? exp(-0.5 * pow((r - r1) / s1, 2.0))
      : r < r2 ? pow(r / r1, g)
      : pow(r2 / r1, g) * exp(-0.5 * pow((r - r2) / s2, 2.0));
    // made-up grain in the dust, carried round at the Keplerian speed for where it is, so the belt can be seen
    // to turn; it would shear into ever finer streaks, so each pattern fades as the next forms
    float n = 0.0;
    for (int j = 0; j < 2; j++) {
      float u = years / LIFE + 0.5 * float(j);
      float f = fract(u);
      float a = atan(vPos.y, vPos.x) - omega1 * pow(max(r, 1.0), -1.5) * f * LIFE;
      vec2 q = (r / r1) * 40.0 * vec2(cos(a), sin(a)) + 37.0 * floor(u) + 11.0 * float(j);
      float s = sin(3.14159265 * f);
      n += s * s * (noise(q / 3.0) * 0.6 + noise(q) * 0.4);
    }
    float i = d * shape[k * 6 + 5] * (0.7 + 0.6 * n);
    col += colors[k] * i;
  }
  // starlight the dust scatters, added onto what is behind; far fainter really, but then it would not show
  gl_FragColor = vec4(col * 0.09 * opacity, 1.0);
  #include <colorspace_fragment>
}
`;

/** The belts, on a ring in the plane spanned by `x` and `y`, round a star of `mass` suns. */
export function debrisMesh(belts: Belt[], mass: number, x: Vector3, y: Vector3, normal: Vector3) {
  const shape = new Array(MAX * 6).fill(1);
  belts.forEach((b, k) => {
    shape.splice(k * 6, 6, b.peak[0], b.peak[1], b.soft[0], b.soft[1], b.slope, b.bright);
  });
  const inner = Math.max(0.1, Math.min(...belts.map((b) => (b.peak[0] - 3 * b.soft[0]) * (1 - (b.e ?? 0)))));
  const outer = Math.max(...belts.map((b) => (b.peak[1] + 3 * b.soft[1]) * (1 + (b.e ?? 0))));
  const mesh = new Mesh(
    new RingGeometry(inner, outer, 256, 64),
    new ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      uniforms: {
        count: { value: belts.length },
        ecc: { value: Array.from({ length: MAX }, (_, k) => belts[k]?.e ?? 0) },
        shape: { value: shape },
        colors: {
          value: Array.from({ length: MAX }, (_, k) => new Vector3(...(belts[k]?.color ?? [0, 0, 0]))),
        },
        opacity: { value: 1 },
        years: { value: 0 },
        // radians a year at 1 AU
        omega1: { value: 2 * Math.PI * Math.sqrt(mass) },
      },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
    }),
  );
  mesh.matrixAutoUpdate = false;
  mesh.matrix.makeBasis(x, y, normal);
  return mesh;
}
