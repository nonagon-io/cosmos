import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  LineBasicMaterial,
  LineLoop,
  Mesh,
  MeshBasicMaterial,
  Points,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import type { Vec } from '../astro/kepler';
import { LOGDEPTH_FRAG, LOGDEPTH_FRAG_PARS, LOGDEPTH_VERT, LOGDEPTH_VERT_PARS } from './glsl';
import { skyAxes } from './hole';
import { type Companion, orbitAt } from './pulsar';
import { AU_PER_LY } from './stars';

const J2000_MJD = 51544.5;
const AU_KM = 1.495978707e8;
const R_SUN_AU = 0.00465047;
const DEG = Math.PI / 180;

// The orbit of the O star about the WC star from Thomas et al. 2021 (interferometry and radial velocities),
// sized for Gaia's 1.64 kpc, where its 8.92 mas is 14.6 AU; their masses at that distance, 13.0 and 36.9 suns
const ORBIT: Companion = {
  name: 'O5.5',
  en: 'O5.5',
  period: 2895.0,
  a: 14.63,
  e: 0.8993,
  // the WC star's, as Thomas et al. give it; orbitAt puts the O star opposite
  omega: 227.44,
  t0: 60636.23,
  i: 119.07,
  node: 353.87,
  share: 36.87 / (36.87 + 12.99),
  radiusKm: 0,
  color: '#9fc4ff',
};
// radii from Lau et al. 2023's luminosities and temperatures: 10^6 suns at 57,000 K, 5x10^5 at 36,000 K
const R_WC = 10.3 * R_SUN_AU;
const R_O = 18.2 * R_SUN_AU;
// Han et al. 2022's geometric model: dust forms on the cone where the winds meet, half-opening 40 degrees, as
// the O star runs from 135 degrees before periastron to 135 after, most at the start and end; thickest on the
// cone's trailing side; flying out at the 2,600 km/s Lau et al. 2022 measured with JWST
const CONE = 40 * DEG;
const TURN = 135 * DEG;
const SIGMA_ON = 40 * DEG;
const SIGMA_AROUND = 80 * DEG;
const SPEED = (2600 * 86400) / AU_KM;
// the latest 24 shells, some 180 years of them, of which JWST sees 17
const EPISODES = 24;
const PER_EPISODE = 7000;

const vert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
attribute vec3 aDir;
attribute float aBirth;
uniform float now;
uniform float epoch;
uniform float speed;
uniform float scale;
uniform float pxk;
varying float vAlpha;
void main() {
  float age = now - epoch - aBirth;
  float r = speed * age;
  vec4 mv = modelViewMatrix * vec4(aDir * r, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = 1.6 * scale;
  // the dust cools as it spreads, and shines less: each shell out fainter than the last
  vAlpha = age > 0.0 ? 0.5 * clamp(4000.0 / max(r, 400.0), 0.0, 1.0) * smoothstep(0.0, 200.0, r) : 0.0;
  // a shell only a few pixels across piles its thousands of grains onto them: spread the same light thinner
  float rpx = r * pxk / max(-mv.z, 1e-6);
  vAlpha *= clamp(rpx * rpx / 1600.0, 0.01, 1.0);
  ${LOGDEPTH_VERT}
}
`;

const frag = /* glsl */ `
${LOGDEPTH_FRAG_PARS}
uniform float opacity;
varying float vAlpha;
void main() {
  ${LOGDEPTH_FRAG}
  if (vAlpha < 0.003) discard;
  float d = length(gl_PointCoord - 0.5) * 2.0;
  // false colour, after JWST's picture of it: warm dust glows in infrared light no eye sees
  gl_FragColor = vec4(vec3(1.0, 0.62, 0.3), exp(-d * d * 4.0) * vAlpha * opacity);
  #include <colorspace_fragment>
}
`;

const markVert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
attribute vec3 color;
uniform float size;
varying vec3 vColor;
void main() {
  vColor = color;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = size;
  ${LOGDEPTH_VERT}
}
`;

const markFrag = /* glsl */ `
${LOGDEPTH_FRAG_PARS}
varying vec3 vColor;
void main() {
  ${LOGDEPTH_FRAG}
  float d = length(gl_PointCoord - 0.5) * 2.0;
  gl_FragColor = vec4(vColor, exp(-d * d * 4.0));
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

/** Days after periastron at true anomaly `nu`. */
function timeAt(nu: number) {
  const e = ORBIT.e;
  const E = 2 * Math.atan(Math.sqrt((1 - e) / (1 + e)) * Math.tan(nu / 2));
  return ((E - e * Math.sin(E)) / (2 * Math.PI)) * ORBIT.period;
}

/**
 * WR 140: a Wolf-Rayet star and an O star on a long, very eccentric orbit, whose winds meet in a shock where
 * dust forms for a few months round each periastron, every 7.9 years, and flies off as a shell. The stars move
 * on their orbit and the shells grow with the date.
 */
export class Wr140 {
  readonly id = 'wr-140';
  readonly group = new Group();
  // its clock shows anywhere among the shells; a year a second the newest one can be watched leaving
  readonly clockReach = 3 * AU_PER_LY;
  readonly clockSpeed = 4;
  readonly clockKind = 'orbit' as const;
  private readonly wc: Mesh;
  private readonly o: Mesh;
  private readonly lines: LineLoop[] = [];
  private readonly dust: ShaderMaterial;
  private readonly axes: [Vec, Vec, Vec];
  private readonly marks: Points;
  private readonly markMat: ShaderMaterial;

  constructor(parent: Group, pos: Vec, ra: number, dec: number) {
    this.axes = skyAxes(ra, dec);
    this.group.position.set(...pos);
    parent.add(this.group);
    this.wc = new Mesh(
      new SphereGeometry(R_WC, 32, 16),
      new MeshBasicMaterial({ color: new Color('#cfe0ff') }),
    );
    this.o = new Mesh(
      new SphereGeometry(R_O, 32, 16),
      new MeshBasicMaterial({ color: new Color('#b7ccff') }),
    );
    this.group.add(this.wc, this.o);
    // the stars far too small to see from where the orbit shows: points of light marking them
    const mg = new BufferGeometry();
    mg.setAttribute('position', new BufferAttribute(new Float32Array(6), 3));
    mg.setAttribute('color', new BufferAttribute(new Float32Array([0.8, 0.88, 1, 0.72, 0.8, 1]), 3));
    this.markMat = new ShaderMaterial({
      vertexShader: markVert,
      fragmentShader: markFrag,
      uniforms: { size: { value: 5 } },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    this.marks = new Points(mg, this.markMat);
    this.marks.frustumCulled = false;
    this.group.add(this.marks);

    // each star's own path round their centre of mass, the lighter WC star's the wider
    for (const k of [1 - ORBIT.share, -ORBIT.share]) {
      const ring: number[] = [];
      for (let j = 0; j < 360; j++) {
        ring.push(
          ...this.toEcl(orbitAt(ORBIT, 0, j * DEG))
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

    const r = rng(0x140);
    const gauss = () => Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(2 * Math.PI * r());
    const dirs: number[] = [];
    const births: number[] = [];
    const n = new Vector3();
    const axis = new Vector3();
    const ahead = new Vector3();
    for (let i = 0; i < PER_EPISODE; i++) {
      // where in the orbit: two half-bells, at turn-on and turn-off, falling toward periastron
      let nu = 0;
      do {
        nu = (2 * r() - 1) * TURN;
      } while (r() > Math.exp(-0.5 * ((Math.abs(nu) - TURN) / SIGMA_ON) ** 2));
      axis.copy(this.toEcl(orbitAt(ORBIT, 0, nu))).normalize();
      const next = this.toEcl(orbitAt(ORBIT, 0, nu + 0.01));
      ahead
        .copy(next)
        .sub(this.toEcl(orbitAt(ORBIT, 0, nu)))
        .normalize();
      n.crossVectors(axis, ahead).normalize();
      ahead.crossVectors(n, axis).normalize();
      // round the cone from its trailing edge, opposite the way the O star moves
      const phi = Math.PI + gauss() * SIGMA_AROUND;
      const dir = axis
        .clone()
        .multiplyScalar(Math.cos(CONE))
        .addScaledVector(ahead, Math.sin(CONE) * Math.cos(phi))
        .addScaledVector(n, Math.sin(CONE) * Math.sin(phi));
      // a little scatter, as the clumps JWST sees
      dir.addScaledVector(new Vector3(gauss(), gauss(), gauss()), 0.02).normalize();
      const dt = timeAt(nu);
      for (let k = -EPISODES + 2; k <= 2; k++) {
        dirs.push(dir.x, dir.y, dir.z);
        births.push(k * ORBIT.period + dt);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(dirs.length), 3));
    g.setAttribute('aDir', new BufferAttribute(new Float32Array(dirs), 3));
    g.setAttribute('aBirth', new BufferAttribute(new Float32Array(births), 1));
    this.dust = new ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      uniforms: {
        now: { value: 0 },
        epoch: { value: 0 },
        speed: { value: SPEED },
        scale: { value: 1 },
        pxk: { value: 800 },
        opacity: { value: 1 },
      },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    const pts = new Points(g, this.dust);
    pts.frustumCulled = false;
    this.group.add(pts);
  }

  private toEcl([nn, e, a]: [number, number, number]) {
    const [N, E, A] = this.axes;
    return new Vector3(...[0, 1, 2].map((c) => nn * N[c] + e * E[c] + a * A[c]));
  }

  /** `day` since J2000, the camera's distance from it in AU. */
  update(day: number, camDist: number, pixelRatio: number, orbits: boolean, pxk: number) {
    this.group.visible = camDist < 3000 * AU_PER_LY;
    if (!this.group.visible) {
      return;
    }
    const rel = this.toEcl(orbitAt(ORBIT, day));
    // each about the centre of mass
    this.o.position.copy(rel).multiplyScalar(1 - ORBIT.share);
    this.wc.position.copy(rel).multiplyScalar(-ORBIT.share);
    for (const l of this.lines) {
      l.visible = orbits;
    }
    const u = this.dust.uniforms;
    u.now.value = day;
    // the shells counted from the latest periastron, so however far the clock runs there is always a new one
    // coming and the oldest, by then too faint to see, dropping off
    const t0 = ORBIT.t0 - J2000_MJD;
    u.epoch.value = t0 + Math.floor((day - t0) / ORBIT.period) * ORBIT.period;
    u.scale.value = pixelRatio;
    u.pxk.value = pxk;
    this.marks.geometry.attributes.position.setXYZ(0, ...this.wc.position.toArray());
    this.marks.geometry.attributes.position.setXYZ(1, ...this.o.position.toArray());
    this.marks.geometry.attributes.position.needsUpdate = true;
    this.markMat.uniforms.size.value = 10 * pixelRatio;
  }
}
