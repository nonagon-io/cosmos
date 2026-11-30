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
import { LOGDEPTH_FRAG, LOGDEPTH_FRAG_PARS, LOGDEPTH_VERT, LOGDEPTH_VERT_PARS } from './glsl';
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
  /** Fed by the star's wind: gas going round into the hole from this far out in AU, and its jet, this long in AU. */
  disk?: number;
  jet?: number;
  /** The inner disk ray traced as Sgr A*'s is: the disk out to `outer` Schwarzschild
   * radii, `tIn` kelvin at its inner edge, its axis `inclination` from our line of sight toward `tiltPa`. */
  traced?: { outer: number; tIn: number; inclination: number; tiltPa: number };
  clockKind: 'binary' | 'orbit';
  clockSpeed: number;
  clockReach: number;
}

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
  // El-Badry et al. 2023, from Gaia's astrometry and radial velocities: a 9.62-sun black hole and a 0.93-sun G
  // dwarf just like the Sun, 1.40 AU apart, every 185.6 days, e 0.451; nothing falls in, so nothing shines
  'gaia-bh1': {
    orbit: {
      name: 'BH',
      en: 'BH',
      period: 185.59,
      a: 1.4,
      e: 0.451,
      omega: 12.8,
      t0: 57387.4,
      i: 126.6,
      node: 97.8,
      share: 9.62 / (9.62 + 0.93),
      radiusKm: 0,
      color: '#000',
    },
    starR: 0.99,
    starColor: '#fff0d8',
    // 0.99 suns across at 5,850 K: about the Sun's
    starMv: 4.8,
    mass: 9.62,
    clockKind: 'orbit',
    clockSpeed: 2,
    clockReach: 300,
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
uniform float scale;
varying float vA;
varying float vSize;
void main() {
  vec4 p = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  gl_Position = projectionMatrix * p;
  float pc = max(length(p.xyz) / 206264.806, 1e-9);
  float m = mv + 5.0 * log(pc) / log(10.0) - 5.0 - exposure;
  float flux = pow(10.0, -0.4 * m);
  vSize = flux < 42.0 ? max(1.6 + 2.4 * pow(flux, 0.3), 1.6) : min(9.0 * pow(flux / 42.0, 0.12), 240.0);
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
void main() {
  ${LOGDEPTH_FRAG}
  if (vA < 0.004) discard;
  float d = length(gl_PointCoord - 0.5) * 2.0;
  // a core a few pixels across, and once there is room a halo falling off about as 1/r^2
  float r = d * vSize * 0.5;
  float c = max(2.2, 0.08 * vSize);
  float core = vSize < 9.0 ? exp(-d * d * 5.0) : exp(-r * r / (c * c));
  float halo = smoothstep(9.0, 30.0, vSize) * 0.8 * pow(1.0 + r * r / (c * c), -1.1) * (1.0 - smoothstep(0.5, 1.0, d));
  gl_FragColor = vec4(color, min(core + halo, 1.0) * vA);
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
    if (spec.jet) {
      // the side coming toward us bright, its twin going away dimmed by the same Doppler boosting that hides it
      for (const [sign, op] of [
        [1, 0.9],
        [-1, 0.25],
      ]) {
        const j = flow(2500, sign > 0 ? 0x77 : 0x99, new Color(0.7, 0.8, 1), op);
        j.mat.uniforms.fade.value = 1;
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
    this.markMat.uniforms.scale.value = pixelRatio;
    this.markMat.uniforms.exposure.value = exposure;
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
    for (const j of this.jets) {
      // over half the speed of light, out in a fraction of a day
      j.mat.uniforms.t.value = (day * 3) % 1000;
      j.mat.uniforms.scale.value = pixelRatio;
    }
  }
}
