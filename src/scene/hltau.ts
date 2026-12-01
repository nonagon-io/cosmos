import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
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
// ALMA Partnership 2015: the rings' mean inclination and position angle, and the dark rings' radii in AU at
// their 140 pc. How deep each gap is was measured only for D1 (46 per cent fainter than B1) and D5 (15 per cent
// fainter than B5); the others are guesses between.
const INCLINATION = 46.72;
const PA = 138.02;
const GAPS: [number, number][] = [
  [13.2, 0.46],
  [32.3, 0.32],
  [42, 0.25],
  [50, 0.25],
  [64.2, 0.15],
  [73.7, 0.25],
  [91, 0.35],
];
const OUTER = 140;
// absolute magnitude from V = 15.1 at 140 pc, dimmed as it is by the dust in front of it
const MV = 9.4;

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
uniform float gaps[${GAPS.length * 2}];
uniform float opacity;
varying vec2 vPos;
void main() {
  ${LOGDEPTH_FRAG}
  float r = length(vPos);
  // a bright core, then dust thinning outward to an edge past 100 AU
  float i = 0.9 * exp(-r * r / 9.0) + 0.8 * pow(max(r, 2.0) / 10.0, -0.8);
  i *= 1.0 - smoothstep(85.0, 125.0, r);
  for (int k = 0; k < ${GAPS.length}; k++) {
    float d = (r - gaps[2 * k]) / 2.6;
    i *= 1.0 - gaps[2 * k + 1] * 1.2 * exp(-0.5 * d * d);
  }
  i = max(i, 0.0);
  // false colour, as ALMA's own picture: millimetre light no eye sees
  vec3 c = mix(vec3(0.45, 0.07, 0.02), vec3(1.0, 0.55, 0.18), smoothstep(0.0, 0.6, i));
  c = mix(c, vec3(1.0, 0.92, 0.72), smoothstep(0.8, 1.8, i));
  gl_FragColor = vec4(c, smoothstep(0.0, 0.25, i) * opacity);
  #include <colorspace_fragment>
}
`;

/**
 * HL Tauri: a star less than a million years old in the disk of dust and gas it formed from, seen by ALMA in
 * 2014 with dark rings in it, perhaps where planets are forming. The disk is drawn from ALMA's millimetre
 * picture, in its false colours; seen from far off it is a faint point of light.
 */
export class HlTau {
  readonly id = 'hl-tau';
  readonly group = new Group();
  private readonly disk: Mesh;
  private readonly point: Points;
  private readonly axes: [Vec, Vec, Vec];

  constructor(parent: Group, pos: Vec, ra: number, dec: number) {
    this.axes = skyAxes(ra, dec);
    this.group.position.set(...pos);
    parent.add(this.group);
    const gaps = GAPS.flat();
    this.disk = new Mesh(
      new RingGeometry(0.3, OUTER, 512, 64),
      new ShaderMaterial({
        vertexShader: diskVert,
        fragmentShader: diskFrag,
        uniforms: { gaps: { value: gaps }, opacity: { value: 1 } },
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        blending: AdditiveBlending,
      }),
    );
    // the disk's plane: its major axis along the position angle on the sky, tilted by the inclination about it;
    // which side of it is nearer us is not known from the dust
    const [N, E, A] = this.axes.map((v) => new Vector3(...v));
    const major = N.clone()
      .multiplyScalar(Math.cos(PA * DEG))
      .addScaledVector(E, Math.sin(PA * DEG));
    const minor = N.clone()
      .multiplyScalar(-Math.sin(PA * DEG))
      .addScaledVector(E, Math.cos(PA * DEG));
    const i = INCLINATION * DEG;
    const y = minor.multiplyScalar(Math.cos(i)).addScaledVector(A, Math.sin(i));
    const normal = new Vector3().crossVectors(major, y);
    this.disk.matrixAutoUpdate = false;
    this.disk.matrix.makeBasis(major, y, normal);
    this.group.add(this.disk);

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

  /** `camDist` the camera from the star in AU, `pxPerAu` there. */
  update(camDist: number, pxPerAu: number, pixelRatio: number, exposure: number) {
    // far enough that the point fades in below what shows, rather than popping up
    this.group.visible = camDist < 100 * AU_PER_LY;
    if (!this.group.visible) {
      return;
    }
    // the disk takes over from the point once it is a few pixels across
    const px = 2 * 100 * pxPerAu * pixelRatio;
    const shown = smooth((px - 2) / 8);
    (this.disk.material as ShaderMaterial).uniforms.opacity.value = shown;
    this.disk.visible = shown > 0.001;
    const u = (this.point.material as ShaderMaterial).uniforms;
    // and the point goes only once the disk is there to take its place
    u.mv.value = MV - exposure + 12 * smooth((px - 8) / 24);
    u.scale.value = pixelRatio;
  }
}

function smooth(x: number) {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}
