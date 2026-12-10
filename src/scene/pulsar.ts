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
  type Object3D,
  Points,
  PointsMaterial,
  Quaternion,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import { dayOf } from '../astro/ephemeris';
import type { Vec } from '../astro/kepler';
import { Cluster, type ClusterSpec } from './cluster';
import { LOGDEPTH_FRAG, LOGDEPTH_FRAG_PARS, LOGDEPTH_VERT, LOGDEPTH_VERT_PARS } from './glsl';
import { appears, remnantGrowth } from './historicsn';
import { skyAxes } from './hole';
import { rng } from './particles';
import { dot } from './textures';

const AU_KM = 1.495978707e8;
const AU_PER_LY = 63241;
// about 10 km across the middle (it is 1.4 suns in a ball the size of a city)
const RADIUS = 10 / AU_KM;
// half-width of each beam, in degrees
const BEAM = 10;

/** Something in orbit round a pulsar, with its orbit as timing gives it. */
export interface Companion {
  name: string;
  en: string;
  /** Days an orbit, its semi-major axis in AU (the companion's from the pulsar), and eccentricity. */
  period: number;
  a: number;
  e: number;
  /** The pulsar's argument of periastron in degrees (the companion's is opposite), how fast it moves on in
   * degrees a year, and a time of periastron as MJD. */
  omega: number;
  omegaDot?: number;
  t0: number;
  /** The orbit's tilt to the sky and the position angle of its ascending node, in degrees. */
  i: number;
  node: number;
  /** The companion's share of the pair's mass, which sets how far the pulsar swings the other way. */
  share: number;
  radiusKm: number;
  color: string;
  /** A pulsar itself: seconds a turn, its spin axis's tilt off the orbit's and its magnetic tilt, degrees. */
  spin?: { period: number; misalign: number; magneticTilt: number };
  /** A neutron star never seen to pulse: drawn as one, with no field or beams. */
  neutron?: boolean;
  /** Heated on the face toward the pulsar by its wind and gamma rays: that face's colour and the far side's,
   * and how bright the far side is against it. */
  heated?: { day: string; night: string; dim: number };
  /** Goes round the pulsar and its inner companions together, its share being of the whole system. */
  outer?: boolean;
  /** Gas blown off it, that hides the pulsar for part of the orbit: how far it reaches, how many grains. */
  cloud?: { radiusKm: number; n: number; alpha: number };
}

export interface PulsarSpec {
  /** Seconds a turn. */
  period: number;
  /** The spin axis on the sky, from the rings and jets of its wind: position angle and tilt off our line of
   * sight, in degrees. Left out, it is the axis of the first companion's orbit, the way a pulsar spun up by a
   * companion turns. */
  spinPa?: number;
  spinInclination?: number;
  /** Degrees between the magnetic axis and the spin axis. */
  magneticTilt: number;
  /** The wind's rings round the spin axis: radius in light years, spread and thickness as fractions of it, how
   * many points, how bright each, and how far along the axis from the equator, in light years. */
  rings: [r: number, spread: number, thick: number, n: number, alpha: number, along?: number][];
  /** Its jets along the spin axis, +1 toward us: from and to in light years, and how bright. */
  jets: [sign: number, from: number, to: number, alpha: number][];
  seed: number;
  companions?: Companion[];
  /** A bow shock ahead of it: its axis's position angle and tilt off our line of sight in degrees, and the
   * shape r = p / (1 + e cos θ), p in AU. */
  bowShock?: { pa: number; inc: number; p: number; e: number };
  /** The globular cluster it lives in. */
  cluster?: ClusterSpec;
  /** Tails of its wind on the sky, through points east and north of it in AU: how wide, how many points,
   * how bright each. Drawn in the plane of the sky. */
  tails?: {
    path: [east: number, north: number][];
    width: number;
    n: number;
    alpha: number;
    grain?: number;
  }[];
  /** A nebula round its path, as a shell turned about the axis of its motion: position angle and tilt off our
   * line of sight in degrees, and its radius at points behind the pulsar, both in AU (negative is ahead). */
  shell?: {
    pa: number;
    inc: number;
    profile: [behind: number, radius: number][];
    /** How far its outline wanders from round, as a share of its radius: the gas it meets is not even. */
    lumps: number;
    n: number;
    alpha: number;
  };
  /** A halo of particles diffusing out from it, seen in TeV gamma rays: density erfc(r / rd) / r, rd in
   * light years. */
  halo?: { rd: number; n: number; alpha: number };
  /** Its spin axis turning round the orbit's axis (geodetic precession, Weisberg & Taylor 2002): the angle
   * between the two, degrees a year, and the year it lay in the plane of the orbit's axis and our line of
   * sight, tipped away from us. */
  precession?: { lambda: number; rate: number; epoch: number };
  /** No radio beams, as for a magnetar. */
  beams?: false;
  /** A giant flare: when its spike reached Earth (UTC), and how many seconds its pulsing tail lasted. */
  flare?: { at: string; tail: number };
  /** Degrees from the spin axis's north to look at it from, when what matters is out of sight from Earth. */
  lookFrom?: number;
  /** Hot spots on its surface, at most two, in place of caps at the magnetic poles. */
  spots?: Spot[];
  /** Which of the clock's speeds it starts at. */
  clockSpeed?: number;
  /** How near, in AU, the timeline shows; by default six times the widest orbit. */
  clockReach?: number;
}

/** A circle on the star, colatitude from the spin axis's north and longitude, radius, degrees; less its hole. */
interface Spot {
  col: number;
  lon: number;
  r: number;
  hole?: { col: number; lon: number; r: number };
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
  // Chandra's three tails as traced from Posselt et al. 2017, fig. 1, in the plane of the sky (1' is 15,000 AU at
  // 250 pc). Their reading of the two lateral tails as polar jets swept back by its motion puts the spin axis
  // along their footpoints, nearly across our line of sight; the magnetic tilt is the outer gap fit to its
  // gamma-ray pulses (Takata & Chang 2009). The halo is HAWC's fit, its radius 5.5 degrees at 250 pc
  geminga: {
    period: 0.2370994417,
    spinPa: 355,
    spinInclination: 90,
    magneticTilt: 50,
    rings: [],
    jets: [],
    seed: 1972,
    clockSpeed: 3,
    tails: [
      {
        path: [
          [0, 0],
          [-2400, 4500],
          [-9150, 8100],
          [-18150, 8100],
          [-29400, 5100],
          [-38250, 1350],
          [-47250, -4500],
          [-50550, -9900],
        ],
        width: 900,
        n: 2200,
        alpha: 0.012,
      },
      {
        path: [
          [0, 0],
          [0, -4950],
          [-1350, -11700],
          [-4650, -18300],
          [-9150, -25050],
          [-13650, -31800],
          [-18150, -37350],
          [-21450, -41850],
        ],
        width: 900,
        n: 3200,
        alpha: 0.016,
      },
      {
        path: [
          [0, 0],
          [-10350, -5400],
        ],
        width: 500,
        n: 900,
        alpha: 0.014,
      },
    ],
    halo: { rd: 78, n: 6000, alpha: 0.0022 },
  },
  // A magnetar: the period from its X-ray pulses (ATNF), and its giant flare as RHESSI saw it (Hurley et al. 2005):
  // a spike at 21:30:26.64 UT, then a tail pulsing with the star's turn for 380 s. Which way its spin and
  // magnetic axes point is not known; it has no radio beams
  'sgr-1806-20': {
    period: 7.55592,
    spinPa: 0,
    spinInclination: 60,
    magneticTilt: 45,
    rings: [],
    jets: [],
    seed: 2004,
    clockSpeed: 3,
    beams: false,
    flare: { at: '2004-12-27T21:30:26.64Z', tail: 380 },
  },
  // The hot spots of Riley et al. 2019's favoured model (ST+PST, table 2): a small round spot and a thin arc, the
  // part of one circle outside a slightly larger one, both in the hemisphere turned away from us, 0.55 of a turn
  // apart. We look 54 degrees off the spin axis; where the axis points round our line of sight is not known.
  // The magnetic axis is put through the round spot, the arc does not sit at its other end
  'psr-j0030-0451': {
    period: 0.0048654532864,
    spinPa: 0,
    spinInclination: 53.9,
    magneticTilt: 127.8,
    rings: [],
    jets: [],
    seed: 2019,
    clockSpeed: 1,
    lookFrom: 140,
    spots: [
      { col: 127.8, lon: 0, r: 5.2 },
      { col: 170.39, lon: 221.43, r: 26.4, hole: { col: 166.73, lon: 198, r: 26.9 } },
    ],
  },
  // Ransom et al. 2014, table 1: both orbits as they were in 2012, and the masses, 1.4378, 0.19751 and 0.4101
  // suns. The two orbits lie within 0.01 degrees of one plane, tilted 39.25 degrees to the sky; which way they
  // lie round our line of sight cannot be measured, so the nodes are put at 0. Pulled on by the outer white
  // dwarf, the inner orbit really changes a little from orbit to orbit, which this does not follow. The inner
  // white dwarf's size is from its spectrum (0.091 suns), the outer's an estimate for its mass; the pulsar's
  // spin is put along the orbits' axis and its magnetic tilt is not known
  'psr-j0337-1715': {
    period: 0.0027325886324,
    magneticTilt: 45,
    rings: [],
    jets: [],
    seed: 2014,
    clockSpeed: 5,
    companions: [
      {
        name: 'ดาวแคระขาววงใน',
        en: 'Inner white dwarf',
        period: 1.629401788,
        a: 0.0319269,
        e: 0.00069178,
        omega: 97.6182,
        t0: 55920.84954874,
        i: 39.254,
        node: 0,
        share: 0.1207783,
        radiusKm: 63300,
        color: '#f1f4ff',
      },
      {
        name: 'ดาวแคระขาววงนอก',
        en: 'Outer white dwarf',
        period: 327.257541,
        a: 1.1798182,
        e: 0.0353561955,
        omega: 95.619493,
        t0: 56320.8585932,
        i: 39.243,
        node: 0,
        share: 0.2004977,
        radiusKm: 12500,
        color: '#e3e9ff',
        outer: true,
      },
    ],
  },
  // The planets from Konacki & Wolszczan 2003, with the inclinations that put them near one plane (53 and 47
  // degrees; 127 and 133 fit as well); A's is assumed to match. Which way the orbits turn on the sky is not
  // known, only that C's node is about 3 degrees from B's. Their sizes are guesses from their masses. The
  // pulsar's spin, set by the companion that once spun it up, is put along the orbits' axis; its magnetic tilt
  // is not known.
  'psr-b1257-12': {
    period: 0.00621853194840048,
    magneticTilt: 45,
    rings: [],
    jets: [],
    seed: 1992,
    clockSpeed: 6,
    companions: [
      {
        name: 'ดราวเกอร์ (A)',
        en: 'Draugr (A)',
        period: 25.262,
        a: 0.19,
        e: 0,
        omega: 0,
        t0: 49765.1,
        i: 50,
        node: 0,
        share: 0,
        radiusKm: 1800,
        color: '#b9ab98',
      },
      {
        name: 'โพลเทอร์ไกสต์ (B)',
        en: 'Poltergeist (B)',
        period: 66.5419,
        a: 0.36,
        e: 0.0186,
        omega: 250.4,
        t0: 49768.1,
        i: 53,
        node: 0,
        share: 0,
        radiusKm: 9400,
        color: '#c7b49a',
      },
      {
        name: 'โฟเบเตอร์ (C)',
        en: 'Phobetor (C)',
        period: 98.2114,
        a: 0.46,
        e: 0.0252,
        omega: 108.3,
        t0: 49766.5,
        i: 47,
        node: 3,
        share: 0,
        radiusKm: 9200,
        color: '#a99c8c',
      },
    ],
  },
  // Kramer et al. 2021: the orbit, its periastron moving on 16.9 degrees a year, and the masses. Seen nearly
  // edge on, i = 89.35 (or 90.65); which way the orbit lies on the sky is not known. A's spin is within 3
  // degrees of the orbit's axis and its magnetic axis near 90 degrees off it (Ferdman et al. 2013); B's spin is
  // 40.6 degrees off the orbit's axis and its magnetic axis 61.2 off its spin (Lower et al. 2024)
  // The Hulse–Taylor pulsar: the orbit from Weisberg & Huang 2016, the masses 1.438 and 1.390 suns. Timing
  // gives sin i; Kramer 1998 and Weisberg & Taylor 2002 (their solution 2) take i = 132.8 and fit the spin's
  // geodetic precession: 21.1 degrees off the orbit's axis, the beam 22.5 degrees off the spin. Which way the
  // orbit's node lies on the sky is not known
  'psr-b1913-16': {
    period: 0.059030003217813,
    magneticTilt: 22.5,
    rings: [],
    jets: [],
    seed: 1974,
    clockSpeed: 4,
    precession: { lambda: 21.1, rate: 1.213, epoch: 2129.4 },
    companions: [
      {
        name: 'ดาวนิวตรอนคู่',
        en: 'Companion neutron star',
        period: 0.322997448918,
        a: 0.01303,
        e: 0.617134,
        omega: 292.5445,
        omegaDot: 4.226585,
        t0: 52144.90097849,
        // their 132.8 is from the line from us to it; here i is from the line toward us
        i: 47.2,
        node: 0,
        share: 0.49151,
        radiusKm: 10,
        color: '#c9d3ea',
        neutron: true,
      },
    ],
  },
  'double-pulsar': {
    period: 0.02269937899,
    magneticTilt: 90,
    rings: [],
    jets: [],
    seed: 2003,
    clockSpeed: 4,
    companions: [
      {
        name: 'พัลซาร์ B',
        en: 'Pulsar B',
        period: 0.1022515592973,
        a: 0.0058739,
        e: 0.087777023,
        omega: 204.753686,
        omegaDot: 16.899323,
        t0: 55700.23301754,
        i: 89.35,
        node: 0,
        share: 0.48274,
        radiusKm: 10,
        color: '#dfe8ff',
        spin: { period: 2.77346077007, misalign: 40.6, magneticTilt: 61.2 },
      },
    ],
  },
  // Reardon et al. 2024: the white dwarf's orbit, the one pulsar orbit known whole in 3D, with its tilt and
  // node, and the masses, 1.418 and 0.221 suns. The magnetic tilt is not known. The bow shock in hydrogen's red
  // light after Reardon et al. 2025, its apex some 1,400 AU ahead, the way the pulsar moves
  'psr-j0437-4715': {
    period: 0.005757451941593,
    magneticTilt: 40,
    rings: [],
    jets: [],
    seed: 2001,
    clockSpeed: 5,
    bowShock: { pa: 124.8, inc: 113, p: 2770, e: 1.06 },
    companions: [
      {
        name: 'ดาวแคระขาว',
        en: 'White dwarf',
        period: 5.74104635,
        a: 0.074072,
        e: 0.0000191805,
        omega: 1.359,
        omegaDot: 0.0155,
        t0: 54530.1722,
        i: 137.506,
        node: 208.3,
        share: 0.13484,
        radiusKm: 14000,
        color: '#eef2ff',
      },
    ],
  },
  // A black widow. Spin and orbit from LOFAR timing (Nieder et al. 2019): circular, so the time of periastron is
  // that of the ascending node. The companion and tilt from Romani et al. 2022's light-curve fit: 0.032 suns,
  // i 59.8, filling 0.79 of its Roche lobe (about 183,000 km), day side about 6200 K and night side 3085 K.
  // The magnetic tilt is not measured; 60 degrees lets a 10-degree beam reach us, as its pulses say it must
  'psr-j0952-0607': {
    period: 0.0014137983550231,
    magneticTilt: 60,
    rings: [],
    jets: [],
    seed: 2017,
    clockSpeed: 5,
    companions: [
      {
        name: 'ดาวคู่',
        en: 'Companion',
        period: 0.2674610347,
        a: 0.01085,
        e: 0,
        omega: 0,
        t0: 57980.4479516,
        i: 59.8,
        node: 0,
        share: 0.013434,
        radiusKm: 140000,
        color: '#ffb27a',
        heated: { day: '#ffe7cc', night: '#ff8a4c', dim: 0.18 },
      },
    ],
  },
  // An isolated neutron star seen only by its heat. Spin from van Kerkwijk & Kaplan 2008. Its X-rays pulse by
  // just 1%, so the hot polar cap must be turned almost to us all the time: Mignani et al. 2017's gaseous
  // atmosphere fit puts us 14 degrees off the spin axis and the magnetic axis 3.1 off it. Where the axis points
  // round our line of sight is not known; it is drawn along the optical polarisation angle. Never seen in radio,
  // so no beams. The H-alpha bow shock after van Kerkwijk & Kulkarni 2001: apex about 1" ahead and 2" to each
  // side at the star (1" is 123 AU), its axis at position angle 97, the motion 60 degrees off our line of sight
  'rx-j1856-3754': {
    period: 7.05520288,
    spinPa: 145,
    spinInclination: 14,
    magneticTilt: 3.1,
    rings: [],
    jets: [],
    seed: 1856,
    clockSpeed: 3,
    beams: false,
    bowShock: { pa: 97, inc: 60, p: 246, e: 1 },
  },
  // The Guitar Nebula. Spin from the ATNF catalogue; distance (830 pc, so 1" is 830 AU) and motion from Deller et
  // al. 2019's VLBI: 194 mas a year at position angle 49.3, about 765 km/s across the sky. The magnetic tilt and our
  // view 3.3 degrees off the magnetic axis from Basu, Mitra & Rankin 2015's beam model; where the spin axis
  // points on the sky is not known, and is drawn along the motion. The H-alpha shell: apex 0.096" ahead (de Vries
  // et al. 2022), a narrow conical head about 2" in radius closing some 15.5" back, a narrow neck whose width is guessed,
  // and the body's two bubbles from van Kerkwijk & Ingle 2008, 9" in radius 41" back and 16" in radius 65" back.
  // Its axis lies about 5 degrees out of the plane of the sky (de Vries et al.). The X-ray filament runs about
  // 2.5' to the north-west, some 115 degrees off the motion, with a fainter one about 40" the other way, both
  // about 20" wide (de Vries et al. 2022); drawn in the plane of the sky
  'psr-b2224-65': {
    period: 0.682542497406,
    spinPa: 49.3,
    spinInclination: 18.5,
    magneticTilt: 15.2,
    rings: [],
    jets: [],
    seed: 2224,
    clockSpeed: 3,
    shell: {
      pa: 49.3,
      inc: 85,
      profile: [
        [-80, 0],
        [0, 34],
        [83, 59],
        [249, 104],
        [498, 164],
        [830, 235],
        [1328, 334],
        [1992, 455],
        [2905, 609],
        [4150, 805],
        [5395, 989],
        [6640, 1165],
        [7885, 1335],
        [9130, 1499],
        [10375, 1660],
        [11205, 1565],
        [12035, 1237],
        [12533, 828],
        [12865, 502],
        [14110, 515],
        [16600, 540],
        [19920, 573],
        [23240, 606],
        [24900, 1283],
        [26560, 2027],
        [27390, 3422],
        [28220, 4695],
        [29880, 6211],
        [31540, 7043],
        [34030, 7470],
        [36520, 7043],
        [38180, 6250],
        [39840, 6598],
        [41500, 6947],
        [43990, 8784],
        [46480, 10980],
        [49800, 12615],
        [53950, 13280],
        [58100, 12615],
        [61420, 10980],
        [63910, 8784],
        [65570, 6429],
        [66400, 4621],
        [66898, 2951],
        [67230, 0],
      ],
      lumps: 0.15,
      n: 70000,
      alpha: 0.0016,
    },
    tails: [
      {
        path: [
          [0, 0],
          [-115400, 46600],
        ],
        width: 5000,
        n: 14000,
        alpha: 0.0028,
        grain: 1200,
      },
      {
        path: [
          [0, 0],
          [30800, -12400],
        ],
        width: 4000,
        n: 2500,
        alpha: 0.002,
        grain: 1200,
      },
    ],
  },
  // The fastest-spinning pulsar known, 716 turns a second, in the globular cluster Terzan 5. Spin and orbit from
  // Corcoran et al. 2026's timing; its spin-down cannot be told apart from the cluster's pull. The orbit's tilt
  // is not known: 60 degrees, the likeliest, gives a companion of 0.16 suns. Hessels et al. 2006 found it hidden
  // for some 40% of the orbit by gas 5 to 6 solar radii across and thought the companion likely bloated, maybe
  // filling its Roche lobe, which is how it is drawn (1.1 solar radii). The magnetic tilt is a guess. Terzan 5
  // after Lanzoni et al. 2010 (core 9", tidal radius 277") at Baumgardt & Vasiliev 2021's 6.62 kpc (1" is 6620
  // AU) and 1.09 million suns, about 2.4 million stars; the pulsar 13.9" from its centre, mostly west
  'psr-j1748-2446ad': {
    period: 0.0013959548139683,
    magneticTilt: 60,
    rings: [],
    jets: [],
    seed: 1748,
    clockSpeed: 5,
    clockReach: 30,
    cluster: { east: 90360, north: -18270, rc: 0.29, rt: 8.9, stars: 2400000 },
    companions: [
      {
        name: 'ดาวคู่',
        en: 'Companion',
        period: 1.09442881,
        a: 0.02385,
        e: 0,
        omega: 0,
        t0: 53318.995701960084,
        i: 60,
        node: 0,
        share: 0.1071,
        radiusKm: 780000,
        color: '#ffc58a',
        heated: { day: '#ffe2c4', night: '#ff9a5a', dim: 0.45 },
        cloud: { radiusKm: 2000000, n: 4000, alpha: 0.0007 },
      },
    ],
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
// hot spots mapped from its X-ray pulses, in place of the caps at the magnetic poles: each a circle, less any
// part under its hole (cos of a radius of -2 for none). -1 for a neutron star with no caps either
uniform int spots;
uniform vec3 spotC[2];
uniform float spotCos[2];
uniform vec3 holeC[2];
uniform float holeCos[2];
varying vec3 vN;
varying vec3 vView;
varying vec3 vLocal;
float inside(vec3 p, vec3 c, float cr) {
  return smoothstep(cr - 0.0015, cr + 0.0015, dot(p, c));
}
void main() {
  ${LOGDEPTH_FRAG}
  float facing = max(dot(normalize(vN), normalize(vView)), 0.0);
  // darker where it has mapped spots, so they stand out
  vec3 c = (spots > 0 ? vec3(0.32, 0.36, 0.55) : vec3(0.62, 0.7, 0.95)) * (0.45 + 0.55 * facing);
  float cap = 0.0;
  if (spots == 0) {
    cap = smoothstep(cos(radians(16.0)), cos(radians(6.0)), abs(dot(vLocal, pole)));
  }
  for (int k = 0; k < 2; k++) {
    if (k < spots) {
      vec3 p = normalize(vLocal);
      cap = max(cap, inside(p, spotC[k], spotCos[k]) * (1.0 - inside(p, holeC[k], holeCos[k])));
    }
  }
  c = mix(c, spots > 0 ? vec3(1.0, 0.93, 0.8) : vec3(1.0), cap);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}
`;

// a planet or white dwarf: plain shading in its colour
// a companion lit by the pulsar: hot on the face toward it, the far side left at its own cooler glow
const heatFrag = /* glsl */ `
${LOGDEPTH_FRAG_PARS}
uniform vec3 day;
uniform vec3 night;
uniform float dim;
uniform vec3 toPulsar;
varying vec3 vN;
varying vec3 vView;
varying vec3 vLocal;
void main() {
  ${LOGDEPTH_FRAG}
  float h = smoothstep(-0.25, 0.7, dot(normalize(vLocal), toPulsar));
  float facing = max(dot(normalize(vN), normalize(vView)), 0.0);
  vec3 c = mix(night * dim, day, h);
  gl_FragColor = vec4(c * (0.55 + 0.45 * facing), 1.0);
  #include <colorspace_fragment>
}
`;

const bodyFrag = /* glsl */ `
${LOGDEPTH_FRAG_PARS}
uniform vec3 color;
varying vec3 vN;
varying vec3 vView;
void main() {
  ${LOGDEPTH_FRAG}
  float facing = max(dot(normalize(vN), normalize(vView)), 0.0);
  gl_FragColor = vec4(color * (0.35 + 0.65 * facing), 1.0);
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
uniform vec3 tint;
varying float vAlpha;
void main() {
  ${LOGDEPTH_FRAG}
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = vAlpha * (1.0 - smoothstep(0.1, 1.0, d));
  gl_FragColor = vec4(tint * a, 1.0);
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
const J2000_MJD = 51544.5;

/** Where a companion is from its pulsar at `day` (days since J2000), in the sky frame: north, east, away. */
export function orbitAt(c: Companion, day: number, nu?: number): [number, number, number] {
  const t = day + J2000_MJD - c.t0;
  // the pulsar's periastron as timing gives it; the companion's is on the far side
  const w = (c.omega + 180 + ((c.omegaDot ?? 0) * t) / 365.25) * MathUtils.DEG2RAD;
  let v = nu;
  if (v === undefined) {
    const m = 2 * Math.PI * (t / c.period - Math.floor(t / c.period));
    let e = m;
    for (let k = 0; k < 8; k++) {
      e -= (e - c.e * Math.sin(e) - m) / (1 - c.e * Math.cos(e));
    }
    v = 2 * Math.atan2(Math.sqrt(1 + c.e) * Math.sin(e / 2), Math.sqrt(1 - c.e) * Math.cos(e / 2));
  }
  const r = (c.a * (1 - c.e * c.e)) / (1 + c.e * Math.cos(v));
  const u = w + v;
  const node = c.node * MathUtils.DEG2RAD;
  const inc = c.i * MathUtils.DEG2RAD;
  // the ascending node is where the companion moves away from us
  return [
    r * (Math.cos(node) * Math.cos(u) - Math.sin(node) * Math.sin(u) * Math.cos(inc)),
    r * (Math.sin(node) * Math.cos(u) + Math.cos(node) * Math.sin(u) * Math.cos(inc)),
    r * Math.sin(u) * Math.sin(inc),
  ];
}

/**
 * A neutron star with its magnetic field turning with it out to the light cylinder, and the beams from its
 * magnetic poles sweeping round like a lighthouse's.
 */
class NeutronStar {
  /** Placed at the star. */
  readonly root = new Group();
  // everything up to the light cylinder: drawn only close in, where it is anything but a point
  private readonly near = new Group();
  // turns with the star, about the spin axis
  private readonly rotor = new Group();
  readonly pole: Vector3;
  // where the field, turning with the star, would have to move at the speed of light: c P / 2π
  readonly cyl: number;
  private readonly fieldMat: LineBasicMaterial;
  private readonly cylMat: LineDashedMaterial;
  private readonly beamMat: ShaderMaterial;

  constructor(
    readonly period: number,
    readonly spin: Vector3,
    magneticTilt: number,
    spots: Spot[] = [],
    beams = true,
  ) {
    this.cyl = (299792.458 * period) / (2 * Math.PI) / AU_KM;
    // the magnetic axis at the start of a turn: tipped from the spin axis toward something perpendicular to it
    const side = new Vector3().crossVectors(spin, new Vector3(0, 0, 1)).normalize();
    const tilt = magneticTilt * MathUtils.DEG2RAD;
    this.pole = spin.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(side, Math.sin(tilt)).normalize();
    this.root.add(this.near);
    this.near.add(this.rotor);

    const star = new Mesh(
      new SphereGeometry(RADIUS, 96, 48),
      new ShaderMaterial({
        vertexShader: starVert,
        fragmentShader: starFrag,
        uniforms: { pole: { value: this.pole.clone() }, ...this.spotUniforms(spots, side) },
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
    const u = new Vector3().crossVectors(spin, side).normalize();
    for (const h of [-0.6, 0, 0.6]) {
      const pts: number[] = [];
      for (let k = 0; k < 128; k++) {
        const a = (k / 128) * Math.PI * 2;
        v3.copy(side)
          .multiplyScalar(Math.cos(a) * this.cyl)
          .addScaledVector(u, Math.sin(a) * this.cyl)
          .addScaledVector(spin, h * this.cyl);
        pts.push(v3.x, v3.y, v3.z);
      }
      const g = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(pts), 3));
      const loop = new LineLoop(g, this.cylMat);
      loop.computeLineDistances();
      loop.frustumCulled = false;
      this.near.add(loop);
    }

    this.beamMat = new ShaderMaterial({
      vertexShader: beamVert,
      fragmentShader: beamFrag,
      uniforms: { len: { value: this.cyl * 4 }, opacity: { value: 0.15 } },
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: AdditiveBlending,
    });
    if (beams) {
      this.rotor.add(this.makeBeams());
    }
  }

  /** Adds something that turns with the star. */
  carry(o: Object3D) {
    this.rotor.add(o);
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

  /** Turns the star to `day` and fades its parts by size on screen; returns how squarely a beam faces `toCam`. */
  // On the star, longitude 0 is where the magnetic axis starts its turn
  private spotUniforms(spots: Spot[], side: Vector3) {
    const u = new Vector3().crossVectors(this.spin, side);
    const at = (col: number, lon: number) => {
      const c = col * MathUtils.DEG2RAD;
      const l = lon * MathUtils.DEG2RAD;
      return this.spin
        .clone()
        .multiplyScalar(Math.cos(c))
        .addScaledVector(side, Math.sin(c) * Math.cos(l))
        .addScaledVector(u, Math.sin(c) * Math.sin(l));
    };
    const cos = (r: number) => Math.cos(r * MathUtils.DEG2RAD);
    return {
      spots: { value: spots.length },
      spotC: { value: [0, 1].map((k) => (spots[k] ? at(spots[k].col, spots[k].lon) : new Vector3())) },
      spotCos: { value: [0, 1].map((k) => (spots[k] ? cos(spots[k].r) : 2)) },
      holeC: {
        value: [0, 1].map((k) => (spots[k]?.hole ? at(spots[k].hole.col, spots[k].hole.lon) : new Vector3())),
      },
      holeCos: { value: [0, 1].map((k) => (spots[k]?.hole ? cos(spots[k].hole.r) : 2)) },
    };
  }

  update(day: number, toCam: Vec, pxPerAu: number, pr: number) {
    // in doubles: some 2.5e10 turns since 2000 still leave the fraction good to a millionth of one
    const turns = (day * 86400) / this.period;
    const phase = (turns - Math.floor(turns)) * Math.PI * 2;
    this.rotor.quaternion.setFromAxisAngle(this.spin, phase);
    const cylPx = 2 * this.cyl * pxPerAu * pr;
    this.near.visible = cylPx > 2;
    const fade = MathUtils.smoothstep(cylPx, 20, 120);
    this.fieldMat.opacity = 0.18 * fade;
    this.cylMat.opacity = 0.15 * fade;
    this.beamMat.uniforms.opacity.value = 0.15 * fade;
    q.setFromAxisAngle(this.spin, phase);
    const m = v3.copy(this.pole).applyQuaternion(q).applyQuaternion(this.root.quaternion);
    const camDist = Math.max(Math.hypot(...toCam), 1e-30);
    const look = Math.abs(m.x * toCam[0] + m.y * toCam[1] + m.z * toCam[2]) / camDist;
    return MathUtils.smoothstep(look, Math.cos((BEAM * Math.PI) / 180), Math.cos(0.02));
  }
}

// Abramowitz & Stegun 7.1.26, good to 1.5e-7
function erfc(x: number) {
  const t = 1 / (1 + 0.3275911 * x);
  const y = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  return y * Math.exp(-x * x);
}

/** A point of light, held at a size on screen. */
function marker(color: string) {
  const m = new Points(
    new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(3), 3)),
    new PointsMaterial({
      color: new Color(color),
      map: dot(),
      size: 7,
      sizeAttenuation: false,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    }),
  );
  m.frustumCulled = false;
  return m;
}

interface Orbiter {
  c: Companion;
  body: Group;
  mark: Points;
  star: NeutronStar | null;
  line: LineLoop;
  // the pulsar's own swing the other way, for a companion heavy enough to move it visibly
  reflex: LineLoop | null;
  builtOmega: number;
  heat: ShaderMaterial | null;
}

/**
 * A pulsar up close, as a model: the neutron star, its field and beams, and further out the rings and jets of
 * the wind it blows as Chandra sees them, or what orbits it.
 */
export class Pulsar {
  readonly id: string;
  readonly group = new Group();
  readonly clockReach: number;
  readonly clockSpeed: number;
  readonly clockKind: 'pulsar' | 'binary';
  private readonly star: NeutronStar;
  private readonly windMat: ShaderMaterial;
  private wind: Points | null = null;
  private shockMat: ShaderMaterial | null = null;
  private haloMat: ShaderMaterial | null = null;
  private flare: { day: number; tail: number; flash: Points; fireMat: ShaderMaterial } | null = null;
  private tailMat: ShaderMaterial | null = null;
  private cloudMat: ShaderMaterial | null = null;
  private readonly mark: Points;
  private readonly spec: PulsarSpec;
  private readonly axes: [Vec, Vec, Vec];
  readonly cluster: Cluster | null = null;
  private readonly orbiters: Orbiter[] = [];
  private readonly lineMat = new LineBasicMaterial({
    color: '#9fb4ff',
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
  });
  // in light years: past this the whole of it is too small to show
  private readonly reach: number;
  private visibleLabels = false;
  // Everything but its place in the sky. Out where it is, a double holds a position only to some tens of km,
  // so while the camera sits on one star the world is drawn from the centre of mass and this slides the other
  // way, by an offset small enough to keep to the metre
  private readonly inner = new Group();
  /** The star the camera is sitting on, if any. */
  track: 'pulsar' | 'companion' | null = null;

  constructor(id: string, parent: Group, pos: Vec, ra: number, dec: number) {
    this.id = id;
    this.spec = PULSARS[id];
    const comps = this.spec.companions ?? [];
    this.group.position.set(...pos);
    parent.add(this.group);
    this.group.add(this.inner);
    this.axes = skyAxes(ra, dec);
    if (this.spec.cluster) {
      const [north, east] = this.axes;
      const { east: e = 0, north: n = 0 } = this.spec.cluster;
      this.cluster = new Cluster(
        parent,
        pos.map((p, i) => p + e * east[i] + n * north[i]) as Vec,
        pos,
        this.spec.cluster,
        this.axes,
      );
    }
    const span = Math.max(0, ...comps.map((c) => c.a * (1 + c.e)));
    this.clockKind = comps.length ? 'binary' : 'pulsar';
    this.clockReach = this.spec.clockReach ?? Math.max(0.01, span * 6);
    this.clockSpeed = this.spec.clockSpeed ?? 1;
    this.reach =
      2 *
      Math.max(
        ...this.spec.rings.map((r) => r[0]),
        ...this.spec.jets.map((j) => j[2]),
        (span * 1.5) / AU_PER_LY,
        this.spec.bowShock ? (this.spec.bowShock.p * 3) / AU_PER_LY : 0,
        ...(this.spec.shell?.profile ?? []).map(([z]) => Math.abs(z) / AU_PER_LY),
        ...(this.spec.tails ?? []).flatMap((t) => t.path.map(([e, n]) => Math.hypot(e, n) / AU_PER_LY)),
        this.spec.halo ? this.spec.halo.rd * 2 : 0,
        // its light cylinder, for one with nothing else round it
        (299792.458 * this.spec.period) / (2 * Math.PI) / AU_KM / AU_PER_LY,
      );

    const spin = this.spinAxis();
    this.star = new NeutronStar(
      this.spec.period,
      spin,
      this.spec.magneticTilt,
      this.spec.spots,
      this.spec.beams !== false,
    );
    this.inner.add(this.star.root);

    this.windMat = new ShaderMaterial({
      vertexShader: windVert,
      fragmentShader: windFrag,
      uniforms: { scale: { value: 1 }, tint: { value: new Color(0.72, 0.8, 1.0) } },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    if (this.spec.flare) {
      this.makeFlare(spin);
    }
    if (this.spec.bowShock) {
      this.shockMat = this.windMat.clone();
      // hydrogen glowing red where the shock heats it
      this.shockMat.uniforms.tint.value = new Color(1.0, 0.35, 0.4);
      this.inner.add(this.makeShock(this.spec.bowShock, this.shockMat));
    }
    if (this.spec.shell) {
      this.shockMat ??= this.windMat.clone();
      this.shockMat.uniforms.tint.value = new Color(1.0, 0.35, 0.4);
      this.inner.add(this.makeShell(this.spec.shell, this.shockMat));
    }
    if (this.spec.tails) {
      this.inner.add(this.makeTails(this.spec.tails));
    }
    if (this.spec.halo) {
      this.haloMat = this.windMat.clone();
      // gamma rays have no colour: this is a stand-in
      this.haloMat.uniforms.tint.value = new Color(0.75, 0.45, 1.0);
      this.inner.add(this.makeHalo(this.spec.halo, this.haloMat));
    }
    if (this.spec.rings.length || this.spec.jets.length) {
      const side = new Vector3().crossVectors(spin, new Vector3(0, 0, 1)).normalize();
      this.wind = this.makeWind(spin, side, new Vector3().crossVectors(spin, side).normalize());
      this.inner.add(this.wind);
    }

    // a point of light while the star is too small to see, flashing as a beam sweeps past the camera
    this.mark = marker('#dfe8ff');
    this.star.root.add(this.mark);

    for (const c of comps) {
      const body = new Group();
      this.inner.add(body);
      const mark = marker(c.color);
      body.add(mark);
      let star: NeutronStar | null = null;
      let heat: ShaderMaterial | null = null;
      if (c.heated) {
        heat = new ShaderMaterial({
          vertexShader: starVert,
          fragmentShader: heatFrag,
          uniforms: {
            day: { value: new Color(c.heated.day) },
            night: { value: new Color(c.heated.night) },
            dim: { value: c.heated.dim },
            toPulsar: { value: new Vector3(1, 0, 0) },
          },
        });
        body.add(new Mesh(new SphereGeometry(c.radiusKm / AU_KM, 48, 24), heat));
      } else if (c.spin) {
        // tipped off the orbit's axis by its misalignment
        const n = this.orbitNormal(c);
        const t = new Vector3().crossVectors(n, new Vector3(0, 0, 1)).normalize();
        const a = c.spin.misalign * MathUtils.DEG2RAD;
        const s = n.clone().multiplyScalar(Math.cos(a)).addScaledVector(t, Math.sin(a)).normalize();
        star = new NeutronStar(c.spin.period, s, c.spin.magneticTilt);
        body.add(star.root);
      } else {
        body.add(
          new Mesh(
            new SphereGeometry(c.radiusKm / AU_KM, c.neutron ? 96 : 32, c.neutron ? 48 : 16),
            c.neutron
              ? new ShaderMaterial({
                  vertexShader: starVert,
                  fragmentShader: starFrag,
                  uniforms: {
                    pole: { value: new Vector3(0, 0, 1) },
                    spots: { value: -1 },
                    spotC: { value: [new Vector3(), new Vector3()] },
                    spotCos: { value: [2, 2] },
                    holeC: { value: [new Vector3(), new Vector3()] },
                    holeCos: { value: [2, 2] },
                  },
                })
              : new ShaderMaterial({
                  vertexShader: starVert,
                  fragmentShader: bodyFrag,
                  uniforms: { color: { value: new Color(c.color) } },
                }),
          ),
        );
      }
      if (c.cloud) {
        body.add(this.makeCloud(c.cloud));
      }
      const line = new LineLoop(new BufferGeometry(), this.lineMat);
      line.frustumCulled = false;
      this.inner.add(line);
      let reflex: LineLoop | null = null;
      if (c.share > 0.05) {
        reflex = new LineLoop(new BufferGeometry(), this.lineMat);
        reflex.frustumCulled = false;
        this.inner.add(reflex);
      }
      const o: Orbiter = { c, body, mark, star, line, reflex, builtOmega: Number.NaN, heat };
      this.orbiters.push(o);
    }
  }

  /** Sky-frame north, east, away into ecliptic. */
  private toEcl(n: number, e: number, a: number) {
    const [N, E, A] = this.axes;
    return new Vector3(
      n * N[0] + e * E[0] + a * A[0],
      n * N[1] + e * E[1] + a * A[1],
      n * N[2] + e * E[2] + a * A[2],
    );
  }

  /** The way an orbit's angular momentum points. */
  private orbitNormal(c: Companion) {
    const p = this.toEcl(...orbitAt(c, 0, 0));
    const r = this.toEcl(...orbitAt(c, 0, Math.PI / 2));
    return p.cross(r).normalize();
  }

  // Where geodetic precession has its spin axis on `day`, in Weisberg & Taylor's frame: z along the orbit's
  // angular momentum, x toward the line of sight from us to it
  private precessedSpin(day: number) {
    const p = this.spec.precession as NonNullable<PulsarSpec['precession']>;
    const z = this.orbitNormal((this.spec.companions ?? [])[0]);
    const k = new Vector3(...this.axes[2]);
    const x = k.addScaledVector(z, -k.dot(z)).normalize();
    const y = new Vector3().crossVectors(z, x);
    const phi = p.rate * (2000 + day / 365.25 - p.epoch) * MathUtils.DEG2RAD;
    const l = p.lambda * MathUtils.DEG2RAD;
    return z
      .multiplyScalar(Math.cos(l))
      .addScaledVector(x, Math.cos(phi) * Math.sin(l))
      .addScaledVector(y, Math.sin(phi) * Math.sin(l));
  }

  /** Measured from its wind, or, spun up by what orbits it, along that orbit's axis. */
  private spinAxis() {
    const s = this.spec;
    if (s.spinPa === undefined || s.spinInclination === undefined) {
      return this.orbitNormal((s.companions ?? [])[0]);
    }
    const pa = s.spinPa * MathUtils.DEG2RAD;
    const inc = s.spinInclination * MathUtils.DEG2RAD;
    const [north, east, away] = this.axes;
    const v = [0, 1, 2].map(
      (c) => -Math.cos(inc) * away[c] + Math.sin(inc) * (Math.cos(pa) * north[c] + Math.sin(pa) * east[c]),
    );
    return new Vector3(...v).normalize();
  }

  /**
   * What the wind from the pulsar makes, as Chandra shows it: rings round its equator where the wind is
   * shocked, and jets along the spin axis, the one toward us brighter.
   */
  private makeWind(spin: Vector3, side: Vector3, u: Vector3) {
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
          .addScaledVector(spin, along + thick * r * gauss());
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
        v3.copy(spin)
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

  /**
   * The shell the pulsar's wind pushes up ahead of it as it ploughs through the gas between the stars: a
   * hyperboloid r = p / (1 + e cos θ) round the axis it points along.
   */
  private makeShock(s: NonNullable<PulsarSpec['bowShock']>, mat: ShaderMaterial) {
    const [north, east, away] = this.axes;
    const pa = s.pa * MathUtils.DEG2RAD;
    const inc = s.inc * MathUtils.DEG2RAD;
    const d = new Vector3(
      ...[0, 1, 2].map(
        (c) => -Math.cos(inc) * away[c] + Math.sin(inc) * (Math.cos(pa) * north[c] + Math.sin(pa) * east[c]),
      ),
    ).normalize();
    const s1 = new Vector3().crossVectors(d, new Vector3(0, 0, 1)).normalize();
    const s2 = new Vector3().crossVectors(d, s1);
    const rand = rng(this.spec.seed + 1);
    const pos: number[] = [];
    const size: number[] = [];
    const alpha: number[] = [];
    // out to where the arms have swept back about as far behind the pulsar as the apex is ahead
    const far = Math.acos(-0.75 / s.e);
    for (let i = 0; i < 9000; i++) {
      const th = far * Math.sqrt(rand());
      const phi = rand() * Math.PI * 2;
      const r = (s.p / (1 + s.e * Math.cos(th))) * (1 + 0.02 * (rand() - 0.5));
      v3.copy(d)
        .multiplyScalar(r * Math.cos(th))
        .addScaledVector(s1, r * Math.sin(th) * Math.cos(phi))
        .addScaledVector(s2, r * Math.sin(th) * Math.sin(phi));
      pos.push(v3.x, v3.y, v3.z);
      size.push(r * 0.04);
      // brightest at the apex, fading down the arms
      alpha.push(0.02 * (1 - th / far) ** 1.5);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('aSize', new BufferAttribute(new Float32Array(size), 1));
    g.setAttribute('aAlpha', new BufferAttribute(new Float32Array(alpha), 1));
    const pts = new Points(g, mat);
    pts.frustumCulled = false;
    return pts;
  }

  private makeCloud(cl: NonNullable<Companion['cloud']>) {
    const rand = rng(this.spec.seed + 4);
    const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-9)) * Math.cos(2 * Math.PI * rand());
    const r = cl.radiusKm / AU_KM;
    const pos: number[] = [];
    const size: number[] = [];
    const alpha: number[] = [];
    for (let i = 0; i < cl.n; i++) {
      pos.push(gauss() * r * 0.45, gauss() * r * 0.45, gauss() * r * 0.45);
      size.push(r * 0.25);
      alpha.push(cl.alpha);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('aSize', new BufferAttribute(new Float32Array(size), 1));
    g.setAttribute('aAlpha', new BufferAttribute(new Float32Array(alpha), 1));
    const mat = this.windMat.clone();
    // the gas is hot plasma no eye would see; a dull warm grey marks it
    mat.uniforms.tint.value = new Color(0.8, 0.6, 0.5);
    this.cloudMat = mat;
    const pts = new Points(g, mat);
    pts.frustumCulled = false;
    return pts;
  }

  private makeShell(s: NonNullable<PulsarSpec['shell']>, mat: ShaderMaterial) {
    const [north, east, away] = this.axes;
    const pa = s.pa * MathUtils.DEG2RAD;
    const inc = s.inc * MathUtils.DEG2RAD;
    const d = new Vector3(
      ...[0, 1, 2].map(
        (c) => -Math.cos(inc) * away[c] + Math.sin(inc) * (Math.cos(pa) * north[c] + Math.sin(pa) * east[c]),
      ),
    ).normalize();
    const s1 = new Vector3().crossVectors(d, new Vector3(0, 0, 1)).normalize();
    const s2 = new Vector3().crossVectors(d, s1);
    const prof = s.profile;
    const radius = (z: number) => {
      let i = 0;
      while (i < prof.length - 2 && z > prof[i + 1][0]) {
        i++;
      }
      const [z0, r0] = prof[i];
      const [z1, r1] = prof[i + 1];
      return r0 + ((r1 - r0) * (z - z0)) / (z1 - z0);
    };
    const zMin = prof[0][0];
    const zMax = prof[prof.length - 1][0];
    const rMax = Math.max(...prof.map(([, r]) => r));
    const rand = rng(this.spec.seed + 3);
    const len = zMax - zMin;
    // irregular bulges and dents, few round the axis and slow along it, and a slow wander of the axis itself
    const modes = Array.from({ length: 10 }, () => ({
      m: 1 + Math.floor(rand() * 3),
      k: (2 + rand() * 10) / len,
      ph: rand() * Math.PI * 2,
      a: 0.5 + rand(),
    }));
    const norm = Math.sqrt(modes.reduce((t, w) => t + w.a * w.a, 0) / 2);
    const bend = [0, 1].map(() => ({ k: (1.5 + rand() * 2) / len, ph: rand() * Math.PI * 2 }));
    // smooth at the head, where the shock is freshly made, rough downstream where the gas has had time to vary
    const rough = (z: number) => MathUtils.smoothstep(z, 0.12 * len, 0.35 * len);
    const pos: number[] = [];
    const size: number[] = [];
    const alpha: number[] = [];
    for (let k = 0; k < s.n; k++) {
      // spread over the surface, though the narrow head gets more than its area's share, or it would vanish beside
      // the wide bubbles behind; the neck does not, and is as faint as it is in the pictures
      const z = zMin + len * rand();
      const r = radius(z);
      if (rand() * rMax > (z < 0.2 * len ? Math.max(r, rMax * 0.3) : r)) {
        k--;
        continue;
      }
      const phi = rand() * Math.PI * 2;
      let lump = 0;
      for (const w of modes) {
        lump += w.a * Math.sin(w.m * phi + w.k * z * Math.PI * 2 + w.ph);
      }
      const rr = r * (1 + s.lumps * rough(z) * (lump / norm) + 0.03 * (rand() - 0.5));
      const off = bend.map((b) => s.lumps * 0.5 * rough(z) * rMax * Math.sin(b.k * z * Math.PI * 2 + b.ph));
      v3.copy(d)
        .multiplyScalar(-z)
        .addScaledVector(s1, rr * Math.cos(phi) + off[0])
        .addScaledVector(s2, rr * Math.sin(phi) + off[1]);
      pos.push(v3.x, v3.y, v3.z);
      // fine grains, so the bubbles show as thin rims round a dim inside; the narrow parts coarser, or from far
      // enough to see the whole they would be too small to show
      size.push(Math.max(r * 0.03, rMax * 0.02));
      // the head, freshly shocked, is the brightest part
      alpha.push(s.alpha * (1 + 14 * Math.exp(-Math.max(z, 0) / (0.12 * len))));
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('aSize', new BufferAttribute(new Float32Array(size), 1));
    g.setAttribute('aAlpha', new BufferAttribute(new Float32Array(alpha), 1));
    const pts = new Points(g, mat);
    pts.frustumCulled = false;
    return pts;
  }

  private makeTails(tails: NonNullable<PulsarSpec['tails']>) {
    const [north, east] = this.axes;
    const rand = rng(this.spec.seed + 2);
    const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-9)) * Math.cos(2 * Math.PI * rand());
    const pos: number[] = [];
    const size: number[] = [];
    const alpha: number[] = [];
    const away = new Vector3(...this.axes[2]);
    for (const t of tails) {
      // spaced along the path by length, so the points sit evenly however the path was traced
      const lens = t.path.slice(1).map(([e, n], i) => Math.hypot(e - t.path[i][0], n - t.path[i][1]));
      const total = lens.reduce((a, b) => a + b, 0);
      // Chandra shows them broken into clumps with gaps between, brightest where they leave the pulsar: the
      // clumps are made up, only that they are there is not
      const clumps: [at: number, len: number, strength: number][] = [[0, total * 0.06, 3]];
      for (let c = 0; c < 7; c++) {
        clumps.push([rand() * total, total * (0.03 + 0.06 * rand()), 0.4 + 1.6 * rand()]);
      }
      const density = (s: number) =>
        0.08 + clumps.reduce((a, [at, len, k]) => a + k * Math.exp(-(((s - at) / len) ** 2)), 0);
      for (let k = 0; k < t.n; k++) {
        let s = rand() * total;
        if (rand() * 3.5 > density(s)) {
          k--;
          continue;
        }
        let i = 0;
        while (i < lens.length - 1 && s > lens[i]) {
          s -= lens[i++];
        }
        const f = s / lens[i];
        const e = t.path[i][0] + (t.path[i + 1][0] - t.path[i][0]) * f + gauss() * t.width;
        const n = t.path[i][1] + (t.path[i + 1][1] - t.path[i][1]) * f + gauss() * t.width;
        v3.set(...north)
          .multiplyScalar(n)
          .addScaledVector(new Vector3(...east), e)
          .addScaledVector(away, gauss() * t.width);
        pos.push(v3.x, v3.y, v3.z);
        size.push(t.grain ?? t.width);
        alpha.push(t.alpha);
      }
    }
    const mat = this.windMat.clone();
    // false colour, as in Chandra's own pictures of it
    mat.uniforms.tint.value = new Color(0.5, 0.5, 1.0);
    this.tailMat = mat;
    return this.points(pos, size, alpha, mat);
  }

  // The spike as a flash that swamps everything, and after it a fireball held to the star by its field, turning
  // with it, so that it pulses as it goes round
  private makeFlare(spin: Vector3) {
    const f = this.spec.flare as NonNullable<PulsarSpec['flare']>;
    const flash = marker('#f4ecff');
    this.star.root.add(flash);
    const fireMat = this.windMat.clone();
    const rand = rng(this.spec.seed + 4);
    const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-9)) * Math.cos(2 * Math.PI * rand());
    const out = new Vector3().crossVectors(spin, this.star.pole).normalize();
    if (out.lengthSq() === 0) {
      out.set(1, 0, 0);
    }
    const pos: number[] = [];
    const size: number[] = [];
    const alpha: number[] = [];
    for (let k = 0; k < 2500; k++) {
      v3.copy(out)
        .multiplyScalar(RADIUS * 1.9)
        .add(new Vector3(gauss(), gauss(), gauss()).multiplyScalar(RADIUS * 0.4));
      pos.push(v3.x, v3.y, v3.z);
      size.push(RADIUS * 0.25);
      alpha.push(0.025);
    }
    this.star.carry(this.points(pos, size, alpha, fireMat));
    this.flare = { day: dayOf(new Date(f.at)), tail: f.tail, flash, fireMat };
  }

  // How bright the flare is `t` seconds after its spike: a one second precursor 142 s before, the spike, then
  // the tail fading away. The shapes are drawn to look right, not fitted to the light curve
  private flareAt(t: number, tail: number) {
    const pre = t > -142 && t < -141 ? 0.08 : 0;
    const spike = t >= 0 ? Math.exp(-t / 0.15) : 0;
    const fading = t > 0 && t < tail ? (1 - t / tail) ** 1.5 * MathUtils.smoothstep(t, 0, 1) : 0;
    return { flash: Math.max(pre, spike), fire: fading };
  }

  /** How thick its halo is about a camera `d` AU off, 0 to 1: as erfc, which is 1 at the star. */
  hazeAt(d: number) {
    const h = this.spec.halo;
    return h ? erfc(d / (h.rd * AU_PER_LY)) : 0;
  }

  private makeHalo(h: NonNullable<PulsarSpec['halo']>, mat: ShaderMaterial) {
    const rand = rng(this.spec.seed + 3);
    const rd = h.rd * AU_PER_LY;
    const pos: number[] = [];
    const size: number[] = [];
    const alpha: number[] = [];
    // the number in a shell goes as r² erfc(r / rd) / r: drawn by rejection out to 2.5 rd
    while (pos.length < h.n * 3) {
      const x = rand() * 2.5;
      if (rand() * 0.25 > x * erfc(x)) {
        continue;
      }
      const z = rand() * 2 - 1;
      const phi = rand() * Math.PI * 2;
      const q = Math.sqrt(1 - z * z);
      pos.push(rd * x * q * Math.cos(phi), rd * x * q * Math.sin(phi), rd * x * z);
      size.push(rd * 0.12);
      alpha.push(h.alpha);
    }
    return this.points(pos, size, alpha, mat);
  }

  private points(pos: number[], size: number[], alpha: number[], mat: ShaderMaterial) {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('aSize', new BufferAttribute(new Float32Array(size), 1));
    g.setAttribute('aAlpha', new BufferAttribute(new Float32Array(alpha), 1));
    const pts = new Points(g, mat);
    pts.frustumCulled = false;
    return pts;
  }

  /** The orbit lines, redrawn as periastron moves on. */
  private drawOrbit(o: Orbiter, day: number) {
    const t = day + J2000_MJD - o.c.t0;
    const omega = o.c.omega + ((o.c.omegaDot ?? 0) * t) / 365.25;
    if (Math.abs(omega - o.builtOmega) < 0.05) {
      return;
    }
    o.builtOmega = omega;
    const fixed = { ...o.c, omega, omegaDot: 0, t0: day + J2000_MJD };
    const own: number[] = [];
    const swing: number[] = [];
    for (let k = 0; k < 256; k++) {
      const p = this.toEcl(...orbitAt(fixed, 0, (k / 256) * Math.PI * 2));
      own.push(p.x * (1 - o.c.share), p.y * (1 - o.c.share), p.z * (1 - o.c.share));
      swing.push(-p.x * o.c.share, -p.y * o.c.share, -p.z * o.c.share);
    }
    o.line.geometry.setAttribute('position', new BufferAttribute(new Float32Array(own), 3));
    o.reflex?.geometry.setAttribute('position', new BufferAttribute(new Float32Array(swing), 3));
  }

  /**
   * Seen from Earth an orbit near edge on is only a line; looked at from 40 degrees off our line of sight,
   * toward its axis, it opens out.
   */
  look(): Vec | undefined {
    if (this.spec.lookFrom !== undefined) {
      // looked at from that far round from the spin axis's north, on the side toward us
      const spin = this.spinAxis();
      const toUs = new Vector3(...this.axes[2]).negate();
      const across = toUs.addScaledVector(spin, -toUs.dot(spin)).normalize();
      const a = this.spec.lookFrom * MathUtils.DEG2RAD;
      const from = spin.multiplyScalar(Math.cos(a)).addScaledVector(across, Math.sin(a));
      return [-from.x, -from.y, -from.z];
    }
    const c = (this.spec.companions ?? [])[0];
    if (!c || Math.abs(Math.cos(c.i * MathUtils.DEG2RAD)) > 0.5) {
      return undefined;
    }
    const n = this.orbitNormal(c);
    const away = new Vector3(...this.axes[2]);
    // the side of the axis toward us
    if (n.dot(away) > 0) {
      n.negate();
    }
    const a = 40 * MathUtils.DEG2RAD;
    const d = away.multiplyScalar(Math.cos(a)).addScaledVector(n, -Math.sin(a)).normalize();
    return [d.x, d.y, d.z];
  }

  /** Names for what orbits it, in world coordinates, while they show. */
  /** Its centre of mass from `focus`, wherever the view following one star has slid it. */
  centreFrom(focus: Vec): Vec {
    const g = this.group.position;
    const s = this.inner.position;
    return [g.x - focus[0] + s.x, g.y - focus[1] + s.y, g.z - focus[2] + s.z];
  }

  /** Names for what orbits it, placed from `focus`: added to where the system is, they would lose the km. */
  labels(lang: 'th' | 'en', focus: Vec): { id: string; text: string; rel: Vec; color: string }[] {
    if (!this.visibleLabels) {
      return [];
    }
    const g = this.group.position;
    const s = this.inner.position;
    return this.orbiters.map((o, i) => {
      const p = o.body.position;
      return {
        id: `${this.id}:${i}`,
        text: lang === 'en' ? o.c.en : o.c.name,
        rel: [
          g.x - focus[0] + (s.x + p.x),
          g.y - focus[1] + (s.y + p.y),
          g.z - focus[2] + (s.z + p.z),
        ] as Vec,
        color: o.c.color,
      };
    });
  }

  /** Where the pulsar, or its first companion, is from the centre of mass on `day`. */
  offset(on: 'pulsar' | 'companion', day: number): Vector3 {
    const { at, bodies } = this.placed(day);
    return on === 'companion' && bodies.length ? bodies[0] : at;
  }

  // The pulsar swings opposite each companion by that companion's share of their mass. An outer companion goes
  // round the inner pair's centre, which swings the other way and carries the inner orbits with it.
  private placed(day: number) {
    const rel = this.orbiters.map((o) => this.toEcl(...orbitAt(o.c, day)));
    const centre = new Vector3();
    for (const [i, o] of this.orbiters.entries()) {
      if (o.c.outer) {
        centre.addScaledVector(rel[i], -o.c.share);
      }
    }
    const at = centre.clone();
    for (const [i, o] of this.orbiters.entries()) {
      if (!o.c.outer) {
        at.addScaledVector(rel[i], -o.c.share);
      }
    }
    const bodies = this.orbiters.map((o, i) => (o.c.outer ? centre : at).clone().add(rel[i]));
    return { at, bodies, centre };
  }

  /** `pxAt` gives pixels per AU at a distance from the camera: the stars can be far off the centre of mass. */
  /** Turns the star and moves what orbits it to `day`, and fades its parts by how big they are on screen. */
  update(day: number, toCam: Vec, pxAt: (d: number) => number, pr: number, orbits = true) {
    // a shift in where it is drawn only: `toCam` is from the centre of mass either way
    if (this.track && this.orbiters.length) {
      this.inner.position.copy(this.offset(this.track, day)).negate();
    } else {
      this.inner.position.set(0, 0, 0);
    }
    const camDist = Math.hypot(...toCam);
    const pxPerAu = pxAt(camDist);
    const { at, bodies, centre } = this.placed(day);
    this.star.root.position.copy(at);
    const toStar: Vec = [toCam[0] - at.x, toCam[1] - at.y, toCam[2] - at.z];
    const starPxPerAu = pxAt(Math.hypot(...toStar));
    if (this.spec.precession) {
      this.star.root.quaternion.setFromUnitVectors(this.star.spin, this.precessedSpin(day));
    }
    const flash = this.star.update(day, toStar, starPxPerAu, pr);
    const starPx = 2 * RADIUS * starPxPerAu * pr;
    this.windMat.uniforms.scale.value = pxPerAu * camDist * pr;
    if (this.flare) {
      const { flash, fire } = this.flareAt((day - this.flare.day) * 86400, this.flare.tail);
      const fm = this.flare.flash.material as PointsMaterial;
      fm.size = 10 + 900 * flash;
      fm.opacity = Math.min(1, flash * 3);
      this.flare.flash.visible = flash > 0.001;
      this.flare.fireMat.uniforms.tint.value.setRGB(1.0 * fire, 0.72 * fire, 0.45 * fire);
      this.flare.fireMat.uniforms.scale.value = starPxPerAu * Math.hypot(...toStar) * pr;
    }
    for (const m of [this.shockMat, this.haloMat, this.tailMat, this.cloudMat]) {
      if (m) {
        m.uniforms.scale.value = pxPerAu * camDist * pr;
      }
    }
    if (this.haloMat && this.spec.halo) {
      // from inside, a faint haze all round; it fills out as the camera backs out of it
      const f = 0.25 + 0.75 * MathUtils.smoothstep(camDist / (this.spec.halo.rd * AU_PER_LY), 0.4, 1.5);
      this.haloMat.uniforms.tint.value.setRGB(0.75 * f, 0.45 * f, f);
    }
    // the whole of it under a few pixels: the nebula round it, if any, is all there is to see; and nothing
    // before the supernova that made it
    const born = appears(this.id);
    this.group.visible = this.reach * AU_PER_LY * pxPerAu * pr > 4 && (born === undefined || day >= born);
    if (this.wind) {
      // a young one's wind has had less time to blow out its rings and jets: taken to grow as the nebula does
      const k = remnantGrowth(this.id, day);
      this.wind.visible = k > 0.001;
      this.wind.scale.setScalar(Math.max(k, 0.001));
    }
    const mat = this.mark.material as PointsMaterial;
    mat.opacity = (0.35 + 0.65 * flash) * (1 - MathUtils.smoothstep(starPx, 2, 6));
    mat.size = 7 + 9 * flash;
    let widest = 0;
    for (const [i, o] of this.orbiters.entries()) {
      o.body.position.copy(bodies[i]);
      if (o.heat) {
        o.heat.uniforms.toPulsar.value.copy(at).sub(bodies[i]).normalize();
      }
      o.line.visible = orbits;
      if (o.reflex) {
        o.reflex.visible = orbits;
      }
      if (!o.c.outer) {
        o.line.position.copy(centre);
        o.reflex?.position.copy(centre);
      }
      this.drawOrbit(o, day);
      const orbitPx = 2 * o.c.a * pxPerAu * pr;
      widest = Math.max(widest, orbitPx);
      const m = o.mark.material as PointsMaterial;
      // seen from far off, the planets crowd onto the pulsar; they show once their orbits open out
      const open = MathUtils.smoothstep(orbitPx, 8, 30);
      const toBody: Vec = [
        toCam[0] - o.body.position.x,
        toCam[1] - o.body.position.y,
        toCam[2] - o.body.position.z,
      ];
      const bodyPxPerAu = pxAt(Math.hypot(...toBody));
      const px = 2 * (o.c.spin ? RADIUS : o.c.radiusKm / AU_KM) * bodyPxPerAu * pr;
      const f = o.star ? o.star.update(day, toBody, bodyPxPerAu, pr) : 0;
      m.opacity = open * (0.7 + 0.3 * f) * (1 - MathUtils.smoothstep(px, 2, 6));
      m.size = 6 + 6 * f;
    }
    this.lineMat.opacity = 0.3 * MathUtils.smoothstep(widest, 20, 80);
    this.visibleLabels = this.group.visible && widest > 40;
  }
}
