import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  LineBasicMaterial,
  LineLoop,
  Mesh,
  Points,
  ShaderMaterial,
  SphereGeometry,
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
import { HoleDisk, skyAxes } from './hole';
import { type Companion, orbitAt } from './pulsar';
import { AU_PER_LY } from './stars';

const R_SUN_AU = 0.00465047;
const v3 = new Vector3();
const v4 = new Vector3();
const DEG = Math.PI / 180;

export interface BhBinarySpec {
  /** The black hole's orbit about the star; `omega` the star's, `share` the black hole's share of the mass. */
  orbit: Companion;
  /** The star's radius in suns and colour. */
  starR: number;
  starColor: string;
  /** The star's absolute visual magnitude, and the hole's mass in suns. */
  starMv: number;
  mass: number;
  /** Magnitudes of dust between us and it. With it the star also shows from past where the rest is drawn, as
   * a point, dimmed by as much of that dust as the camera has between it and the star. */
  av?: number;
  /** Fed by the star's wind: gas going round into the hole from this far out in AU, and its jet, this long in AU. */
  disk?: number;
  jet?: number;
  /** The inner disk ray traced as Sgr A*'s is: the disk out to `outer` Schwarzschild
   * radii, `tIn` kelvin at its inner edge, its axis `inclination` from our line of sight toward `tiltPa`. */
  traced?: { outer: number; tIn: number; inclination: number; tiltPa: number };
  /** Jets that swing round a cone as the disk they come from turns: ballistic blobs at `beta` of the speed of
   * light, each shot out along the cone where it pointed when it left, so together they
   * trace a corkscrew. The cone's half-angle `theta`, its axis `i` degrees from our line of sight at position angle
   * `pa`, one turn in `period` days, the near jet's side of the axis at `pa` and pointing nearest us at `t0` (MJD),
   * turning `sense` (+1 counterclockwise about the near jet's side); blobs shown out to `days` old. */
  precess?: {
    beta: number;
    theta: number;
    i: number;
    pa: number;
    period: number;
    t0: number;
    sense: 1 | -1;
    days: number;
  };
  /** A nebula round it blown by the jets, its outline on the sky as flat triples of degrees: east of the binary,
   * and the southern and northern edges north of it; each slice taken as round about the nebula's long axis. */
  nebula?: { outline: number[]; color: string };
  clockKind: 'binary' | 'orbit';
  clockSpeed: number;
  clockReach: number;
}

// the speed of light in AU a day
const C_AU_DAY = 173.1446;

export const BH_BINARIES: Record<string, BhBinarySpec> = {
  // Miller-Jones et al. 2021: a 21.2-sun black hole and a 40.6-sun O9.7 supergiant 22.3 suns across, 0.244 AU
  // apart, every 5.6 days (Brocksopp et al. 1999), e 0.019, inclined 27.5 degrees. Their radio astrometry has the
  // hole going round clockwise on the sky, the line of nodes square to the jet; the time of periastron is
  // Brocksopp's conjunction plus Miller-Jones et al.'s 0.109 of an orbit
  'cygnus-x-1': {
    orbit: {
      name: 'BH',
      en: 'BH',
      period: 5.599829,
      a: 0.244,
      e: 0.0189,
      omega: 305,
      t0: 41874.817,
      i: 152.9,
      node: 64.1,
      share: 21.2 / (21.2 + 40.6),
      radiusKm: 0,
      color: '#000',
    },
    starR: 22.3,
    starColor: '#aac4ff',
    // log L 5.63 (Miller-Jones et al.), less a bolometric correction of about -3 at 31,000 K
    starMv: -6.3,
    mass: 21.2,
    // made up: no telescope resolves it; gas comes round from about a third of the hole's Roche lobe
    disk: 0.025,
    // as long as Stirling et al. 2001 saw it, 15 mas at 2.22 kpc
    jet: 33,
    // a disk of some ten million degrees in its soft state, shining mostly in X-rays; tipped with the orbit,
    // which turns clockwise on the sky, its near pole leaning toward the jet that comes toward us, at -26
    traced: { outer: 40, tIn: 1e7, inclination: 152.9, tiltPa: 154 },
    clockKind: 'binary',
    // an hour a second: the gas can be seen flowing, and the orbit comes round in a minute and a half
    clockSpeed: 5,
    clockReach: 300,
  },
  // SS 433, at Blundell & Bowler 2004's 5.5 kpc. Picchi et al. 2020's masses from the donor's turning, a 4.2-sun
  // compact object and an 11.3-sun A supergiant (Cherepashchuk et al. argue for 8 suns or more), 0.271 AU apart
  // by Kepler's law, every 13.0825 days (Cherepashchuk et al. 2023), taken as circular; the star passes in front
  // of the disk at their primary minimum, JD 2451737.54. The orbit is taken square to the jets' mean axis, tilted
  // as it is; which way round it goes on the sky is not known
  'ss-433': {
    orbit: {
      name: 'X',
      en: 'X',
      period: 13.0825,
      a: 0.2709,
      e: 0,
      omega: 270,
      t0: 51737.04,
      i: 78.92,
      node: 188.2,
      share: 4.2 / (4.2 + 11.3),
      radiusKm: 0,
      color: '#000',
    },
    // filling its Roche lobe, about 27 suns across for those masses (Eggleton 1983)
    starR: 27,
    starColor: '#eef2ff',
    // V 14.0 dimmed by about 8 magnitudes of dust on the way (Fabrika 2004): the whole system's, mostly the disk's
    starMv: -7.7,
    av: 7.8,
    mass: 4.2,
    // made up: inside the compact object's Roche lobe, about 0.08 AU
    disk: 0.06,
    // Cherepashchuk et al. 2025's fit to 45 years of the moving lines: 0.2591c, a 19.64-degree cone, its axis
    // 78.92 degrees from our line of sight, round in 162.310 days, the eastern jet nearest us at MJD 51298.41;
    // the axis at position angle 98.2 (Stirling et al. 2002) and the cone turning clockwise as Hjellming &
    // Johnston 1981 fit the radio jets
    precess: {
      beta: 0.2591,
      theta: 19.64,
      i: 78.92,
      pa: 98.2,
      period: 162.31,
      t0: 51298.408,
      sense: -1,
      days: 600,
    },
    // W50's outline traced from GLEAM's 170 to 231 MHz picture (Hurley-Walker et al. 2017, through SkyView),
    // smoothed, every 0.03 degrees from 0.86 west to 1.19 east
    nebula: {
      outline: [
        -0.863, 0.037, 0.165, -0.833, 0.019, 0.176, -0.802, 0.007, 0.191, -0.772, -0.007, 0.214, -0.743,
        -0.022, 0.229, -0.713, -0.03, 0.236, -0.682, -0.045, 0.356, -0.652, -0.06, 0.401, -0.623, -0.083,
        0.431, -0.593, -0.113, 0.454, -0.562, -0.12, 0.461, -0.532, -0.128, 0.469, -0.502, -0.142, 0.499,
        -0.472, -0.338, 0.499, -0.443, -0.338, 0.499, -0.412, -0.338, 0.499, -0.383, -0.33, 0.499, -0.352,
        -0.33, 0.484, -0.323, -0.323, 0.409, -0.292, -0.315, 0.416, -0.263, -0.3, 0.439, -0.233, -0.292,
        0.446, -0.203, -0.278, 0.446, -0.172, -0.278, 0.454, -0.142, -0.278, 0.461, -0.113, -0.278, 0.476,
        -0.083, -0.255, 0.484, -0.052, -0.247, 0.499, -0.022, -0.24, 0.506, 0.007, -0.233, 0.506, 0.037,
        -0.225, 0.491, 0.068, -0.225, 0.484, 0.098, -0.27, 0.476, 0.128, -0.307, 0.469, 0.158, -0.338, 0.439,
        0.188, -0.345, 0.416, 0.217, -0.398, 0.401, 0.247, -0.502, 0.386, 0.278, -0.51, 0.379, 0.307, -0.495,
        0.364, 0.338, -0.36, 0.341, 0.367, -0.36, 0.319, 0.398, -0.352, 0.289, 0.427, -0.323, 0.266, 0.458,
        -0.315, 0.259, 0.487, -0.3, 0.221, 0.517, -0.292, 0.146, 0.547, -0.315, 0.131, 0.578, -0.33, 0.124,
        0.608, -0.315, 0.116, 0.637, -0.217, 0.086, 0.667, -0.217, 0.086, 0.698, -0.285, 0.094, 0.728, -0.307,
        0.094, 0.757, -0.21, 0.071, 0.787, -0.21, 0.071, 0.818, -0.233, 0.079, 0.848, -0.323, 0.079, 0.877,
        -0.338, 0.064, 0.907, -0.33, 0.049, 0.938, -0.3, 0.034, 0.968, -0.292, 0.019, 0.998, -0.292, 0.011,
        1.028, -0.3, 0.004, 1.058, -0.3, 0.004, 1.087, -0.3, -0.011, 1.117, -0.315, -0.071, 1.147, -0.315,
        -0.079, 1.177, -0.304, -0.082, 1.192, -0.221, -0.09,
      ],
      color: '#b8a8ff',
    },
    clockKind: 'orbit',
    // a week a second: the jets round in about 23 seconds, the orbit in 2
    clockSpeed: 2,
    clockReach: 1e8,
  },
  // Gaia DR4's orbit (bh_two_body_orbit), from its astrometry and radial velocities: an 8.69-sun black hole and
  // a 0.93-sun G dwarf just like the Sun, every 185.42 days, e 0.432 (El-Badry et al. 2023 had 9.62 suns and
  // 185.59 days). They are 1.35 AU apart by Kepler's law from those masses. Its periastron, 9.594 days after
  // J2017.5, is taken to count from DR4's reference epoch; nothing falls in, so nothing shines
  'gaia-bh1': {
    orbit: {
      name: 'BH',
      en: 'BH',
      period: 185.42,
      a: 1.353,
      e: 0.432,
      omega: 15.44,
      t0: 57945.97,
      i: 124.66,
      node: 94.97,
      share: 8.69 / (8.69 + 0.93),
      radiusKm: 0,
      color: '#000',
    },
    starR: 0.99,
    starColor: '#fff0d8',
    // 0.99 suns across at 5,850 K: about the Sun's
    starMv: 4.8,
    mass: 8.69,
    clockKind: 'orbit',
    clockSpeed: 2,
    clockReach: 300,
  },
  // Gaia DR4's orbit (bh_two_body_orbit, its improved solution from Gaia's astrometry and radial velocities with
  // Panuzzo et al. 2024's from the ground): a 31.11-sun black hole and a 0.81-sun metal-poor giant, every
  // 4,399.6 days, e 0.739. 16.7 AU apart on average by Kepler's law, from 4.35 at periastron to 29.0. Its
  // periastron, 240.86 days after J2017.5, matches Panuzzo et al.'s JD 2458177.39 to within a day
  'gaia-bh3': {
    orbit: {
      name: 'BH',
      en: 'BH',
      period: 4399.63,
      a: 16.67,
      e: 0.73925,
      omega: 78.116,
      t0: 58177.23,
      i: 110.329,
      node: 136.437,
      share: 31.11 / (31.11 + 0.807),
      radiusKm: 0,
      color: '#000',
    },
    // 4.94 suns across at 5,212 K (Panuzzo et al. 2024)
    starR: 4.94,
    starColor: '#ffe6c4',
    // M_G 1.78 less the extinction, and V about 0.3 fainter than G at its colour
    starMv: 2.1,
    mass: 31.11,
    clockKind: 'orbit',
    // a year a second: round in 12 seconds
    clockSpeed: 4,
    clockReach: 2000,
  },
};

const starVert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
varying vec3 vN;
void main() {
  vN = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  ${LOGDEPTH_VERT}
}
`;

const starFrag = /* glsl */ `
${LOGDEPTH_FRAG_PARS}
uniform vec3 color;
varying vec3 vN;
void main() {
  ${LOGDEPTH_FRAG}
  // limb darkening
  float mu = clamp(vN.z, 0.0, 1.0);
  gl_FragColor = vec4(color * (0.4 + 0.6 * mu), 1.0);
  #include <colorspace_fragment>
}
`;

// The star as a point of light, as bright as it would look from the camera: the same reckoning as the
// made-up stars round it, so it shrinks and fades with distance like them. Past where those stop growing it is
// still a point, as the star is far too small to show as a disk, but the glare round it keeps growing with
// its light, slowly, as it would in an eye or a camera.
const markVert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
uniform float mv;
uniform float exposure;
uniform float dust;
uniform float scale;
varying float vA;
varying float vSize;
${STAR_SIZE}
void main() {
  vec4 p = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  gl_Position = projectionMatrix * p;
  float pc = max(length(p.xyz) / 206264.806, 1e-9);
  float m = mv + 5.0 * log(pc) / log(10.0) - 5.0 + dust - exposure;
  float flux = pow(10.0, -0.4 * m);
  vSize = starSize(flux);
  gl_PointSize = vSize * scale;
  vA = clamp(0.1 + flux * 3.0, 0.1, 1.0) * (1.0 - smoothstep(6.2, 7.0, m));
  ${LOGDEPTH_VERT}
}
`;

const markFrag = /* glsl */ `
${LOGDEPTH_FRAG_PARS}
uniform vec3 color;
varying float vA;
varying float vSize;
${STAR_GLARE}
void main() {
  ${LOGDEPTH_FRAG}
  if (vA < 0.004) discard;
  float d = length(gl_PointCoord - 0.5) * 2.0;
  gl_FragColor = vec4(color, starGlare(d, vSize) * vA);
  #include <colorspace_fragment>
}
`;

// Gas off the star's face, drawn by the hole, curving straight in till it meets the traced disk. Each point is
// a parcel of gas on its way, at its own share of the journey
const infallVert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
attribute vec3 aSeed;
uniform float t;
uniform vec3 hole;
uniform vec3 e1;
uniform vec3 e2;
uniform vec3 n;
uniform float phiA;
uniform float r0;
uniform float rin;
uniform float scale;
varying float vA;
varying float vHot;
void main() {
  float u = fract(aSeed.x + t);
  vec3 p;
  // one path in the plane of the orbit about the hole, from the star's face, curving in the way the hole orbits
  // the path bends once, most of its turn while still out near the star, and comes into the hole almost
  // straight; the parcels spread along it a third out to a tenth of the way, the rest evenly in the log of
  // the radius, so as many show however close the camera comes
  float r = u < 0.33 ? r0 * mix(1.0, 0.1, u / 0.33) : 0.1 * r0 * pow(rin / (0.1 * r0), (u - 0.33) / 0.67);
  float phi = phiA + 6.2832 * 0.35 * (1.0 - pow(r / r0, 0.6));
  // wide where it leaves the star's face, narrowing in, and stirred across as it goes
  float w = r * (0.12 + 0.28 * r / r0);
  float across = (aSeed.y - 0.5) * 2.0 + 0.25 * sin(aSeed.z * 40.0 + log(r) * 6.0);
  vec3 radial = cos(phi) * e1 + sin(phi) * e2;
  vec3 side = cross(n, radial);
  p = hole + r * radial + side * across * w + n * (aSeed.z - 0.5) * w * 0.4;
  vA = (0.45 + 0.55 * u) * smoothstep(0.0, 0.01, u) * (1.0 - smoothstep(0.92, 1.0, u));
  vHot = u;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = 2.0 * scale;
  ${LOGDEPTH_VERT}
}
`;

const infallFrag = /* glsl */ `
${LOGDEPTH_FRAG_PARS}
uniform float opacity;
varying float vA;
varying float vHot;
void main() {
  ${LOGDEPTH_FRAG}
  float d = length(gl_PointCoord - 0.5) * 2.0;
  // hotter as it goes in
  vec3 c = mix(vec3(0.6, 0.7, 1.0), vec3(0.95, 0.97, 1.0), vHot);
  gl_FragColor = vec4(c, exp(-d * d * 4.0) * vA * opacity);
  #include <colorspace_fragment>
}
`;

// the jet: points running along a path, each at its own share of the way
const flowVert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
attribute vec3 aSeed;
uniform float t;
uniform vec3 from;
uniform vec3 to;
uniform vec3 bend;
uniform float spread;
uniform float scale;
uniform float fade;
varying float vA;
void main() {
  float s = fract(aSeed.x + t);
  vec3 p = mix(from, to, s) + bend * sin(3.14159 * s) + (aSeed.yzx - 0.5) * spread * (fade > 0.0 ? s : 1.0 - s);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = 2.0 * scale;
  vA = fade > 0.0 ? (1.0 - s) * smoothstep(0.0, 0.05, s) : smoothstep(0.0, 0.2, s);
  ${LOGDEPTH_VERT}
}
`;

const flowFrag = /* glsl */ `
${LOGDEPTH_FRAG_PARS}
uniform vec3 color;
uniform float opacity;
varying float vA;
void main() {
  ${LOGDEPTH_FRAG}
  float d = length(gl_PointCoord - 0.5) * 2.0;
  gl_FragColor = vec4(color, exp(-d * d * 4.0) * vA * opacity);
  #include <colorspace_fragment>
}
`;

// precessing jets: each point a blob shot out along the cone where it pointed when it left, at its own age
const coneVert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
// share of the way through the ages shown, unused, its time off in days, which jet
attribute vec4 aSeed;
uniform float t;
uniform float days;
uniform float beta;
uniform float theta;
uniform float period;
uniform float t0;
uniform float sense;
uniform vec3 axis;
uniform vec3 u;
uniform vec3 w;
uniform vec3 toUs;
uniform float scale;
varying float vA;
void main() {
  float age = fract(aSeed.x + t / days) * days;
  float left = t - age + aSeed.z;
  float phi = sense * 6.2831853 * (left - t0) / period;
  vec3 dir = aSeed.w * (cos(theta) * axis + sin(theta) * (cos(phi) * u + sin(phi) * w));
  float b = beta;
  vec3 p = dir * b * ${C_AU_DAY} * age;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = 2.0 * scale;
  // brighter coming toward us, by the Doppler factor squared; fading as each blob spreads and cools
  float g = 1.0 / sqrt(1.0 - b * b);
  float dop = 1.0 / (g * (1.0 - b * dot(dir, toUs)));
  vA = dop * dop * exp(-2.5 * age / days) * smoothstep(0.0, 0.002, age / days);
  ${LOGDEPTH_VERT}
}
`;

const nebulaVert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
attribute float aA;
attribute float aPick;
uniform float scale;
uniform float keep;
varying float vA;
void main() {
  // small on screen, a share of the points, each brighter, so the same light from fewer of them
  if (aPick > keep) {
    gl_PointSize = 0.0;
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = 2.0 * scale;
  vA = aA / keep;
  ${LOGDEPTH_VERT}
}
`;

function flow(n: number, seed: number, color: Color, opacity: number) {
  let s = seed;
  const r = () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
  const p = new Float32Array(n * 3);
  for (let i = 0; i < p.length; i++) {
    p[i] = r();
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('aSeed', new BufferAttribute(p, 3));
  const mat = new ShaderMaterial({
    vertexShader: flowVert,
    fragmentShader: flowFrag,
    uniforms: {
      t: { value: 0 },
      from: { value: new Vector3() },
      to: { value: new Vector3() },
      bend: { value: new Vector3() },
      spread: { value: 0 },
      scale: { value: 1 },
      fade: { value: 0 },
      color: { value: color },
      opacity: { value: opacity },
    },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const pts = new Points(g, mat);
  pts.frustumCulled = false;
  return { pts, mat };
}

/**
 * A star and a black hole going round each other on their measured orbit. Where the star's wind feeds the hole,
 * as in Cygnus X-1, the gas going round into it and its jet.
 */
export class BhBinary {
  readonly group = new Group();
  readonly clockKind: 'binary' | 'orbit';
  readonly clockSpeed: number;
  readonly clockReach: number;
  private readonly star: Mesh;
  private readonly hole = new Group();
  private readonly lines: LineLoop[] = [];
  private readonly marks: Points;
  private readonly markMat: ShaderMaterial;
  private readonly infall: ShaderMaterial | null = null;
  private readonly e1 = new Vector3();
  private readonly e2 = new Vector3();
  private readonly jets: ReturnType<typeof flow>[] = [];
  private readonly cones: ShaderMaterial[] = [];
  private readonly nebula?: ShaderMaterial;
  // apart from the rest, as these show from much further off
  private readonly far = new Group();
  private readonly farMark?: Points;
  private readonly earthDist: number;
  private nebulaSize = 0;
  private readonly axes: [Vec, Vec, Vec];
  private readonly normal: Vector3;
  readonly traced: HoleDisk | null = null;
  /** Schwarzschild radius in AU. */
  readonly rs: number;

  constructor(
    parent: Group,
    readonly id: string,
    pos: Vec,
    ra: number,
    dec: number,
    private readonly spec: BhBinarySpec,
  ) {
    this.clockKind = spec.clockKind;
    // 2GM/c^2: 2.95 km a sun
    this.rs = (2.9532 * spec.mass) / 1.495978707e8;
    this.clockSpeed = spec.clockSpeed;
    this.clockReach = spec.clockReach;
    this.axes = skyAxes(ra, dec);
    this.group.position.set(...pos);
    parent.add(this.group);
    const o = spec.orbit;

    this.star = new Mesh(
      new SphereGeometry(spec.starR * R_SUN_AU, 48, 24),
      new ShaderMaterial({
        vertexShader: starVert,
        fragmentShader: starFrag,
        uniforms: { color: { value: new Color(spec.starColor) } },
      }),
    );
    this.group.add(this.star, this.hole);

    // each one's own path round their centre of mass
    for (const k of [1 - o.share, -o.share]) {
      const ring: number[] = [];
      for (let j = 0; j < 360; j++) {
        ring.push(
          ...this.toEcl(orbitAt(o, 0, j * DEG))
            .multiplyScalar(k)
            .toArray(),
        );
      }
      const lg = new BufferGeometry();
      lg.setAttribute('position', new BufferAttribute(new Float32Array(ring), 3));
      const line = new LineLoop(
        lg,
        new LineBasicMaterial({ color: 0x8aa0c8, transparent: true, opacity: 0.5 }),
      );
      line.frustumCulled = false;
      this.group.add(line);
      this.lines.push(line);
    }
    // the orbit's pole: the way it turns
    const a = this.toEcl(orbitAt(o, 0, 0));
    const b = this.toEcl(orbitAt(o, 0, 90 * DEG));
    this.normal = a.clone().cross(b).normalize();

    const mg = new BufferGeometry();
    mg.setAttribute('position', new BufferAttribute(new Float32Array(3), 3));
    this.markMat = new ShaderMaterial({
      vertexShader: markVert,
      fragmentShader: markFrag,
      uniforms: {
        mv: { value: spec.starMv },
        exposure: { value: 0 },
        dust: { value: 0 },
        scale: { value: 1 },
        color: { value: new Color(spec.starColor) },
      },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    this.marks = new Points(mg, this.markMat);
    this.marks.frustumCulled = false;
    this.star.add(this.marks);
    this.earthDist = Math.hypot(...pos);
    if (spec.av !== undefined) {
      this.farMark = new Points(mg, this.markMat);
      this.farMark.frustumCulled = false;
      this.far.add(this.farMark);
    }

    if (spec.disk) {
      this.e1.set(1, 0, 0).cross(this.normal).normalize();
      this.e2.crossVectors(this.normal, this.e1);
      const n = 8000;
      const seeds = new Float32Array(n * 3);
      let s = 0x51;
      for (let k = 0; k < seeds.length; k++) {
        s ^= s << 13;
        s ^= s >>> 17;
        s ^= s << 5;
        seeds[k] = (s >>> 0) / 4294967296;
      }
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3));
      g.setAttribute('aSeed', new BufferAttribute(seeds, 3));
      const rs = this.rs;
      this.infall = new ShaderMaterial({
        vertexShader: infallVert,
        fragmentShader: infallFrag,
        uniforms: {
          t: { value: 0 },
          hole: { value: new Vector3() },
          e1: { value: this.e1 },
          e2: { value: this.e2 },
          n: { value: this.normal },
          phiA: { value: 0 },
          r0: { value: spec.disk },
          // in to where the traced disk ends
          rin: { value: (spec.traced?.outer ?? 40) * rs },
          scale: { value: 1 },
          opacity: { value: 0.6 },
        },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      });
      const pts = new Points(g, this.infall);
      pts.frustumCulled = false;
      this.group.add(pts);
    }
    if (spec.traced) {
      const t = spec.traced;
      const rs = this.rs;
      this.traced = new HoleDisk({
        rs,
        outer: t.outer,
        hot: true,
        tIn: t.tIn,
        inclination: t.inclination,
        tiltPa: t.tiltPa,
        axes: this.axes,
        // its gas goes round as many times faster than Sgr A*'s as it is smaller
        timeScale: rs / 0.0848,
      });
      this.hole.add(this.traced.quad);
    }
    if (spec.precess) {
      // all the blobs shown, and as many again only a few days old, so the jets show close in too
      this.cones.push(this.precessing(spec.precess, spec.precess.days, 30000, 0.5));
      this.cones.push(this.precessing(spec.precess, 3, 8000, 0.6));
      for (const c of this.cones) {
        c.userData.opacity = c.uniforms.opacity.value;
      }
    }
    this.far.position.set(...pos);
    parent.add(this.far);
    if (spec.nebula) {
      this.nebula = this.blown(spec.nebula, Math.hypot(...pos));
    }
    if (spec.jet) {
      // the side coming toward us bright, its twin going away dimmed by the same Doppler boosting that hides it
      for (const [sign, op] of [
        [1, 0.9],
        [-1, 0.25],
      ]) {
        const j = flow(2500, sign > 0 ? 0x77 : 0x99, new Color(0.7, 0.8, 1), op);
        j.mat.uniforms.fade.value = 1;
        j.mat.userData.opacity = op;
        this.hole.add(j.pts);
        this.jets.push(j);
      }
      const away = new Vector3(...this.axes[2]);
      const toward = this.normal.dot(away) < 0 ? this.normal.clone() : this.normal.clone().negate();
      this.jets[0].mat.uniforms.to.value.copy(toward).multiplyScalar(spec.jet);
      this.jets[1].mat.uniforms.to.value.copy(toward).multiplyScalar(-spec.jet);
      for (const j of this.jets) {
        // under 2 degrees across (Stirling et al. 2001)
        j.mat.uniforms.spread.value = spec.jet * 0.03;
      }
    }
  }

  /**
   * The cone's axis toward the near jet and two directions square to it, as Hjellming & Johnston 1981 set them
   * out, toward us x, across the sky y and z: the axis cos i x + sin i z, turned on the sky to its position angle.
   */
  private coneAxes(c: NonNullable<BhBinarySpec['precess']>) {
    const i = c.i * DEG;
    const chi = (c.pa - 90) * DEG;
    // x is toward us; y and z across the sky as north and east
    const x = this.toEcl([0, 0, -1]);
    const y = this.toEcl([Math.cos(chi), Math.sin(chi), 0]);
    const z = this.toEcl([-Math.sin(chi), Math.cos(chi), 0]);
    const axis = x.clone().multiplyScalar(Math.cos(i)).addScaledVector(z, Math.sin(i));
    const u = x.clone().multiplyScalar(Math.sin(i)).addScaledVector(z, -Math.cos(i));
    return { axis, u, w: y, x };
  }

  private precessing(c: NonNullable<BhBinarySpec['precess']>, days: number, n: number, opacity: number) {
    const seeds = new Float32Array(n * 4);
    let s = 0x433;
    const r = () => {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      return (s >>> 0) / 4294967296;
    };
    const gauss = () => Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(2 * Math.PI * r());
    // in pairs, one each way at the same speed, as Blundell & Bowler 2004 find
    for (let k = 0; k < n; k += 2) {
      const a = r();
      // Blundell & Bowler 2005's scatter in when each blob is shot out along the cone, 3 days rms, here at random;
      // their scatter in speed is left out, as at random it would smear the corkscrew out
      const late = 2.96 * gauss();
      seeds.set([a, 0, late, 1, a, 0, late, -1], k * 4);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aSeed', new BufferAttribute(seeds, 4));
    const { axis, u, w, x } = this.coneAxes(c);
    const mat = new ShaderMaterial({
      vertexShader: coneVert,
      fragmentShader: flowFrag,
      uniforms: {
        t: { value: 0 },
        days: { value: days },
        beta: { value: c.beta },
        theta: { value: c.theta * DEG },
        period: { value: c.period },
        t0: { value: c.t0 - 51544.5 },
        sense: { value: c.sense },
        axis: { value: axis },
        u: { value: u },
        w: { value: w },
        toUs: { value: x },
        scale: { value: 1 },
        color: { value: new Color(0.75, 0.82, 1) },
        opacity: { value: opacity },
      },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    const pts = new Points(g, mat);
    pts.frustumCulled = false;
    this.hole.add(pts);
    return mat;
  }

  /**
   * The nebula the jets have blown: points over its surface, each slice of it round about its long axis as wide as
   * its outline on the sky, `dist` AU off.
   */
  private blown(nb: NonNullable<BhBinarySpec['nebula']>, dist: number) {
    const au = (dist * Math.PI) / 180;
    const E = this.toEcl([0, 1, 0]);
    const N = this.toEcl([1, 0, 0]);
    const A = this.toEcl([0, 0, 1]);
    const o = nb.outline;
    const m = o.length / 3;
    // each stretch between two slices as likely as its share of the surface
    const area: number[] = [];
    let total = 0;
    for (let k = 0; k + 1 < m; k++) {
      total +=
        Math.abs(o[k * 3 + 3] - o[k * 3]) * (o[k * 3 + 2] - o[k * 3 + 1] + o[k * 3 + 5] - o[k * 3 + 4]);
      area.push(total);
    }
    this.nebulaSize = (Math.abs(o[(m - 1) * 3] - o[0]) * au) / 2;
    const n = 140000;
    const pos = new Float32Array(n * 3);
    const alpha = new Float32Array(n);
    let s = 0x50;
    const r = () => {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      return (s >>> 0) / 4294967296;
    };
    const v = new Vector3();
    for (let k = 0; k < n; k++) {
      const pick = r() * total;
      let j = 0;
      while (area[j] < pick) {
        j++;
      }
      const f = r();
      const at = (c: number) => o[j * 3 + c] * (1 - f) + o[j * 3 + 3 + c] * f;
      const east = at(0);
      const mid = (at(1) + at(2)) / 2;
      const half = (at(2) - at(1)) / 2;
      const ph = 2 * Math.PI * r();
      // as a shell, its edges brightest: most of the points near the surface
      const rr = half * (1 - 0.15 * r() ** 2);
      v.copy(E)
        .multiplyScalar(east * au)
        .addScaledVector(N, (mid + rr * Math.cos(ph)) * au)
        .addScaledVector(A, rr * Math.sin(ph) * au);
      // a filamentary look, made up: brighter in streaks
      const streak = 0.5 + 0.5 * Math.sin(ph * 7 + east * 23) * Math.sin(ph * 3 - east * 17);
      pos.set([v.x, v.y, v.z], k * 3);
      alpha[k] = 0.25 + 0.75 * streak * streak;
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('aA', new BufferAttribute(alpha, 1));
    g.setAttribute('aPick', new BufferAttribute(Float32Array.from({ length: n }, r), 1));
    const mat = new ShaderMaterial({
      vertexShader: nebulaVert,
      fragmentShader: flowFrag,
      uniforms: {
        scale: { value: 1 },
        color: { value: new Color(nb.color) },
        opacity: { value: 0.35 },
        keep: { value: 1 },
      },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    const pts = new Points(g, mat);
    pts.frustumCulled = false;
    this.far.add(pts);
    return mat;
  }

  private toEcl([n, e, a]: [number, number, number]) {
    const [N, E, A] = this.axes;
    return new Vector3(...[0, 1, 2].map((c) => n * N[c] + e * E[c] + a * A[c]));
  }

  /**
   * Close in on a hole with nothing round it, the way to look: along the plane of the orbit, so the star comes
   * round behind it once an orbit and its light is bent into a ring.
   */
  look(distance: number): Vec | undefined {
    if (this.infall || distance > 0.05) {
      return undefined;
    }
    const p = this.toEcl(orbitAt(this.spec.orbit, 0, 0)).normalize();
    return [p.x, p.y, p.z];
  }

  /** Where the hole is, in the scene. */
  holeAt(out: Vector3) {
    return this.hole.getWorldPosition(out);
  }

  /**
   * While the frame is bent round the hole, the star, when nearer the camera than the hole, and the traced disk,
   * which bends its own light, go on `layer` to be drawn after; `layer` 0 puts them back.
   */
  front(cam: Vector3, layer: number) {
    const star =
      layer > 0 && cam.distanceTo(this.star.getWorldPosition(v3)) < cam.distanceTo(this.holeAt(v4));
    for (const o of [this.star, this.marks]) {
      o.layers.set(star ? layer : 0);
    }
    this.traced?.quad.layers.set(layer);
  }

  /** Moves it all to `p`, as the Galaxy turns. */
  place(p: Vec) {
    this.group.position.set(...p);
    this.far.position.set(...p);
  }

  /** Where the star or the hole is at `day`, from their centre of mass. */
  offset(on: 'pulsar' | 'companion', day: number): Vector3 {
    const o = this.spec.orbit;
    const rel = this.toEcl(orbitAt(o, day));
    return rel.multiplyScalar(on === 'companion' ? 1 - o.share : -o.share);
  }

  /** `day` since J2000, the camera's distance from it in AU, and the scale on screen at a distance. */
  update(
    day: number,
    camDist: number,
    pixelRatio: number,
    orbits: boolean,
    pxPerAu: (d: number) => number,
    cam: Vector3,
    trueSize: boolean,
    exposure: number,
  ) {
    this.group.visible = camDist < 3000 * AU_PER_LY;
    this.markMat.uniforms.scale.value = pixelRatio;
    this.markMat.uniforms.exposure.value = exposure;
    // the dust taken as spread evenly along the way from us
    this.markMat.uniforms.dust.value = (this.spec.av ?? 0) * Math.min(1, camDist / this.earthDist);
    if (this.farMark) {
      this.farMark.visible = !this.group.visible;
    }
    if (this.nebula) {
      // haze from inside it, so it fades in from well out. Further than it fills the view, its light falls off as
      // the square of the distance while it shrinks as much, so it keeps its surface brightness, shrinking to a
      // speck rather than coming in at some distance
      const size = this.nebulaSize;
      const inside = Math.min(1, Math.max(0, (camDist / size - 0.6) / 1.4));
      const far = Math.min(1, (size * 4) / camDist) ** 2;
      const rpx = size * pxPerAu(camDist) * pixelRatio;
      const keep = Math.min(1, Math.max(0.002, (rpx * rpx) / 3000));
      const u = this.nebula.uniforms;
      u.opacity.value = 0.12 * inside * far;
      u.keep.value = keep;
      u.scale.value = pixelRatio;
      this.nebula.visible = inside > 0;
    }
    if (!this.group.visible) {
      return;
    }
    const o = this.spec.orbit;
    const rel = this.toEcl(orbitAt(o, day));
    this.hole.position.copy(rel).multiplyScalar(1 - o.share);
    this.star.position.copy(rel).multiplyScalar(-o.share);
    for (const l of this.lines) {
      l.visible = orbits;
    }
    if (this.traced) {
      const d = cam.distanceTo(this.hole.getWorldPosition(v3));
      this.traced.update(day, pxPerAu(d), trueSize);
      // only once it is big enough to see as it is; from further the gas going in shows where it is
      this.traced.quad.visible = !this.traced.grown;
    }
    if (this.infall) {
      // from the star's face toward the hole
      const u = this.infall.uniforms;
      const to = this.hole.position;
      const dir = to.clone().sub(this.star.position).normalize();
      const from = this.star.position.clone().addScaledVector(dir, this.spec.starR * R_SUN_AU * 0.95);
      const off = from.sub(to);
      u.hole.value.copy(to);
      u.r0.value = off.length();
      u.phiA.value = Math.atan2(off.dot(this.e2), off.dot(this.e1));
      // about 1,000 km/s, across in a few hours
      u.t.value = (day * 4) % 1000;
      u.scale.value = pixelRatio;
    }
    // each point stands for a patch of gas whose light, from further than the jets fill the view, falls off as
    // the square of the distance, or the points, a fixed size on screen, would pile up brighter the further off
    const reach = (this.spec.precess?.beta ?? 0) * C_AU_DAY * (this.spec.precess?.days ?? 0);
    const dim = Math.min(1, (reach * 2.5) / camDist) ** 2;
    for (const c of this.cones) {
      c.uniforms.t.value = day;
      c.uniforms.scale.value = pixelRatio;
      c.uniforms.opacity.value = c.userData.opacity * dim;
    }
    const jetDim = Math.min(1, ((this.spec.jet ?? 0) * 2.5) / camDist) ** 2;
    for (const j of this.jets) {
      // over half the speed of light, out in a fraction of a day
      j.mat.uniforms.t.value = (day * 3) % 1000;
      j.mat.uniforms.scale.value = pixelRatio;
      j.mat.uniforms.opacity.value = j.mat.userData.opacity * jetDim;
    }
  }
}
