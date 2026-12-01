import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  LineBasicMaterial,
  LineLoop,
  Mesh,
  MeshBasicMaterial,
  Points,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import type { Vec } from '../astro/kepler';
import { LOGDEPTH_FRAG, LOGDEPTH_FRAG_PARS, LOGDEPTH_VERT, LOGDEPTH_VERT_PARS } from './glsl';
import { skyAxes } from './hole';
import { type Companion, orbitAt } from './pulsar';
import { POINT_FRAG, POINT_VERT } from './sn1987a';
import { AU_PER_LY } from './stars';

const AU_KM = 1.495978707e8;
const R_SUN_AU = 0.00465047;
const R_EARTH_KM = 6371;
const DEG = Math.PI / 180;
// BJD - 2,450,000 to MJD
const BJD_TO_MJD = 49999.5;

// Agol et al. 2021: the star's radius and Teff, the planets' periods, transit times, sizes and orbits. The
// eccentricities, under 0.01, are left out. Inclinations are theirs; which way the orbits lie on the sky is
// not known, so they share one made-up node.
const R_STAR = 0.1192 * R_SUN_AU;
const LUMINOSITY = 0.000553;
// absolute visual magnitude, from V = 18.8 at Gaia's distance: a red dwarf this cool gives out little visible light
const MV = 18.3;
const NODE = 0;
const PLANETS: [string, number, number, number, number, number, string][] = [
  // name, period (d), transit time (BJD - 2,450,000), radius (Earths), a (AU), inclination, colour (made up)
  ['b', 1.510826, 7257.55044, 1.116, 0.01154, 89.728, '#b98f74'],
  ['c', 2.421937, 7258.58728, 1.097, 0.0158, 89.778, '#c2a184'],
  ['d', 4.049219, 7257.06768, 0.788, 0.02227, 89.896, '#a9b4b8'],
  ['e', 6.101013, 7257.82771, 0.92, 0.02925, 89.793, '#8fa9c4'],
  ['f', 9.20754, 7257.07426, 1.045, 0.03849, 89.74, '#a7bfd6'],
  ['g', 12.352446, 7257.71462, 1.129, 0.04683, 89.742, '#c6d3df'],
  ['h', 18.772866, 7249.60676, 0.755, 0.06189, 89.805, '#d9dde3'],
];
// the conservative habitable zone, Kopparapu et al. 2013's runaway and maximum greenhouse limits for a star
// this cool: 0.91 and 0.22 times the light Earth gets
const HZ_IN = Math.sqrt(LUMINOSITY / 0.91);
const HZ_OUT = Math.sqrt(LUMINOSITY / 0.22);

const orbitOf = ([name, period, t0, radius, a, i, color]: (typeof PLANETS)[number]): Companion => ({
  name: `TRAPPIST-1${name}`,
  en: `TRAPPIST-1${name}`,
  period,
  a,
  e: 0,
  // orbitAt puts the companion at 270 degrees past the node, in front of the star, at t0: a transit
  omega: 90,
  t0: t0 + BJD_TO_MJD,
  i,
  node: NODE,
  share: 0,
  radiusKm: radius * R_EARTH_KM,
  color,
});

const starVert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
varying vec3 vNormal;
void main() {
  vNormal = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  ${LOGDEPTH_VERT}
}
`;

// a 2,570 K star, darker and redder toward its edge
const starFrag = /* glsl */ `
${LOGDEPTH_FRAG_PARS}
varying vec3 vNormal;
void main() {
  ${LOGDEPTH_FRAG}
  float mu = clamp(normalize(vNormal).z, 0.0, 1.0);
  float l = 1.0 - 0.6 * (1.0 - mu) - 0.25 * (1.0 - mu) * (1.0 - mu);
  gl_FragColor = vec4(mix(vec3(0.35, 0.04, 0.01), vec3(1.0, 0.36, 0.1), l) * (0.4 + 0.6 * l), 1.0);
  #include <colorspace_fragment>
}
`;

const planetVert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
varying vec3 vNormal;
void main() {
  vNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  ${LOGDEPTH_VERT}
}
`;

const planetFrag = /* glsl */ `
${LOGDEPTH_FRAG_PARS}
uniform vec3 color;
uniform vec3 toStar;
varying vec3 vNormal;
void main() {
  ${LOGDEPTH_FRAG}
  // lit by the red star on one side; a little light on the night side so the disc still shows
  float l = max(dot(normalize(vNormal), toStar), 0.0);
  gl_FragColor = vec4(color * vec3(1.0, 0.72, 0.55) * (0.04 + 0.96 * l), 1.0);
  #include <colorspace_fragment>
}
`;

const markVert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
attribute vec3 color;
attribute float alpha;
uniform float size;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vColor = color;
  vAlpha = alpha;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = size;
  ${LOGDEPTH_VERT}
}
`;

const markFrag = /* glsl */ `
${LOGDEPTH_FRAG_PARS}
varying vec3 vColor;
varying float vAlpha;
void main() {
  ${LOGDEPTH_FRAG}
  float d = length(gl_PointCoord - 0.5) * 2.0;
  gl_FragColor = vec4(vColor, exp(-d * d * 4.0) * vAlpha);
  #include <colorspace_fragment>
}
`;

interface Planet {
  c: Companion;
  body: Mesh;
  mat: ShaderMaterial;
  line: LineLoop;
}

/**
 * TRAPPIST-1: an ultracool red dwarf, hardly bigger than Jupiter, with seven Earth-sized planets all closer to
 * it than Mercury is to the Sun. They go round on the clock, timed so that each crosses the star, seen from
 * Earth, when it was seen to.
 */
export class Trappist1 {
  readonly id = 'trappist-1';
  readonly group = new Group();
  readonly clockReach = 20;
  readonly clockSpeed = 1;
  readonly clockKind = 'orbit' as const;
  private readonly axes: [Vec, Vec, Vec];
  private readonly star: Mesh;
  private readonly planets: Planet[] = [];
  private readonly marks: Points;
  private readonly markMat: ShaderMaterial;
  private readonly lineMat = new LineBasicMaterial({ color: 0x8aa0c8, transparent: true, opacity: 0.4 });
  private readonly zone: Mesh;
  // the star as a point of light, from far off until its disc shows
  private readonly point: Points;
  private visibleLabels = false;
  // where on the band its name goes: the side nearest the camera, so the name isn't behind the star
  private readonly zoneAt = new Vector3();
  /** across the orbits from above, not along them as from Earth, where they would lie on one line */
  readonly normal: Vector3;

  constructor(parent: Group, pos: Vec, ra: number, dec: number) {
    this.axes = skyAxes(ra, dec);
    this.group.position.set(...pos);
    parent.add(this.group);
    this.star = new Mesh(
      new SphereGeometry(R_STAR, 48, 24),
      new ShaderMaterial({ vertexShader: starVert, fragmentShader: starFrag }),
    );
    this.group.add(this.star);
    const pg = new BufferGeometry();
    pg.setAttribute('position', new BufferAttribute(new Float32Array(3), 3));
    this.point = new Points(
      pg,
      new ShaderMaterial({
        vertexShader: POINT_VERT,
        fragmentShader: POINT_FRAG,
        uniforms: { mv: { value: MV }, scale: { value: 1 }, color: { value: new Color('#ffad78') } },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    );
    this.point.frustumCulled = false;
    this.group.add(this.point);

    for (const p of PLANETS) {
      const c = orbitOf(p);
      const mat = new ShaderMaterial({
        vertexShader: planetVert,
        fragmentShader: planetFrag,
        uniforms: { color: { value: new Color(c.color) }, toStar: { value: new Vector3(1, 0, 0) } },
      });
      const body = new Mesh(new SphereGeometry(c.radiusKm / AU_KM, 32, 16), mat);
      const ring: number[] = [];
      for (let j = 0; j < 360; j++) {
        ring.push(...this.toEcl(orbitAt(c, 0, j * DEG)).toArray());
      }
      const lg = new BufferGeometry();
      lg.setAttribute('position', new BufferAttribute(new Float32Array(ring), 3));
      const line = new LineLoop(lg, this.lineMat);
      line.frustumCulled = false;
      this.group.add(body, line);
      this.planets.push({ c, body, mat, line });
    }

    // the planets' plane, from the outermost orbit
    const h = this.planets[this.planets.length - 1].c;
    const x = this.toEcl(orbitAt(h, 0, 0)).normalize();
    const y = this.toEcl(orbitAt(h, 0, 90 * DEG)).normalize();
    this.normal = new Vector3().crossVectors(x, y).normalize();
    this.zone = new Mesh(
      new RingGeometry(HZ_IN, HZ_OUT, 160, 1),
      new MeshBasicMaterial({
        color: '#5fcf8a',
        transparent: true,
        opacity: 0.1,
        side: DoubleSide,
        depthWrite: false,
      }),
    );
    this.zone.matrixAutoUpdate = false;
    this.zone.matrix.makeBasis(x, new Vector3().crossVectors(this.normal, x), this.normal);
    this.group.add(this.zone);

    // star and planets far too small to see from where the orbits show: points of light marking them
    const n = PLANETS.length + 1;
    const mg = new BufferGeometry();
    mg.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3));
    const colors = [new Color('#ff9a5c'), ...this.planets.map((p) => new Color(p.c.color))];
    mg.setAttribute(
      'color',
      new BufferAttribute(new Float32Array(colors.flatMap((c) => [c.r, c.g, c.b])), 3),
    );
    mg.setAttribute('alpha', new BufferAttribute(new Float32Array(n).fill(1), 1));
    this.markMat = new ShaderMaterial({
      vertexShader: markVert,
      fragmentShader: markFrag,
      uniforms: { size: { value: 6 } },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    this.marks = new Points(mg, this.markMat);
    this.marks.frustumCulled = false;
    this.group.add(this.marks);
  }

  private toEcl([nn, e, a]: [number, number, number]) {
    const [N, E, A] = this.axes;
    return new Vector3(...[0, 1, 2].map((c) => nn * N[c] + e * E[c] + a * A[c]));
  }

  /** The way the camera looks at it: from our side, but 30 degrees above the orbits' plane. */
  look(): Vec {
    const a = this.axes[2];
    const up = this.normal;
    const k = Math.cos(30 * DEG);
    const s = Math.sin(30 * DEG);
    return [k * a[0] - s * up.x, k * a[1] - s * up.y, k * a[2] - s * up.z];
  }

  /** `day` since J2000; `toCam` the camera from the star, in AU; `pxPerAu` at a distance. */
  update(
    day: number,
    toCam: Vec,
    pxPerAu: (d: number) => number,
    pixelRatio: number,
    orbits: boolean,
    zone: boolean,
    exposure: number,
  ) {
    const camDist = Math.hypot(...toCam);
    this.group.visible = camDist < AU_PER_LY;
    if (!this.group.visible) {
      this.visibleLabels = false;
      return;
    }
    const pos = this.marks.geometry.attributes.position as BufferAttribute;
    const alpha = this.marks.geometry.attributes.alpha as BufferAttribute;
    const starPx = 2 * R_STAR * pxPerAu(camDist) * pixelRatio;
    alpha.setX(0, 0);
    const pu = (this.point.material as ShaderMaterial).uniforms;
    pu.mv.value = MV - exposure + 12 * smooth((starPx - 2) / 4);
    pu.scale.value = pixelRatio;
    const orbitPx = 2 * PLANETS[PLANETS.length - 1][4] * pxPerAu(camDist) * pixelRatio;
    const open = smooth((orbitPx - 8) / 22);
    for (const [k, p] of this.planets.entries()) {
      const at = this.toEcl(orbitAt(p.c, day));
      p.body.position.copy(at);
      p.mat.uniforms.toStar.value.copy(at).negate().normalize();
      pos.setXYZ(k + 1, at.x, at.y, at.z);
      const d = Math.hypot(toCam[0] - at.x, toCam[1] - at.y, toCam[2] - at.z);
      const px = (2 * p.c.radiusKm * pxPerAu(d) * pixelRatio) / AU_KM;
      // seen from far off, the planets crowd onto the star; they show once their orbits open out
      alpha.setX(k + 1, open * (1 - smooth((px - 2) / 4)));
      p.line.visible = orbits;
    }
    pos.needsUpdate = true;
    alpha.needsUpdate = true;
    this.markMat.uniforms.size.value = 7 * pixelRatio;
    this.lineMat.opacity = 0.4 * open;
    this.zone.visible = zone;
    const c = new Vector3(...toCam);
    c.addScaledVector(this.normal, -c.dot(this.normal));
    if (c.lengthSq() > 0) {
      this.zoneAt.copy(c.normalize()).multiplyScalar((HZ_IN + HZ_OUT) / 2);
    }
    (this.zone.material as MeshBasicMaterial).opacity = 0.1 * open;
    this.visibleLabels = orbitPx > 60;
  }

  /** Names for the planets and, if `zoneName`, the habitable zone, placed from `focus`: added to where the
   * system is, they would lose the km. */
  labels(focus: Vec, zoneName?: string): { id: string; text: string; rel: Vec; color: string }[] {
    if (!this.visibleLabels) {
      return [];
    }
    const g = this.group.position;
    const zone = zoneName
      ? [
          {
            id: `${this.id}:zone`,
            text: zoneName,
            rel: [
              g.x - focus[0] + this.zoneAt.x,
              g.y - focus[1] + this.zoneAt.y,
              g.z - focus[2] + this.zoneAt.z,
            ] as Vec,
            color: '#7fd9a0',
          },
        ]
      : [];
    return [
      ...zone,
      ...this.planets.map((p, i) => ({
        id: `${this.id}:${i}`,
        text: PLANETS[i][0],
        rel: [
          g.x - focus[0] + p.body.position.x,
          g.y - focus[1] + p.body.position.y,
          g.z - focus[2] + p.body.position.z,
        ] as Vec,
        color: p.c.color,
      })),
    ];
  }
}

function smooth(x: number) {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}
