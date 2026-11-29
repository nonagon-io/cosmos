import {
  type Group,
  MathUtils,
  Mesh,
  NormalBlending,
  type Object3D,
  type Plane,
  PlaneGeometry,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three';
import type { Vec } from '../astro/kepler';
import { LOGDEPTH_FRAG, LOGDEPTH_FRAG_PARS, LOGDEPTH_VERT, LOGDEPTH_VERT_PARS } from './glsl';

// on-screen size the shadow is held at, like the marker dots on planets
const HOLE_MIN_PX = 5;
// seconds each copy of the gas pattern lives for (about one orbit of the inner edge), and that edge's
// angular speed in rad/s
const SHEAR_PERIOD = 2000;
const INNER_OMEGA = 0.0167 * 3 ** -1.5;

const vert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
uniform float size;
uniform vec3 diskN;
uniform vec3 diskT;
varying vec3 vView;
varying vec3 vCenter;
varying vec3 vN;
varying vec3 vT;
void main() {
  // a billboard: the quad always faces the camera
  vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  vCenter = c.xyz;
  vView = c.xyz + vec3(position.xy * size, 0.0);
  vN = normalize((modelViewMatrix * vec4(diskN, 0.0)).xyz);
  vT = normalize((modelViewMatrix * vec4(diskT, 0.0)).xyz);
  gl_Position = projectionMatrix * vec4(vView, 1.0);
  ${LOGDEPTH_VERT}
}
`;

const f1 = (x: number) => x.toFixed(1);

// Traces each pixel's ray back past the hole, bending it as light bends around a non-spinning black hole,
// and shades the disk where the ray crosses it. Lengths are in Schwarzschild radii. A cool disk is the
// film-style orange one; a hot one is coloured by its temperature, shifted by the gas's motion.
const frag = (outer: number, hot: boolean, steps: number) => /* glsl */ `
${LOGDEPTH_FRAG_PARS}
uniform float rs;
uniform float tIn;
varying vec3 vView;
varying vec3 vCenter;
varying vec3 vN;
varying vec3 vT;

float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
float fbm(vec3 x) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += a * noise(x);
    x *= 2.03;
    a *= 0.5;
  }
  return s;
}

// the colour of a black body at T kelvin, after Tanner Helland's fit, in linear light
vec3 blackbody(float T) {
  float t = clamp(T, 1000.0, 40000.0) / 100.0;
  vec3 c = vec3(1.0);
  if (t <= 66.0) {
    c.g = (99.4708 * log(t) - 161.1196) / 255.0;
    c.b = t <= 19.0 ? 0.0 : (138.5177 * log(t - 10.0) - 305.0448) / 255.0;
  } else {
    c.r = 329.6987 * pow(t - 60.0, -0.1332) / 255.0;
    c.g = 288.1222 * pow(t - 60.0, -0.0755) / 255.0;
  }
  return pow(clamp(c, 0.0, 1.0), vec3(2.2));
}

// Clumps of gas carried round at the real orbital speed: Ω = (c / Rs) / sqrt(2 r³), so once round the inner
// edge of Sgr A* in about 33 minutes. That shear winds any pattern into plain rings, so two copies take turns;
// the timing for both comes from JS (see HoleDisk.update), where doubles hold the date without rounding.
uniform vec2 clock;
uniform vec2 seeds;
uniform float fade;
uniform float blur;
float clumps(vec3 hp, float hr, vec3 B, float t, float seed) {
  float ang = atan(dot(hp, B), dot(hp, vT)) - 0.0167 * pow(hr, -1.5) * t;
  vec3 q = vec3(cos(ang) * hr, sin(ang) * hr, seed);
  // stretched along the orbit, so the clumps read as streaks of gas
  vec3 s = vec3(cos(ang) * 2.2, sin(ang) * 2.2, hr * 1.6 + seed);
  return 0.55 * fbm(q * 0.9) + 0.6 * fbm(s * 2.0);
}
float gas(vec3 hp, float hr, vec3 B) {
  float g = mix(clumps(hp, hr, B, clock.x, seeds.x), clumps(hp, hr, B, clock.y, seeds.y), fade);
  // played fast, the inner gas laps many times a frame and smears into an even glow, as a long exposure would
  return mix(g, 0.62, clamp(blur * pow(3.0 / hr, 1.5), 0.0, 1.0));
}

void main() {
  ${LOGDEPTH_FRAG}
  vec3 ro = -vCenter / rs;
  vec3 rd = normalize(vView);
  float tc = dot(-ro, rd);
  if (length(ro + rd * tc) > ${f1(outer + 1.5)} && tc > 0.0) discard;
  vec3 p = ro + rd * max(tc - ${f1(outer + 8)}, 0.0);
  vec3 v = rd;
  vec3 B = cross(vN, vT);
  vec3 l = cross(p, v);
  float h2 = dot(l, l);
  vec3 col = vec3(0.0);
  float alpha = 0.0;
  float minR = 1e9;
  for (int i = 0; i < ${steps}; i++) {
    float r = length(p);
    minR = min(minR, r);
    if (r < 1.0) {
      alpha = 1.0;
      break;
    }
    if (r > ${f1(outer + 10)} && dot(p, v) > 0.0) break;
    float dt = clamp(0.07 * r, 0.03, 1.2);
    // a leapfrog step. v is left to change length: h2 is fixed from the start, and scaling v back to 1 each step
    // pulled the light in too hard, so rays out to b = 3.7 fell in and the shadow drew 40% too big
    vec3 a = -1.5 * h2 * p / pow(r, 5.0);
    vec3 vh = v + a * (0.5 * dt);
    vec3 q = p + vh * dt;
    float s0 = dot(p, vN);
    float s1 = dot(q, vN);
    if (s0 * s1 < 0.0) {
      vec3 hp = mix(p, q, s0 / (s0 - s1));
      float hr = length(hp);
      if (hr > 2.9 && hr < ${f1(outer)}) {
        // the gas moving toward us is boosted and bluer, the gas moving away dimmed and redder
        float beta = min(sqrt(0.5 / (hr - 1.0)), 0.7);
        float gam = 1.0 / sqrt(1.0 - beta * beta);
        float cosT = dot(normalize(cross(vN, hp)), -normalize(v));
        float g = sqrt(1.0 - 1.0 / hr) / (gam * (1.0 - beta * cosT));
        float edge = smoothstep(2.9, 3.6, hr) * (1.0 - smoothstep(${f1(outer * 0.64)}, ${f1(outer)}, hr));
${
  hot
    ? `        // a quasar's disk is thick with gas, so its clumps are faint ripples on a smooth glow. It is hotter
        // further in, T falling as r^-3/4, and each bit is seen at its temperature times g
        float d = 0.75 + 0.5 * smoothstep(0.3, 0.9, gas(hp, hr, B));
        float profile = pow(3.0 / hr, 1.5) * edge;
        float T = tIn * pow(hr / 3.0, -0.75) * g;
        float I = profile * d * min(pow(g, 3.0), 5.0) * 4.0;
        vec3 c = blackbody(T);
        float ah = clamp(profile * 3.0, 0.0, 0.98);`
    : `        float d = smoothstep(0.32, 0.9, gas(hp, hr, B)) * 1.2 + 0.08;
        float profile = pow(3.0 / hr, 2.0) * edge;
        float I = profile * pow(d, 1.4) * min(pow(g, 3.0), 5.0) * 4.0;
        vec3 c = mix(vec3(1.0, 0.3, 0.04), vec3(1.0, 0.8, 0.5), clamp(I * 0.6, 0.0, 1.0));
        c = mix(c, vec3(0.85, 0.9, 1.0), clamp((g - 1.2) * 0.8, 0.0, 0.6));
        float ah = clamp(profile * d * 1.4, 0.0, 0.95);`
}
        col += (1.0 - alpha) * c * I;
        alpha += (1.0 - alpha) * ah;
        if (alpha > 0.98) break;
      }
    }
    v = vh - 1.5 * h2 * q / pow(length(q), 5.0) * (0.5 * dt);
    p = q;
  }
  // light that skimmed the photon sphere at 1.5 before escaping piles up into a thin bright ring
  if (alpha < 1.0) {
    float ring = exp(-pow((minR - 1.55) / 0.12, 2.0));
    col += (1.0 - alpha) * ${hot ? 'blackbody(tIn)' : 'vec3(1.0, 0.7, 0.4)'} * ring * 1.5;
    alpha += (1.0 - alpha) * ring * 0.8;
  }
  // soft tone curve, so the hot inner disk goes white instead of clipping
  col = 1.0 - exp(-col * 1.3);
  col *= alpha > 0.0 ? 1.0 : 0.0;
  gl_FragColor = vec4(col, alpha);
  #include <colorspace_fragment>
}
`;

export interface DiskOptions {
  /** Schwarzschild radius in AU. */
  rs: number;
  /** Where the disk ends, in Schwarzschild radii. */
  outer: number;
  /** Coloured by temperature, with `tIn` kelvin at the inner edge, instead of the film-style orange. */
  hot?: boolean;
  tIn?: number;
  /** The disk's tilt to our line of sight and the position angle its near side leans to, in degrees. */
  inclination: number;
  tiltPa: number;
  /** Unit vectors of the sky at the hole in ecliptic coordinates: north, east, and away from us. */
  axes: [Vec, Vec, Vec];
  /** How much slower than Sgr A*'s seconds the gas turns as we see it: the size of the hole, times 1 + z. */
  timeScale?: number;
}

/**
 * The disk round a black hole, ray traced on a billboard, with its shadow of the real size. Grows to stay
 * visible from far off unless true size is on.
 */
export class HoleDisk {
  readonly quad: Mesh;
  readonly rs: number;
  private readonly mat: ShaderMaterial;
  private readonly quadRs: number;
  private readonly timeScale: number;
  private lastDay = Number.NaN;
  /** Drawn bigger than it is, to stay visible from far off. */
  grown = false;

  constructor(o: DiskOptions) {
    this.rs = o.rs;
    this.quadRs = o.outer + 2;
    this.timeScale = o.timeScale ?? 1;
    const [north, east, away] = o.axes;
    const pa = o.tiltPa * MathUtils.DEG2RAD;
    const inc = o.inclination * MathUtils.DEG2RAD;
    // the disk's axis: tipped from our line of sight toward tiltPa on the sky
    const n = [0, 1, 2].map(
      (c) => -Math.cos(inc) * away[c] + Math.sin(inc) * (Math.cos(pa) * north[c] + Math.sin(pa) * east[c]),
    ) as Vec;
    const t = [
      n[1] * away[2] - n[2] * away[1],
      n[2] * away[0] - n[0] * away[2],
      n[0] * away[1] - n[1] * away[0],
    ];
    const tl = Math.hypot(...t);
    this.mat = new ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag(o.outer, !!o.hot, o.hot ? 320 : 220),
      uniforms: {
        size: { value: 1 },
        rs: { value: o.rs },
        tIn: { value: o.tIn ?? 0 },
        clock: { value: new Vector2() },
        seeds: { value: new Vector2() },
        fade: { value: 0 },
        blur: { value: 0 },
        diskN: { value: n },
        diskT: { value: t.map((x) => x / tl) },
      },
      transparent: true,
      depthWrite: false,
      blending: NormalBlending,
      premultipliedAlpha: true,
    });
    const half = this.quadRs * o.rs;
    this.quad = new Mesh(new PlaneGeometry(half * 2, half * 2), this.mat);
    this.quad.frustumCulled = false;
    // the shadow is black and opaque: drawn after everything else, so nothing behind it shows through. Only
    // the camera could be nearer to it than what is around it.
    this.quad.renderOrder = 1000;
  }

  get normal(): Vec {
    return this.mat.uniforms.diskN.value as Vec;
  }

  /** Sets the size it is drawn at and turns the gas to `day`. */
  update(day: number, pxPerAu: number, trueSize: boolean) {
    const px = 5.2 * this.rs * pxPerAu;
    const grow = trueSize || px >= HOLE_MIN_PX ? 1 : HOLE_MIN_PX / Math.max(px, 1e-9);
    this.grown = grow > 1;
    const u = this.mat.uniforms;
    u.size.value = grow;
    u.rs.value = this.rs * grow;
    // the gas turns with the clock, so it stands still while paused. Each of the two copies lives one
    // SHEAR_PERIOD and is shown most in the middle of its life, when it is half wound.
    const sec = (day * 86400) / this.timeScale;
    const t1 = sec / SHEAR_PERIOD;
    const t2 = t1 + 0.5;
    u.clock.value.set((t1 - Math.floor(t1) - 0.5) * SHEAR_PERIOD, (t2 - Math.floor(t2) - 0.5) * SHEAR_PERIOD);
    u.seeds.value.set((Math.floor(t1) % 97) * 7.3, (Math.floor(t2) % 97) * 7.3 + 3.1);
    u.fade.value = Math.abs(1 - 2 * (t1 - Math.floor(t1)));
    // how far the inner edge turns between frames
    const step = Number.isNaN(this.lastDay)
      ? 0
      : (Math.abs(day - this.lastDay) * 86400 * INNER_OMEGA) / this.timeScale;
    this.lastDay = day;
    u.blur.value = MathUtils.lerp(u.blur.value, MathUtils.smoothstep(step, 0.15, 1.2), 0.1);
  }

  /** Width on screen of the quad the disk is traced on, given the scale at the hole. */
  quadPx(pxPerAu: number) {
    return 2 * this.quadRs * this.mat.uniforms.rs.value * pxPerAu;
  }

  /**
   * The way to look at the hole to see its disk nearly edge on, as in the film pictures: the camera a little
   * above the plane, the disk rising to the right on screen, and the gas coming toward us, which is brightest,
   * on the right. Returns the look direction and the turn of the picture about it that does that.
   */
  diskLook(): { look: Vec; roll: number } {
    const n = this.normal;
    const cross = (x: Vec, y: Vec): Vec => [
      x[1] * y[2] - x[2] * y[1],
      x[2] * y[0] - x[0] * y[2],
      x[0] * y[1] - x[1] * y[0],
    ];
    const norm = (v: Vec): Vec => {
      const l = Math.hypot(...v);
      return [v[0] / l, v[1] / l, v[2] / l];
    };
    const dotp = (x: Vec, y: Vec) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2];
    const p = norm(cross(n, Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
    const q = cross(n, p);
    const up = 9 * MathUtils.DEG2RAD;
    const want = -24 * MathUtils.DEG2RAD;
    let best = { look: [-n[0], -n[1], -n[2]] as Vec, roll: 0 };
    let cost = Number.POSITIVE_INFINITY;
    // which side of the disk the camera is on decides which way the gas goes round as seen; only one side puts
    // the gas coming toward us on the right
    for (const side of [1, -1]) {
      const m: Vec = [n[0] * side, n[1] * side, n[2] * side];
      for (let deg = 0; deg < 360; deg += 2) {
        const f = deg * MathUtils.DEG2RAD;
        const c = [0, 1, 2].map(
          (k) => Math.cos(up) * (Math.cos(f) * p[k] + Math.sin(f) * q[k]) + Math.sin(up) * m[k],
        ) as Vec;
        const look: Vec = [-c[0], -c[1], -c[2]];
        const right = norm(cross(look, [0, 0, 1]));
        const screenUp = cross(right, look);
        // the axis on the camera's side, on screen, as an angle from up toward right; a turn of the camera by
        // `roll` adds to it
        const tilt = Math.atan2(dotp(m, right), dotp(m, screenUp));
        const roll = Math.atan2(Math.sin(want - tilt), Math.cos(want - tilt));
        const r2 = [0, 1, 2].map((k) => right[k] * Math.cos(roll) + screenUp[k] * Math.sin(roll)) as Vec;
        // gas on the right of the hole moves along n × right; toward the camera is along c
        const toward = dotp(cross(n, r2), c) > 0;
        // as level a camera as can be, so dragging round from there feels natural
        const k = Math.abs(look[2]) + Math.abs(roll) * 0.3 + (toward ? 0 : 10);
        if (k < cost) {
          cost = k;
          best = { look, roll };
        }
      }
    }
    return best;
  }
}

/** Unit vectors of the sky at RA/Dec in ecliptic coordinates: north, east, and away from us. */
export function skyAxes(ra: number, dec: number): [Vec, Vec, Vec] {
  const ob = 23.4392911 * MathUtils.DEG2RAD;
  const a = ra * MathUtils.DEG2RAD;
  const d = dec * MathUtils.DEG2RAD;
  const ecl = (v: Vec): Vec => [
    v[0],
    v[1] * Math.cos(ob) + v[2] * Math.sin(ob),
    -v[1] * Math.sin(ob) + v[2] * Math.cos(ob),
  ];
  return [
    ecl([-Math.sin(d) * Math.cos(a), -Math.sin(d) * Math.sin(a), Math.cos(d)]),
    ecl([-Math.sin(a), Math.cos(a), 0]),
    ecl([Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)]),
  ];
}

/** What the world needs of a black hole and what is round it. */
export interface Hole {
  readonly id: string;
  readonly group: Group;
  readonly disk: HoleDisk;
  /** Close enough for the disk and what is round it to show. */
  readonly close: boolean;
  /** How near, in AU, its own clock takes over, and the speed that clock starts at. */
  readonly clockReach: number;
  readonly clockSpeed: number;
  /** What `cut` splits while it bends light, and the plane that splits it. */
  readonly split: Object3D[];
  readonly cut: Plane;
  /** Drawn whole after the bend, as it stands for the disk itself, which is at the hole and not behind it. */
  readonly unbent?: Object3D[];
  update(day: number, toCam: Vec, pxPerAu: number, trueSize: boolean, orbits: boolean, pr: number): void;
  cutAt(cam: Vector3 | null, front?: boolean): void;
}

const at = new Vector3();

/** Sets `cut` across the line of sight at the hole: keeps the side away from the camera, or toward it, or (null) all. */
export function cutAcross(cut: Plane, group: Group, cam: Vector3 | null, front = false) {
  if (!cam) {
    cut.set(cut.normal.set(0, 0, 0), 1);
    return;
  }
  group.getWorldPosition(at);
  cut.setFromNormalAndCoplanarPoint(cut.normal.subVectors(at, cam).normalize(), at);
  if (front) {
    cut.negate();
  }
}
