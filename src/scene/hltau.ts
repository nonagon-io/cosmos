import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  Matrix4,
  Mesh,
  Points,
  RingGeometry,
  ShaderMaterial,
  Vector3,
} from 'three';
import type { Vec } from '../astro/kepler';
import { LOGDEPTH_FRAG, LOGDEPTH_FRAG_PARS, LOGDEPTH_VERT, LOGDEPTH_VERT_PARS } from './glsl';
import { skyAxes } from './hole';
import { POINT_FRAG, POINT_VERT } from './sn1987a';
import { AU_PER_LY } from './stars';

const DEG = Math.PI / 180;
const AU_PER_MAS = 0.14;
const YEAR = 365.25;
// ALMA Partnership 2015, at their 140 pc: the rings' mean inclination and position angle, and each dark ring's
// semi-major axis and the offset of its centre from the star, RA and Dec in mas. Offsets were measured for D1,
// D2, D5 and D6; D3 and D4 are put between D2 and D5, and D7 a little past B6. How deep each gap is was
// measured only for D1 (46 per cent fainter than B1) and D5 (15 per cent fainter than B5); the others are
// guesses between.
const INCLINATION = 46.72;
const PA = 138.02;
const GAPS: [number, number, number, number][] = [
  // a (AU), depth, RA offset, Dec offset
  [13.2, 0.46, -2.0, -1.9],
  [32.3, 0.32, -0.9, -3.0],
  [42, 0.25, -1.2, -0.9],
  [50, 0.25, -1.4, 0.8],
  [64.2, 0.15, -1.8, 3.4],
  [73.7, 0.25, -4.7, 8.3],
  [91, 0.35, -9.6, 13.8],
];
const OUTER = 140;
// years a made-up clump in the disk lasts: about the innermost ring's orbit
const CLUMP_LIFE = 30;
// absolute magnitude from V = 15.1 at 140 pc, dimmed as it is by the dust in front of it
const MV = 9.4;
// the star's mass from the gas's Keplerian rotation, ALMA Partnership 2015; the disk's dust goes round with it
const M_STAR = 1.3;
// the envelope, turning with the angular momentum of gas that would orbit at about the disk's edge; its size,
// shape and the cavity's width are rough, not measured here
const ENVELOPE_IN = 150;
const ENVELOPE_OUT = 4000;
const R_CENTRIFUGAL = 100;
const CAVITY = 35 * DEG;
// the jet: knots flying out along the disk's axis at about 150 km/s (Movsessian et al. 2012's proper
// motions), seen to some 10,000 AU; how often a knot is thrown out is made up
const JET_SPEED = (150 * 86400 * YEAR) / 1.495978707e8;
const JET_LENGTH = 10000;
const KNOT_EVERY = 12;

const diskVert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
varying vec2 vPos;
void main() {
  vPos = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  ${LOGDEPTH_VERT}
}
`;

const diskFrag = /* glsl */ `
${LOGDEPTH_FRAG_PARS}
#define LIFE ${CLUMP_LIFE.toFixed(1)}
uniform float gaps[${GAPS.length * 4}];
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
  float r = length(vPos);
  // a bright core, then dust thinning outward to an edge past 100 AU
  float i = 0.9 * exp(-r * r / 9.0) + 0.8 * pow(max(r, 2.0) / 10.0, -0.8);
  i *= 1.0 - smoothstep(85.0, 125.0, r);
  // each dark ring an ellipse a little off-centre from the star
  for (int k = 0; k < ${GAPS.length}; k++) {
    float d = (length(vPos - vec2(gaps[4 * k + 2], gaps[4 * k + 3])) - gaps[4 * k]) / 2.6;
    i *= 1.0 - gaps[4 * k + 1] * 1.2 * exp(-0.5 * d * d);
  }
  // made-up clumps in the dust, carried round at the Keplerian speed for where they are, so the disk can be
  // seen to turn. Faster inside, so they would shear out into ever finer streaks; instead each lasts a while
  // and fades as the next forms, two sets half a lifetime apart
  float n = 0.0;
  for (int j = 0; j < 2; j++) {
    float u = years / LIFE + 0.5 * float(j);
    float f = fract(u);
    float a = atan(vPos.y, vPos.x) - omega1 * pow(max(r, 1.0), -1.5) * f * LIFE;
    vec2 q = r * vec2(cos(a), sin(a)) + 37.0 * floor(u) + 11.0 * float(j);
    float s = sin(3.14159265 * f);
    n += s * s * (noise(q / 3.0) * 0.6 + noise(q / 1.3) * 0.4);
  }
  i *= 0.82 + 0.36 * n;
  i = max(i, 0.0);
  // false colour, as ALMA's own picture: millimetre light no eye sees
  vec3 c = mix(vec3(0.45, 0.07, 0.02), vec3(1.0, 0.55, 0.18), smoothstep(0.0, 0.6, i));
  c = mix(c, vec3(1.0, 0.92, 0.72), smoothstep(0.8, 1.8, i));
  gl_FragColor = vec4(c, smoothstep(0.0, 0.25, i) * opacity);
  #include <colorspace_fragment>
}
`;

// the envelope's dust, each grain at its own distance from the axis, angle round it and height, turning
const envVert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
attribute vec3 aGrain;
attribute float aLit;
uniform float years;
uniform float spin;
uniform float scale;
uniform float opacity;
varying float vA;
varying float vLit;
void main() {
  float R = aGrain.x;
  float a = aGrain.y - spin * years / (R * R);
  vec4 mv = modelViewMatrix * vec4(R * cos(a), R * sin(a), aGrain.z, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = 2.0 * scale;
  vA = opacity * mix(0.14, 0.6, aLit);
  vLit = aLit;
  ${LOGDEPTH_VERT}
}
`;

const envFrag = /* glsl */ `
${LOGDEPTH_FRAG_PARS}
varying float vA;
varying float vLit;
void main() {
  ${LOGDEPTH_FRAG}
  float d = length(gl_PointCoord - 0.5) * 2.0;
  // dust reddish where only its own warmth shows it, paler where the star lights the cavity's walls
  vec3 c = mix(vec3(0.55, 0.22, 0.1), vec3(1.0, 0.8, 0.6), vLit);
  gl_FragColor = vec4(c, exp(-d * d * 4.0) * vA);
  #include <colorspace_fragment>
}
`;

// the jet's knots on the disk's axis, `aKnot` = (which knot, which side, sideways scatter x and y)
const jetVert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
attribute vec4 aKnot;
uniform float years;
uniform float speed;
uniform float every;
uniform float reach;
uniform float scale;
uniform float opacity;
varying float vA;
void main() {
  // each knot in turn thrown out and flying on; past the jet's end it starts again
  float age = mod(years + aKnot.x * every, reach / speed);
  float s = speed * age;
  float w = 20.0 + 0.06 * s;
  vec4 mv = modelViewMatrix * vec4(aKnot.z * w, aKnot.w * w, aKnot.y * s, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = 2.2 * scale;
  float f = s / reach;
  // the counterjet, going away from us behind the envelope, shows far less
  vA = opacity * (aKnot.y > 0.0 ? 0.5 : 0.15) * smoothstep(0.0, 0.03, f) * (1.0 - smoothstep(0.6, 1.0, f));
  ${LOGDEPTH_VERT}
}
`;

const jetFrag = /* glsl */ `
${LOGDEPTH_FRAG_PARS}
varying float vA;
void main() {
  ${LOGDEPTH_FRAG}
  float d = length(gl_PointCoord - 0.5) * 2.0;
  // shocked gas glowing in the red lines of hydrogen and sulphur
  gl_FragColor = vec4(1.0, 0.36, 0.42, exp(-d * d * 4.0) * vA);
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

const points = (
  g: BufferGeometry,
  vertexShader: string,
  fragmentShader: string,
  uniforms: object,
  frame: Matrix4,
) => {
  const p = new Points(
    g,
    new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: { years: { value: 0 }, scale: { value: 1 }, opacity: { value: 1 }, ...uniforms },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    }),
  );
  p.frustumCulled = false;
  p.matrixAutoUpdate = false;
  p.matrix.copy(frame);
  return p;
};

/**
 * HL Tauri: a star less than a million years old in the disk of dust and gas it formed from, seen by ALMA in
 * 2014 with dark rings in it, perhaps where planets are forming; round it the envelope it is still drawing
 * from, cut through by the cavity its jet has blown. The disk is drawn from ALMA's millimetre picture, in its
 * false colours; seen from far off it is a faint point of light.
 */
export class HlTau {
  readonly id = 'hl-tau';
  readonly group = new Group();
  readonly clockReach = 0.6 * AU_PER_LY;
  readonly clockSpeed = 2;
  readonly clockKind = 'disk' as const;
  private readonly disk: Mesh;
  private readonly envelope: Points;
  private readonly jet: Points;
  private readonly point: Points;

  constructor(parent: Group, pos: Vec, ra: number, dec: number) {
    this.group.position.set(...pos);
    parent.add(this.group);
    // The disk's plane: its major axis along the position angle on the sky, tilted by the inclination about it.
    // The jet to the north-east comes toward us (ALMA Partnership 2015), so that is the near end of the axis,
    // and the disk's south-western side is the nearer.
    const [N, E, A] = skyAxes(ra, dec).map((v) => new Vector3(...v));
    const sky = (pa: number) =>
      N.clone()
        .multiplyScalar(Math.cos(pa * DEG))
        .addScaledVector(E, Math.sin(pa * DEG));
    const major = sky(PA);
    const minor = sky(PA + 90);
    const i = INCLINATION * DEG;
    const y = minor.clone().multiplyScalar(Math.cos(i)).addScaledVector(A, -Math.sin(i));
    const axis = minor.clone().multiplyScalar(-Math.sin(i)).addScaledVector(A, -Math.cos(i));
    const frame = new Matrix4().makeBasis(major, y, axis);

    // ring centres from their offsets on the sky into the disk's plane, stretched back along the minor axis
    const gaps = GAPS.flatMap(([a, depth, dra, ddec]) => {
      const s = N.clone()
        .multiplyScalar(ddec * AU_PER_MAS)
        .addScaledVector(E, dra * AU_PER_MAS);
      return [a, depth, s.dot(major), s.dot(minor) / Math.cos(i)];
    });
    this.disk = new Mesh(
      new RingGeometry(0.3, OUTER, 512, 64),
      new ShaderMaterial({
        vertexShader: diskVert,
        fragmentShader: diskFrag,
        uniforms: {
          gaps: { value: gaps },
          opacity: { value: 1 },
          years: { value: 0 },
          // Kepler, in radians a year at 1 AU, slowing as r^-1.5 out
          omega1: { value: 2 * Math.PI * Math.sqrt(M_STAR) },
        },
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        blending: AdditiveBlending,
      }),
    );
    this.disk.matrixAutoUpdate = false;
    this.disk.matrix.copy(frame);
    this.group.add(this.disk);

    const r = rng(0x4c7a);
    const grains: number[] = [];
    const lit: number[] = [];
    const in15 = ENVELOPE_IN ** 1.5;
    const out15 = ENVELOPE_OUT ** 1.5;
    for (let k = 0; k < 160000; k++) {
      // density falling as r^-1.5; thinner toward the axis; none in the cavity round it
      const r0 = (in15 + r() * (out15 - in15)) ** (2 / 3);
      const theta = Math.acos(2 * r() - 1);
      const fromAxis = Math.min(theta, Math.PI - theta);
      if (fromAxis < CAVITY || r() > Math.sin(theta) ** 0.6) {
        continue;
      }
      grains.push(r0 * Math.sin(theta), r() * 2 * Math.PI, r0 * Math.cos(theta));
      // the walls of the cavity on our side catch the star's light: the reflection nebula seen in the optical
      const wall = Math.exp(-(((fromAxis - CAVITY) / (8 * DEG)) ** 2));
      lit.push(Math.cos(theta) > 0 ? wall : 0.3 * wall);
    }
    const eg = new BufferGeometry();
    eg.setAttribute('position', new BufferAttribute(new Float32Array(grains.length), 3));
    eg.setAttribute('aGrain', new BufferAttribute(new Float32Array(grains), 3));
    eg.setAttribute('aLit', new BufferAttribute(new Float32Array(lit), 1));
    // the envelope's angular momentum, an orbit's at the centrifugal radius, in AU^2 radians a year
    this.envelope = points(
      eg,
      envVert,
      envFrag,
      { spin: { value: 2 * Math.PI * Math.sqrt(M_STAR * R_CENTRIFUGAL) } },
      frame,
    );
    this.group.add(this.envelope);

    const knots: number[] = [];
    const nKnots = Math.ceil(JET_LENGTH / JET_SPEED / KNOT_EVERY);
    for (let k = 0; k < nKnots; k++) {
      for (const side of [1, -1]) {
        for (let j = 0; j < 160; j++) {
          const g = Math.sqrt(-2 * Math.log(r() + 1e-9));
          const t = 2 * Math.PI * r();
          knots.push(k, side, g * Math.cos(t) * 0.5, g * Math.sin(t) * 0.5);
        }
      }
    }
    const jg = new BufferGeometry();
    jg.setAttribute('position', new BufferAttribute(new Float32Array((knots.length / 4) * 3), 3));
    jg.setAttribute('aKnot', new BufferAttribute(new Float32Array(knots), 4));
    this.jet = points(
      jg,
      jetVert,
      jetFrag,
      { speed: { value: JET_SPEED }, every: { value: KNOT_EVERY }, reach: { value: JET_LENGTH } },
      frame,
    );
    this.group.add(this.jet);

    const pg = new BufferGeometry();
    pg.setAttribute('position', new BufferAttribute(new Float32Array(3), 3));
    this.point = new Points(
      pg,
      new ShaderMaterial({
        vertexShader: POINT_VERT,
        fragmentShader: POINT_FRAG,
        uniforms: { mv: { value: MV }, scale: { value: 1 }, color: { value: new Color('#ffc08a') } },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    );
    this.point.frustumCulled = false;
    this.group.add(this.point);
  }

  /** `day` since J2000; `camDist` the camera from the star in AU, `pxPerAu` there. */
  update(day: number, camDist: number, pxPerAu: number, pixelRatio: number, exposure: number) {
    // far enough that the point fades in below what shows, rather than popping up
    this.group.visible = camDist < 100 * AU_PER_LY;
    if (!this.group.visible) {
      return;
    }
    const years = day / YEAR;
    // the disk takes over from the point once it is a few pixels across
    const px = 2 * 100 * pxPerAu * pixelRatio;
    const shown = smooth((px - 2) / 8);
    const du = (this.disk.material as ShaderMaterial).uniforms;
    du.opacity.value = shown;
    du.years.value = years;
    this.disk.visible = shown > 0.001;
    // the envelope and jet once they are more than a speck, gone again close in, where they would only haze over
    // the disk
    const big = smooth((px * 30 - 20) / 80) * (1 - smooth((px - 900) / 900));
    for (const o of [this.envelope, this.jet]) {
      const u = (o.material as ShaderMaterial).uniforms;
      u.years.value = years;
      u.scale.value = pixelRatio;
      u.opacity.value = big;
      o.visible = big > 0.001;
    }
    // and the point goes only once the disk is there to take its place
    const u = (this.point.material as ShaderMaterial).uniforms;
    u.mv.value = MV - exposure + 12 * smooth((px - 8) / 24);
    u.scale.value = pixelRatio;
  }
}

function smooth(x: number) {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}
