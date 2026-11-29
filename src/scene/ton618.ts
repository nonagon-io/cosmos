import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  CustomBlending,
  Group,
  MathUtils,
  OneFactor,
  OneMinusSrcAlphaFactor,
  Plane,
  Points,
  PointsMaterial,
  ShaderMaterial,
  Vector3,
} from 'three';
import type { Vec } from '../astro/kepler';
import { LOGDEPTH_FRAG, LOGDEPTH_FRAG_PARS, LOGDEPTH_VERT, LOGDEPTH_VERT_PARS } from './glsl';
import { cutAcross, type Hole, HoleDisk, skyAxes } from './hole';
import { rng } from './particles';
import { haze } from './textures';

// 66 billion suns (Shemmer et al. 2004, from the width of its hydrogen lines; other estimates run nearer 40
// billion), so a Schwarzschild radius of some 1,300 AU, 15,000 times Sgr A*'s
const M_SUNS = 6.6e10;
const RS = 1.974e-8 * M_SUNS;
const Z = 2.219;
const AU_PER_LY = 63241;
// The broad-line region, from the radius-luminosity relation (Bentz et al. 2013) at its brightness: some
// 2.4 light years. The dust starts where the quasar's light no longer boils it off, about 26 light years
// (Barvainis 1987), and here thins out by 90.
const BLR_LY = 2.4;
const TORUS_IN_LY = 26;
const TORUS_OUT_LY = 90;
// Nobody has measured how its disk is turned. A broad-line quasar is seen not far off its axis, down the
// opening of the dust torus, so it is tipped 20 degrees, toward an arbitrary angle.
const DISK_INCLINATION = 20;
const DISK_TILT_PA = 30;

const vert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
#include <clipping_planes_pars_vertex>
attribute vec3 aAxis;
attribute float aOmega;
attribute vec3 aColor;
attribute float aSize;
attribute float aAlpha;
uniform float year;
uniform float scale;
uniform float gain;
varying vec3 vColor;
varying float vAlpha;
void main() {
  float th = aOmega * year;
  vec3 v = position;
  vec3 p = v * cos(th) + cross(aAxis, v) * sin(th) + aAxis * dot(aAxis, v) * (1.0 - cos(th));
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  // each cloud its real size on screen, held at a pixel and a half and fainter for being held
  float px = aSize * scale / max(-mvPosition.z, 1e-6);
  gl_PointSize = clamp(px, 1.5, 256.0);
  float held = min(1.0, px / 1.5);
  vColor = aColor * gain;
  vAlpha = aAlpha * held * held;
  ${LOGDEPTH_VERT}
  #include <clipping_planes_vertex>
}
`;

const frag = /* glsl */ `
${LOGDEPTH_FRAG_PARS}
#include <clipping_planes_pars_fragment>
varying vec3 vColor;
varying float vAlpha;
void main() {
  #include <clipping_planes_fragment>
  ${LOGDEPTH_FRAG}
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = vAlpha * (1.0 - smoothstep(0.2, 1.0, d));
  // premultiplied: the colour is light the cloud gives off, the alpha what it takes away
  gl_FragColor = vec4(vColor * a, a);
  #include <colorspace_fragment>
}
`;

/**
 * TON 618 up close, as a model: a quasar, a black hole of some 66 billion suns swallowing gas fast enough to
 * outshine its galaxy many times over. The disk is ray traced like Sgr A*'s but coloured by its temperature;
 * round it are the gas clouds of the broad-line region and, further out, a ring of dust.
 */
export class Ton618 implements Hole {
  readonly id: string;
  readonly group = new Group();
  readonly disk: HoleDisk;
  readonly clockReach = 2e8;
  // the inner edge laps in about 3 years as we see it, so it starts at a year a second
  readonly clockSpeed = 4;
  readonly cut = new Plane(new Vector3(), 1);
  close = false;
  private readonly clouds: Points;
  private readonly glow: Points;
  private readonly dust: Points;

  constructor(id: string, parent: Group, pos: Vec, ra: number, dec: number) {
    this.id = id;
    this.group.position.set(...pos);
    parent.add(this.group);
    const axes = skyAxes(ra, dec);
    this.disk = new HoleDisk({
      rs: RS,
      outer: 36,
      hot: true,
      // about 20,000 K at the inner edge for a hole this big at a tenth of the rate it could swallow at
      tIn: 20000,
      inclination: DISK_INCLINATION,
      tiltPa: DISK_TILT_PA,
      axes,
      // its gas goes round in the same number of its own Schwarzschild radii, so as many times slower, and we
      // see it 1 + z times slower again
      timeScale: (RS / 0.0848) * (1 + Z),
    });
    this.group.add(this.disk.quad);
    const n = this.disk.normal;
    this.clouds = this.makeClouds(n);
    this.dust = this.makeDust(n);
    this.group.add(this.clouds, this.dust);
    // from far off a quasar is a point of light, brighter than anything round it; it gives way to the disk
    // once that is big enough to see
    this.glow = new Points(
      new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(3), 3)),
      new PointsMaterial({
        color: '#e8efff',
        map: haze(),
        size: 64,
        sizeAttenuation: false,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    );
    this.glow.frustumCulled = false;
    this.glow.renderOrder = 999;
    this.group.add(this.glow);
  }

  get split() {
    return [this.clouds, this.dust];
  }

  private points(
    pos: number[],
    axis: number[],
    omega: number[],
    col: number[],
    size: number[],
    alpha: number[],
    additive: boolean,
  ) {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('aAxis', new BufferAttribute(new Float32Array(axis), 3));
    g.setAttribute('aOmega', new BufferAttribute(new Float32Array(omega), 1));
    g.setAttribute('aColor', new BufferAttribute(new Float32Array(col), 3));
    g.setAttribute('aSize', new BufferAttribute(new Float32Array(size), 1));
    g.setAttribute('aAlpha', new BufferAttribute(new Float32Array(alpha), 1));
    const p = new Points(
      g,
      new ShaderMaterial({
        vertexShader: vert,
        fragmentShader: frag,
        uniforms: { year: { value: 0 }, scale: { value: 1 }, gain: { value: 1 } },
        transparent: true,
        depthWrite: false,
        clipping: true,
        clippingPlanes: [this.cut],
        blending: additive ? AdditiveBlending : CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneMinusSrcAlphaFactor,
      }),
    );
    p.frustumCulled = false;
    return p;
  }

  /** A circular orbit `r` AU out, in radians a year as we see it. */
  private static omega(r: number) {
    return (2 * Math.PI) / (Math.sqrt(r ** 3 / M_SUNS) * (1 + Z));
  }

  /**
   * The broad-line region: clouds of gas lit by the disk, going round at some 20,000 km/s, which is what
   * broadens its lines. Their orbits are tilted every way but lean toward the disk's plane, as the line
   * profiles of quasars suggest. Glowing in hydrogen's red and blue lines, pink to the eye.
   */
  private makeClouds(n: Vec) {
    const rand = rng(618);
    const pos: number[] = [];
    const axis: number[] = [];
    const omega: number[] = [];
    const col: number[] = [];
    const size: number[] = [];
    const alpha: number[] = [];
    const pink = new Color('#ff8fb4');
    const white = new Color('#ffd8e4');
    for (let i = 0; i < 9000; i++) {
      const gauss = Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
      const r = MathUtils.clamp(BLR_LY * Math.exp(0.45 * gauss), 0.7, 7) * AU_PER_LY;
      const u = unit(rand);
      const ax = norm([n[0] + 0.9 * u[0], n[1] + 0.9 * u[1], n[2] + 0.9 * u[2]]);
      const d = norm(cross(ax, unit(rand)));
      pos.push(d[0] * r, d[1] * r, d[2] * r);
      axis.push(...ax);
      omega.push(Ton618.omega(r));
      // lit by the disk, so brighter further in
      const c = pink
        .clone()
        .lerp(white, rand() * 0.5)
        .multiplyScalar(Math.min(2, (BLR_LY * AU_PER_LY) / r) * 0.35);
      col.push(c.r, c.g, c.b);
      size.push(r * (0.008 + rand() * 0.012));
      alpha.push(0.35);
    }
    return this.points(pos, axis, omega, col, size, alpha, true);
  }

  /**
   * The dust round it: a thick ring in the disk's plane, thinning outward. Dust this near the quasar is
   * heated to some 1,500 K, so its inner edge glows a dull red; further out it only hides what is behind.
   */
  private makeDust(n: Vec) {
    const rand = rng(1618);
    const pos: number[] = [];
    const axis: number[] = [];
    const omega: number[] = [];
    const col: number[] = [];
    const size: number[] = [];
    const alpha: number[] = [];
    const p = norm(cross(n, Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
    const q = cross(n, p);
    const hot = new Color('#c4442a');
    const cold = new Color('#3a2418');
    for (let i = 0; i < 24000; i++) {
      const ly = TORUS_IN_LY * (TORUS_OUT_LY / TORUS_IN_LY) ** (rand() ** 1.6);
      const r = ly * AU_PER_LY;
      const f = rand() * 2 * Math.PI;
      // about 15 degrees thick either side of the plane, open above and below, which is the way we see in
      const gauss = Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
      const e = MathUtils.clamp(gauss * 0.26, -0.7, 0.7);
      const dir = [0, 1, 2].map(
        (k) => Math.cos(e) * (Math.cos(f) * p[k] + Math.sin(f) * q[k]) + Math.sin(e) * n[k],
      );
      pos.push(dir[0] * r, dir[1] * r, dir[2] * r);
      axis.push(...n);
      omega.push(Ton618.omega(r));
      const heat = (TORUS_IN_LY / ly) ** 3;
      const c = cold
        .clone()
        .lerp(hot, heat)
        .multiplyScalar(0.03 + 0.5 * heat);
      col.push(c.r, c.g, c.b);
      size.push(r * (0.03 + rand() * 0.05));
      alpha.push(0.12 + rand() * 0.18);
    }
    return this.points(pos, axis, omega, col, size, alpha, false);
  }

  update(day: number, toCam: Vec, pxPerAu: number, trueSize: boolean, _orbits: boolean, pr: number) {
    const camDist = Math.hypot(...toCam);
    this.disk.update(day, pxPerAu, trueSize);
    this.close = camDist < this.clockReach * 10;
    // nothing of it is a pixel across from further out; the label is all there is
    this.group.visible = this.close && 2 * TORUS_OUT_LY * AU_PER_LY * pxPerAu * pr > 1;
    this.disk.quad.visible = this.group.visible;
    // by the size the shadow would be on screen, not the disk grown to stay visible
    (this.glow.material as PointsMaterial).opacity = 1 - MathUtils.smoothstep(5.2 * RS * pxPerAu, 3, 20);
    const year = day / 365.25;
    for (const pts of this.split) {
      const u = (pts.material as ShaderMaterial).uniforms;
      u.year.value = year;
      // pixels across of one AU one AU away, for the size of a cloud on screen
      u.scale.value = pxPerAu * camDist * pr;
    }
  }

  cutAt(cam: Vector3 | null, front = false) {
    cutAcross(this.cut, this.group, cam, front);
  }
}

function unit(rand: () => number): Vec {
  const z = rand() * 2 - 1;
  const a = rand() * 2 * Math.PI;
  const k = Math.sqrt(1 - z * z);
  return [k * Math.cos(a), k * Math.sin(a), z];
}

function cross(a: Vec | number[], b: Vec | number[]): Vec {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function norm(v: Vec): Vec {
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
}
