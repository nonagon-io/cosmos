import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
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
import { AU_PER_LY } from './stars';

const AU_KM = 1.495978707e8;
const DEG = Math.PI / 180;
// 1987 February 23.316 UT, when the neutrinos arrived, in days from J2000
export const SN1987A_DAY = 2446849.816 - 2451545.0;
// an arcsecond at the 49.59 kpc of Pietrzyński et al. 2019
const ARCSEC = 49590;
// the equatorial ring: 0.8 arcsec, tilted 43 degrees, its north side the near one; its long axis about east-west
// as Hubble shows it
const R_ER = 0.8 * ARCSEC;
const INC_ER = 43 * DEG;
// the outer rings: almost three times wider, 2.4 arcsec on the sky, tilted 45 (north) and 38 degrees (south)
// (Tziamtzis et al. 2011), above and below the equatorial plane; how far above and below was not found, so far
// enough that each loops across the inner ring on the sky as in Hubble's pictures, the northern one behind, as
// its longer light delays put it
const R_OR = 2.4 * ARCSEC;
const H_OR = 1.8 * ARCSEC;
// km/s to AU a day
const KMS = 86400 / AU_KM;

const vert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
attribute vec3 aColor;
attribute float aKind;
attribute float aOn;
uniform float t;
uniform float scale;
uniform float spread;
uniform float pxk;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec3 p = position;
  float a = 0.0;
  if (t > 0.0) {
    if (aKind < 0.5) {
      // the ring's gas, lit by the flash and fading as it recombines
      a = 0.35 * smoothstep(0.0, 300.0, t) * exp(-t / 2500.0) + 0.04;
    } else if (aKind < 1.5) {
      // a clump struck by the blast: up over a few years, at its brightest about day 8,300, then worn away
      a = smoothstep(aOn, aOn + 1000.0, t) * (t < 8300.0 ? 1.0 : max(0.0, 1.0 - (t - 8300.0) / 7000.0));
    } else if (aKind < 2.5) {
      // spots outside the ring, where the fastest ejecta have got through to the gas beyond
      a = smoothstep(aOn, aOn + 2000.0, t);
    } else if (aKind < 3.5) {
      a = 1.5 * smoothstep(0.0, 800.0, t) * exp(-t / 9000.0);
    } else {
      // the ejecta, each bit flying out at its own speed: lit at first by its radioactive nickel and cobalt,
      // then from about 2001 by X-rays from the ring, which reach the outer parts first
      p = position * t;
      float edge = length(position) / ${(3200 * KMS).toFixed(9)};
      a = 0.8 * exp(-t / 500.0) + 1.2 * smoothstep(4000.0, 9000.0, t) * pow(edge, 1.5);
    }
  }
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  // each point a soft blob of gas a few hundred AU across
  float px = max(2.0, ${(0.018 * R_ER).toFixed(1)} * pxk / max(-mv.z, 1e-6));
  gl_PointSize = min(px, 48.0) * scale;
  // as bright per pixel from any distance, as a cloud of glowing gas is, until it is too small to resolve
  vAlpha = a * spread * 0.2 * min(1.0, px * px / 4.0);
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

// The star, then the supernova, as a point as bright as it looks from the camera (glsl.ts)
export const POINT_VERT = /* glsl */ `
${LOGDEPTH_VERT_PARS}
uniform float mv;
uniform float scale;
// 0..1, how far it has faded out without dimming, as a star's disc takes over from its point; unset, 0
uniform float fade;
varying float vA;
varying float vSize;
${STAR_SIZE}
void main() {
  vec4 p = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  gl_Position = projectionMatrix * p;
  float pc = max(length(p.xyz) / 206264.806, 1e-9);
  float m = mv + 5.0 * log(pc) / log(10.0) - 5.0;
  float flux = pow(10.0, -0.4 * m);
  vSize = starSize(flux);
  gl_PointSize = vSize * scale;
  vA = clamp(0.1 + flux * 3.0, 0.1, 1.0) * (1.0 - smoothstep(6.2, 7.0, m)) * (1.0 - fade);
  ${LOGDEPTH_VERT}
}
`;

export const POINT_FRAG = /* glsl */ `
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
 * The absolute visual magnitude `t` days after the explosion: the blue supergiant Sk -69 202 before, then the
 * light curve, peaking at V 2.9 on day 85 (about -16.2 less 18.48 for the distance and 0.6 for the dust in
 * front), falling at cobalt-56's 0.98 a hundred days, more slowly once that has gone.
 */
function magnitude(t: number) {
  if (t < 0) {
    return -6.9;
  }
  if (t < 85) {
    return -14.6 - 1.6 * (t / 85);
  }
  if (t < 800) {
    return -16.2 + 0.0098 * (t - 85);
  }
  return Math.min(-9.2 + 0.0015 * (t - 800), 4);
}

/**
 * SN 1987A in the Large Magellanic Cloud: the nearest supernova seen since the telescope, its three rings of gas
 * blown off by the star some 20,000 years before, and the ejecta flying out inside them. The date runs from before
 * the explosion, when only the star shows, through the flash, the blast reaching the ring in 1995 and lighting it
 * clump by clump, the ring wearing away from about 2009, and the ejecta getting through to the gas beyond.
 */
export class Sn1987a {
  readonly id = 'sn-1987a';
  readonly group = new Group();
  readonly clockReach = 30 * AU_PER_LY;
  readonly clockSpeed = 4;
  readonly clockKind = 'orbit' as const;
  private readonly mat: ShaderMaterial;
  private readonly starMat: ShaderMaterial;
  private readonly axes: [Vec, Vec, Vec];

  constructor(parent: Group, pos: Vec, ra: number, dec: number) {
    this.axes = skyAxes(ra, dec);
    this.group.position.set(...pos);
    parent.add(this.group);
    const r = rng(0x1987a);
    const gauss = () => Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(2 * Math.PI * r());

    const pos3: number[] = [];
    const col: number[] = [];
    const kind: number[] = [];
    const on: number[] = [];
    const c = new Color();
    const add = (p: Vector3, hex: string, k: number, o = 0, bright = 1) => {
      pos3.push(p.x, p.y, p.z);
      c.set(hex).multiplyScalar(bright);
      col.push(c.r, c.g, c.b);
      kind.push(k);
      on.push(o);
    };
    // a ring of radius `rad` in the plane tilted `inc` about the east-west line, its centre `h` along the normal,
    // as [north, east, away] at angle `th` from east
    const ring = (rad: number, inc: number, h: number, th: number): Vec => [
      rad * Math.sin(th) * Math.cos(inc) + h * Math.sin(inc),
      rad * Math.cos(th),
      -rad * Math.sin(th) * Math.sin(inc) + h * Math.cos(inc),
    ];

    for (let i = 0; i < 9000; i++) {
      const th = r() * 2 * Math.PI;
      add(this.toEcl(ring(R_ER * (1 + gauss() * 0.04), INC_ER, gauss() * 0.02 * R_ER, th)), '#ff6a78', 0);
    }
    // about 28 clumps, the first struck in the north-east in 1995, the rest over the next six years
    const firstPa = 30 * DEG;
    for (let s = 0; s < 28; s++) {
      const th = ((s + r() * 0.6) / 28) * 2 * Math.PI;
      const [n, e] = ring(R_ER, INC_ER, 0, th);
      const pa = Math.atan2(e, n);
      const away = Math.abs(Math.atan2(Math.sin(pa - firstPa), Math.cos(pa - firstPa))) / Math.PI;
      const start = s === 0 ? 2950 : 3300 + away * 2400 + r() * 500;
      const bright = 0.25 + 0.75 * r() ** 2;
      const across = 0.01 + 0.012 * r();
      for (let k = 0; k < 90; k++) {
        const p = ring(R_ER * (1 + gauss() * across), INC_ER, gauss() * across * R_ER, th + gauss() * across);
        add(this.toEcl(p), k % 3 ? '#fff1dc' : '#ffb0a0', 1, start, bright);
      }
    }
    for (let s = 0; s < 22; s++) {
      const th = r() * 2 * Math.PI;
      const out = 1.12 + r() * 0.2;
      const start = 9500 + r() * 2500;
      const bright = 0.15 + 0.35 * r();
      for (let k = 0; k < 50; k++) {
        const p = ring(
          R_ER * out * (1 + gauss() * 0.012),
          INC_ER,
          gauss() * 0.012 * R_ER,
          th + gauss() * 0.01,
        );
        add(this.toEcl(p), '#ffd6c8', 2, start, bright);
      }
    }
    // the outer rings in clumps, the west of the northern one and the east of the southern one the brighter
    for (const [inc, h, bright] of [
      [45 * DEG, H_OR, -1],
      [38 * DEG, -H_OR, 1],
    ]) {
      for (let i = 0; i < 9000; i++) {
        const th = r() * 2 * Math.PI;
        const [, e] = ring(R_OR, inc, h, th);
        if (r() > 0.55 + 0.35 * Math.sign(e) * bright * Math.abs(Math.cos(th))) {
          continue;
        }
        // in blobs along it
        const clump = 0.3 + 0.7 * Math.max(0, Math.sin(th * 17 + inc * 7)) ** 2;
        add(this.toEcl(ring(R_OR * (1 + gauss() * 0.012), inc, h, th)), '#ff4a5e', 3, 0, clump);
      }
    }
    // the ejecta, as velocities: longest north-south on the sky, flattened toward the ring's plane (Larsson
    // et al. 2016), the bright part about half an arcsecond across by 2022
    const north = ring(1, INC_ER, 0, Math.PI / 2);
    const normal: Vec = [Math.sin(INC_ER), 0, Math.cos(INC_ER)];
    for (let i = 0; i < 16000; i++) {
      const a = gauss() * 1300;
      const b = gauss() * 850;
      const h = gauss() * 650;
      const v = Math.hypot(a, b, h);
      if (v > 3200) {
        continue;
      }
      const p: Vec = [0, 1, 2].map((k) => (a * north[k] + b * [0, 1, 0][k] + h * normal[k]) * KMS) as Vec;
      add(this.toEcl(p), i % 4 ? '#ff8a58' : '#ffc070', 4);
    }

    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos3), 3));
    g.setAttribute('aColor', new BufferAttribute(new Float32Array(col), 3));
    g.setAttribute('aKind', new BufferAttribute(new Float32Array(kind), 1));
    g.setAttribute('aOn', new BufferAttribute(new Float32Array(on), 1));
    this.mat = new ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      uniforms: {
        t: { value: 0 },
        scale: { value: 1 },
        spread: { value: 1 },
        pxk: { value: 800 },
        opacity: { value: 1 },
      },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    const pts = new Points(g, this.mat);
    pts.frustumCulled = false;
    this.group.add(pts);

    const sg = new BufferGeometry();
    sg.setAttribute('position', new BufferAttribute(new Float32Array(3), 3));
    this.starMat = new ShaderMaterial({
      vertexShader: POINT_VERT,
      fragmentShader: POINT_FRAG,
      uniforms: { mv: { value: -6.9 }, scale: { value: 1 }, color: { value: new Color('#cfdcff') } },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    const star = new Points(sg, this.starMat);
    star.frustumCulled = false;
    this.group.add(star);
  }

  private toEcl([nn, e, a]: Vec) {
    const [N, E, A] = this.axes;
    return new Vector3(...[0, 1, 2].map((c) => nn * N[c] + e * E[c] + a * A[c]));
  }

  /** `day` since J2000, the camera's distance from it in AU, `pxk` pixels per unit of size at unit distance. */
  update(day: number, camDist: number, pixelRatio: number, pxk: number) {
    this.group.visible = camDist < 3000 * AU_PER_LY;
    if (!this.group.visible) {
      return;
    }
    const t = day - SN1987A_DAY;
    const u = this.mat.uniforms;
    u.t.value = t;
    u.scale.value = pixelRatio;
    // tens of thousands of points piled onto a few pixels read as a white blob: spread the same light thinner
    const px = (R_ER * pxk) / camDist;
    u.spread.value = Math.min(1, Math.max(0.02, (px * px) / 1600));
    u.pxk.value = pxk;
    this.starMat.uniforms.mv.value = magnitude(t);
    this.starMat.uniforms.scale.value = pixelRatio;
  }
}
