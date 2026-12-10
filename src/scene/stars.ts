import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  type Group,
  MathUtils,
  Points,
  ShaderMaterial,
  Vector4,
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

export interface StarData {
  // naked-eye stars with no usable distance, drawn on the sky sphere: flat [ra deg, dec deg, magnitude, B-V]
  sky: number[];
  // [index into the field, name]
  labels: [number, string][];
}

/** Stars at their real 3D positions: flat [x, y, z (ecliptic light years), absolute magnitude, B-V]. */
export type StarField = Float32Array;

export const AU_PER_LY = 63241.077;

const OBLIQUITY = 23.4392911 * MathUtils.DEG2RAD;

/** Unit vector in the ecliptic frame for an equatorial RA/Dec in degrees. */
export function eclipticDir(ra: number, dec: number): [number, number, number] {
  const a = ra * MathUtils.DEG2RAD;
  const d = dec * MathUtils.DEG2RAD;
  const x = Math.cos(d) * Math.cos(a);
  const y = Math.cos(d) * Math.sin(a);
  const z = Math.sin(d);
  return [
    x,
    y * Math.cos(OBLIQUITY) + z * Math.sin(OBLIQUITY),
    -y * Math.sin(OBLIQUITY) + z * Math.cos(OBLIQUITY),
  ];
}

/** Approximate star colour from the B-V index, through its temperature (Ballesteros 2012). */
export function starColor(bv: number) {
  const b = MathUtils.clamp(bv, -0.4, 2);
  const t = 4600 * (1 / (0.92 * b + 1.7) + 1 / (0.92 * b + 0.62));
  // blackbody colour, fitted to the CIE tables
  const k = t / 100;
  const r = k <= 66 ? 255 : 329.7 * (k - 60) ** -0.1332;
  const g = k <= 66 ? 99.47 * Math.log(k) - 161.1 : 288.1 * (k - 60) ** -0.0755;
  const bl = k >= 66 ? 255 : k <= 19 ? 0 : 138.5 * Math.log(k - 10) - 305;
  const c = new Color(
    MathUtils.clamp(r, 0, 255) / 255,
    MathUtils.clamp(g, 0, 255) / 255,
    MathUtils.clamp(bl, 0, 255) / 255,
  );
  // keep them pale; saturated colours read as fake
  return c.lerp(new Color(1, 1, 1), 0.35);
}

const skyVert = /* glsl */ `
attribute float aMag;
attribute vec3 aColor;
uniform float scale;
varying vec3 vColor;
varying float vAlpha;
void main() {
  // flux relative to a magnitude 0 star; size grows slowly, brightness carries the rest
  float flux = pow(10.0, -0.4 * aMag);
  gl_PointSize = clamp(1.6 + 2.4 * pow(flux, 0.3), 1.6, 9.0) * scale;
  vAlpha = clamp(0.25 + flux * 3.0, 0.25, 1.0);
  vColor = aColor;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const skyFrag = /* glsl */ `
uniform float opacity;
varying vec3 vColor;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = exp(-d * d * 5.0);
  gl_FragColor = vec4(vColor, a * vAlpha * opacity);
  #include <colorspace_fragment>
}
`;

/** Naked-eye stars on the sky sphere, rendered in their own scene with a rotation-only camera. */
export function skyStars(parent: Group, data: StarData): ShaderMaterial {
  const n = data.sky.length / 4;
  const pos = new Float32Array(n * 3);
  const mag = new Float32Array(n);
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const [ra, dec, m, bv] = data.sky.slice(i * 4, i * 4 + 4);
    pos.set(eclipticDir(ra, dec), i * 3);
    mag[i] = m;
    const c = starColor(bv);
    col.set([c.r, c.g, c.b], i * 3);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('aMag', new BufferAttribute(mag, 1));
  g.setAttribute('aColor', new BufferAttribute(col, 3));
  const mat = new ShaderMaterial({
    vertexShader: skyVert,
    fragmentShader: skyFrag,
    uniforms: { scale: { value: 1 }, opacity: { value: 1 } },
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: AdditiveBlending,
  });
  const points = new Points(g, mat);
  points.frustumCulled = false;
  parent.add(points);
  return mat;
}

const fieldVert = (turn: string) => /* glsl */ `
${LOGDEPTH_VERT_PARS}
${turn}
attribute vec3 aColor;
attribute float aAbs;
uniform float scale;
uniform float exposure;
uniform float floor;
uniform float backdrop;
uniform float near;
uniform vec4 focus;
varying vec3 vColor;
varying float vAlpha;
varying float vSize;
${STAR_SIZE}
void main() {
  vec4 mv = modelViewMatrix * vec4(position + galacticTurn(position), 1.0);
  // apparent magnitude from the camera, brightened by the exposure once we are out among the stars
  float pc = max(length(mv.xyz) / 206264.806, 1e-7);
  float mag = aAbs + 5.0 * log(pc) / log(10.0) - 5.0 - exposure;
  float flux = pow(10.0, -0.4 * mag);
  vSize = starSize(flux);
  gl_PointSize = vSize * scale;
  // the same look as the sky sphere, and the naked-eye limit there
  vAlpha = clamp(floor + flux * 3.0, floor, 1.0) * (1.0 - smoothstep(6.2, 7.0, mag));
  // what the camera is zoomed in on, and round it, keeps its light; only the stars well behind it dim
  // and so do the stars of what it is on, such as a cluster's, however close in it is
  float behind = smoothstep(near, 2.0 * near, length(mv.xyz));
  if (focus.w > 0.0) behind *= smoothstep(focus.w, 1.5 * focus.w, length(mv.xyz - focus.xyz));
  vAlpha *= mix(1.0, backdrop, behind);
  vColor = aColor;
  gl_Position = projectionMatrix * mv;
  ${LOGDEPTH_VERT}
}
`;

const fieldFrag = /* glsl */ `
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

/**
 * Every catalogued star with a distance, at its real position. Seen from the Solar System it is the same sky as
 * the sky sphere; flown out of it, the stars spread out into 3D.
 */
export class Stars3D {
  private readonly mat: ShaderMaterial;
  private readonly points: Points;
  readonly count: number;
  /** How far the Galaxy's turning has carried a star at a given place, set by the Galaxy's clock. */
  turnBy: (p: Vec) => Vec = () => [0, 0, 0];

  /** `turn` the shader code and uniforms that turn each star with the Galaxy, defining galacticTurn(p). */
  constructor(
    parent: Group,
    readonly field: StarField,
    turn: { glsl: string; uniforms: Record<string, { value: unknown }> } = {
      glsl: 'vec3 galacticTurn(vec3 p) { return vec3(0.0); }',
      uniforms: {},
    },
  ) {
    const n = field.length / 5;
    this.count = n;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const abs = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = field[i * 5] * AU_PER_LY;
      pos[i * 3 + 1] = field[i * 5 + 1] * AU_PER_LY;
      pos[i * 3 + 2] = field[i * 5 + 2] * AU_PER_LY;
      abs[i] = field[i * 5 + 3];
      const c = starColor(field[i * 5 + 4]);
      col.set([c.r, c.g, c.b], i * 3);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('aColor', new BufferAttribute(col, 3));
    g.setAttribute('aAbs', new BufferAttribute(abs, 1));
    this.mat = new ShaderMaterial({
      vertexShader: fieldVert(turn.glsl),
      fragmentShader: fieldFrag,
      uniforms: {
        ...turn.uniforms,
        scale: { value: 1 },
        opacity: { value: 1 },
        exposure: { value: 0 },
        floor: { value: 0.25 },
        backdrop: { value: 1 },
        near: { value: 0 },
        focus: { value: new Vector4() },
      },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    this.points = new Points(g, this.mat);
    this.points.frustumCulled = false;
    parent.add(this.points);
  }

  /** Ecliptic position in AU of star `i`, where the Galaxy's turning has carried it. */
  position(i: number): [number, number, number] {
    const f = this.field;
    const p: Vec = [f[i * 5] * AU_PER_LY, f[i * 5 + 1] * AU_PER_LY, f[i * 5 + 2] * AU_PER_LY];
    const d = this.turnBy(p);
    return [p[0] + d[0], p[1] + d[1], p[2] + d[2]];
  }

  absmag(i: number) {
    return this.field[i * 5 + 3];
  }

  /** Takes out the catalogue's star in the direction `dir` within `within` light years of `ly`, for one drawn
   * elsewhere at a better distance: its point goes, but its name stays, moved to where the star is drawn. Within
   * `deg` on the sky, more for a star that has moved since the catalogue's epoch. */
  hideNear(dir: Vec, ly: number, within: number, deg = 0.01) {
    const f = this.field;
    const abs = this.points.geometry.attributes.aAbs as BufferAttribute;
    for (let i = 0; i < this.count; i++) {
      const x = f[i * 5];
      const y = f[i * 5 + 1];
      const z = f[i * 5 + 2];
      const d = Math.hypot(x, y, z);
      if (
        Math.abs(d - ly) < within &&
        (x * dir[0] + y * dir[1] + z * dir[2]) / d > Math.cos(deg * MathUtils.DEG2RAD)
      ) {
        f[i * 5] = dir[0] * ly;
        f[i * 5 + 1] = dir[1] * ly;
        f[i * 5 + 2] = dir[2] * ly;
        abs.setX(i, 99);
        abs.needsUpdate = true;
      }
    }
  }

  /** 0..1: how far the camera is into interstellar distances. */
  static presence(camDist: number) {
    return MathUtils.smoothstep(Math.log10(camDist), 4.6, 5.4);
  }

  /**
   * 0..1: how far the camera itself is from the Sun, 100 to 500 light years. Closer in, the sky looks much as
   * it does from here, whatever the camera is pointed at: flying 40 light years to TRAPPIST-1 the stars hardly
   * move.
   */
  static away(sunDist: number) {
    return MathUtils.smoothstep(Math.log10(Math.max(sunDist, 1) / AU_PER_LY), 2, 2.7);
  }

  /**
   * Out among the stars almost all of them are too faint for the eye; brighten them as a long exposure would,
   * by a magnitude shift that grows with the camera's distance from the Sun (in AU).
   */
  static exposure(sunDist: number) {
    return 3 * Math.log10(Math.max(1, sunDist / AU_PER_LY / 15));
  }

  /**
   * BACKDROP_LEAST..1 (world.ts): how much of its light the Milky Way behind keeps (world.ts), dimmed as the camera closes in on
   * something out there so that it shows; every star stays, only fainter.
   */
  static backdrop = 1;
  /** AU from the camera within which the catalogue's stars keep their light: about what it is zoomed in on. */
  static near = 0;
  /** How far ahead what the camera is on is, and its radius, 0 if not known, both in AU. */
  static focusDist = 0;
  static focusR = 0;

  update(pixelRatio: number, sunDist: number, opacity = 1) {
    this.mat.uniforms.scale.value = pixelRatio;
    this.mat.uniforms.opacity.value = opacity;
    this.mat.uniforms.backdrop.value = Stars3D.backdrop;
    this.mat.uniforms.near.value = Stars3D.near;
    this.mat.uniforms.focus.value.set(0, 0, -Stars3D.focusDist, Stars3D.focusR);
    this.mat.uniforms.exposure.value = Stars3D.exposure(sunDist);
    // tens of thousands of faint stars piled up read as a white wall; keep the faint ones quieter out there
    this.mat.uniforms.floor.value = 0.25 * (1 - 0.65 * Stars3D.away(sunDist));
  }
}
