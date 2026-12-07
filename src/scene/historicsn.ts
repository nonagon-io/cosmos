import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  Points,
  ShaderMaterial,
} from 'three';
import { dayOf } from '../astro/ephemeris';
import type { Vec } from '../astro/kepler';
import { POINT_FRAG, POINT_VERT, SN1987A_DAY } from './sn1987a';
import { AU_PER_LY, eclipticDir } from './stars';

const LY_PER_PC = 3.26156;
const day = (d: string) => dayOf(new Date(`${d}T00:00:00Z`));

/**
 * The supernovae of the Galaxy seen in the historical records, and the remnants they left. Dates are when their
 * light reached us, in the Gregorian calendar the app counts in, which runs 6 days ahead of the Julian
 * calendar of the 11th century and 10 ahead in the 16th. Peaks are put on the first sighting.
 */
const SUPERNOVAE: { id: string; seen: number; peak: number; at?: [number, number] }[] = [
  // first seen 30 April 1006 (Julian), the brightest star on record, about −7.5 (Winkler et al. 2003)
  { id: 'sn-1006-snr', seen: day('1006-05-06'), peak: -7.5 },
  // first seen 4 July 1054 (Julian), seen by day for 23 days; estimates of its peak run −4 to −6
  // the flash where the pulsar was then, not at the nebula's centre: the pulsar has since moved about 11" to the
  // west-north-west, some 0.35 light years (Kaplan et al. 2008, its proper motion run back to 1054)
  { id: 'crab-nebula', seen: day('1054-07-10'), peak: -6, at: [83.636417, 22.013306] },
  // Tycho's: seen by him on 11 November 1572 (Julian), −4.0 at peak (Ruiz-Lapuente 2004)
  { id: 'tycho-snr', seen: day('1572-11-21'), peak: -4 },
  // Kepler's: first seen 9 October 1604, in Italy, by then on the Gregorian calendar; about −2.5 (Baade 1943)
  { id: 'kepler-snr', seen: day('1604-10-09'), peak: -2.5 },
];

// Cassiopeia A: no one is known for sure to have seen it, but its threads fly back to a point around 1671
// (Fesen et al. 2006)
const UNSEEN: { id: string; seen: number }[] = [{ id: 'cassiopeia-a', seen: day('1671-04-01') }];

// the models are of the remnants about now
const NOW = day('2020-01-01');

// the neutron stars left by them, under their own ids
const PULSAR_OF: Record<string, string> = { 'crab-pulsar': 'crab-nebula' };

const entry = (id: string) =>
  SUPERNOVAE.find((x) => x.id === (PULSAR_OF[id] ?? id)) ?? UNSEEN.find((x) => x.id === id);

/** The remnant a pulsar was born in, for the events about it. */
export const remnantOf = (id: string) => PULSAR_OF[id];

/** When the light of what made `id` reached us, for the places there is nothing of before then. */
export function appears(id: string) {
  return id === 'sn-1987a' ? SN1987A_DAY : entry(id)?.seen;
}

/**
 * Where pulsar `id`, at `now` (heliocentric ecliptic AU, its position at J2000), was on `d`: run back in a
 * straight line to where its supernova went off. Undefined for any it isn't known for.
 */
export function pulsarAt(id: string, now: Vec, d: number): Vec | undefined {
  const s = PULSAR_OF[id] ? SUPERNOVAE.find((x) => x.id === PULSAR_OF[id]) : undefined;
  if (!s?.at) {
    return undefined;
  }
  const r = Math.hypot(...now);
  const dir = eclipticDir(...s.at);
  // its share of the way from there to here; day 0 is J2000
  const k = (d - s.seen) / -s.seen;
  return [0, 1, 2].map((i) => dir[i] * r + (now[i] - dir[i] * r) * k) as Vec;
}

/** The date to show `id` at, going there on `d`: today, if `d` is before there is anything of it to see. */
export function sensibleDay(id: string, d: number) {
  const a = appears(id);
  return a !== undefined && d < a ? dayOf(new Date()) : d;
}

/**
 * Where the middle of remnant `id`, modelled about `now` (heliocentric ecliptic AU), is on `d`: it grows out of
 * the point the star went off at, where one is known, so the model's middle runs from there to where it is now.
 */
export function remnantCentre(id: string, now: Vec, d: number): Vec {
  const s = SUPERNOVAE.find((x) => x.id === id);
  if (!s?.at) {
    return now;
  }
  const r = Math.hypot(...now);
  const dir = eclipticDir(...s.at);
  const k = remnantGrowth(id, d);
  return [0, 1, 2].map((i) => dir[i] * r + (now[i] - dir[i] * r) * k) as Vec;
}

/**
 * How large remnant `id` is on `d`, as a share of the model's size: 0 before its light reaches us. A young
 * remnant grows more slowly than its age, about as its 0.7th power; 1 for the nebulae this doesn't cover.
 */
export function remnantGrowth(id: string, d: number) {
  const s = entry(id);
  if (!s) {
    return 1;
  }
  return d <= s.seen ? 0 : Math.min(1, ((d - s.seen) / (NOW - s.seen)) ** 0.7);
}

/**
 * Apparent V magnitude `t` days after the peak: a generic type Ia light curve, rising over about 18 days,
 * three magnitudes down a month later, then 0.016 a day as the cobalt decays. Put on each peak, it fits the
 * records: 1054's seen by day for about three weeks and at night for 21 months, Tycho's for 16 months.
 */
function lightCurve(peak: number, t: number) {
  if (t < -18) {
    return Number.POSITIVE_INFINITY;
  }
  if (t < 0) {
    return peak + 5 * (-t / 18);
  }
  if (t < 30) {
    return peak + 3 * (t / 30);
  }
  return peak + 3 + 0.016 * (t - 30);
}

/** Each supernova's flash, as a point of light at its remnant. */
export class HistoricSupernovae {
  readonly group = new Group();
  private readonly stars: {
    mat: ShaderMaterial;
    peak: number;
    seen: number;
    ly: number;
    point: Points;
    base: Vec;
  }[] = [];

  constructor(parent: Group, at: (id: string) => { pos: Vec; ly: number } | undefined) {
    parent.add(this.group);
    for (const s of SUPERNOVAE) {
      const a = at(s.id);
      if (!a) {
        continue;
      }
      if (s.at) {
        const dir = eclipticDir(...s.at);
        a.pos = [dir[0] * a.ly * AU_PER_LY, dir[1] * a.ly * AU_PER_LY, dir[2] * a.ly * AU_PER_LY];
      }
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(3), 3));
      const mat = new ShaderMaterial({
        vertexShader: POINT_VERT,
        fragmentShader: POINT_FRAG,
        uniforms: { mv: { value: 99 }, scale: { value: 1 }, color: { value: new Color('#e8eeff') } },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      });
      const p = new Points(g, mat);
      p.position.set(...a.pos);
      p.frustumCulled = false;
      this.group.add(p);
      this.stars.push({ mat, peak: s.peak, seen: s.seen, ly: a.ly, point: p, base: [...a.pos] });
    }
  }

  /** Each where `at` puts its remnant's place now. */
  place(at: (p: Vec) => Vec) {
    for (const s of this.stars) {
      s.point.position.set(...at(s.base));
    }
  }

  update(d: number, pixelRatio: number) {
    for (const s of this.stars) {
      const m = lightCurve(s.peak, d - s.seen);
      // the shader takes it as if seen from 10 parsecs
      s.mat.uniforms.mv.value = Math.min(99, m - 5 * Math.log10(s.ly / LY_PER_PC / 10));
      s.mat.uniforms.scale.value = pixelRatio;
      s.mat.visible = Number.isFinite(m) && m < 12;
    }
  }
}
