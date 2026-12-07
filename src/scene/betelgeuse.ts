import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  LineBasicMaterial,
  LineLoop,
  Mesh,
  PlaneGeometry,
  Points,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import type { Vec } from '../astro/kepler';
import { BETELGEUSE_V, BETELGEUSE_V_AAVSO, BETELGEUSE_V_AAVSO_30D } from './betelgeuse-v';
import { LOGDEPTH_FRAG, LOGDEPTH_FRAG_PARS, LOGDEPTH_VERT, LOGDEPTH_VERT_PARS } from './glsl';
import { skyAxes } from './hole';
import { LIGHT_CURVES } from './lightcurves';
import { pointFade } from './planets';
import { type Companion, orbitAt } from './pulsar';
import { POINT_FRAG, POINT_VERT } from './sn1987a';
import { AU_PER_LY } from './stars';

const R_SUN_AU = 0.00465047;
const DEG = Math.PI / 180;
const J2000_MS = Date.UTC(2000, 0, 1, 12);
const dayOf = (iso: string) => (Date.parse(`${iso}T00:00:00Z`) - J2000_MS) / 86400000;

// MacLeod et al. 2024's system, at their 172 pc: the star's radius and mass, and the companion's mass from the
// star's wobble
export const R_STAR = 782 * R_SUN_AU;
const M_STAR = 17.5;
const M_COMPANION = 0.6;
// its brightness outside the years measured: the median of Ogane et al. 2022's, at 172 pc
const BASE_V = 0.545;
const MV = BASE_V - 5 * Math.log10(17.2);
// the faintest they measured, on 13 February 2020, in the Great Dimming
const FAINTEST = 1.593;
// when the dust cloud of the Great Dimming covered the southern half; the star's other dips are its own pulsation
const CLOUD = [dayOf('2019-10-15'), dayOf('2020-05-01')];

// Ogane et al. 2022's measurements, then AAVSO's from where theirs end, on the same system within 0.02 mag
const OGANE_END = BETELGEUSE_V[BETELGEUSE_V.length - 2];
const SERIES = [...BETELGEUSE_V];
for (const s of [BETELGEUSE_V_AAVSO, BETELGEUSE_V_AAVSO_30D]) {
  for (let i = 0; i < s.length; i += 2) {
    if (s[i] > OGANE_END) {
      SERIES.push(s[i], s[i + 1]);
    }
  }
}

/** V on `day` since J2000, measured, joined by straight lines over the gaps when the star is too near the Sun to
 * be seen, each northern summer; `gap`, if given, the most days between measurements to join, NaN past it. */
export function brightness(day: number, gap = Number.POSITIVE_INFINITY) {
  const v = SERIES;
  const n = v.length / 2;
  if (day <= v[0] || day >= v[(n - 1) * 2]) {
    return Number.isFinite(gap) ? Number.NaN : BASE_V;
  }
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (v[m * 2] <= day) {
      lo = m;
    } else {
      hi = m;
    }
  }
  const [d0, v0, d1, v1] = [v[lo * 2], v[lo * 2 + 1], v[hi * 2], v[hi * 2 + 1]];
  if (d1 - d0 > gap) {
    return Number.NaN;
  }
  return v0 + ((v1 - v0) * (day - d0)) / (d1 - d0);
}

// a graph of what was measured, the 30-day medians joined up and the gaps of each summer left open; its span
// shows a little over a year either side, about two of the star's 400-day pulsations
LIGHT_CURVES.betelgeuse = {
  mag: (day) => brightness(day, 45),
  period: 480,
  measured: true,
  range: [0.1, 1.65],
};

// Siwarha, the companion: MacLeod et al. 2024's period, conjunction (in front of the star, JD 2459984) and
// near edge-on tilt. Their astrometry put the line of nodes at 60 degrees, but Howell et al. 2025 saw the companion
// at 115 degrees in December 2024, near its greatest elongation, so the nodes are turned to that. Its size and
// colour are not known.
const PERIOD = 2109.2;
const A_REL = ((M_STAR + M_COMPANION) * (PERIOD / 365.25) ** 2) ** (1 / 3);
const SHARE = M_COMPANION / (M_STAR + M_COMPANION);
const COMPANION: Companion = {
  name: 'Siwarha',
  en: 'Siwarha',
  period: PERIOD,
  a: A_REL,
  e: 0,
  // orbitAt puts the companion at 270 degrees past the node, in front of the star, at t0
  omega: 90,
  t0: 2459984 - 2400000.5,
  i: 98,
  node: 115,
  share: SHARE,
  radiusKm: 1.5 * R_SUN_AU * 1.495978707e8,
  color: '#ffd9a8',
};

// the Solar System's orbits, to scale, round the star as if it stood where the Sun does
const SCALE: [string, string, number][] = [
  ['โลก', 'Earth', 1],
  ['ดาวอังคาร', 'Mars', 1.524],
  ['ดาวพฤหัสบดี', 'Jupiter', 5.203],
  ['ดาวเสาร์', 'Saturn', 9.537],
];

const starVert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
varying vec3 vView;
varying vec3 vObj;
void main() {
  vView = normalize(normalMatrix * normal);
  vObj = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  ${LOGDEPTH_VERT}
}
`;

// A red supergiant's surface is a handful of convection cells, each a good part of the star across, with smaller
// ones on them, changing over months to years (Chiavassa et al. 2010; Montargès et al. 2021). The cells here are
// made up, drawn from Worley noise that drifts with time.
const starFrag = /* glsl */ `
${LOGDEPTH_FRAG_PARS}
uniform float years;
uniform float dim;
uniform vec3 south;
uniform vec3 toEarth;
varying vec3 vView;
varying vec3 vObj;
vec3 hash3(vec3 p) {
  p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
  return fract(sin(p) * 43758.5453);
}
vec2 worley(vec3 p, float t) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  float f1 = 8.0;
  float f2 = 8.0;
  for (int x = -1; x <= 1; x++)
  for (int y = -1; y <= 1; y++)
  for (int z = -1; z <= 1; z++) {
    vec3 g = vec3(float(x), float(y), float(z));
    vec3 h = hash3(i + g);
    // each cell's centre wanders, so the pattern changes rather than sliding
    vec3 o = 0.5 + 0.4 * sin(t + 6.2831 * h);
    float d = length(g + o - f);
    if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) { f2 = d; }
  }
  return vec2(f1, f2);
}
float vnoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash3(i).x, n100 = hash3(i + vec3(1, 0, 0)).x, n010 = hash3(i + vec3(0, 1, 0)).x;
  float n110 = hash3(i + vec3(1, 1, 0)).x, n001 = hash3(i + vec3(0, 0, 1)).x, n101 = hash3(i + vec3(1, 0, 1)).x;
  float n011 = hash3(i + vec3(0, 1, 1)).x, n111 = hash3(i + vec3(1, 1, 1)).x;
  return mix(mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y), mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y), f.z);
}
void main() {
  ${LOGDEPTH_FRAG}
  float mu = clamp(normalize(vView).z, 0.0, 1.0);
  // a few cells across the disc, bright and hot where gas wells up, soft at their edges, with smaller ones on them
  // and a fine mottling
  vec3 q = vObj + 0.12 * vec3(vnoise(vObj * 3.0 + years * 0.2), vnoise(vObj * 3.0 + 7.1), vnoise(vObj * 3.0 - 3.7));
  float big = 1.0 - smoothstep(0.05, 0.85, worley(q * 1.15, years * 0.5).x);
  float mid = 1.0 - smoothstep(0.0, 0.75, worley(q * 3.4, years * 1.6).x);
  float fine = vnoise(q * 11.0 + years) * 0.5 + vnoise(q * 23.0 - years) * 0.5;
  float heat = clamp(0.58 * big + 0.27 * mid + 0.15 * fine, 0.0, 1.0);
  heat = smoothstep(0.15, 0.95, heat);
  // strong darkening toward the limb, as in the VLTI's pictures
  float limb = pow(mu, 0.9);
  float l = limb * (0.35 + 0.75 * heat);
  vec3 col = mix(vec3(0.22, 0.025, 0.004), vec3(0.95, 0.32, 0.07), smoothstep(0.0, 0.6, l));
  col = mix(col, vec3(1.0, 0.62, 0.3), smoothstep(0.55, 1.05, l));
  col *= 0.35 + 0.65 * l;
  // the Great Dimming: a cloud of dust over the southern half of the side facing us, ten times darker at its worst
  float s = smoothstep(-0.3, 0.2, dot(vObj, south)) * smoothstep(-0.2, 0.2, dot(vObj, toEarth));
  float cloud = dim * s * (0.85 + 0.15 * fine);
  col *= (1.0 - 0.92 * cloud) * (1.0 - 0.2 * dim);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

// its extended atmosphere, a faint glow out to a few times the star's radius, which the companion orbits within
const glowVert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
uniform float radius;
varying vec2 vUv;
void main() {
  vUv = position.xy;
  vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  gl_Position = projectionMatrix * (c + vec4(position.xy * radius, 0.0, 0.0));
  ${LOGDEPTH_VERT}
}
`;

const glowFrag = /* glsl */ `
${LOGDEPTH_FRAG_PARS}
uniform float inner;
uniform float opacity;
varying vec2 vUv;
void main() {
  ${LOGDEPTH_FRAG}
  float r = length(vUv);
  float x = max(r - inner, 0.0) / (1.0 - inner);
  float a = opacity * exp(-x * 4.5) * (1.0 - smoothstep(0.85, 1.0, r)) * smoothstep(inner * 0.97, inner, r);
  gl_FragColor = vec4(vec3(1.0, 0.42, 0.18) * a, a);
  #include <colorspace_fragment>
}
`;

const markVert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
uniform float size;
void main() {
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = size;
  ${LOGDEPTH_VERT}
}
`;

const markFrag = /* glsl */ `
${LOGDEPTH_FRAG_PARS}
uniform vec3 color;
uniform float alpha;
void main() {
  ${LOGDEPTH_FRAG}
  float d = length(gl_PointCoord - 0.5) * 2.0;
  gl_FragColor = vec4(color, exp(-d * d * 4.0) * alpha);
  #include <colorspace_fragment>
}
`;

/**
 * Betelgeuse: a red supergiant so big that, put where the Sun is, it would reach past Mars. Its surface boils in a
 * few huge convection cells, and a small star, Siwarha, goes round it inside its extended atmosphere every 5.8
 * years. In late 2019 a cloud of dust it had thrown off darkened its southern half: the Great Dimming.
 */
export class Betelgeuse {
  readonly id = 'betelgeuse';
  readonly group = new Group();
  readonly clockReach = 3000;
  // a week a second: the dimming takes half a minute, an orbit five
  readonly clockSpeed = 2;
  readonly clockKind = 'orbit' as const;
  private readonly axes: [Vec, Vec, Vec];
  // the star and all that is centred on it, which swings a little round the pair's centre of mass
  private readonly star = new Group();
  private readonly starMat: ShaderMaterial;
  private readonly glowMat: ShaderMaterial;
  private readonly point: Points;
  private readonly companion: Mesh;
  private readonly companionMark: Points;
  private readonly orbitLine: LineLoop;
  private readonly lineMat = new LineBasicMaterial({ color: 0x8aa0c8, transparent: true, opacity: 0.4 });
  // drawn through the star: Earth's and Mars's orbits would be inside it
  private readonly scaleMat = new LineBasicMaterial({
    color: 0x8fb0d8,
    transparent: true,
    opacity: 0.35,
    depthTest: false,
  });
  private readonly scale = new Group();
  private visibleLabels = false;
  // whether the star stands between the camera and the companion
  private hidden = false;
  private scaleOn = false;
  readonly normal: Vector3;

  constructor(parent: Group, pos: Vec, ra: number, dec: number) {
    this.axes = skyAxes(ra, dec);
    this.group.position.set(...pos);
    parent.add(this.group);
    const [N, , A] = this.axes;

    this.starMat = new ShaderMaterial({
      vertexShader: starVert,
      fragmentShader: starFrag,
      uniforms: {
        years: { value: 0 },
        dim: { value: 0 },
        south: { value: new Vector3(-N[0], -N[1], -N[2]) },
        toEarth: { value: new Vector3(-A[0], -A[1], -A[2]) },
      },
    });
    this.star.add(new Mesh(new SphereGeometry(R_STAR, 96, 48), this.starMat));
    this.glowMat = new ShaderMaterial({
      vertexShader: glowVert,
      fragmentShader: glowFrag,
      uniforms: { radius: { value: R_STAR * 3 }, inner: { value: 1 / 3 }, opacity: { value: 0.22 } },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    const glow = new Mesh(new PlaneGeometry(2, 2), this.glowMat);
    glow.frustumCulled = false;
    this.star.add(glow);

    const pg = new BufferGeometry();
    pg.setAttribute('position', new BufferAttribute(new Float32Array(3), 3));
    this.point = new Points(
      pg,
      new ShaderMaterial({
        vertexShader: POINT_VERT,
        fragmentShader: POINT_FRAG,
        uniforms: {
          mv: { value: MV },
          scale: { value: 1 },
          fade: { value: 0 },
          color: { value: new Color('#ffb27a') },
        },
        transparent: true,
        depthWrite: false,
        // at the star's centre, inside its own sphere, which would hide the middle of the glow
        depthTest: false,
        blending: AdditiveBlending,
      }),
    );
    this.point.frustumCulled = false;
    this.star.add(this.point);

    for (const [, , a] of SCALE) {
      const ring: number[] = [];
      const [, E] = this.axes;
      for (let j = 0; j < 256; j++) {
        const t = (j / 256) * 2 * Math.PI;
        for (let c = 0; c < 3; c++) {
          ring.push(a * (Math.cos(t) * N[c] + Math.sin(t) * E[c]));
        }
      }
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(ring), 3));
      const line = new LineLoop(g, this.scaleMat);
      line.frustumCulled = false;
      this.scale.add(line);
    }
    this.star.add(this.scale);
    this.group.add(this.star);

    this.companion = new Mesh(
      new SphereGeometry(COMPANION.radiusKm / 1.495978707e8, 24, 12),
      new ShaderMaterial({
        vertexShader: `${LOGDEPTH_VERT_PARS}\nvoid main() {\n  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);\n  ${LOGDEPTH_VERT}\n}`,
        fragmentShader: `${LOGDEPTH_FRAG_PARS}\nvoid main() {\n  ${LOGDEPTH_FRAG}\n  gl_FragColor = vec4(1.0, 0.85, 0.66, 1.0);\n  #include <colorspace_fragment>\n}`,
      }),
    );
    const mg = new BufferGeometry();
    mg.setAttribute('position', new BufferAttribute(new Float32Array(3), 3));
    this.companionMark = new Points(
      mg,
      new ShaderMaterial({
        vertexShader: markVert,
        fragmentShader: markFrag,
        uniforms: { size: { value: 7 }, color: { value: new Color(COMPANION.color) }, alpha: { value: 1 } },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    );
    this.companionMark.frustumCulled = false;
    const ring: number[] = [];
    for (let j = 0; j < 360; j++) {
      ring.push(
        ...this.toEcl(orbitAt(COMPANION, 0, j * DEG))
          .multiplyScalar(1 - SHARE)
          .toArray(),
      );
    }
    const lg = new BufferGeometry();
    lg.setAttribute('position', new BufferAttribute(new Float32Array(ring), 3));
    this.orbitLine = new LineLoop(lg, this.lineMat);
    this.orbitLine.frustumCulled = false;
    this.group.add(this.companion, this.companionMark, this.orbitLine);

    const x = this.toEcl(orbitAt(COMPANION, 0, 0)).normalize();
    const y = this.toEcl(orbitAt(COMPANION, 0, 90 * DEG)).normalize();
    this.normal = new Vector3().crossVectors(x, y).normalize();
  }

  private toEcl([nn, e, a]: [number, number, number]) {
    const [N, E, A] = this.axes;
    return new Vector3(...[0, 1, 2].map((c) => nn * N[c] + e * E[c] + a * A[c]));
  }

  /** From our side, 25 degrees above the companion's orbit, which we see almost edge on. */
  look(): Vec {
    const a = this.axes[2];
    const up = this.normal;
    const k = Math.cos(25 * DEG);
    const s = Math.sin(25 * DEG);
    return [k * a[0] - s * up.x, k * a[1] - s * up.y, k * a[2] - s * up.z];
  }

  /** `day` since J2000; `toCam` the camera from the star, in AU; `pxPerAu` at a distance. */
  update(
    day: number,
    toCam: Vec,
    pxPerAu: (d: number) => number,
    pixelRatio: number,
    orbits: boolean,
    exposure: number,
  ) {
    const camDist = Math.hypot(...toCam);
    const v = brightness(day);
    const pu = (this.point.material as ShaderMaterial).uniforms;
    const mv = MV + (v - BASE_V) - exposure;
    pu.mv.value = mv;
    pu.scale.value = pixelRatio;
    pu.fade.value = pointFade(mv, camDist, 2 * R_STAR * pxPerAu(camDist) * pixelRatio, pixelRatio);
    // the point of light stands for the star in the sky from anywhere; the rest only from close by
    const near = camDist < AU_PER_LY;
    for (const c of [...this.group.children, ...this.star.children]) {
      c.visible = near || c === this.point || c === this.star;
    }
    if (!near) {
      this.visibleLabels = false;
      return;
    }
    const rel = this.toEcl(orbitAt(COMPANION, day));
    this.star.position.copy(rel).multiplyScalar(-SHARE);
    const at = rel.multiplyScalar(1 - SHARE);
    this.companion.position.copy(at);
    (this.companionMark.geometry.attributes.position as BufferAttribute).setXYZ(0, at.x, at.y, at.z);
    this.companionMark.geometry.attributes.position.needsUpdate = true;
    this.starMat.uniforms.years.value = day / 365.25;
    const inCloud = day > CLOUD[0] && day < CLOUD[1];
    this.starMat.uniforms.dim.value = inCloud
      ? Math.min(1, Math.max(0, (v - BASE_V) / (FAINTEST - BASE_V)))
      : 0;

    const orbitPx = 2 * A_REL * pxPerAu(camDist) * pixelRatio;
    const open = smooth((orbitPx - 10) / 30);
    const d = Math.hypot(toCam[0] - at.x, toCam[1] - at.y, toCam[2] - at.z);
    {
      const s = this.star.position;
      const v = new Vector3(toCam[0] - at.x, toCam[1] - at.y, toCam[2] - at.z).normalize();
      const w = new Vector3().subVectors(s, at);
      const along = w.dot(v);
      this.hidden = along > 0 && along < d && w.lengthSq() - along * along < R_STAR * R_STAR;
    }
    const compPx = (2 * COMPANION.radiusKm * pxPerAu(d) * pixelRatio) / 1.495978707e8;
    const mu = (this.companionMark.material as ShaderMaterial).uniforms;
    mu.alpha.value = open * (1 - smooth((compPx - 2) / 4));
    mu.size.value = 7 * pixelRatio;
    this.lineMat.opacity = 0.4 * open;
    this.orbitLine.visible = orbits;
    this.scaleOn = orbits;
    this.scale.visible = orbits;
    this.scaleMat.opacity = 0.35 * open;
    this.glowMat.uniforms.opacity.value = 0.22 * smooth((orbitPx - 4) / 20);
    this.visibleLabels = orbitPx > 60;
  }

  /** The companion's name and the scale's orbits, placed from `focus`. */
  labels(lang: 'th' | 'en', focus: Vec): { id: string; text: string; rel: Vec; color: string }[] {
    if (!this.visibleLabels) {
      return [];
    }
    const g = this.group.position;
    const s = this.star.position;
    const rel = (v: Vector3): Vec => [g.x - focus[0] + v.x, g.y - focus[1] + v.y, g.z - focus[2] + v.z];
    const [N, E] = this.axes;
    // the scale's names on its rings, to the upper left as seen from Earth
    const scale = this.scaleOn
      ? SCALE.map(([th, en, a], k) => {
          const t = 135 * DEG;
          const p = new Vector3(
            ...[0, 1, 2].map((c) => s.getComponent(c) + a * (Math.cos(t) * N[c] + Math.sin(t) * E[c])),
          );
          return {
            id: `${this.id}:scale${k}`,
            text: lang === 'th' ? `วงโคจร${th}` : `${en}'s orbit`,
            rel: rel(p),
            color: '#8fb0d8',
          };
        })
      : [];
    return [
      ...scale,
      ...(this.hidden
        ? []
        : [
            {
              id: `${this.id}:b`,
              text: lang === 'th' ? 'ซิวาร์ฮา' : 'Siwarha',
              rel: rel(this.companion.position),
              color: COMPANION.color,
            },
          ]),
    ];
  }
}

function smooth(x: number) {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}
