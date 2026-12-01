import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  LineBasicMaterial,
  LineLoop,
  Points,
  ShaderMaterial,
  Vector3,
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
import { skyAxes } from './hole';
import { type Companion, orbitAt } from './pulsar';
import { AU_PER_LY } from './stars';

const DEG = Math.PI / 180;
const YEAR = 365.25;
// days from J2000 for a decimal year
const dayOf = (y: number) => (y - 2000) * YEAR;

// The binary: 2,022.7 days, e 0.9, periastron 2009.03 (Damineli et al.), a about 15.4 AU for some 120 and 30
// suns; its orbital axis taken as the Homunculus's, as most models have it (i about 138 degrees, Madura et al.
// 2012), the companion's periastron on the far side from us (omega about 243)
const ORBIT: Companion = {
  name: 'B',
  en: 'B',
  period: 2022.7,
  a: 15.4,
  e: 0.9,
  omega: 243,
  t0: 54842,
  i: 138,
  node: 222,
  share: 30 / 150,
  radiusKm: 0,
  color: '#bcd0ff',
};

// The Homunculus as Smith 2006 maps it in H2: a thin shell, its radius against latitude rising from about
// 2,100 AU at the equator to some 22,000 at 70 degrees and a little less at the pole, at 2.3 kpc, about 160
// years old in 2005; ejected, as Smith & Frew 2011 take it, around the brightening of December 1844
const R_POLE = 21690;
const AGE_AT = 2005.5;
const BORN = 1845;
// its axis 41 degrees from our line of sight, the north-west lobe toward position angle 310 and away from us
const INC = 41 * DEG;
const PA = 310 * DEG;
// the Little Homunculus inside, from the 1890 eruption, about 300 km/s at its poles
const LITTLE_BORN = 1890;
const LITTLE_POLE = 7300;
// the equatorial skirt, its age disputed: dated here to 1885
const SKIRT_BORN = 1885;

/** The Homunculus's radius at latitude `lat` (radians) from its equator, for its 2005 size. */
function radius(lat: number) {
  const s = Math.abs(Math.sin(lat));
  const c = Math.cos(lat);
  return Math.max(2100, R_POLE * s * (1 + 0.4 * c * c));
}

const vert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
attribute vec3 aColor;
attribute float aBorn;
uniform float t;
uniform float scale;
uniform float spread;
uniform float pxk;
uniform float glow;
varying vec3 vColor;
varying float vAlpha;
void main() {
  // each bit flies out at its own speed from when it was thrown off; position is where it was at its 2005 age
  float age = (t - aBorn) / ${YEAR.toFixed(2)};
  float k = (t - aBorn) / (${dayOf(AGE_AT).toFixed(1)} - aBorn);
  vec3 p = position * max(k, 0.0);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float px = max(2.0, 420.0 * max(k, 0.05) * pxk / max(-mv.z, 1e-6));
  gl_PointSize = min(px, 48.0) * scale;
  // dust takes a few years to form and the shell to thicken; spread over more sky as it grows it dims
  float a = age > 0.0 ? smoothstep(0.0, 12.0, age) : 0.0;
  vAlpha = a * glow * spread * 0.2 * min(1.0, px * px / 4.0);
  vColor = aColor;
  ${LOGDEPTH_VERT}
}
`;

const frag = /* glsl */ `
${LOGDEPTH_FRAG_PARS}
uniform float opacity;
varying vec3 vColor;
varying float vAlpha;
void main() {
  ${LOGDEPTH_FRAG}
  if (vAlpha < 0.003) discard;
  float d = length(gl_PointCoord - 0.5) * 2.0;
  gl_FragColor = vec4(vColor, exp(-d * d * 4.0) * vAlpha * opacity);
  #include <colorspace_fragment>
}
`;

const starVert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
attribute float aMv;
uniform float scale;
varying float vA;
varying float vSize;
${STAR_SIZE}
void main() {
  vec4 p = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * p;
  float pc = max(length(p.xyz) / 206264.806, 1e-9);
  float m = aMv + 5.0 * log(pc) / log(10.0) - 5.0;
  float flux = pow(10.0, -0.4 * m);
  vSize = starSize(flux);
  gl_PointSize = vSize * scale;
  vA = clamp(0.1 + flux * 3.0, 0.1, 1.0) * (1.0 - smoothstep(6.2, 7.0, m));
  ${LOGDEPTH_VERT}
}
`;

const starFrag = /* glsl */ `
${LOGDEPTH_FRAG_PARS}
uniform vec3 color;
varying float vA;
varying float vSize;
${STAR_GLARE}
void main() {
  ${LOGDEPTH_FRAG}
  if (vA < 0.004) discard;
  float d = length(gl_PointCoord - 0.5) * 2.0;
  gl_FragColor = vec4(color, starGlare(d, vSize) * vA);
  #include <colorspace_fragment>
}
`;

// Its visual magnitude from Earth, through the years (Smith & Frew 2011 to 1859, then rounder figures): about
// 1.2 before 1838, -0.8 in March 1843, -1.0 by January 1845, fading from 1857 as dust formed round it, near 8
// by 1900 bar the 1890s eruption, brighter from the 1940s, about 4.5 by the 2010s
const LIGHT: [number, number][] = [
  [1820, 1.2],
  [1838.0, 1.2],
  [1838.1, 0.2],
  [1838.4, 1.0],
  [1843.0, 1.0],
  [1843.2, -0.8],
  [1843.5, 0.2],
  [1844.8, 0.2],
  [1845.0, -1.0],
  [1846.0, -0.5],
  [1857.0, 0.6],
  [1860.0, 1.5],
  [1870.0, 6.0],
  [1885.0, 7.6],
  [1889.5, 7.6],
  [1891.0, 6.2],
  [1899.0, 6.4],
  [1902.0, 7.8],
  [1940.0, 7.6],
  [1953.0, 6.5],
  [1990.0, 6.0],
  [1999.0, 5.2],
  [2012.0, 4.6],
  [2025.0, 4.0],
];
// 11.8 for the distance and 1.4 for the dust between us (Smith & Frew 2011)
const TO_ABS = -13.2;

function magnitude(year: number) {
  if (year <= LIGHT[0][0]) {
    return LIGHT[0][1] + TO_ABS;
  }
  for (let i = 1; i < LIGHT.length; i++) {
    const [y1, m1] = LIGHT[i];
    if (year <= y1) {
      const [y0, m0] = LIGHT[i - 1];
      return m0 + ((m1 - m0) * (year - y0)) / (y1 - y0) + TO_ABS;
    }
  }
  return LIGHT[LIGHT.length - 1][1] + TO_ABS;
}

function rng(seed: number) {
  let s = seed;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

/**
 * Eta Carinae: two very massive stars on a 5.5-year orbit inside the Homunculus, the two-lobed cloud of dust
 * and gas the larger star threw off in its Great Eruption of the 1840s, when it became the second brightest star
 * in the sky. The date runs the eruption, the lobes flying out from it, the smaller eruption of 1890 and the pair
 * going round.
 */
export class EtaCar {
  readonly id = 'eta-carinae';
  readonly group = new Group();
  readonly clockReach = 3 * AU_PER_LY;
  readonly clockSpeed = 4;
  readonly clockKind = 'orbit' as const;
  private readonly mat: ShaderMaterial;
  private readonly stars: Points;
  private readonly lines: LineLoop[] = [];
  private readonly axes: [Vec, Vec, Vec];

  constructor(parent: Group, pos: Vec, ra: number, dec: number) {
    this.axes = skyAxes(ra, dec);
    this.group.position.set(...pos);
    parent.add(this.group);
    const r = rng(0xe7ac);
    const gauss = () => Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(2 * Math.PI * r());

    // the polar axis, toward the north-west lobe, and two axes across it
    const z = this.toEcl([
      Math.sin(INC) * Math.cos(PA),
      Math.sin(INC) * Math.sin(PA),
      Math.cos(INC),
    ]).normalize();
    const x = new Vector3().crossVectors(z, this.toEcl([0, 0, 1])).normalize();
    const y = new Vector3().crossVectors(z, x);
    const at = (lat: number, lon: number, rad: number) =>
      new Vector3()
        .addScaledVector(x, rad * Math.cos(lat) * Math.cos(lon))
        .addScaledVector(y, rad * Math.cos(lat) * Math.sin(lon))
        .addScaledVector(z, rad * Math.sin(lat));

    const pos3: number[] = [];
    const col: number[] = [];
    const born: number[] = [];
    const c = new Color();
    const add = (p: Vector3, hex: string, b: number, bright: number) => {
      pos3.push(p.x, p.y, p.z);
      c.set(hex).multiplyScalar(bright);
      col.push(c.r, c.g, c.b);
      born.push(dayOf(b));
    };
    // lumpy, with dark lanes, as Hubble shows the dust: a few waves over the shell
    const lumps = (lat: number, lon: number) =>
      0.45 +
      0.6 *
        Math.sin(lat * 9 + Math.sin(lon * 3) * 1.7) *
        Math.sin(lon * 7 + lat * 4) *
        Math.cos(lat * 17 - lon * 5 + 1.3);

    for (let i = 0; i < 70000; i++) {
      // even over the shell: latitude weighted by the area at its radius
      const lat = Math.asin(2 * r() - 1);
      const lon = r() * 2 * Math.PI;
      const rad = radius(lat);
      if (r() > (rad / R_POLE) ** 2 * 1.1) {
        continue;
      }
      // most of it in a thin outer skin, a thicker warmer layer inside (Smith 2006)
      const skin = r() < 0.6 ? 1 - Math.abs(gauss()) * 0.015 : 1 - 0.03 - Math.abs(gauss()) * 0.05;
      // the south-east lobe, toward us, scatters the starlight forward our way and shows the brighter, and its
      // dust hides much of the far one
      const toward = lat < 0 ? 1.5 : 0.35;
      const bright = Math.max(0.05, lumps(lat, lon)) * (0.7 + 0.6 * r()) * toward;
      add(at(lat, lon, rad * skin), r() < 0.7 ? '#e0a874' : '#f0cfa0', BORN + gauss() * 1.5, bright);
    }
    for (let i = 0; i < 6000; i++) {
      const lat = Math.asin(2 * r() - 1);
      const lon = r() * 2 * Math.PI;
      const rad = (radius(lat) / R_POLE) * LITTLE_POLE * (1 - Math.abs(gauss()) * 0.04);
      add(at(lat, lon, rad), '#ff7a5a', LITTLE_BORN + gauss(), 0.35);
    }
    // the skirt: flat spikes out along the equator
    for (let s = 0; s < 60; s++) {
      const lon = r() * 2 * Math.PI;
      const len = 2000 + r() ** 2 * 10000;
      for (let k = 0; k < 90; k++) {
        const rad = 2100 + r() * len;
        add(
          at(gauss() * 0.03, lon + gauss() * 0.02, rad),
          '#e8b890',
          SKIRT_BORN + gauss() * 3,
          0.12 * (1 - rad / 15000),
        );
      }
    }

    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos3), 3));
    g.setAttribute('aColor', new BufferAttribute(new Float32Array(col), 3));
    g.setAttribute('aBorn', new BufferAttribute(new Float32Array(born), 1));
    this.mat = new ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      uniforms: {
        t: { value: 0 },
        scale: { value: 1 },
        spread: { value: 1 },
        pxk: { value: 800 },
        glow: { value: 0.4 },
        opacity: { value: 1 },
      },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    const pts = new Points(g, this.mat);
    pts.frustumCulled = false;
    this.group.add(pts);

    // the pair: the big star, and its hotter companion, some 5.5 magnitudes fainter to the eye
    const sg = new BufferGeometry();
    sg.setAttribute('position', new BufferAttribute(new Float32Array(6), 3));
    sg.setAttribute('aMv', new BufferAttribute(new Float32Array([-12, -6.5]), 1));
    this.stars = new Points(
      sg,
      new ShaderMaterial({
        vertexShader: starVert,
        fragmentShader: starFrag,
        uniforms: { scale: { value: 1 }, color: { value: new Color('#ffe8d0') } },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    );
    this.stars.frustumCulled = false;
    this.group.add(this.stars);
    for (const k of [-ORBIT.share, 1 - ORBIT.share]) {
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
  }

  private toEcl([nn, e, a]: Vec) {
    const [N, E, A] = this.axes;
    return new Vector3(...[0, 1, 2].map((c) => nn * N[c] + e * E[c] + a * A[c]));
  }

  /** `day` since J2000, the camera's distance from it in AU, `pxk` pixels per unit of size at unit distance. */
  update(day: number, camDist: number, pixelRatio: number, orbits: boolean, pxk: number) {
    this.group.visible = camDist < 3000 * AU_PER_LY;
    if (!this.group.visible) {
      return;
    }
    const year = 2000 + day / YEAR;
    const u = this.mat.uniforms;
    u.t.value = day;
    u.scale.value = pixelRatio;
    u.pxk.value = pxk;
    const px = (R_POLE * pxk) / camDist;
    u.spread.value = Math.min(1, Math.max(0.02, (px * px) / 1600));
    const rel = this.toEcl(orbitAt(ORBIT, day));
    const p = this.stars.geometry.attributes.position;
    p.setXYZ(0, ...rel.clone().multiplyScalar(-ORBIT.share).toArray());
    p.setXYZ(
      1,
      ...rel
        .clone()
        .multiplyScalar(1 - ORBIT.share)
        .toArray(),
    );
    p.needsUpdate = true;
    // the primary as bright as it was then, less the dust round it now hiding it from us
    const mv = this.stars.geometry.attributes.aMv;
    mv.setX(0, magnitude(year));
    mv.needsUpdate = true;
    (this.stars.material as ShaderMaterial).uniforms.scale.value = pixelRatio;
    for (const l of this.lines) {
      l.visible = orbits;
    }
  }
}
