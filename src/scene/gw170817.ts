import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  DoubleSide,
  Group,
  Line,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  Points,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three';
import type { Vec } from '../astro/kepler';
import { Cloud } from './galaxy';
import { LOGDEPTH_FRAG, LOGDEPTH_FRAG_PARS, LOGDEPTH_VERT, LOGDEPTH_VERT_PARS } from './glsl';
import { skyAxes } from './hole';
import { rng } from './particles';
import { POINT_FRAG, POINT_VERT } from './sn1987a';
import { AU_PER_LY } from './stars';

const AU_KM = 1.495978707e8;
const DEG = Math.PI / 180;
const C_KMS = 299792.458;
// light, in AU a day
const C_AU_DAY = (C_KMS * 86400) / AU_KM;

const ARCSEC = 40.7e6 * (Math.PI / 648000) * 206264.806;
// the merger, 2017 August 17 12:41:04.4 UTC as LIGO and Virgo timed it, in days from J2000
export const MERGER_DAY = (Date.UTC(2017, 7, 17, 12, 41, 4, 400) - Date.UTC(2000, 0, 1, 12, 0, 0)) / 86400000;
// the gamma-ray burst Fermi saw 1.7 seconds later
const GRB_S = 1.74;
// how far on its clock runs, in seconds from the merger: ten years, past the present
export const MERGER_END_S = 10 * 365.25 * 86400;
// the camera follows the clock only this close, in AU; the galaxy's stop is left alone
const FOLLOW_MAX = 3e6;
const smooth = (x: number) => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
};

/**
 * Seconds of the merger a second, on its automatic pace: slowing to a few thousandths of real time either side
 * of the merger, real time at most in the last seconds before it, and speeding up as the glow lasts longer,
 * to a month a second.
 */
export function mergerRate(s: number) {
  return s < 0 ? Math.min(1, Math.max(0.003, 0.2 * -s)) : Math.min(30.44 * 86400, Math.max(0.003, 0.3 * s));
}

// the two neutron stars, in suns: their total, 2.73, is measured closely, the split between them less so, 1.36 to
// 1.60 and 1.16 to 1.36 (Abbott et al. 2019); and their radius in km (Abbott et al. 2018)
const M1 = 1.46;
const M2 = 1.27;
const M = M1 + M2;
const ETA = (M1 * M2) / (M * M);
const R_NS = 11.9;
// G M / c^3 in seconds and G M / c^2 in km, for the whole mass
const T_M = 4.925491e-6 * M;
const L_M = 1.476625 * M;

/** The stars' separation (km) and the orbit's angle (rad) `tau` seconds before they touch, to the lowest order
 * in how gravitational waves carry the orbit off. */
function inspiral(tau: number): [number, number] {
  const theta = (ETA * Math.max(tau, 1e-6)) / (5 * T_M);
  return [L_M * ((256 / 5) * ETA * (Math.max(tau, 1e-6) / T_M)) ** 0.25, -(theta ** 0.625) / ETA];
}
/** The gravitational waves' wavelength `tau` seconds before touching, in km: they go at twice the orbit's rate. */
function waveLength(tau: number) {
  const dt = 1e-4 * tau;
  const omega = (inspiral(tau - dt)[1] - inspiral(tau)[1]) / dt;
  return (Math.PI * C_KMS) / Math.abs(omega);
}

// the formula's separation at the moment of touching is a little off the stars' size; this is when it reaches it
const TOUCH = (() => {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 60; i++) {
    const m = (lo + hi) / 2;
    if (inspiral(m)[0] < 2 * R_NS) {
      lo = m;
    } else {
      hi = m;
    }
  }
  return hi;
})();

// how long they take to sink in to one after they touch, in seconds: about a millisecond in simulations; and how
// fast the orbit is turning, in radians a second, when they touch
const PLUNGE = 1e-3;
const SPIN_AT_TOUCH = (inspiral(TOUCH)[1] - inspiral(TOUCH + 1e-6)[1]) / 1e-6;

const vert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
attribute vec3 aColor;
attribute float aKind;
attribute vec3 aDir;
uniform float tDay;
uniform float scale;
uniform float pxk;
uniform vec4 light;
uniform float jetAt;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec3 p = position;
  float a = 0.0;
  float size = 1.0;
  if (tDay > 0.0) {
    // each point flies out at its own speed, given in AU a day in aDir
    p = aDir * tDay;
    if (aKind < 0.5) {
      a = light.x * 0.45;
    } else if (aKind < 1.5) {
      a = light.y;
    } else if (aKind < 2.5) {
      a = light.z;
    } else {
      // the jet's head, slowing as it sweeps up gas; its afterglow in light.w
      p = aDir * jetAt;
      a = light.w;
    }
  }
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  // the cloud is about as wide as the distance it has gone, so its points grow with it
  // the jet's head is a tight knot, a few degrees across as seen from the merger
  float spread = max(length(p), 1e-9) * (aKind > 2.5 ? 0.08 : 0.25);
  float px = spread * pxk / max(-mv.z, 1e-12);
  gl_PointSize = clamp(px, 1.5, 64.0) * scale;
  // spread thin once large, but held as a point of light when far: it is no fainter for being small
  vAlpha = a / max(1.0, px * px / (aKind > 2.5 ? 400.0 : 64.0));
  vColor = aColor;
  gl_Position = projectionMatrix * mv;
  ${LOGDEPTH_VERT}
}
`;

const frag = /* glsl */ `
${LOGDEPTH_FRAG_PARS}
varying vec3 vColor;
varying float vAlpha;
void main() {
  ${LOGDEPTH_FRAG}
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = exp(-d * d * 4.0) * vAlpha;
  if (a < 0.002) discard;
  gl_FragColor = vec4(vColor * a, a);
}
`;

// the stars themselves, glowing balls of their true size
// The gravitational waves, drawn on a sheet in the orbit's plane: a two-armed spiral going out at the speed of
// light, each point showing the orbit as it was when the wave left, r/c earlier. Their pitch and how strong they
// are follow the same orbit as the stars; how strong they look is greatly exaggerated, and the sheet and its grid
// are only a way of showing them, in the plane, where space is stretched one way as it is squeezed the other.
const waveVert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
varying vec2 vPos;
void main() {
  vPos = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  ${LOGDEPTH_VERT}
}
`;

const waveFrag = /* glsl */ `
${LOGDEPTH_FRAG_PARS}
uniform float sNow;
uniform float sizeKm;
uniform float grid;
uniform float fade;
uniform float eta;
uniform float tM;
uniform float lM;
uniform float touch;
uniform float plunge;
uniform float spin;
uniform float phase0;
uniform float rns;
varying vec2 vPos;
const float C = 299792.458;

float gridLines(vec2 p, float step) {
  vec2 g = abs(fract(p / step - 0.5) - 0.5) / fwidth(p / step);
  return 1.0 - min(min(g.x, g.y), 1.0);
}

void main() {
  ${LOGDEPTH_FRAG}
  vec2 p = vPos * sizeKm;
  float r = length(p);
  float phi = atan(p.y, p.x);
  // when the wave reaching here left, and what the orbit was doing then
  float tr = sNow - r / C;
  float since = tr + plunge;
  float ph;
  float amp;
  if (since < 0.0) {
    float tau = touch - since;
    ph = -pow(eta * tau / (5.0 * tM), 0.625) / eta;
    amp = 2.0 * rns / (lM * pow(51.2 * eta * tau / tM, 0.25));
  } else if (tr < 0.0) {
    float into = smoothstep(0.0, 1.0, since / plunge);
    ph = phase0 + spin * since * (1.0 + into);
    amp = 1.0;
  } else {
    // a ringing that dies away within a millisecond or so
    ph = phase0 + spin * (2.0 * plunge + 2.0 * tr);
    amp = exp(-tr / 0.0006);
  }
  // where the waves are finer than the screen can show, they give way rather than shimmer
  // and once the merger is past, the earlier waves still going out beyond its ring are far too fine to show
  float aa = (1.0 - smoothstep(0.3, 0.8, fwidth(ph))) * (1.0 - smoothstep(0.003, 0.02, sNow));
  vec2 u = p / max(r, 1e-6);
  // cos 2(ph - phi), without phi's jump at the back
  float c2 = u.x * u.x - u.y * u.y;
  float s2 = 2.0 * u.x * u.y;
  float h = (cos(2.0 * ph) * c2 + sin(2.0 * ph) * s2) * aa;
  float lam = max(r, 2.0 * rns);
  // shown far stronger than it is, and falling off more gently than 1/r
  float fall = sqrt(amp) * pow(min(1.0, 3.0 * grid / lam), 0.6);
  // the grid stretched along the wave and squeezed across it
  vec2 q = p + p / max(r, 1e-6) * h * min(1.0, 3.0 * grid / lam) * grid * 0.35;
  float fine = fwidth(r);
  float lines = gridLines(q, grid) * 0.12 * (1.0 - smoothstep(0.15, 0.4, fine / grid))
    + gridLines(q, grid * 4.0) * 0.12 * (1.0 - smoothstep(0.6, 1.6, fine / grid));
  vec3 col = h > 0.0 ? vec3(0.45, 0.7, 1.0) : vec3(1.0, 0.6, 0.35);
  // the last wave, from the merger itself, as a ring going out at the speed of light
  float px = fwidth(r);
  float front = exp(-pow((r - C * max(sNow, 0.0)) / max(2.5 * px, 60.0), 2.0)) * step(0.0, sNow);
  float glow = abs(h) * fall * 0.5;
  float edge = 1.0 - smoothstep(0.6, 1.0, length(vPos));
  float a = (lines + glow) * edge * fade;
  if (a < 0.002) discard;
  vec3 rgb = mix(vec3(0.6, 0.75, 1.0), col, min(1.0, glow * 4.0));
  a += front * 0.5 * edge * fade;
  rgb = mix(rgb, vec3(0.85, 0.92, 1.0), min(1.0, front * 2.0));
  gl_FragColor = vec4(rgb, a);
}
`;

const starVert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
uniform float radius;
uniform float scale;
uniform float pxk;
varying float vPx;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float px = 2.0 * radius * pxk / max(-mv.z, 1e-12);
  vPx = px;
  gl_PointSize = clamp(px * 3.0, 2.0, 512.0) * scale;
  gl_Position = projectionMatrix * mv;
  ${LOGDEPTH_VERT}
}
`;

const starFrag = /* glsl */ `
${LOGDEPTH_FRAG_PARS}
uniform vec3 color;
uniform float glow;
// each star's share of the light as two lie one over the other, so together they are as bright as one: blended by
// alpha as well, so 1/sqrt 2 of it each
uniform float share;
varying float vPx;
void main() {
  ${LOGDEPTH_FRAG}
  float d = length(gl_PointCoord - 0.5) * 2.0 * 3.0;
  // a hard disk where it is big enough to see, and its glare round it
  float disk = 1.0 - smoothstep(0.9, 1.0, d);
  float halo = glow * 0.25 / (1.0 + d * d * 4.0);
  float a = clamp(disk * step(3.0, vPx) + halo, 0.0, 1.0) * share;
  if (a < 0.002) discard;
  gl_FragColor = vec4(color * a, a);
}
`;

/**
 * GW170817: two neutron stars spiralling together in NGC 4993, 130 million light years off, heard by LIGO and
 * Virgo and seen by telescopes the world over. The clock runs from the last orbits, a few hundred km apart and
 * hundreds a second, through the merger and the gamma-ray burst 1.7 s later, the kilonova's glowing debris
 * flying out over days and weeks, and the jet's afterglow over months.
 */
export class Gw170817 {
  readonly id = 'gw170817';
  readonly group = new Group();
  // wider than the camera goes out following the jet, FOLLOW_MAX, or the clock would close and start over
  readonly clockReach = 80 * AU_PER_LY;
  // its own pace, set by how long from the merger
  readonly clockSpeed = 0;
  readonly clockKind = 'merger' as const;

  /**
   * Nothing of it is left to see today, so its clock starts near the merger: the last seconds for the pair, half
   * a day for the kilonova, a month for the jet. Out at the galaxy the camera is left where it is.
   */
  clockStart(dist: number) {
    const s = dist < 1 ? -10 : dist < 1e5 ? 0.5 * 86400 : 30 * 86400;
    return { day: MERGER_DAY + s / 86400, speedIndex: 0, follow: dist < FOLLOW_MAX };
  }

  /**
   * How far out the camera is and which way it looks at a moment, so the view keeps up with what happens: in on
   * the pair as they close, out with the kilonova, then round to the side and further out as the jet grows.
   */
  frame(day: number): { distance: number; dir: Vec; shift: Vec } {
    const s = (day - MERGER_DAY) * 86400;
    const tDay = s / 86400;
    const sep = s < -PLUNGE ? Math.max(inspiral(TOUCH - s - PLUNGE)[0], 2 * R_NS) : 2 * R_NS;
    // back far enough before the merger to take in a wavelength or so of the gravitational waves
    const wavelength = s < -PLUNGE ? waveLength(TOUCH - s - PLUNGE) : 0;
    const base = Math.max(6 * sep, 1.2 * wavelength, 5 * KILONOVA.blue.v * C_KMS * Math.max(s, 0)) / AU_KM;
    const jet = 2.4 * jetDistance(tDay);
    const ramp = smooth((tDay - 3) / 27);
    const distance = Math.min(
      FOLLOW_MAX,
      Math.exp(Math.log(base) + (Math.log(Math.max(base, jet)) - Math.log(base)) * ramp),
    );
    const a = this.toEclRaw([0, 0, 1]);
    const side = this.look(Infinity) as Vec;
    // round the merger, low across the orbit's plane, so its waves are seen going away over it; then as we see
    // it, for the kilonova; then from the side, for the jet
    const n = this.orbitX.clone().cross(this.orbitY);
    const up = n.dot(a) < 0 ? n.clone() : n.clone().negate();
    const flat = a.clone().negate().addScaledVector(n, a.dot(n)).normalize();
    const low = flat
      .multiplyScalar(Math.cos(25 * DEG))
      .addScaledVector(up, Math.sin(25 * DEG))
      .negate();
    const across = 1 - smooth((s - 0.01) / 0.5);
    const d = new Vector3(...side)
      .multiplyScalar(ramp)
      .addScaledVector(a, (1 - ramp) * (1 - across))
      .addScaledVector(low, across)
      .normalize();
    // centred half way along the jet, so its head stays in view
    const mid = this.jetDir.clone().multiplyScalar(0.5 * jetDistance(tDay) * ramp);
    return { distance, dir: [d.x, d.y, d.z], shift: [mid.x, mid.y, mid.z] };
  }
  private readonly mat: ShaderMaterial;
  private readonly stars: Points;
  private readonly waves: Mesh;
  private readonly starMat: ShaderMaterial;
  private readonly axes: [Vec, Vec, Vec];
  private readonly orbitX: Vector3;
  private readonly orbitY: Vector3;
  private readonly host: Cloud;
  // the kilonova and the afterglow as points of light, as bright as they were
  private readonly kilonova: Points;
  private readonly afterglow: Points;
  private readonly hostGroup = new Group();
  private jetDir = new Vector3();
  // the jet itself, from the merger to its head
  private readonly beam: Line;

  /** whether to show the faint sphere round where it happened (the Areas layer) */
  showArea = true;
  private readonly area: LineSegments;

  constructor(parent: Group, pos: Vec, ra: number, dec: number, radiusLy = 1) {
    this.axes = skyAxes(ra, dec);
    this.group.position.set(...pos);
    parent.add(this.group);
    this.area = sphereLines(radiusLy * AU_PER_LY);
    this.group.add(this.area);
    const r = rng(170817);
    const gauss = () => Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(2 * Math.PI * r());

    // the jet, toward us and off to the east on the sky
    const jet = this.toEcl(JET);
    // the orbit turns round the jet's axis, its angular momentum pointing away from us, the other way from the jet
    // we see, so clockwise on our sky
    const side = new Vector3(...this.axes[0]).cross(jet).normalize();
    this.orbitX = side;
    this.orbitY = side.clone().cross(jet).normalize();

    const pos3: number[] = [];
    const col: number[] = [];
    const kind: number[] = [];
    const dir: number[] = [];
    const c = new Color();
    const add = (v: Vector3, hex: string, k: number, bright = 1) => {
      pos3.push(0, 0, 0);
      dir.push(v.x, v.y, v.z);
      c.set(hex).multiplyScalar(bright);
      col.push(c.r, c.g, c.b);
      kind.push(k);
    };
    const randomDir = () => {
      const v = new Vector3(gauss(), gauss(), gauss());
      return v.normalize();
    };
    // the fast blue debris, light and poor in heavy elements, flung out most along the poles
    for (let i = 0; i < 9000; i++) {
      const u = randomDir();
      const polar = Math.abs(u.dot(jet));
      if (r() > 0.25 + 0.75 * polar) {
        continue;
      }
      const v = KILONOVA.blue.v * (0.5 + 0.7 * r()) * C_AU_DAY;
      add(u.multiplyScalar(v), r() < 0.5 ? '#9fc4ff' : '#dfe8ff', 0, 0.6 + 0.4 * r());
    }
    // the slower red debris, thick with lanthanides, in the orbit's plane
    for (let i = 0; i < 12000; i++) {
      const u = randomDir();
      const polar = Math.abs(u.dot(jet));
      if (r() > 1 - 0.8 * polar) {
        continue;
      }
      const v = KILONOVA.red.v * (0.4 + 0.9 * r()) * C_AU_DAY;
      add(u.multiplyScalar(v), r() < 0.5 ? '#ff7046' : '#ffa060', 1, 0.6 + 0.4 * r());
    }
    // the cocoon the jet blew through the debris, a wide cone at a third of the speed of light
    for (let i = 0; i < 3000; i++) {
      const u = jet
        .clone()
        .multiplyScalar(r() < 0.5 ? 1 : -1)
        .add(randomDir().multiplyScalar(0.45))
        .normalize();
      add(u.multiplyScalar(0.35 * (0.6 + 0.6 * r()) * C_AU_DAY), '#fff4e0', 2, 0.5 + 0.5 * r());
    }
    // the jet's head, a narrow knot
    for (let i = 0; i < 1500; i++) {
      const u = jet
        .clone()
        .add(randomDir().multiplyScalar(JET_OPEN * r()))
        .normalize();
      add(u, '#ffe8c8', 3, 0.5 + 0.5 * r());
    }

    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos3), 3));
    g.setAttribute('aColor', new BufferAttribute(new Float32Array(col), 3));
    g.setAttribute('aKind', new BufferAttribute(new Float32Array(kind), 1));
    g.setAttribute('aDir', new BufferAttribute(new Float32Array(dir), 3));
    this.mat = new ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      uniforms: {
        tDay: { value: -1 },
        scale: { value: 1 },
        pxk: { value: 800 },
        light: { value: [0, 0, 0, 0] },
        jetAt: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    const pts = new Points(g, this.mat);
    pts.frustumCulled = false;
    this.group.add(pts);

    this.host = this.buildHost(r, gauss);
    const point = () => {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(3), 3));
      const p = new Points(
        g,
        new ShaderMaterial({
          vertexShader: POINT_VERT,
          fragmentShader: POINT_FRAG,
          uniforms: { mv: { value: 0 }, scale: { value: 1 }, color: { value: new Color() } },
          transparent: true,
          depthWrite: false,
          blending: AdditiveBlending,
        }),
      );
      p.frustumCulled = false;
      this.group.add(p);
      return p;
    };
    this.kilonova = point();
    this.afterglow = point();
    this.jetDir = jet.clone();
    const bg = new BufferGeometry();
    bg.setAttribute('position', new BufferAttribute(new Float32Array(6), 3));
    this.beam = new Line(
      bg,
      new LineBasicMaterial({
        color: '#ffd9a8',
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    );
    this.beam.frustumCulled = false;
    this.group.add(this.beam);

    const sg = new BufferGeometry();
    sg.setAttribute('position', new BufferAttribute(new Float32Array(6), 3));
    this.starMat = new ShaderMaterial({
      vertexShader: starVert,
      fragmentShader: starFrag,
      uniforms: {
        radius: { value: R_NS / AU_KM },
        scale: { value: 1 },
        pxk: { value: 800 },
        color: { value: new Color('#cfe0ff') },
        glow: { value: 1 },
        share: { value: 1 },
      },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    this.stars = new Points(sg, this.starMat);
    this.stars.frustumCulled = false;
    this.group.add(this.stars);

    const n = this.orbitX.clone().cross(this.orbitY);
    this.waves = new Mesh(
      new CircleGeometry(1, 192),
      new ShaderMaterial({
        vertexShader: waveVert,
        fragmentShader: waveFrag,
        uniforms: {
          sNow: { value: 0 },
          sizeKm: { value: 1 },
          grid: { value: 1 },
          fade: { value: 0 },
          eta: { value: ETA },
          tM: { value: T_M },
          lM: { value: L_M },
          touch: { value: TOUCH },
          plunge: { value: PLUNGE },
          spin: { value: SPIN_AT_TOUCH },
          phase0: { value: inspiral(TOUCH)[1] },
          rns: { value: R_NS },
        },
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        blending: AdditiveBlending,
      }),
    );
    this.waves.matrixAutoUpdate = false;
    this.waves.userData.basis = new Matrix4().makeBasis(this.orbitX, this.orbitY, n);
    this.waves.frustumCulled = false;
    this.group.add(this.waves);
  }

  /**
   * NGC 4993, a lenticular galaxy of old stars ringed by faint shells from some smaller galaxy it swallowed, an
   * S-shaped lane of dust across its middle (Levan et al. 2017). Its size, 15.5 arcseconds to half its light
   * (Hjorth et al. 2017), and where the merger is in it, 9.0 arcseconds north and 5.3 east of the nucleus
   * (Coulter et al. 2017), are measured; how deep it lies along our line of sight, and the shells' and lane's
   * shapes, are modelled.
   */
  private buildHost(r: () => number, gauss: () => number) {
    // an arcsecond at 40.7 Mpc (Cantiello et al. 2018) is 197 pc; in AU
    const arcsec = ARCSEC;
    const kpc = 1000 * 206264.806;
    this.hostGroup.position.copy(this.toEclRaw([-9.0 * arcsec, -5.3 * arcsec, 0]));
    this.group.add(this.hostGroup);
    const pos: number[] = [];
    const col: number[] = [];
    const size: number[] = [];
    const c = new Color();
    const a = (15.5 * arcsec) / 1.8153;
    const push = (p: Vec, hex: string, k: number) => {
      const v = this.toEclRaw(p);
      pos.push(v.x, v.y, v.z);
      c.set(hex).multiplyScalar(k);
      col.push(c.r, c.g, c.b);
      size.push(150 * AU_PER_LY);
    };
    for (let i = 0; i < 70000; i++) {
      // a Hernquist sphere, near enough the de Vaucouleurs light of an old galaxy, a little flattened
      const u = Math.sqrt(r());
      const rad = (a * u) / (1 - u);
      if (rad > 12 * kpc) {
        continue;
      }
      const d = new Vector3(gauss(), gauss(), gauss()).normalize().multiplyScalar(rad);
      const p: Vec = [d.x * 0.85, d.y, d.z * 0.9];
      // the dust lane, an S across the middle a few kpc long, hides most of what is behind it
      const s = Math.hypot(p[0], p[1]);
      const lane = Math.abs(p[0] - 0.35 * p[1] - 0.25 * kpc * Math.sin(p[1] / (1.2 * kpc)));
      if (s < 3 * kpc && lane < 0.12 * kpc && p[2] > 0 && r() < 0.8) {
        continue;
      }
      push(p, r() < 0.5 ? '#ffd9a8' : '#ffe8cc', 1);
    }
    // the shells, thin arcs on alternate sides
    for (const [rad, side] of [
      [5.5, 1],
      [7.5, -1],
      [9.5, 1],
      [11.5, -1],
    ]) {
      for (let i = 0; i < 2500; i++) {
        const th = (r() - 0.5) * 2.2 + (side > 0 ? 0.6 : Math.PI + 0.6);
        const ph = gauss() * 0.5;
        const R = rad * kpc * (1 + gauss() * 0.01);
        push(
          [R * Math.cos(ph) * Math.cos(th), R * Math.cos(ph) * Math.sin(th), R * Math.sin(ph)],
          '#ffe3c0',
          0.5,
        );
      }
    }
    return new Cloud(this.hostGroup, pos, col, size, 1.5, 200, 0.35, new Vector2(24, 90));
  }

  /**
   * Coming nearly straight at us, the jet hardly moves across our sky, so its stop looks from the side: across
   * the jet, turned 15 degrees back toward where we see it from.
   */
  look(dist: number): Vec | undefined {
    if (dist < 1e5) {
      return undefined;
    }
    const a = this.toEclRaw([0, 0, 1]);
    const j = this.jetDir;
    const side = a.clone().addScaledVector(j, -a.dot(j)).normalize();
    const v = side
      .multiplyScalar(Math.cos(15 * DEG))
      .addScaledVector(a, Math.sin(15 * DEG))
      .normalize();
    return [v.x, v.y, v.z];
  }

  private toEclRaw([nn, e, a]: Vec) {
    const [N, E, A] = this.axes;
    return new Vector3(...[0, 1, 2].map((c) => nn * N[c] + e * E[c] + a * A[c]));
  }

  private toEcl([nn, e, a]: Vec) {
    const [N, E, A] = this.axes;
    return new Vector3(...[0, 1, 2].map((c) => nn * N[c] + e * E[c] + a * A[c])).normalize();
  }

  /** `day` since J2000, the camera's distance in AU, `pxk` pixels per unit of size at unit distance. */
  update(day: number, camDist: number, pixelRatio: number, pxk: number) {
    const h = this.host;
    h.mat.uniforms.scale.value = pxk;
    h.mat.uniforms.grow.value = 1;
    const ly = camDist / AU_PER_LY;
    // shown from a few hundred light years, where the galaxy starts to fill the view, out to far beyond it
    const seen =
      Math.min(1, Math.max(0, (Math.log10(ly) - 2) / 1)) *
      (1 - Math.min(1, Math.max(0, (Math.log10(ly) - 8) / 1)));
    h.show(seen, (85 * ARCSEC * pxk) / camDist);
    this.group.visible = camDist < 1e9 * AU_PER_LY;
    const near = camDist < 60 * AU_PER_LY;
    for (const c of this.group.children) {
      if (c !== this.hostGroup) {
        c.visible = near;
      }
    }
    // the sphere, from a little way out, when the layer is on
    const r = (this.area.geometry.boundingSphere?.radius ?? AU_PER_LY) / AU_PER_LY;
    const out = camDist / AU_PER_LY / r;
    this.area.visible = this.showArea && out > 0.6 && camDist < 200 * AU_PER_LY;
    (this.area.material as LineBasicMaterial).opacity = 0.32 * smooth((out - 0.6) / 0.8);
    if (!near) {
      return;
    }
    const s = (day - MERGER_DAY) * 86400;
    const tDay = day - MERGER_DAY;
    const u = this.mat.uniforms;
    u.tDay.value = s > TOUCH ? tDay : -1;
    u.scale.value = pixelRatio;
    u.pxk.value = pxk;
    u.light.value = lights(tDay);
    u.jetAt.value = jetDistance(tDay);
    const km = this.kilonova.material as ShaderMaterial;
    const [mv, hex] = kilonovaMag(tDay);
    // close enough to see the debris itself, its point of light gives way to it
    const rKn = KILONOVA.blue.v * C_AU_DAY * Math.max(tDay, 1e-9);
    const resolved = smooth((Math.log10(camDist / rKn) - 1.3) / 1.2);
    km.uniforms.mv.value = mv + 12 * (1 - resolved);
    km.uniforms.scale.value = pixelRatio;
    km.uniforms.color.value.set(hex);
    this.kilonova.visible = tDay > 0;
    const am = this.afterglow.material as ShaderMaterial;
    am.uniforms.mv.value = afterglowMag(tDay);
    am.uniforms.scale.value = pixelRatio;
    am.uniforms.color.value.set('#fff0dc');
    this.afterglow.visible = tDay > 1;
    this.afterglow.position.copy(this.jetDir).multiplyScalar(u.jetAt.value);
    const bp = this.beam.geometry.getAttribute('position') as BufferAttribute;
    bp.setXYZ(1, this.afterglow.position.x, this.afterglow.position.y, this.afterglow.position.z);
    bp.needsUpdate = true;
    (this.beam.material as LineBasicMaterial).opacity = Math.min(0.6, u.light.value[3] * 2);
    this.beam.visible = tDay > 1;

    // the sheet reaches well beyond the view, so the waves are seen going on out; its grid in steps of a power
    // of two km, a few to the view
    const wu = (this.waves.material as ShaderMaterial).uniforms;
    const viewKm = camDist * AU_KM;
    const sizeKm = viewKm * 40;
    wu.sNow.value = s;
    wu.sizeKm.value = sizeKm;
    wu.grid.value = 2 ** Math.round(Math.log2(viewKm / 4));
    wu.fade.value =
      smooth((-Math.log10(camDist) - 1.5) / 1) * (1 - smooth((s - 0.05) / 1.5)) * (s > -110 ? 1 : 0);
    this.waves.visible = wu.fade.value > 0;
    this.waves.matrix.copy(this.waves.userData.basis).scale(new Vector3(sizeKm / AU_KM, sizeKm / AU_KM, 1));
    this.waves.matrixWorldNeedsUpdate = true;

    const sp = this.stars.geometry.getAttribute('position') as BufferAttribute;
    const su = this.starMat.uniforms;
    su.scale.value = pixelRatio;
    su.pxk.value = pxk;
    if (s < 0) {
      // after they touch, a millisecond more of the turn as they sink in to each other and swell in to one
      // they touch a millisecond before the merger LIGO timed, and are one at it
      const since = s + PLUNGE;
      const [sep0, phase0] = since < 0 ? inspiral(-since + TOUCH) : inspiral(TOUCH);
      const into = since < 0 ? 0 : smooth(since / PLUNGE);
      const sep = since < 0 ? sep0 : sep0 * (1 - into);
      const phase = since < 0 ? phase0 : phase0 + SPIN_AT_TOUCH * since * (1 + into);
      const d = sep / AU_KM;
      const x = this.orbitX;
      const y = this.orbitY;
      const c = Math.cos(phase);
      const n = Math.sin(phase);
      const r1 = (d * M2) / M;
      const r2 = (d * M1) / M;
      sp.setXYZ(0, (x.x * c + y.x * n) * r1, (x.y * c + y.y * n) * r1, (x.z * c + y.z * n) * r1);
      sp.setXYZ(1, -(x.x * c + y.x * n) * r2, -(x.y * c + y.y * n) * r2, -(x.z * c + y.z * n) * r2);
      su.radius.value = (R_NS * (1 + 0.4 * into)) / AU_KM;
      su.glow.value = 1 + 5 * into;
      su.share.value = 1 - 0.293 * into * into;
      this.stars.geometry.setDrawRange(0, 2);
    } else {
      // what was left, a few tenths of a second as a single spinning star before it fell in to a black hole
      sp.setXYZ(0, 0, 0, 0);
      su.radius.value = (R_NS * 1.4) / AU_KM;
      su.glow.value = Math.max(0, 1 - s / REMNANT_S) * 6;
      su.share.value = 1;
      this.stars.geometry.setDrawRange(0, s < REMNANT_S ? 1 : 0);
    }
    sp.needsUpdate = true;
  }
}

// how long the merged star lasted before it fell in to a black hole, in seconds (Gill et al. 2019)
const REMNANT_S = 0.98;
// the jet: 20 degrees off our line of sight toward us, moving on the sky at PA 86 degrees, under 5 degrees wide
// (Mooley et al. 2018); as [north, east, away]
const JET_ANGLE = 20 * DEG;
const JET_PA = 86 * DEG;
const JET: Vec = [
  Math.sin(JET_ANGLE) * Math.cos(JET_PA),
  Math.sin(JET_ANGLE) * Math.sin(JET_PA),
  -Math.cos(JET_ANGLE),
];
const JET_OPEN = 4.6 * DEG;
// the debris, as fractions of light speed: the blue 0.27, the red 0.14 to 0.15 (Villar et al. 2017)
const KILONOVA = { blue: { v: 0.27 }, red: { v: 0.15 } };

/** How bright the blue, red, cocoon and jet light are `t` days after the merger, 0..1. */
function lights(t: number): [number, number, number, number] {
  if (t <= 0) {
    return [0, 0, 0, 0];
  }
  // blue at its brightest, about -16 in V, within half a day and fading about 1.1 magnitudes a day; the
  // infrared at its brightest at 2.5 days and fading about 0.1 a day (Drout et al. 2017)
  const blue = Math.min(1, t / 0.5) * Math.exp(-Math.max(0, t - 0.5) / 0.96);
  const red = 0.7 * Math.min(1, t / 2.5) * Math.exp(-Math.max(0, t - 2.5) / 11);
  const s = t * 86400;
  const grb = s > GRB_S ? Math.exp(-(s - GRB_S) / 1.5) : 0;
  const cocoon = grb + 0.15 * Math.min(1, t / 1) * Math.exp(-t / 5);
  // the afterglow rose for about 150 days, then fell
  const glow = t < 150 ? (t / 150) ** 0.8 : (150 / t) ** 2.2;
  return [blue, red, Math.min(1, cocoon), Math.max(grb, 0.6 * glow)];
}

/**
 * How far the jet's head is from the merger as we see it `t` days after, in AU. Coming toward us at nearly the
 * speed of light, it nearly keeps up with its own light, so we see it where it got to much later than the date
 * says: on the sky it seemed to move four times faster than light. Its Lorentz factor, 4.6 at day 75 and 4.0
 * at day 230 here, is set so that it moves the 2.7 milliarcseconds between them Mooley et al. 2018 measured.
 */
const JET_TABLE = (() => {
  const cos = Math.cos(JET_ANGLE);
  const out: [number, number][] = [[0, 0]];
  let d = 0;
  let t = 0;
  let dt = 1e-5;
  while (t < 20000) {
    const g = Math.min(10, 4.6 * (Math.max(t, 1e-3) / 75) ** -0.12);
    const b = Math.sqrt(1 - 1 / (g * g));
    d += (b / (1 - b * cos)) * dt * C_AU_DAY;
    t += dt;
    out.push([t, d]);
    dt = Math.min(5, t * 0.02);
  }
  return out;
})();

function jetDistance(t: number) {
  if (t <= 0) {
    return 0;
  }
  let lo = 0;
  let hi = JET_TABLE.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (JET_TABLE[m][0] < t) {
      lo = m;
    } else {
      hi = m;
    }
  }
  const [t0, d0] = JET_TABLE[lo];
  const [t1, d1] = JET_TABLE[hi];
  return d0 + ((d1 - d0) * (t - t0)) / Math.max(t1 - t0, 1e-12);
}

/** The kilonova's absolute visual magnitude and colour `t` days after: about -16 within half a day, then
 * fading 1.1 magnitudes a day for five days (Drout et al. 2017), slower after, from blue-white to deep red. */
function kilonovaMag(t: number): [number, string] {
  if (t <= 0) {
    return [30, '#000'];
  }
  const m = t < 0.5 ? -16 + 4 * (1 - t / 0.5) ** 2 : t < 5 ? -16 + 1.1 * (t - 0.5) : -11 + 0.3 * (t - 5);
  const hex = t < 1 ? '#cfe0ff' : t < 2.5 ? '#ffe2c4' : t < 5 ? '#ffb080' : '#ff7a50';
  return [m, hex];
}

/** The afterglow's absolute visual magnitude: about -7 at its height near day 150, rising and falling as its
 * radio and X-rays did (Mooley et al. 2018, Fong et al. 2019). */
function afterglowMag(t: number) {
  if (t <= 1) {
    return 30;
  }
  const f = t < 150 ? (t / 150) ** 0.8 : (150 / t) ** 2.2;
  return -7 - 2.5 * Math.log10(f);
}

/** A faint sphere of lines of latitude and longitude, `radius` AU across from its centre. */
function sphereLines(radius: number) {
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
