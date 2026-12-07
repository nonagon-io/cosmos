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
  Quaternion,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import type { Vec } from '../astro/kepler';
import { type Belt, debrisMesh } from './debris';
import { type DustDisk, dustDepth, dustHides, dustMesh, lightDust } from './dustdisk';
import { LOGDEPTH_FRAG, LOGDEPTH_FRAG_PARS, LOGDEPTH_VERT, LOGDEPTH_VERT_PARS } from './glsl';
import { skyAxes } from './hole';
import { hidden } from './lightcurves';
import { type Companion, orbitAt } from './pulsar';
import { POINT_FRAG, POINT_VERT } from './sn1987a';
import { AU_PER_LY } from './stars';

const AU_KM = 1.495978707e8;
const DEG = Math.PI / 180;

/** A star and the planets known round it. */
export interface SystemSpec {
  id: string;
  /** the star's radius in AU, and its colour at the centre of its disc and at the edge, linear */
  starRadius: number;
  starCentre: [number, number, number];
  starEdge: [number, number, number];
  /** the colour of its light on the planets, linear */
  light: [number, number, number];
  /** its absolute visual magnitude, to draw it as a point of light from afar; any point the star catalogue has
   * for it is taken out */
  mv?: number;
  pointColor?: string;
  planets: { letter: string; orbit: Companion }[];
  /** a habitable zone, inner and outer edge in AU */
  zone?: [number, number];
  /** belts of dust in the planets' plane, round a star of `mass` suns */
  debris?: { mass: number; belts: Belt[] };
  /** a second star the first goes round with, the planets circling both: its orbit (its share of the pair's
   * mass setting how far the first swings the other way), radius in AU and colours as the first's */
  pair?: {
    orbit: Companion;
    radius: number;
    centre: [number, number, number];
    edge: [number, number, number];
    /** Each star's path round their centre of mass drawn, with the planets' orbits, and the first named A. */
    paths?: boolean;
    /** Its own absolute visual magnitude and colour, for a pair wide enough to be seen as two points of light;
     * the first's `mv` is then the first's alone. */
    mv?: number;
    pointColor?: string;
    /** A thick, dark disk of dust round it, in the orbits' plane. */
    disk?: DustDisk;
  };
  /** a star far out round the system's centre of mass that is drawn as a system of its own (`wideId`): its orbit,
   * as a line, and that system moved along it from where it is at J2000 */
  wide?: Companion;
  wideId?: string;
  /** a third star going round the pair's centre of mass, which swings the other way: its orbit (its share of all
   * three's mass), radius in AU, colours, absolute visual magnitude and colour as the pair's */
  third?: {
    orbit: Companion;
    radius: number;
    centre: [number, number, number];
    edge: [number, number, number];
    mv: number;
    pointColor: string;
  };
  /** its own way through space: proper motion in mas a year (RA's times cos dec), radial velocity in km/s, and
   * the epoch they and its place are given at, in days from J2000 */
  motion?: { pmRa: number; pmDec: number; rv: number; epoch: number };
  /** the clock's speeds, if not an orbit's of years: an eclipsing pair's of hours and days */
  clockKind?: 'orbit' | 'eclipse' | 'giant';
  /** the plane, for a system with no planets to take it from: inclination, node and the argument of periapsis
   * of its eccentric belts, in degrees as for an orbit */
  plane?: { i: number; node: number; omega: number };
  clockSpeed: number;
  /** how far out its clock shows, in AU */
  clockReach: number;
  /** how far above the orbits' plane the camera looks from, in degrees */
  lookAbove: number;
  /** nearer than this, in AU, the camera looks along our own line of sight, so what passes in front of a star
   * close by is seen to cover it as it does from Earth */
  earthWithin?: number;
}

const starVert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
varying vec3 vNormal;
void main() {
  vNormal = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  ${LOGDEPTH_VERT}
}
`;

// darker and redder toward the edge of its disc
const starFrag = /* glsl */ `
${LOGDEPTH_FRAG_PARS}
uniform vec3 centre;
uniform vec3 edge;
varying vec3 vNormal;
void main() {
  ${LOGDEPTH_FRAG}
  float mu = clamp(normalize(vNormal).z, 0.0, 1.0);
  float l = 1.0 - 0.6 * (1.0 - mu) - 0.25 * (1.0 - mu) * (1.0 - mu);
  gl_FragColor = vec4(mix(edge, centre, l) * (0.4 + 0.6 * l), 1.0);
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
uniform vec3 light;
uniform vec3 toStar;
varying vec3 vNormal;
void main() {
  ${LOGDEPTH_FRAG}
  // lit by its star on one side; a little light on the night side so the disc still shows
  float l = max(dot(normalize(vNormal), toStar), 0.0);
  gl_FragColor = vec4(color * light * (0.04 + 0.96 * l), 1.0);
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
  letter: string;
  c: Companion;
  body: Mesh;
  mat: ShaderMaterial;
  line: LineLoop;
}

// an orbit standing for a plane: only its tilt and turn are used
const PLANE: Companion = {
  name: '',
  en: '',
  period: 1,
  a: 1,
  e: 0,
  omega: 0,
  t0: 0,
  i: 0,
  node: 0,
  share: 0,
  radiusKm: 0,
  color: '#000000',
};

/** A star with its planets going round on the clock, their orbits, and a habitable zone if it has one. */
export class PlanetSystem {
  readonly id: string;
  readonly group = new Group();
  readonly clockReach: number;
  readonly clockSpeed: number;
  readonly clockKind: 'orbit' | 'eclipse' | 'giant';
  readonly spec: SystemSpec;
  private readonly axes: [Vec, Vec, Vec];
  private readonly planets: Planet[] = [];
  private readonly marks: Points;
  private readonly markMat: ShaderMaterial;
  private readonly lineMat = new LineBasicMaterial({ color: 0x8aa0c8, transparent: true, opacity: 0.4 });
  // the wide orbit opens out much further off than the rest
  private readonly wideMat = this.lineMat.clone();
  private readonly zone?: Mesh;
  private readonly star: Mesh;
  private readonly star2?: Mesh;
  private readonly star3?: Mesh;
  private readonly disk?: Mesh;
  private readonly point3?: Points;
  // the pair's own paths, which go round with the pair when a third star swings it
  private readonly innerPaths: LineLoop[] = [];
  private readonly pairPaths: LineLoop[] = [];
  private readonly debris?: Mesh;
  // the star as a point of light, from far off until its disc shows
  private readonly point?: Points;
  private readonly point2?: Points;
  private readonly widest: number;
  private visibleLabels = false;
  // where on the band its name goes: the side nearest the camera, so the name isn't behind the star
  private readonly zoneAt = new Vector3();
  /** across the orbits from above */
  readonly normal: Vector3;

  /** How far it has gone on its own way through space at `day`, from where it is at its motion's epoch, AU. */
  drift(day: number, pos: Vec): Vec {
    const m = this.spec.motion;
    if (!m) {
      return [0, 0, 0];
    }
    const [N, E, A] = this.axes;
    const pc = Math.hypot(...pos) / 206264.806;
    const years = (day - m.epoch) / 365.25;
    // a milliarcsecond a year at a parsec is a thousandth of an AU a year; a km/s is 0.2109 AU a year
    const n = (m.pmDec / 1000) * pc * years;
    const e = (m.pmRa / 1000) * pc * years;
    const a = m.rv * 0.210945 * years;
    return [0, 1, 2].map((k) => N[k] * n + E[k] * e + A[k] * a) as Vec;
  }

  constructor(parent: Group, pos: Vec, ra: number, dec: number, spec: SystemSpec) {
    this.spec = spec;
    this.id = spec.id;
    this.clockReach = spec.clockReach;
    this.clockSpeed = spec.clockSpeed;
    this.clockKind = spec.clockKind ?? 'orbit';
    this.axes = skyAxes(ra, dec);
    this.group.position.set(...pos);
    parent.add(this.group);
    const star = (radius: number, centre: [number, number, number], edge: [number, number, number]) =>
      new Mesh(
        new SphereGeometry(radius, 48, 24),
        new ShaderMaterial({
          vertexShader: starVert,
          fragmentShader: starFrag,
          uniforms: { centre: { value: centre }, edge: { value: edge } },
        }),
      );
    this.star = star(spec.starRadius, spec.starCentre, spec.starEdge);
    this.group.add(this.star);
    if (spec.pair) {
      this.star2 = star(spec.pair.radius, spec.pair.centre, spec.pair.edge);
      this.group.add(this.star2);
      if (spec.pair.paths) {
        const k = spec.pair.orbit.share;
        for (const f of [-k, 1 - k]) {
          const ring: number[] = [];
          for (let j = 0; j < 720; j++) {
            ring.push(
              ...this.toEcl(orbitAt(spec.pair.orbit, 0, j * 0.5 * DEG))
                .multiplyScalar(f)
                .toArray(),
            );
          }
          const lg = new BufferGeometry();
          lg.setAttribute('position', new BufferAttribute(new Float32Array(ring), 3));
          const line = new LineLoop(lg, this.lineMat);
          line.frustumCulled = false;
          this.group.add(line);
          this.pairPaths.push(line);
          this.innerPaths.push(line);
        }
      }
    }
    if (spec.third) {
      this.star3 = star(spec.third.radius, spec.third.centre, spec.third.edge);
      this.group.add(this.star3);
      const k = spec.third.orbit.share;
      for (const f of [-k, 1 - k]) {
        const ring: number[] = [];
        for (let j = 0; j < 720; j++) {
          ring.push(
            ...this.toEcl(orbitAt(spec.third.orbit, 0, j * 0.5 * DEG))
              .multiplyScalar(f)
              .toArray(),
          );
        }
        const lg = new BufferGeometry();
        lg.setAttribute('position', new BufferAttribute(new Float32Array(ring), 3));
        const line = new LineLoop(lg, this.lineMat);
        line.frustumCulled = false;
        this.group.add(line);
        this.pairPaths.push(line);
      }
    }
    const point = (mv: number, color: string) => {
      const pg = new BufferGeometry();
      pg.setAttribute('position', new BufferAttribute(new Float32Array(3), 3));
      const p = new Points(
        pg,
        new ShaderMaterial({
          vertexShader: POINT_VERT,
          fragmentShader: POINT_FRAG,
          uniforms: {
            mv: { value: mv },
            scale: { value: 1 },
            fade: { value: 0 },
            color: { value: new Color(color) },
          },
          transparent: true,
          depthWrite: false,
          // at the star's centre, inside its own sphere, which would hide the middle of the glow
          depthTest: false,
          blending: AdditiveBlending,
        }),
      );
      p.frustumCulled = false;
      this.group.add(p);
      return p;
    };
    if (spec.mv !== undefined) {
      this.point = point(spec.mv, spec.pointColor ?? '#ffffff');
    }
    if (spec.pair?.mv !== undefined) {
      this.point2 = point(spec.pair.mv, spec.pair.pointColor ?? '#ffffff');
    }
    if (spec.third) {
      this.point3 = point(spec.third.mv, spec.third.pointColor);
    }

    for (const { letter, orbit: c } of spec.planets) {
      const mat = new ShaderMaterial({
        vertexShader: planetVert,
        fragmentShader: planetFrag,
        uniforms: {
          color: { value: new Color(c.color) },
          light: { value: spec.light },
          toStar: { value: new Vector3(1, 0, 0) },
        },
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
      this.planets.push({ letter, c, body, mat, line });
    }
    if (spec.wide) {
      const ring: number[] = [];
      for (let j = 0; j < 1440; j++) {
        ring.push(...this.toEcl(orbitAt(spec.wide, 0, j * 0.25 * DEG)).toArray());
      }
      const lg = new BufferGeometry();
      lg.setAttribute('position', new BufferAttribute(new Float32Array(ring), 3));
      const line = new LineLoop(lg, this.wideMat);
      line.frustumCulled = false;
      this.group.add(line);
      this.pairPaths.push(line);
    }
    const po = spec.pair?.paths ? spec.pair.orbit : null;
    const to = spec.third?.orbit;
    this.widest = Math.max(
      po ? po.a * (1 + po.e) * Math.max(po.share, 1 - po.share) : 0,
      to ? to.a * (1 + to.e) * Math.max(to.share, 1 - to.share) : 0,
      ...this.planets.map((p) => p.c.a * (1 + p.c.e)),
      ...(spec.debris?.belts.map((b) => b.peak[1]) ?? []),
    );

    // the planets' plane, from the outermost orbit
    const h: Companion = spec.plane
      ? { ...PLANE, i: spec.plane.i, node: spec.plane.node, omega: spec.plane.omega - 180 }
      : this.planets.reduce((a, b) => (b.c.a > a.c.a ? b : a)).c;
    const x = this.toEcl(orbitAt(h, 0, 0)).normalize();
    const y = this.toEcl(orbitAt(h, 0, 90 * DEG)).normalize();
    this.normal = new Vector3().crossVectors(x, y).normalize();
    const dk = spec.pair?.disk;
    if (dk) {
      this.disk = dustMesh(dk);
      this.disk.quaternion.copy(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), this.normal));
      this.group.add(this.disk);
    }
    if (spec.zone) {
      this.zone = new Mesh(
        new RingGeometry(spec.zone[0], spec.zone[1], 160, 1),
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
    }

    if (spec.debris) {
      this.debris = debrisMesh(
        spec.debris.belts,
        spec.debris.mass,
        x,
        new Vector3().crossVectors(this.normal, x),
        this.normal,
      );
      this.group.add(this.debris);
    }

    // the planets far too small to see from where the orbits show: points of light marking them
    const n = this.planets.length;
    const mg = new BufferGeometry();
    mg.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3));
    const colors = this.planets.map((p) => new Color(p.c.color));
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

  /** How far the wide star has moved along its orbit on `day` since J2000, in AU. */
  get wideId() {
    return this.spec.wideId;
  }

  wideMoved(day: number): Vec {
    const w = this.spec.wide;
    if (!w) {
      return [0, 0, 0];
    }
    return this.toEcl(orbitAt(w, day))
      .sub(this.toEcl(orbitAt(w, 0)))
      .toArray() as Vec;
  }

  /**
   * Where the pair's centre of mass is on `day`, swung round by a third star, and how many days late its light
   * reaches us for being further off than the centre of all three: the pair's clock as we see it runs that late.
   */
  pairCentre(day: number) {
    const th = this.spec.third;
    if (!th) {
      return { ecl: new Vector3(), late: 0 };
    }
    const rel = orbitAt(th.orbit, day);
    // light crosses an AU in 499.005 seconds
    return {
      ecl: this.toEcl(rel).multiplyScalar(-th.orbit.share),
      late: (-th.orbit.share * rel[2] * 499.005) / 86400,
    };
  }

  /** Where the first star is on `day`, from the system's centre of mass. */
  primaryAt(day: number) {
    const mid = this.pairCentre(day);
    const p = this.spec.pair;
    if (!p) {
      return mid.ecl;
    }
    return this.toEcl(orbitAt(p.orbit, day - mid.late))
      .multiplyScalar(-p.orbit.share)
      .add(mid.ecl);
  }

  /** The way the camera looks at it from `distance` AU: from our side, but `lookAbove` degrees above the orbits'
   * plane. */
  look(distance = Number.POSITIVE_INFINITY): Vec {
    const a = this.axes[2];
    const up = this.normal;
    const above = distance <= (this.spec.earthWithin ?? 0) ? 0 : this.spec.lookAbove;
    const k = Math.cos(above * DEG);
    const s = Math.sin(above * DEG);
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
    const glow = (p: Points | undefined, absMag: number | undefined, radius: number) => {
      if (!p) {
        return;
      }
      const starPx = 2 * radius * pxPerAu(camDist) * pixelRatio;
      const pu = (p.material as ShaderMaterial).uniforms;
      const mv = (absMag ?? 0) - exposure;
      pu.mv.value = mv;
      pu.scale.value = pixelRatio;
      pu.fade.value = pointFade(mv, camDist, starPx, pixelRatio);
    };
    glow(this.point, this.spec.mv, this.spec.starRadius);
    glow(this.point2, this.spec.pair?.mv, this.spec.pair?.radius ?? 0);
    glow(this.point3, this.spec.third?.mv, this.spec.third?.radius ?? 0);
    // the point of light stands for the star in the sky from anywhere; the rest only from close by
    const near = camDist < AU_PER_LY;
    for (const c of this.group.children) {
      c.visible = near || c === this.point || c === this.point2 || c === this.point3;
    }
    if (!near) {
      this.visibleLabels = false;
      return;
    }
    const mid = this.pairCentre(day);
    if (this.star3 && this.spec.third) {
      const rel = this.toEcl(orbitAt(this.spec.third.orbit, day));
      this.star3.position.copy(rel).multiplyScalar(1 - this.spec.third.orbit.share);
      this.point3?.position.copy(this.star3.position);
      for (const l of this.innerPaths) {
        l.position.copy(mid.ecl);
      }
    }
    if (this.star2 && this.spec.pair) {
      const rel = this.toEcl(orbitAt(this.spec.pair.orbit, day - mid.late));
      const k = this.spec.pair.orbit.share;
      this.star.position.copy(rel).multiplyScalar(-k).add(mid.ecl);
      this.star2.position
        .copy(rel)
        .multiplyScalar(1 - k)
        .add(mid.ecl);
      this.point?.position.copy(this.star.position);
      this.point2?.position.copy(this.star2.position);
      if (this.disk && this.point) {
        // just in front of the star, so the dust in front of it is drawn over its glow, nearer the camera
        const out = new Vector3(...toCam).sub(this.star.position);
        this.point.position.addScaledVector(out.normalize(), this.spec.starRadius * 1.02);
      }
      if (this.disk) {
        this.disk.position.copy(this.star2.position);
        this.disk.updateMatrixWorld();
        lightDust(this.disk, this.star.position);
      }
    }
    const pos = this.marks.geometry.attributes.position as BufferAttribute;
    const alpha = this.marks.geometry.attributes.alpha as BufferAttribute;
    const orbitPx = 2 * this.widest * pxPerAu(camDist) * pixelRatio;
    const open = smooth((orbitPx - 8) / 22);
    for (const [k, p] of this.planets.entries()) {
      const at = this.toEcl(orbitAt(p.c, day));
      p.body.position.copy(at);
      p.mat.uniforms.toStar.value.copy(at).negate().normalize();
      pos.setXYZ(k, at.x, at.y, at.z);
      const d = Math.hypot(toCam[0] - at.x, toCam[1] - at.y, toCam[2] - at.z);
      const px = (2 * p.c.radiusKm * pxPerAu(d) * pixelRatio) / AU_KM;
      // seen from far off, the planets crowd onto the star; they show once their orbits open out
      alpha.setX(k, open * (1 - smooth((px - 2) / 4)));
      p.line.visible = orbits;
    }
    for (const l of this.pairPaths) {
      l.visible = orbits;
    }
    // a point of light is drawn over everything, so one star passing in front of the other dims it by as much of
    // its disc as it covers from here
    if (this.star2 && this.spec.pair) {
      const cam = new Vector3(...toCam);
      const cover = (back: Mesh, rBack: number, front: Mesh, rFront: number) => {
        const toBack = cam.clone().sub(back.position);
        const toFront = cam.clone().sub(front.position);
        const lb = toBack.length();
        const lf = toFront.length();
        if (lf >= lb) {
          return 0;
        }
        // the nearer star's disc scaled out to the further one's distance
        const sep = toFront
          .clone()
          .multiplyScalar(lb / lf)
          .sub(toBack)
          .length();
        return hidden(sep, rBack, (rFront * lb) / lf, 0.5);
      };
      const a = cover(this.star, this.spec.starRadius, this.star2, this.spec.pair.radius);
      const b = cover(this.star2, this.spec.pair.radius, this.star, this.spec.starRadius);
      const dk = this.spec.pair.disk;
      const v = (w: Vector3) => w.toArray() as [number, number, number];
      // the dust in front dims each star's glow; close enough to see the dust, it is drawn over the glow instead
      const far = dk ? 1 - smooth((2 * dk.radius * pxPerAu(camDist) * pixelRatio - 4) / 40) : 0;
      const d = dk
        ? far *
          dustHides(
            dk,
            v(cam),
            v(this.star.position),
            this.spec.starRadius,
            0.5,
            v(this.star2.position),
            v(this.normal),
            12,
          )
        : 0;
      const dB = dk
        ? 1 - Math.exp(-dustDepth(dk, v(cam), v(this.star2.position), v(this.star2.position), v(this.normal)))
        : 0;
      for (const [p, k] of [
        [this.point, Math.max(a, d)],
        [this.point2, Math.max(b, dB)],
      ] as const) {
        if (p && k > 0) {
          const u = (p.material as ShaderMaterial).uniforms;
          u.fade.value = Math.max(u.fade.value, k);
        }
      }
    }
    pos.needsUpdate = true;
    alpha.needsUpdate = true;
    if (this.debris) {
      (this.debris.material as ShaderMaterial).uniforms.years.value = day / 365.25;
    }
    this.markMat.uniforms.size.value = 7 * pixelRatio;
    this.lineMat.opacity = 0.4 * open;
    if (this.spec.wide) {
      const w = this.spec.wide;
      this.wideMat.opacity = 0.4 * smooth((2 * w.a * (1 + w.e) * pxPerAu(camDist) * pixelRatio - 8) / 22);
    }
    if (this.zone && this.spec.zone) {
      this.zone.visible = orbits;
      const c = new Vector3(...toCam);
      c.addScaledVector(this.normal, -c.dot(this.normal));
      if (c.lengthSq() > 0) {
        this.zoneAt.copy(c.normalize()).multiplyScalar((this.spec.zone[0] + this.spec.zone[1]) / 2);
      }
      (this.zone.material as MeshBasicMaterial).opacity = 0.1 * open;
    }
    this.visibleLabels = orbitPx > 60;
  }

  /** Names for the planets and, if `zoneName` and it has one, the habitable zone, placed from `focus`: added to
   * where the system is, they would lose the km. */
  labels(focus: Vec, zoneName?: string): { id: string; text: string; rel: Vec; color: string }[] {
    if (!this.visibleLabels) {
      return [];
    }
    const g = this.group.position;
    const rel = (v: Vector3): Vec => [g.x - focus[0] + v.x, g.y - focus[1] + v.y, g.z - focus[2] + v.z];
    const zone =
      zoneName && this.zone
        ? [{ id: `${this.id}:zone`, text: zoneName, rel: rel(this.zoneAt), color: '#7fd9a0' }]
        : [];
    const pair =
      this.star2 && this.spec.pair
        ? [
            { id: `${this.id}:B`, text: 'B', rel: rel(this.star2.position), color: '#ffb38a' },
            ...(this.spec.pair.paths
              ? [{ id: `${this.id}:A`, text: 'A', rel: rel(this.star.position), color: '#fff1d6' }]
              : []),
            ...(this.star3
              ? [{ id: `${this.id}:C`, text: 'C', rel: rel(this.star3.position), color: '#fff4e0' }]
              : []),
          ]
        : [];
    return [
      ...zone,
      ...pair,
      ...this.planets.map((p, i) => ({
        id: `${this.id}:${i}`,
        text: p.letter,
        rel: rel(p.body.position),
        color: p.c.color,
      })),
    ];
  }
}

/**
 * How far a star's point of light (POINT_VERT) has faded for its disc, `starPx` across: it gives way once the disc
 * is as big as the point's bright core, so a bright star close by is not seen to shrink to its disc and then grow.
 * `mv` is its absolute magnitude less the exposure, `camDist` the camera's distance in AU.
 */
export function pointFade(mv: number, camDist: number, starPx: number, pixelRatio: number) {
  const flux = 10 ** (-0.4 * (mv + 5 * Math.log10(Math.max(camDist / 206264.806, 1e-9)) - 5));
  const size = flux < 42 ? Math.max(1.6 + 2.4 * flux ** 0.3, 1.6) : Math.min(9 * (flux / 42) ** 0.12, 240);
  const core = Math.max(2 * Math.max(2.2, 0.08 * size), Math.min(size, 6)) * pixelRatio;
  return smooth((starPx - core) / (core * 4));
}

function smooth(x: number) {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}
