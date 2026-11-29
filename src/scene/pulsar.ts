import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  DoubleSide,
  Group,
  LineBasicMaterial,
  LineDashedMaterial,
  LineLoop,
  LineSegments,
  MathUtils,
  Mesh,
  Points,
  PointsMaterial,
  Quaternion,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import type { Vec } from '../astro/kepler';
import { LOGDEPTH_FRAG, LOGDEPTH_FRAG_PARS, LOGDEPTH_VERT, LOGDEPTH_VERT_PARS } from './glsl';
import { skyAxes } from './hole';
import { rng } from './particles';
import { dot } from './textures';

const AU_KM = 1.495978707e8;
const AU_PER_LY = 63241;
// about 10 km across the middle (it is 1.4 suns in a ball the size of a city)
const RADIUS = 10 / AU_KM;
// half-width of each beam, in degrees
const BEAM = 10;

export interface PulsarSpec {
  /** Seconds a turn. */
  period: number;
  /** The spin axis on the sky, from the rings and jets of its wind: position angle and tilt off our line of
   * sight, in degrees. */
  spinPa: number;
  spinInclination: number;
  /** Degrees between the magnetic axis and the spin axis. */
  magneticTilt: number;
  /** The wind's rings round the spin axis: radius in light years, spread and thickness as fractions of it, how
   * many points, how bright each, and how far along the axis from the equator, in light years. */
  rings: [r: number, spread: number, thick: number, n: number, alpha: number, along?: number][];
  /** Its jets along the spin axis, +1 toward us: from and to in light years, and how bright. */
  jets: [sign: number, from: number, to: number, alpha: number][];
  seed: number;
}

export const PULSARS: Record<string, PulsarSpec> = {
  // Ng & Romani 2004: position angle 126 degrees, 63 off our line of sight. The magnetic axis is about 60
  // degrees off the spin axis; estimates run from 45 to 70. The rings and jets after Weisskopf et al. 2000
  'crab-pulsar': {
    period: 0.0337,
    spinPa: 126,
    spinInclination: 63,
    magneticTilt: 60,
    rings: [
      [0.45, 0.04, 0.02, 3000, 0.01],
      [1.2, 0.18, 0.12, 6000, 0.006],
    ],
    jets: [
      [1, 0.03, 0.8, 0.015],
      [-1, 0.03, 0.4, 0.005],
    ],
    seed: 1054,
  },
  // Ng & Romani 2004: position angle 130.6 degrees, 63.6 off our line of sight, and two rings of 21.25" radius
  // either side of the equator, 74 degrees from the axis; 1" is 287 AU at the 287 pc of Dodson et al. 2003.
  // The magnetic axis about 70 degrees off the spin axis (Ng & Romani 2008); estimates run from 43 to 75.
  // The jets after Pavlov et al. 2003: inner ones some 10" each way, the bent outer one to the north-west about
  // 100" and a fainter one 2' to the south-east, drawn straight and deprojected
  'vela-pulsar': {
    period: 0.089328385,
    spinPa: 130.63,
    spinInclination: 63.6,
    magneticTilt: 70,
    rings: [
      [0.0964, 0.05, 0.03, 2500, 0.007, 0.0276],
      [0.0964, 0.05, 0.03, 2500, 0.007, -0.0276],
    ],
    jets: [
      [1, 0.004, 0.05, 0.015],
      [-1, 0.004, 0.04, 0.01],
      [-1, 0.04, 0.5, 0.004],
      [1, 0.05, 0.6, 0.0012],
    ],
    seed: 1968,
  },
};

// the star: a little brighter at its magnetic poles, which the particles raining back down heat
const starVert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
varying vec3 vN;
varying vec3 vView;
varying vec3 vLocal;
void main() {
  vLocal = normalize(position);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vView = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
  ${LOGDEPTH_VERT}
}
`;
const starFrag = /* glsl */ `
${LOGDEPTH_FRAG_PARS}
uniform vec3 pole;
varying vec3 vN;
varying vec3 vView;
varying vec3 vLocal;
void main() {
  ${LOGDEPTH_FRAG}
  float facing = max(dot(normalize(vN), normalize(vView)), 0.0);
  vec3 c = vec3(0.62, 0.7, 0.95) * (0.45 + 0.55 * facing);
  float cap = smoothstep(cos(radians(16.0)), cos(radians(6.0)), abs(dot(vLocal, pole)));
  c = mix(c, vec3(1.0), cap);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}
`;

// the wind nebula's ring, torus and jets: points held at a size on screen, faint blue-white
const windVert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
attribute float aSize;
attribute float aAlpha;
uniform float scale;
varying float vAlpha;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float px = aSize * scale / max(-mv.z, 1e-12);
  gl_PointSize = clamp(px, 1.5, 128.0);
  float held = min(1.0, px / 1.5);
  vAlpha = aAlpha * held * held;
  ${LOGDEPTH_VERT}
}
`;
const windFrag = /* glsl */ `
${LOGDEPTH_FRAG_PARS}
varying float vAlpha;
void main() {
  ${LOGDEPTH_FRAG}
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = vAlpha * (1.0 - smoothstep(0.1, 1.0, d));
  gl_FragColor = vec4(vec3(0.72, 0.8, 1.0) * a, 1.0);
  #include <colorspace_fragment>
}
`;

// a beam: a smooth cone of light, not a spray of points. Seen through its middle the light runs through the most
// of it, so the faces bright where they face the camera and fade at the edges; it dims away from the star
const beamVert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
uniform float len;
varying float vAlong;
varying float vFacing;
void main() {
  vAlong = -position.y / len;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vec3 n = normalize(normalMatrix * normal);
  vFacing = abs(dot(n, normalize(-mv.xyz)));
  gl_Position = projectionMatrix * mv;
  ${LOGDEPTH_VERT}
}
`;
const beamFrag = /* glsl */ `
${LOGDEPTH_FRAG_PARS}
uniform float opacity;
varying float vAlong;
varying float vFacing;
void main() {
  ${LOGDEPTH_FRAG}
  float a = opacity * pow(vFacing, 3.0) * pow(1.0 - clamp(vAlong, 0.0, 1.0), 2.0) * smoothstep(0.0, 0.04, vAlong);
  gl_FragColor = vec4(vec3(0.75, 0.85, 1.0) * a, 1.0);
  #include <colorspace_fragment>
}
`;

const v3 = new Vector3();
const q = new Quaternion();

/**
 * A pulsar up close, as a model: the neutron star, its magnetic field turning with it out to the light
 * cylinder, the beams from its magnetic poles sweeping round like a lighthouse's, and further out the rings and
 * jets of the wind it blows, as Chandra sees them.
 */
export class Pulsar {
  readonly id: string;
  readonly group = new Group();
  readonly clockReach = 0.01;
  // a hundredth of real time, so it turns about once every three seconds
  readonly clockSpeed = 1;
  // turns with the star, about the spin axis
  private readonly rotor = new Group();
  private readonly spin: Vector3;
  private readonly pole: Vector3;
  private readonly fieldMat: LineBasicMaterial;
  private readonly cylMat: LineDashedMaterial;
  private readonly beamMat: ShaderMaterial;
  private readonly windMat: ShaderMaterial;
  private readonly mark: Points;
  private readonly near: Group;
  private readonly spec: PulsarSpec;
  // where the field, turning with the star, would have to move at the speed of light: c P / 2π
  private readonly cyl: number;
  // the wind's reach, past which the whole of it is too small to show
  private readonly reach: number;

  constructor(id: string, parent: Group, pos: Vec, ra: number, dec: number) {
    this.id = id;
    this.spec = PULSARS[id];
    this.cyl = (299792.458 * this.spec.period) / (2 * Math.PI) / AU_KM;
    this.reach = 2 * Math.max(...this.spec.rings.map((r) => r[0]), ...this.spec.jets.map((j) => j[2]));
    this.group.position.set(...pos);
    parent.add(this.group);
    const [north, east, away] = skyAxes(ra, dec);
    const pa = this.spec.spinPa * MathUtils.DEG2RAD;
    const inc = this.spec.spinInclination * MathUtils.DEG2RAD;
    const s = [0, 1, 2].map(
      (c) => -Math.cos(inc) * away[c] + Math.sin(inc) * (Math.cos(pa) * north[c] + Math.sin(pa) * east[c]),
    );
    this.spin = new Vector3(...s).normalize();
    // the magnetic axis at the start of a turn: tipped from the spin axis toward something perpendicular to it
    const side = new Vector3().crossVectors(this.spin, new Vector3(0, 0, 1)).normalize();
    const tilt = this.spec.magneticTilt * MathUtils.DEG2RAD;
    this.pole = this.spin
      .clone()
      .multiplyScalar(Math.cos(tilt))
      .addScaledVector(side, Math.sin(tilt))
      .normalize();

    // everything up to the light cylinder: drawn only close in, where it is anything but a point
    this.near = new Group();
    this.group.add(this.near);
    this.near.add(this.rotor);

    const star = new Mesh(
      new SphereGeometry(RADIUS, 48, 24),
      new ShaderMaterial({
        vertexShader: starVert,
        fragmentShader: starFrag,
        uniforms: { pole: { value: this.pole.clone() } },
      }),
    );
    this.rotor.add(star);

    // the field lines and the light cylinder are guides: nothing glows along them
    this.fieldMat = new LineBasicMaterial({
      color: '#8f9cff',
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    this.rotor.add(this.makeField());

    // the light cylinder, as three rings round the spin axis
    this.cylMat = new LineDashedMaterial({
      color: '#c4de54',
      transparent: true,
      opacity: 0.15,
      depthWrite: false,
      dashSize: this.cyl * 0.08,
      gapSize: this.cyl * 0.07,
    });
    const u = new Vector3().crossVectors(this.spin, side).normalize();
    for (const h of [-0.6, 0, 0.6]) {
      const pts: number[] = [];
      for (let k = 0; k < 128; k++) {
        const a = (k / 128) * Math.PI * 2;
        v3.copy(side)
          .multiplyScalar(Math.cos(a) * this.cyl)
          .addScaledVector(u, Math.sin(a) * this.cyl)
          .addScaledVector(this.spin, h * this.cyl);
        pts.push(v3.x, v3.y, v3.z);
      }
      const g = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(pts), 3));
      const loop = new LineLoop(g, this.cylMat);
      loop.computeLineDistances();
      loop.frustumCulled = false;
      this.near.add(loop);
    }

    this.windMat = new ShaderMaterial({
      vertexShader: windVert,
      fragmentShader: windFrag,
      uniforms: { scale: { value: 1 } },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    this.group.add(this.makeWind(side, u));
    this.beamMat = new ShaderMaterial({
      vertexShader: beamVert,
      fragmentShader: beamFrag,
      uniforms: { len: { value: this.cyl * 4 }, opacity: { value: 0.15 } },
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: AdditiveBlending,
    });
    this.rotor.add(this.makeBeams());

    // a point of light while the star is too small to see, flashing as a beam sweeps past the camera
    this.mark = new Points(
      new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(3), 3)),
      new PointsMaterial({
        color: new Color('#dfe8ff'),
        map: dot(),
        size: 7,
        sizeAttenuation: false,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    );
    this.mark.frustumCulled = false;
    this.group.add(this.mark);
  }

  /**
   * Field lines of a dipole round the magnetic axis, r = L sin²θ, closed ones inside the light cylinder and
   * open ones from the polar caps, which can't close within it and are cut there.
   */
  private makeField() {
    const m = this.pole;
    const a = new Vector3(1, 0, 0);
    if (Math.abs(a.dot(m)) > 0.9) {
      a.set(0, 1, 0);
    }
    const b1 = new Vector3().crossVectors(m, a).normalize();
    const b2 = new Vector3().crossVectors(m, b1);
    const seg: number[] = [];
    const point = (r: number, th: number, phi: number) =>
      v3
        .copy(m)
        .multiplyScalar(r * Math.cos(th))
        .addScaledVector(b1, r * Math.sin(th) * Math.cos(phi))
        .addScaledVector(b2, r * Math.sin(th) * Math.sin(phi))
        .toArray();
    for (let k = 0; k < 8; k++) {
      const phi = (k / 8) * Math.PI * 2;
      for (const f of [0.08, 0.2, 0.4, 0.7, 1.4, 3]) {
        const L = f * this.cyl;
        const th0 = Math.asin(Math.min(1, Math.sqrt(RADIUS / L)));
        let prev: number[] | null = null;
        for (let i = 0; i <= 80; i++) {
          const th = th0 + ((Math.PI - 2 * th0) * i) / 80;
          const r = L * Math.sin(th) ** 2;
          const p = point(r, th, phi);
          // past the light cylinder the field can't keep up with the star; cut the open lines there
          const along = p[0] * this.spin.x + p[1] * this.spin.y + p[2] * this.spin.z;
          const out = Math.sqrt(Math.max(0, p[0] ** 2 + p[1] ** 2 + p[2] ** 2 - along ** 2)) > this.cyl;
          if (prev && !out) {
            seg.push(...prev, ...p);
          }
          prev = out ? null : p;
        }
      }
    }
    const g = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(seg), 3));
    const lines = new LineSegments(g, this.fieldMat);
    lines.frustumCulled = false;
    return lines;
  }

  /**
   * The beams: a glow filling a cone from each magnetic pole, brightest along its axis and near the star, out
   * to a few times the light cylinder.
   */
  private makeBeams() {
    const len = this.cyl * 4;
    const out = new Group();
    for (const sign of [1, -1]) {
      // apex at the star, opening along -y, then turned onto the magnetic axis
      const g = new ConeGeometry(len * Math.tan(BEAM * MathUtils.DEG2RAD), len, 64, 24, true).translate(
        0,
        -len / 2,
        0,
      );
      const cone = new Mesh(g, this.beamMat);
      cone.quaternion.setFromUnitVectors(new Vector3(0, -1, 0), v3.copy(this.pole).multiplyScalar(sign));
      cone.frustumCulled = false;
      out.add(cone);
    }
    return out;
  }

  /**
   * What the wind from the pulsar makes, as Chandra shows it (Weisskopf et al. 2000): an inner ring about half
   * a light year out where the wind is shocked, a wider torus beyond it in the star's equator, and jets along
   * the spin axis, the one toward us brighter.
   */
  private makeWind(side: Vector3, u: Vector3) {
    const rand = rng(this.spec.seed);
    const pos: number[] = [];
    const size: number[] = [];
    const alpha: number[] = [];
    const gauss = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
    const add = (p: Vector3, s: number, a: number) => {
      pos.push(p.x, p.y, p.z);
      size.push(s);
      alpha.push(a);
    };
    const ring = (r: number, spread: number, thick: number, n: number, a: number, along: number) => {
      for (let i = 0; i < n; i++) {
        const f = rand() * Math.PI * 2;
        const rr = r * (1 + spread * gauss());
        v3.copy(side)
          .multiplyScalar(Math.cos(f) * rr)
          .addScaledVector(u, Math.sin(f) * rr)
          .addScaledVector(this.spin, along + thick * r * gauss());
        add(v3, r * 0.05, a * (0.6 + 0.4 * rand()));
      }
    };
    // shaped after X-ray pictures but kept faint: in visible light only faint wisps show
    for (const [r, spread, thick, n, a, along = 0] of this.spec.rings) {
      ring(r * AU_PER_LY, spread, thick, n, a, along * AU_PER_LY);
    }
    for (const [sign, from, len, a] of this.spec.jets) {
      // each blob is as wide as the jet where it sits, so the jet narrows smoothly toward the star instead of
      // ending in blobs a thousand AU wide that swamp the view on the way in
      for (let i = 0; i < 1500; i++) {
        const t = (from + rand() ** 0.7 * (len - from)) * AU_PER_LY;
        v3.copy(this.spin)
          .multiplyScalar(sign * t)
          .addScaledVector(side, 0.04 * t * gauss())
          .addScaledVector(u, 0.04 * t * gauss());
        add(v3, 0.03 * t, a);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('aSize', new BufferAttribute(new Float32Array(size), 1));
    g.setAttribute('aAlpha', new BufferAttribute(new Float32Array(alpha), 1));
    const pts = new Points(g, this.windMat);
    pts.frustumCulled = false;
    return pts;
  }

  /** Turns the star to `day` and fades its parts by how big they are on screen. */
  update(day: number, toCam: Vec, pxPerAu: number, pr: number) {
    const camDist = Math.hypot(...toCam);
    // in doubles: some 2.5e10 turns since 2000 still leave the fraction good to a millionth of one
    const turns = (day * 86400) / this.spec.period;
    const phase = (turns - Math.floor(turns)) * Math.PI * 2;
    this.rotor.quaternion.setFromAxisAngle(this.spin, phase);
    const starPx = 2 * RADIUS * pxPerAu * pr;
    const cylPx = 2 * this.cyl * pxPerAu * pr;
    this.near.visible = cylPx > 2;
    this.fieldMat.opacity = 0.18 * MathUtils.smoothstep(cylPx, 20, 120);
    this.cylMat.opacity = 0.15 * MathUtils.smoothstep(cylPx, 20, 120);
    this.beamMat.uniforms.opacity.value = 0.15 * MathUtils.smoothstep(cylPx, 20, 120);
    this.windMat.uniforms.scale.value = pxPerAu * camDist * pr;
    // the whole wind nebula under a few pixels: the nebula round it, if any, is all there is to see
    this.group.visible = this.reach * AU_PER_LY * pxPerAu * pr > 4;
    // a beam pointing at the camera flashes the point
    q.setFromAxisAngle(this.spin, phase);
    const m = v3.copy(this.pole).applyQuaternion(q);
    const look = Math.abs(m.x * toCam[0] + m.y * toCam[1] + m.z * toCam[2]) / Math.max(camDist, 1e-30);
    const flash = MathUtils.smoothstep(look, Math.cos((BEAM * Math.PI) / 180), Math.cos(0.02));
    const mat = this.mark.material as PointsMaterial;
    mat.opacity = (0.35 + 0.65 * flash) * (1 - MathUtils.smoothstep(starPx, 2, 6));
    mat.size = 7 + 9 * flash;
  }
}
