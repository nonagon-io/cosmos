import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  LineBasicMaterial,
  LineLoop,
  MathUtils,
  Plane,
  Points,
  PointsMaterial,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three';
import { orient, solveKepler, type Vec } from '../astro/kepler';
import { LOGDEPTH_FRAG, LOGDEPTH_FRAG_PARS, LOGDEPTH_VERT, LOGDEPTH_VERT_PARS } from './glsl';
import { cutAcross, type Hole, HoleDisk, skyAxes } from './hole';
import { rng } from './particles';
import { Stars3D } from './stars';
import { dot } from './textures';

// Orbits of the S-stars as astronomers see them on the sky: a (arcsec), e, i, Ω, ω (degrees), time of
// pericentre and period (years). Gillessen et al. 2017, S2 from GRAVITY 2019, S4711 and S4714 from Peißker
// et al. 2020.
const S_STARS = [
  { id: 'S2', a: 0.1251, e: 0.8843, i: 133.91, node: 228.07, peri: 66.25, tp: 2018.379, p: 16.0518 },
  { id: 'S1', a: 0.595, e: 0.556, i: 119.14, node: 342.04, peri: 122.3, tp: 2001.8, p: 166.0 },
  { id: 'S8', a: 0.4047, e: 0.8031, i: 74.37, node: 315.43, peri: 346.7, tp: 1983.64, p: 92.9 },
  { id: 'S12', a: 0.2987, e: 0.8883, i: 33.56, node: 230.1, peri: 317.9, tp: 1995.59, p: 58.9 },
  { id: 'S13', a: 0.2641, e: 0.425, i: 24.7, node: 74.5, peri: 245.2, tp: 2004.86, p: 49.0 },
  { id: 'S14', a: 0.2863, e: 0.9761, i: 100.59, node: 226.38, peri: 334.59, tp: 2000.12, p: 55.3 },
  { id: 'S29', a: 0.428, e: 0.728, i: 105.8, node: 161.96, peri: 346.5, tp: 2025.96, p: 101.0 },
  { id: 'S38', a: 0.1416, e: 0.8201, i: 171.1, node: 101.06, peri: 17.99, tp: 2003.19, p: 19.2 },
  { id: 'S55', a: 0.1078, e: 0.7209, i: 150.1, node: 325.5, peri: 331.5, tp: 2009.34, p: 12.8 },
  { id: 'S4711', a: 0.0751, e: 0.768, i: 114.71, node: 20.1, peri: 131.59, tp: 2010.85, p: 7.6 },
  { id: 'S4714', a: 0.102, e: 0.985, i: 127.7, node: 129.28, peri: 357.25, tp: 2017.29, p: 12.0 },
];

const OBLIQUITY = 23.4392911 * MathUtils.DEG2RAD;

// Sgr A*: 4.3 million suns, so a Schwarzschild radius of 0.085 AU. Its shadow is about 5.2 of those across,
// which matches the 51.8 µas ring the EHT measured.
const RS = 0.0848;
// The disk's tilt to our line of sight and the position angle its near side leans to. Chosen so that from
// Earth it looks like the EHT image: seen fairly face on, brightest toward the top right.
const DISK_INCLINATION = 30;
const DISK_TILT_PA = 240;

// The stars round it, drawn on circular orbits at the speed its mass gives them
const clusterVert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
#include <clipping_planes_pars_vertex>
attribute vec3 aAxis;
attribute float aOmega;
attribute vec3 aColor;
attribute float aSize;
attribute float aFar;
attribute float aPick;
uniform float ppa;
uniform float year;
uniform float dist;
uniform vec2 full;
uniform float boost;
uniform float pr;
uniform vec3 cam;
uniform vec3 gpole;
uniform float dust;
varying vec3 vColor;

float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1) * 17.0;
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
float clouds(vec3 x) {
  float v = 0.0;
  float a = 0.5;
  for (int k = 0; k < 4; k++) {
    v += a * noise(x);
    x = x * 2.03 + 17.1;
    a *= 0.5;
  }
  return v;
}

// Visual extinction in magnitudes between the camera and a star, both in pc from Sgr A*. The dust is a layer
// along the Galactic plane, thinning as exp(-|z|/H), cut off at the disk's edge and broken into clouds
const float H = 100.0;
const float EDGE = 15000.0;
float extinction(vec3 s) {
  vec3 d = s - cam;
  float len = length(d);
  vec3 u = d / len;
  float b = dot(cam, u);
  float c = dot(cam, cam) - EDGE * EDGE;
  float disc = b * b - c;
  if (disc <= 0.0) return 0.0;
  float t0 = max(0.0, -b - sqrt(disc));
  if (t0 >= len) return 0.0;
  len -= t0;
  vec3 a = cam + u * t0;
  float z0 = dot(a, gpole);
  float z1 = dot(s, gpole);
  float dz = z1 - z0;
  // z runs straight along the path, so the integral of exp(-|z|/H) has a closed form
  float path = abs(dz) < 0.01 * H
    ? len * exp(-abs(z0 + z1) * 0.5 / H)
    : len * (sign(z1) * (1.0 - exp(-abs(z1) / H)) - sign(z0) * (1.0 - exp(-abs(z0) / H))) * H / dz;
  // clouds at about 1 and 3 kpc along the line of sight, where most of the dust toward the centre is
  float lumps = 0.5 * (clouds((a + u * min(len, 1000.0)) / 90.0) + clouds((a + u * min(len, 3000.0)) / 150.0));
  return dust * path * (0.3 + 2.2 * smoothstep(0.3, 0.7, lumps));
}

void main() {
  float th = aOmega * year;
  vec3 v = position;
  vec3 p = v * cos(th) + cross(aAxis, v) * sin(th) + aAxis * dot(aAxis, v) * (1.0 - cos(th));
  // the stars crowd toward the middle as r^-2, so on screen the middle piles thousands onto each pixel; past
  // about one a pixel, keep only a share there, brighter
  float rpx = length(position) * ppa;
  float keep = clamp(rpx * rpx / 3000.0, 0.002, 1.0);
  if (aPick > keep) {
    gl_PointSize = 0.0;
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  gl_PointSize = aSize * pr;
  // from further than 'full' away the stars crowd closer on screen as 1/d^2, so each is dimmed as much: the cluster
  // and the bulge keep the same surface brightness as the camera comes in, a bright speck growing until it
  // breaks up into stars, as a real one would
  float f = mix(full.x, full.y, aFar) / dist;
  // dust reddens as it dims: blue is lost about 1.3 times as fast as visual, red at 0.75
  float av = extinction(p / 206265.0);
  vec3 dim = pow(vec3(10.0), -0.4 * av * vec3(0.75, 1.0, 1.3));
  vColor = aColor * dim * min(1.0, f * f) * boost / keep;
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  ${LOGDEPTH_VERT}
  #include <clipping_planes_vertex>
}
`;
const clusterFrag = /* glsl */ `
${LOGDEPTH_FRAG_PARS}
#include <clipping_planes_pars_fragment>
varying vec3 vColor;
void main() {
  #include <clipping_planes_fragment>
  ${LOGDEPTH_FRAG}
  float d = length(gl_PointCoord - 0.5) * 2.0;
  gl_FragColor = vec4(vColor, 1.0 - smoothstep(0.35, 1.0, d));
  #include <colorspace_fragment>
}
`;

// 4.3 million suns: a circular orbit of `a` AU takes sqrt(a³ / M) years
const M_SUNS = 4.3e6;
const AU_PER_PC = 206265;
const BULGE_AU = 1500 * AU_PER_PC;
const BAR_GLOW = 5;
// how near, in AU, the cluster's and the bulge's stars are drawn at full brightness (see clusterVert)
const FULL_CLUSTER = 2500 * 63241;
const FULL_BULGE = 2500 * 63241;

/**
 * Sgr A* up close: a simulated accretion disk around a shadow of the real size, traced with gravitational
 * lensing, and the S-stars on their measured orbits. Everything sits in a group at Sgr A*'s position, so the
 * vertices stay small numbers that 32-bit floats hold exactly.
 */
export class SgrA implements Hole {
  readonly id: string;
  readonly group = new Group();
  readonly stars = S_STARS.map((s) => s.id);
  readonly disk: HoleDisk;
  readonly clockReach = 2e5;
  readonly clockSpeed = 1;
  private readonly loops: LineLoop[] = [];
  /**
   * Splits the orbits and stars at the hole, across the line of sight, while it bends light: the part behind
   * is drawn before the frame is bent and the part in front after. Keeps everything when not lensing.
   */
  readonly cut = new Plane(new Vector3(), 1);
  private readonly orbitMat = new LineBasicMaterial({
    color: '#9d8cff',
    transparent: true,
    depthWrite: false,
    clippingPlanes: [this.cut],
  });
  private readonly points: Points;
  private readonly cluster: Points;
  private clusterCount = 0;
  /** Close enough for the disk, the S-stars and their orbits to show. */
  close = false;
  private readonly starPos: Float32Array;
  // unit vectors of the sky at Sgr A* in ecliptic coordinates: north, east, and away from us
  private readonly axes: [Vec, Vec, Vec];
  private readonly auPerArcsec: number;
  readonly local: Vec[] = S_STARS.map(() => [0, 0, 0]);

  constructor(id: string, parent: Group, pos: Vec, ra: number, dec: number, pc: number) {
    this.id = id;
    this.group.position.set(...pos);
    parent.add(this.group);
    this.auPerArcsec = pc;
    this.axes = skyAxes(ra, dec);
    this.disk = new HoleDisk({
      rs: RS,
      outer: 14,
      inclination: DISK_INCLINATION,
      tiltPa: DISK_TILT_PA,
      axes: this.axes,
    });
    this.group.add(this.disk.quad);

    for (const s of S_STARS) {
      const n = 512;
      const line = new Float32Array(n * 3);
      for (let k = 0; k < n; k++) {
        line.set(this.sky(s, (k / n) * Math.PI * 2), k * 3);
      }
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(line, 3));
      const loop = new LineLoop(g, this.orbitMat);
      loop.frustumCulled = false;
      this.group.add(loop);
      this.loops.push(loop);
    }

    this.starPos = new Float32Array(S_STARS.length * 3);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.starPos, 3));
    this.points = new Points(
      g,
      new PointsMaterial({
        color: new Color('#cfe0ff'),
        map: dot(),
        size: 8,
        sizeAttenuation: false,
        transparent: true,
        depthWrite: false,
        clippingPlanes: [this.cut],
      }),
    );
    this.points.frustumCulled = false;
    this.group.add(this.points);
    this.cluster = this.makeCluster();
    this.group.add(this.cluster);
  }

  /**
   * The nuclear star cluster, as a model: a few tens of thousands of its brightest stars, mostly old red giants,
   * thicker toward the middle as measured (density falling as r^-1.5, then r^-3 past about 0.85 pc), on circular orbits tilted every way. The
   * young blue stars between 0.04 and 0.5 pc share one disk turning clockwise on our sky, tilted as measured
   * (i 130°, Ω 96°; Yelda 2014). No one star here is in its real place, unlike the S-stars.
   */
  private makeCluster() {
    const rand = rng(4300000);
    const pos: number[] = [];
    const axis: number[] = [];
    const omega: number[] = [];
    const col: number[] = [];
    const size: number[] = [];
    const [an, ae, az] = this.axes;
    const sky = (v: Vec): Vec => [0, 1, 2].map((c) => v[0] * an[c] + v[1] * ae[c] + v[2] * az[c]) as Vec;
    const far: number[] = [];
    const add = (p: Vec, ax: Vec, c: Color, s: number, bulge = 0) => {
      const r = Math.hypot(...p);
      pos.push(...p);
      axis.push(...ax);
      // the bulge's stars take hundreds of thousands of years or more to go round: still, at any speed here
      omega.push(bulge ? 0 : (2 * Math.PI) / Math.sqrt(r ** 3 / M_SUNS));
      col.push(c.r, c.g, c.b);
      size.push(s);
      far.push(bulge);
    };
    const unit = (): Vec => {
      const z = rand() * 2 - 1;
      const a = rand() * 2 * Math.PI;
      const k = Math.sqrt(1 - z * z);
      return [k * Math.cos(a), k * Math.sin(a), z];
    };
    const cross = (a: Vec, b: Vec): Vec => {
      const c: Vec = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const l = Math.hypot(...c);
      return [c[0] / l, c[1] / l, c[2] / l];
    };
    const giant = new Color('#ffb27a');
    const yellow = new Color('#fff0d8');
    const blue = new Color('#a9c6ff');
    // old orange and yellow giants, the same mix in the cluster and the bulge so the one runs into the other
    const old = (): [Color, number] => [
      (rand() < 0.75 ? giant : yellow).clone().multiplyScalar(0.3 + rand() * 0.45),
      rand() < 0.03 ? 2.6 : 1.5,
    ];
    // r^-1.5 in the middle, steepening to the bulge's r^-3 at a break picked so the density carries straight on
    // across 2 pc into the bulge's: cut off there instead it showed from outside as a ball with an edge
    const n0 = 30000;
    const nBulge = 130000;
    const rEdge = 2 * AU_PER_PC;
    const rBreak = rEdge * Math.exp(-((1.5 * n0 * Math.log(750)) / nBulge - 1) / 1.5);
    const inCore = 1 / (1 + 1.5 * Math.log(rEdge / rBreak));
    for (let n = 0; n < n0; ) {
      const r = rand() < inCore ? rBreak * rand() ** (2 / 3) : rBreak * (rEdge / rBreak) ** rand();
      if (r < 1500) {
        continue;
      }
      n++;
      const d = unit();
      add([d[0] * r, d[1] * r, d[2] * r], cross(d, unit()), ...old());
    }
    // and on out through the bulge to about 1.5 kpc, as one population thinning as r^-3, so it shows no edge:
    // the Galaxy model has too few points to fill the sky from in here. Flattened to the Galactic plane about
    // 2:1 beyond the cluster, old orange and yellow stars
    const ra = 192.8595 * MathUtils.DEG2RAD;
    const de = 27.1283 * MathUtils.DEG2RAD;
    const eq = [Math.cos(de) * Math.cos(ra), Math.cos(de) * Math.sin(ra), Math.sin(de)];
    const pole: Vec = [
      eq[0],
      eq[1] * Math.cos(OBLIQUITY) + eq[2] * Math.sin(OBLIQUITY),
      -eq[1] * Math.sin(OBLIQUITY) + eq[2] * Math.cos(OBLIQUITY),
    ];
    for (let i = 0; i < nBulge; i++) {
      const r = 2 * AU_PER_PC * (1500 / 2) ** rand();
      const d = unit();
      const h = d[0] * pole[0] + d[1] * pole[1] + d[2] * pole[2];
      const flat = 0.5 * MathUtils.smoothstep(r, 20 * AU_PER_PC, 200 * AU_PER_PC);
      const p: Vec = [0, 1, 2].map((c) => (d[c] - flat * h * pole[c]) * r) as Vec;
      const inner = r < 60 * AU_PER_PC;
      add(p, inner ? cross(d, unit()) : pole, ...old(), inner ? 0 : 1);
    }
    // the bar most of the bulge's light comes from, about 1.5 kpc long and a few hundred pc thick, its near end
    // toward positive longitude about 27 degrees off our line of sight (after Dwek 1995 and Wegg & Gerhard
    // 2013). Seen from the Sun it stands some 5 degrees either side of the plane, out of the worst of the dust
    const gauss = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
    const away = this.axes[2];
    const ah = away[0] * pole[0] + away[1] * pole[1] + away[2] * pole[2];
    // toward the Sun in the plane, and toward longitude 90
    const l90 = cross([0, 1, 2].map((c) => -(away[c] - ah * pole[c])) as Vec, pole);
    const toSun = cross(pole, l90);
    const tilt = 27 * MathUtils.DEG2RAD;
    const long: Vec = [0, 1, 2].map((c) => Math.cos(tilt) * toSun[c] + Math.sin(tilt) * l90[c]) as Vec;
    const wide = cross(pole, long);
    for (let i = 0; i < 150000; i++) {
      const [x, y, z] = [gauss() * 1100, gauss() * 420, gauss() * 300].map((v) => v * AU_PER_PC);
      add(
        [0, 1, 2].map((c) => x * long[c] + y * wide[c] + z * pole[c]) as Vec,
        pole,
        (rand() < 0.75 ? giant : yellow).clone().multiplyScalar(BAR_GLOW * (0.3 + rand() * 0.45)),
        rand() < 0.03 ? 2.6 : 1.5,
        1,
      );
    }
    // the disk's plane on the sky, from two directions in it
    const u = sky(orient(1, 0, 130 * MathUtils.DEG2RAD, 96 * MathUtils.DEG2RAD, 0));
    const w = sky(orient(0, 1, 130 * MathUtils.DEG2RAD, 96 * MathUtils.DEG2RAD, 0));
    const normal = cross(u, w);
    for (let i = 0; i < 120; i++) {
      const r = 0.04 * AU_PER_PC * (0.5 / 0.04) ** rand();
      const a = rand() * 2 * Math.PI;
      const h = (rand() - 0.5) * 0.15 * r;
      const p: Vec = [0, 1, 2].map(
        (c) => r * (Math.cos(a) * u[c] + Math.sin(a) * w[c]) + h * normal[c],
      ) as Vec;
      add(p, normal, blue, 3.5);
    }
    // shuffled, so any leading share of the stars is a fair sample of all of them (see update)
    const n = size.length;
    const order = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const pick = (a: number[], k: number) => {
      const out = new Float32Array(n * k);
      for (const [to, from] of order.entries()) {
        for (let c = 0; c < k; c++) {
          out[to * k + c] = a[from * k + c];
        }
      }
      return out;
    };
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pick(pos, 3), 3));
    g.setAttribute('aAxis', new BufferAttribute(pick(axis, 3), 3));
    g.setAttribute('aOmega', new BufferAttribute(pick(omega, 1), 1));
    g.setAttribute('aColor', new BufferAttribute(pick(col, 3), 3));
    g.setAttribute('aSize', new BufferAttribute(pick(size, 1), 1));
    g.setAttribute('aFar', new BufferAttribute(pick(far, 1), 1));
    g.setAttribute(
      'aPick',
      new BufferAttribute(
        Float32Array.from({ length: n }, () => rand()),
        1,
      ),
    );
    this.clusterCount = n;
    const pts = new Points(
      g,
      new ShaderMaterial({
        vertexShader: clusterVert,
        fragmentShader: clusterFrag,
        uniforms: {
          year: { value: 0 },
          dist: { value: 1 },
          boost: { value: 1 },
          ppa: { value: 1 },
          full: { value: new Vector2(FULL_CLUSTER, FULL_BULGE) },
          pr: { value: 1 },
          cam: { value: new Vector3() },
          gpole: { value: new Vector3(...pole) },
          // magnitudes per parsec in the plane
          dust: { value: 0.0015 },
        },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        clipping: true,
        clippingPlanes: [this.cut],
      }),
    );
    pts.frustumCulled = false;
    return pts;
  }

  /** A point on star `s`'s orbit at eccentric anomaly `ea`, relative to Sgr A* in ecliptic AU. */
  private sky(s: (typeof S_STARS)[number], ea: number): Vec {
    const a = s.a * this.auPerArcsec;
    const px = a * (Math.cos(ea) - s.e);
    const py = a * Math.sqrt(1 - s.e * s.e) * Math.sin(ea);
    // north, east, and depth along the line of sight, positive away from us. Checked against S2 in 2018: this
    // gives the peak recession (about +3,900 km/s) in April and the most negative in late summer, as GRAVITY saw
    const [n, e, z] = orient(
      px,
      py,
      s.i * MathUtils.DEG2RAD,
      s.node * MathUtils.DEG2RAD,
      s.peri * MathUtils.DEG2RAD,
    );
    const [an, ae, az] = this.axes;
    return [0, 1, 2].map((c) => n * an[c] + e * ae[c] + z * az[c]) as Vec;
  }

  /** 1 at the scale of the S-stars' orbits, falling to 0 by a few hundred thousand AU from the hole. */
  static nearness(camDist: number) {
    return 1 - MathUtils.smoothstep(Math.log10(camDist), 4.6, 5.4);
  }

  /**
   * Moves the stars to `day` and fades things by where the camera is: `toCam` runs from Sgr A* to the camera
   * in ecliptic AU.
   */
  update(day: number, toCam: Vec, pxPerAu: number, trueSize: boolean, orbits: boolean, pr = 1) {
    const camDist = Math.hypot(...toCam);
    this.disk.update(day, pxPerAu, trueSize);
    const year = 2000 + day / 365.25;
    for (const [k, s] of S_STARS.entries()) {
      const m = ((year - s.tp) / s.p) * Math.PI * 2;
      const p = this.sky(s, solveKepler(m, s.e));
      this.local[k] = p;
      this.starPos.set(p, k * 3);
    }
    (this.points.geometry.getAttribute('position') as BufferAttribute).needsUpdate = true;
    // the orbits span a few thousand AU; far out they would only be a speck over the Galaxy model
    const near = SgrA.nearness(camDist);
    this.close = near > 0.001;
    this.orbitMat.opacity = 0.45 * near;
    for (const l of this.loops) {
      l.visible = orbits && this.close;
    }
    (this.points.material as PointsMaterial).opacity = near;
    this.points.visible = this.close;
    this.disk.quad.visible = this.close;
    const cu = (this.cluster.material as ShaderMaterial).uniforms;
    cu.year.value = day / 365.25;
    cu.dist.value = camDist;
    cu.pr.value = pr;
    cu.cam.value.set(toCam[0] / AU_PER_PC, toCam[1] / AU_PER_PC, toCam[2] / AU_PER_PC);
    // once the whole bulge is under a pixel the Galaxy model's own is all there is to see. Smaller than the
    // screen, it needs only so many stars, drawn brighter: all of them piled onto a few pixels stall the GPU
    const across = 2 * BULGE_AU * pxPerAu * pr;
    this.group.visible = across > 1;
    const k = Math.max(1, Math.min(this.clusterCount, Math.ceil(across * across * 0.3)));
    this.cluster.geometry.setDrawRange(0, k);
    // among the S-stars the rest step back to an eighth, so the orbits stand out
    // and close in on something out among them, dimmed as the rest of the Milky Way is (stars.ts)
    cu.boost.value = (this.clusterCount / k) * (1 - 0.875 * near) * Stars3D.backdrop;
    cu.ppa.value = pxPerAu * pr;
  }

  /** What `cut` splits. */
  get split() {
    return [...this.loops, this.points, this.cluster];
  }

  /** Keeps the side of `cut` away from the camera, or toward it, or (null) all of it. */
  cutAt(cam: Vector3 | null, front = false) {
    cutAcross(this.cut, this.group, cam, front);
  }

  /** The Schwarzschild radius in AU, for bending the light of what is behind the hole. */
  static readonly RS = RS;

  /** Ecliptic position of star `k` in the scene, for labels. */
  positionOf(k: number): Vec {
    const p = this.group.position;
    const l = this.local[k];
    return [p.x + l[0], p.y + l[1], p.z + l[2]];
  }
}
