import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  CustomBlending,
  Group,
  MathUtils,
  type Object3D,
  OneFactor,
  OneMinusSrcAlphaFactor,
  Plane,
  Points,
  PointsMaterial,
  Quaternion,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three';
import type { Vec } from '../astro/kepler';
import { ARMS, galactic, LY_PER_KPC } from './galaxy';
import { EXTINCTION, LOGDEPTH_FRAG, LOGDEPTH_FRAG_PARS, LOGDEPTH_VERT, LOGDEPTH_VERT_PARS } from './glsl';
import { cutAcross, type Hole, HoleDisk, skyAxes } from './hole';
import { rng } from './particles';
import { GALACTIC_POLE } from './sgra';
import { cloudTexture, haze } from './textures';

const AU_PER_LY = 63241;

interface QuasarModel {
  /** Mass in suns, and redshift. */
  mass: number;
  z: number;
  /** Temperature of the disk's inner edge in K, and where it ends in Schwarzschild radii. */
  tIn: number;
  outer: number;
  /** Radius of the broad-line region, and where the dust starts and thins out, in light years. */
  blrLy: number;
  torusInLy: number;
  torusOutLy: number;
  /** The disk's tilt to our line of sight and the position angle its axis leans to on the sky. */
  inclination: number;
  tiltPa: number;
  /** A jet along the axis toward us, and how long it is in light years. */
  jetLy?: number;
  /**
   * Its galaxy, an elliptical: half its light within `reLy`, its outline `axisRatio` as wide across as along,
   * the long way at position angle `pa` on the sky.
   */
  host?: {
    reLy: number;
    axisRatio: number;
    pa: number;
    count?: number;
    /** Where its light ends, in half-light radii, if short of the usual eight. */
    edgeRe?: number;
    /** Light spread evenly rather than heaped in the middle, a Gaussian: a Sersic index near 0.5. */
    even?: boolean;
    /**
     * Light falling off exponentially on the sky, a Sersic index of 1, `reLy` along its long axis. How deep it is
     * along our line of sight is not seen, so as deep as it is wide.
     */
    exponential?: boolean;
    /** Its stars all newly formed, blue-white. */
    young?: boolean;
    /** The share of its stars that are cool orange giants, if not seven in ten: fewer in a metal-poor galaxy. */
    giants?: number;
    /** How bright its stars are drawn, if not as an elliptical's: a diffuse galaxy is faint. */
    glow?: number;
  };
  /**
   * Its globular clusters, each so far east and north of the middle in light years and its absolute V magnitude
   * against the whole galaxy's `ofV`. How far each lies along our line of sight is not known.
   */
  clusters?: { ofV: number; at: [number, number, number][] };
  /**
   * A warped disk of dust and gas across the galaxy, as tilted rings: radius in light years, the ring's
   * inclination (past 90 its other side is the near one) and the position angle of its long axis on the sky.
   */
  dustLane?: [number, number, number][];
  /** The dust lane gathered into a ring `ly` out and some `widthLy` across, rather than filling in to its middle. */
  dustRing?: { ly: number; widthLy: number };
  /**
   * A thin disk of stars: falling off outward over `scaleLy`, cut at `outerLy`, tilted `inclination` to our line
   * of sight with its long axis at position angle `pa`.
   */
  starDisk?: {
    scaleLy: number;
    outerLy: number;
    inclination: number;
    pa: number;
    /** How many of its stars, and how bright each against the bulge's (edge on, a thin disk piles them up). */
    count: number;
    glow: number;
    /** Rings of young stars: radius and full width at half the peak, light years, and the share of the disk's
     * stars in each. */
    rings?: { ly: number; widthLy: number; share: number }[];
  };
  /**
   * Spiral arms in the disk of stars: `arms` of them, opening out at `pitch` degrees, one passing the disk's long
   * axis at its scale length `phase` degrees round from it, winding out `winding` 1 one way on the sky and -1 the
   * other; `share` of the disk's stars in them, and its dust and young stars along them.
   */
  /** `widthLy`, how wide an arm's stars spread, for a galaxy whose arms are measured that narrow. */
  spiral?: { arms: number; pitch: number; phase: number; winding: 1 | -1; share: number; widthLy?: number };
  /** A galaxy with no black hole worth drawing: no disk or shadow at its middle. */
  noHole?: boolean;
  /**
   * How it turns over millions of years, all of it as one: a spiral at its arms' pattern speed, the rest at the
   * rate measured where it says, in km/s/kpc, and the position angle on the sky of the side going away from us.
   */
  spin?: { kmsKpc: number; recedingPa?: number };
  /** Laid out in the Milky Way's own coordinates (galaxy.ts) instead of by its tilt on our sky. */
  galactic?: boolean;
  /** Arms measured one by one, in place of `spiral`'s matching pairs, which still gives the share in them. */
  armList?: { ly: number; beta: number; pitch: number; weight: number; span?: readonly [number, number] }[];
  /** A bar of stars: spreads along it, across it and up, and its angle from the line to the Sun. */
  bar?: { sigmaLy: [number, number, number]; angle: number; count: number };
  /** No crowd of stars right round the middle: another model draws it (sgra.ts). */
  noCore?: boolean;
  /** Shown as the World says (`presence`), not only by its size on screen: the Milky Way, which we are in. */
  home?: boolean;
  /** Drawn from afar by another model, which this one takes over from as its stars come in: no smudge of its own. */
  farCloud?: boolean;
  /**
   * A starburst's wind: gas blown out both ways along the disk's axis in cones `halfAngle` degrees wide, glowing
   * in hydrogen out to about `lengthLy`.
   */
  wind?: { lengthLy: number; halfAngle: number };
  /**
   * Radio lobes, in false colour: the inner pair round the jets' ends, `innerLy` out along the axis, and the giant
   * ones, each centred `ly` out at position angle `pa`, `lengthLy` from its middle to its tip and `widthLy` to its side.
   */
  lobes?: { innerLy: number; giant: { ly: number; pa: number; lengthLy: number; widthLy: number }[] };
  /** A nebula of glowing hydrogen round it: how far it reaches, how wide across as along, and which way. */
  nebula?: {
    radiusLy: number;
    axisRatio: number;
    pa: number;
    /** How bright it is drawn, if not as bright as round TON 618. */
    glow?: number;
    /** Filaments running out of it, each to `ly` on the sky at position angle `pa`, some `widthLy` across, strung
     * with young blue stars. */
    filaments?: { pa: number; ly: number; widthLy: number }[];
  };
  /** Galaxies near it, by how far off on the sky in light years and the position angle they lie at. */
  companions?: {
    ly: number;
    pa: number;
    reLy?: number;
    name?: string;
    /** How far nearer (negative) or further than the quasar along our line of sight, if not level with it. */
    deepLy?: number;
    /** How much light, against a usual companion's. */
    light?: number;
    /** One of many in a cluster: no label of its own. */
    member?: boolean;
  }[];
  /**
   * A cluster's hot gas, glowing in X-rays: its density falling off as a beta model, (1 + (r/rcLy)^2)^(-3 beta/2),
   * out to `outerLy`, and its glow, as X-rays go, as the density squared.
   */
  icm?: { rcLy: number; beta: number; outerLy: number };
  /** A hole feeding slowly, with no broad-line region or ring of dust to speak of, its gas too thin and hot to
   * glow as a disk: drawn as Sgr A* is, with only the ring round its shadow. */
  quiet?: boolean;
  /** The clock's starting speed, as an index into the black-hole speeds. */
  clockSpeed: number;
  seed: number;
}

export const QUASARS: Record<string, QuasarModel> = {
  // The Event Horizon Telescope's 6.5 billion suns and 16.8 Mpc (2019), so a Schwarzschild radius of some 130 AU.
  // The jet at position angle 288 degrees and 17 degrees off our line of sight (Walker et al. 2018, Mertens
  // et al. 2016), the disk turned square to it. The optical jet runs some 20 arcseconds, 1.6 kpc on the sky, so
  // about 18,000 light years along its slant. The inner edge laps in a few weeks, so the clock starts at a day
  // a second
  m87: {
    mass: 6.5e9,
    z: 0.00428,
    tIn: 0,
    outer: 14,
    blrLy: 0,
    torusInLy: 0.05,
    torusOutLy: 0.1,
    inclination: 17,
    tiltPa: 288,
    jetLy: 18000,
    quiet: true,
    // a giant elliptical, very nearly round, its isophotes at about -25 degrees (Liepold et al. 2023); half its
    // light within about 90 arcseconds, some 23,000 light years, though estimates run to twice that, its halo
    // fading out so slowly
    host: { reLy: 23000, axisRatio: 0.92, pa: 335 },
    clockSpeed: 3,
    seed: 87,
  },
  // Centaurus A, the nearest radio galaxy, at Harris et al. 2010's 3.8 Mpc. 55 million suns from its stars'
  // motions (Cappellari et al. 2009), so a Schwarzschild radius of about an AU. It feeds slowly, its nucleus hidden
  // in dust, so drawn like M87's. The jet runs north-east at about 55 degrees on the sky; its angle to our line
  // of sight is argued over, 15 to 80 degrees (Hardcastle et al. 2003, Tingay et al. 1998), so 50, which the
  // large-scale picture favours. The X-ray jet runs some 4 kpc on the sky, about 17,000 light years along its
  // slant. The inner edge laps in a few hours, so the clock starts at an hour a second
  // McQuinn et al. 2016's 9.55 Mpc from the tip of the red giant branch, 151 light years an arcsecond. Jardel et
  // al. 2011's 660 million suns from stellar orbits. The disk round the hole is not measured, so square to the
  // galaxy's, and it shows no jet to speak of
  m104: {
    mass: 6.6e8,
    z: 0.00342,
    tIn: 0,
    outer: 14,
    blrLy: 0,
    torusInLy: 0.05,
    torusOutLy: 0.1,
    inclination: 84.3,
    tiltPa: 179.25,
    quiet: true,
    // the bulge: half its light within 117 arcseconds (Jardel et al. 2011); how flat it is the app reads off
    // pictures by eye
    host: { reLy: 17700, axisRatio: 0.6, pa: 89.25 },
    // Bendo et al. 2006's fit to the dust ring seen by Spitzer: 144.7 arcseconds out, 22.9 wide, its long axis at
    // 89.25 degrees; tilted 84.3 degrees to us, as Sutter & Fadda 2022 fit to its CO. We look on it from a little
    // north of its plane, so its near side crosses the bulge south of the middle, as it does in pictures
    dustLane: [
      [17000, 84.3, 89.25],
      [27000, 84.3, 89.25],
    ],
    dustRing: { ly: 21850, widthLy: 3460 },
    // the disk of stars inside the ring and the brim beyond it: Bendo et al. 2006's inner disk falls off over
    // 48 arcseconds; where it ends the app puts at half as far again as the ring
    starDisk: { scaleLy: 7250, outerLy: 33000, inclination: 84.3, pa: 89.25, count: 30000, glow: 0.25 },
    // the east side going away, its gas at 381 km/s (Jiang et al. 2023, after Bajaja et al. 1984), taken to be
    // the ring's, 6.7 kpc out: all of it turned at the ring's rate, the stars inside it no faster
    spin: { kmsKpc: 57, recedingPa: 89.25 },
    clockSpeed: 2,
    seed: 4594,
  },
  // M51, the Whirlpool: McQuinn et al. 2016's 8.58 Mpc from the tip of the red giant branch (Cepheids and
  // supernovae give 7.3 to 7.6), 136 light years an arcsecond. The disk tilted 22 degrees to us, its long axis at
  // 173 (Colombo et al. 2014), the east side near and the arms trailing (Sakhibov et al. 2025), so going out they
  // turn clockwise on our sky; opening at about 20 degrees (Shetty et al. 2007, 21; Puerari et al. 2014, 19). The
  // disk falls off over 71 arcseconds (Marchuk et al. 2024) to R25 at 5.6 arcminutes, the bulge's half-light
  // radius some 18. Its Seyfert nucleus has a black hole whose mass nobody has measured, so none is drawn. The
  // arms' phase is set so one reaches NGC 5195, as it does in pictures
  m51: {
    mass: 1,
    z: 0.0015,
    tIn: 0,
    outer: 14,
    blrLy: 0,
    torusInLy: 0.05,
    torusOutLy: 0.1,
    inclination: 22,
    tiltPa: 353,
    quiet: true,
    noHole: true,
    host: { reLy: 2440, axisRatio: 0.9, pa: 353, count: 25000 },
    dustLane: [
      [1500, 22, 353],
      [45000, 22, 353],
    ],
    starDisk: { scaleLy: 9630, outerLy: 45600, inclination: 22, pa: 353, count: 150000, glow: 0.6 },
    spiral: { arms: 2, pitch: 20, phase: 229, winding: -1, share: 0.6 },
    // the south side going away (Sakhibov et al. 2025); the pattern at 38 km/s/kpc (Zimmer, Rand & McGraw 2004),
    // though fitted ring by ring it is faster inside and slower out (Meidt et al. 2008)
    spin: { kmsKpc: 38, recedingPa: 173 },
    clockSpeed: 2,
    seed: 5194,
  },
  // NGC 5195, M51's companion: an I0 pec, half its light within about 57 arcseconds, 0.79 as wide as long at
  // position angle 79 (RC3). It lies behind M51's arm, which crosses in front of its middle; how far behind is not
  // measured, so the app puts it 50,000 light years further
  'ngc-5195': {
    mass: 1,
    z: 0.0019,
    tIn: 0,
    outer: 14,
    blrLy: 0,
    torusInLy: 0.05,
    torusOutLy: 0.1,
    inclination: 0,
    tiltPa: 0,
    quiet: true,
    noHole: true,
    host: { reLy: 7740, axisRatio: 0.79, pa: 79, count: 100000 },
    clockSpeed: 2,
    seed: 5195,
  },
  // Hoag's Object, 170 Mpc from its redshift (v_CMB 12,865 km/s, H0 = 75), 2,575 light years an arcsecond. Its
  // core a round old spheroid, Sersic n of about 4 with half its light within 2.8 arcseconds (Finkelman et al.
  // 2011). The ring peaks 19.1 arcseconds out, near flat in light from 17 to 21.5 and fading out to some 29
  // (Finkelman et al. 2011; Schweizer et al. 1987 put its edges at 13 and 24); tilted 18 degrees to us, its long
  // axis at 43, the north-east side going away at 260 km/s (Finkelman et al. 2011, Schweizer et al. 1987). How
  // wide each ring of stars is the app reads off the Pan-STARRS picture. No black hole is measured
  // NGC 1052-DF2, 22.1 Mpc by the tip of its red giant branch (Shen et al. 2021), 349 light years an arcsecond.
  // Its light nearly flat, a Sersic index of 0.6, half of it within 22.6 arcseconds, 0.85 as wide as long (van
  // Dokkum et al. 2018); which way it is long is not given, so the app's is judged from the Legacy Survey picture.
  // No nucleus and no black hole measured. Its eleven globular clusters at their places on the sky, with their
  // magnitudes against the galaxy's -15.4 (van Dokkum et al. 2018c)
  // MoM-z14, the furthest galaxy whose redshift has been measured from its spectrum: z = 14.44 from five
  // emission lines in JWST's NIRSpec prism (Naidu et al. 2025). Placed where it is now on the app's scale (H0 = 75),
  // 2,980 parsecs an arcsecond. Half its light within 147 pc along its long axis, a quarter as wide as long, its
  // light falling off exponentially; which way it is long is not given, so the app's is a guess. Its stars only some
  // 4 million years old on average, and no black hole found
  'mom-z14': {
    mass: 1,
    z: 14.44,
    tIn: 0,
    outer: 14,
    blrLy: 0,
    torusInLy: 0.05,
    torusOutLy: 0.1,
    inclination: 0,
    tiltPa: 0,
    quiet: true,
    noHole: true,
    noCore: true,
    host: { reLy: 479, axisRatio: 0.25, pa: 45, count: 60000, exponential: true, young: true },
    clockSpeed: 2,
    seed: 1444,
  },
  'ngc-1052-df2': {
    mass: 1,
    z: 0.006,
    tIn: 0,
    outer: 14,
    blrLy: 0,
    torusInLy: 0.05,
    torusOutLy: 0.1,
    inclination: 0,
    tiltPa: 0,
    quiet: true,
    noHole: true,
    noCore: true,
    host: { reLy: 7890, axisRatio: 0.85, pa: 100, count: 120000, even: true, giants: 0.2, glow: 0.4 },
    clusters: {
      ofV: -15.4,
      at: [
        [-8977, -25464, -9.3],
        [6637, -15893, -8.9],
        [-8663, -3842, -9.0],
        [7370, -2131, -10.1],
        [-1362, -699, -9.6],
        [4925, 2131, -9.2],
        [-23997, 6287, -9.2],
        [524, 7300, -9.4],
        [-419, 7231, -8.6],
        [2794, 12854, -8.7],
        [-8243, 15264, -8.6],
      ],
    },
    clockSpeed: 2,
    seed: 2018,
  },
  'hoags-object': {
    mass: 1,
    z: 0.0424,
    tIn: 0,
    outer: 14,
    blrLy: 0,
    torusInLy: 0.05,
    torusOutLy: 0.1,
    inclination: 18,
    tiltPa: 43,
    quiet: true,
    noHole: true,
    // the core's light falls to 26 magnitudes an arcsecond squared 13.1 arcseconds out (Finkelman et al. 2011)
    host: { reLy: 7200, axisRatio: 0.97, pa: 45, count: 200000, edgeRe: 4.7 },
    starDisk: {
      scaleLy: 20000,
      outerLy: 80000,
      inclination: 18,
      pa: 43,
      count: 50000,
      glow: 0.6,
      rings: [
        { ly: 49000, widthLy: 12000, share: 0.85 },
        { ly: 60000, widthLy: 22000, share: 0.15 },
      ],
    },
    spin: { kmsKpc: 17.2, recedingPa: 43 },
    clockSpeed: 2,
    seed: 54559,
  },
  // Malin 1, 328 Mpc from its redshift (v_CMB 25,113 km/s, H0 = 75), 4,790 light years an arcsecond. The bright
  // inner galaxy, an SB0/a whose bulge, bar and inner disk Bothun et al. 1987 measured together as one with half
  // its light within 2.9 arcseconds; round it the faint giant disk, falling off over 30.2 arcseconds (Saha et al.
  // 2021) and traced out to at least 83 (Boissier et al. 2016). Tilted 38 degrees to us, its long axis at 43 (Moore
  // & Parker 2006), the north-east side going away (Lelli et al. 2010's velocity field), 216 km/s 24 arcseconds out.
  // An inner pair of arms and a looser outer one (Reshetnikov et al. 2010); how open they are nobody has measured,
  // so the app's are tightly wound as they look. Its black hole 3.6 million suns from its broad H-alpha line
  // (Subramanian et al. 2016). Malin 1B 9.1 arcseconds south-west, and SDSS J1237+1422 231 north-east
  'malin-1': {
    mass: 3.6e6,
    z: 0.0827,
    tIn: 0,
    outer: 14,
    blrLy: 0,
    torusInLy: 0.05,
    torusOutLy: 0.1,
    inclination: 38,
    tiltPa: 43,
    quiet: true,
    host: { reLy: 13900, axisRatio: 0.86, pa: 43, count: 120000 },
    starDisk: { scaleLy: 145000, outerLy: 398000, inclination: 38, pa: 43, count: 220000, glow: 0.12 },
    // the arms' sections 5 to 10 kpc thick (Galaz et al. 2015)
    spiral: { arms: 2, pitch: 12, phase: 0, winding: -1, share: 0.4, widthLy: 24000 },
    spin: { kmsKpc: 6.1, recedingPa: 43 },
    companions: [
      // Malin 1B some 3 arcseconds long (Reshetnikov et al. 2010); the other's size is a guess at one like it
      { ly: 43600, pa: 237, reLy: 5000, name: 'Malin 1B' },
      { ly: 1107000, pa: 37, reLy: 5000, name: 'SDSS J1237+1422' },
    ],
    clockSpeed: 2,
    seed: 1987,
  },
  // M81: 3.63 Mpc from Cepheids (Freedman et al. 1994; the tip of the red giant branch gives 3.73), 57 light years
  // an arcsecond. Tilted 59 degrees, its long axis at 330 (de Blok et al. 2008), the west side near (de
  // Vaucouleurs' atlas) and the arms trailing, so they turn clockwise on our sky going out, opening at 14 degrees
  // (Kendall et al. 2008). The disk falls off over 2.7 arcminutes (Barker et al. 2009) to R25 at 13.5, the
  // bulge's half-light radius about 80 arcseconds (Gong et al. 2023). Its black hole 70 million suns (Devereux et
  // al. 2003); JWST's stars give 48 million (Nguyen et al. 2026). Where the arms start round the disk is a sketch
  m81: {
    mass: 7e7,
    z: -0.00013,
    tIn: 0,
    outer: 14,
    blrLy: 0,
    torusInLy: 0.05,
    torusOutLy: 0.1,
    inclination: 59,
    tiltPa: 150,
    quiet: true,
    host: { reLy: 4600, axisRatio: 0.8, pa: 150, count: 70000 },
    dustLane: [
      [2000, 59, 150],
      [46000, 59, 150],
    ],
    starDisk: { scaleLy: 9300, outerLy: 46500, inclination: 59, pa: 150, count: 130000, glow: 0.5 },
    spiral: { arms: 2, pitch: 14, phase: 0, winding: -1, share: 0.5 },
    // the north-west side going away (de Blok et al. 2008); the pattern at 25.5 km/s/kpc (Feng et al. 2014),
    // others finding 18 to 26 and some no one pattern speed at all (Choi et al. 2015)
    spin: { kmsKpc: 25.5, recedingPa: 330 },
    clockSpeed: 2,
    seed: 3031,
  },
  // M82, the Cigar: at M81's distance, as the two are close enough to have pulled out a bridge of hydrogen
  // between them (Yun et al. 1994); its own red giants give 3.53 Mpc (Dalcanton et al. 2009), which would put it
  // 300,000 light years nearer. Tilted about 80 degrees, its long axis at 65 and R25 at 5.6 arcminutes (RC3); which side is near
  // is the app's guess, and how its disk falls off a quarter of R25. Its starburst blows a wind out both ways
  // along its axis, a cone some 25 degrees wide past its base (Shopbell & Bland-Hawthorn 1998), glowing in
  // hydrogen out to a cap 11.6 kpc north (Lehnert et al. 1999). No black hole of known mass
  m82: {
    mass: 1,
    z: 0.00068,
    tIn: 0,
    outer: 14,
    blrLy: 0,
    torusInLy: 0.05,
    torusOutLy: 0.1,
    inclination: 80,
    tiltPa: 65,
    quiet: true,
    noHole: true,
    host: { reLy: 1500, axisRatio: 0.5, pa: 65, count: 30000 },
    dustLane: [
      [300, 80, 65],
      [16000, 80, 65],
    ],
    starDisk: { scaleLy: 4700, outerLy: 18700, inclination: 80, pa: 65, count: 90000, glow: 1 },
    wind: { lengthLy: 37800, halfAngle: 25 },
    // the east side going away, its stars at 110 to 140 km/s from 1 to 2.5 kpc out (Greco et al. 2012): turned
    // at 125 km/s where the disk's light falls off, 1.44 kpc out. The wind does not turn with it
    spin: { kmsKpc: 87, recedingPa: 65 },
    clockSpeed: 2,
    seed: 3034,
  },
  // The Milky Way from outside, built as the galaxies round it are, so it and Andromeda look alike side by side
  // and when they meet. Its numbers are the ones galaxy.ts's model of it from within takes: the arms fitted to
  // maser parallaxes (Reid et al. 2014), carried on round the far side where nobody has measured them; the bar's
  // near end 27 degrees toward l > 0; the disk falling off over 2.6 kpc to about 15; the pattern turning at 20
  // km/s/kpc. Sgr A* and the stars crowded round it are sgra.ts's. Inside it, the model seen from within is drawn
  'milky-way': {
    mass: 1,
    z: 0,
    tIn: 0,
    outer: 14,
    blrLy: 0,
    torusInLy: 0.05,
    torusOutLy: 0.1,
    inclination: 0,
    tiltPa: 0,
    quiet: true,
    noHole: true,
    galactic: true,
    noCore: true,
    home: true,
    host: { reLy: 2000, axisRatio: 0.7, pa: 0, count: 15000 },
    bar: { sigmaLy: [5220, 1960, 1140], angle: 27, count: 80000 },
    dustLane: [
      [3000, 0, 0],
      [48900, 0, 0],
    ],
    starDisk: { scaleLy: 8480, outerLy: 48900, inclination: 0, pa: 0, count: 200000, glow: 1 },
    // galaxy.ts spreads them 0.25 kpc and more further out; about 0.35 at the Sun
    spiral: { arms: 5, pitch: 12, phase: 0, winding: -1, share: 0.5, widthLy: 1140 },
    armList: ARMS.map((a) => ({
      ly: a.r * LY_PER_KPC,
      beta: a.beta,
      pitch: a.pitch,
      weight: a.weight,
      span: 'span' in a ? a.span : undefined,
    })),
    spin: { kmsKpc: 20 },
    farCloud: true,
    clockSpeed: 2,
    seed: 2019,
  },
  // Andromeda, M31: tilted 77 degrees, its long axis at 38 (Corbelli et al. 2010; Chemin et al. 2009 find 74
  // and 38 in hydrogen), the north-west side near and the north-east going away (both), the arms trailing (Iye et
  // al. 2019), so they turn clockwise on our sky going out, opening at 9 degrees (Gordon et al. 2006). Its black
  // hole 140 million suns (Bender et al. 2005). The bulge's half-light radius 1.0 kpc and the disk's scale 5.3,
  // in Spitzer's infrared (Courteau et al. 2011); the ring of dust and young stars 9.8 kpc out (Gordon et al.
  // 2006), its width, its centre a little off the nucleus's, and where the arms start round the disk not drawn
  // from any measurement. All of it turns at the ring's rate, 248 km/s 10.5 kpc out (Corbelli et al. 2010): no
  // one has measured the arms' pattern speed. From afar the Local Group's cloud of it is drawn instead
  andromeda: {
    mass: 1.4e8,
    z: -0.001,
    tIn: 0,
    outer: 14,
    blrLy: 0,
    torusInLy: 0.05,
    torusOutLy: 0.1,
    inclination: 77,
    tiltPa: 218,
    quiet: true,
    host: { reLy: 3260, axisRatio: 0.7, pa: 218, count: 70000 },
    dustLane: [
      [2000, 77, 218],
      [81500, 77, 218],
    ],
    dustRing: { ly: 31960, widthLy: 4900 },
    starDisk: { scaleLy: 17290, outerLy: 81500, inclination: 77, pa: 218, count: 180000, glow: 0.5 },
    spiral: { arms: 2, pitch: 9, phase: 0, winding: -1, share: 0.4 },
    spin: { kmsKpc: 23.6, recedingPa: 38 },
    farCloud: true,
    clockSpeed: 2,
    seed: 31,
  },
  // Triangulum, M33: tilted 52 degrees, the south end of its long axis at 202 going away (Kam et al. 2015), the
  // west side near (Corbelli et al. 2019), the arms trailing (the same), so they turn anticlockwise on our sky
  // going out, opening at 27 degrees (UKIRT's paper V, arXiv:1610.00334; others find 24 to 35). The disk falls
  // off over 1.82 kpc in Spitzer's infrared out to R25 at 8.6, with a small bulge 0.35 kpc across at half its
  // light (Kam et al. 2015). Its black hole is under 1,500 suns, if there is one (Gebhardt et al. 2001), so none
  // is drawn. The arms' pattern turns at 22.4 km/s/kpc (Corbelli et al. 2019, 18.1 before taking out the tilt)
  triangulum: {
    mass: 1,
    z: -0.0006,
    tIn: 0,
    outer: 14,
    blrLy: 0,
    torusInLy: 0.05,
    torusOutLy: 0.1,
    inclination: 52,
    tiltPa: 202,
    quiet: true,
    noHole: true,
    host: { reLy: 1140, axisRatio: 0.8, pa: 202, count: 20000 },
    dustLane: [
      [800, 52, 202],
      [28050, 52, 202],
    ],
    starDisk: { scaleLy: 5940, outerLy: 28050, inclination: 52, pa: 202, count: 130000, glow: 1 },
    spiral: { arms: 2, pitch: 27, phase: 0, winding: 1, share: 0.5 },
    spin: { kmsKpc: 22.4, recedingPa: 202 },
    farCloud: true,
    clockSpeed: 2,
    seed: 33,
  },
  'centaurus-a': {
    mass: 5.5e7,
    z: 0.00183,
    tIn: 0,
    outer: 14,
    blrLy: 0,
    torusInLy: 0.05,
    torusOutLy: 0.1,
    inclination: 50,
    tiltPa: 55,
    jetLy: 17000,
    quiet: true,
    // an E2: half its light within 305 arcseconds, 5.6 kpc, outlines 0.77 as wide as long with the long way at
    // 35 degrees (Dufour et al. 1979)
    host: { reLy: 18300, axisRatio: 0.77, pa: 35 },
    // Quillen et al. 2010's compilation of tilted-ring fits, at 60 light years an arcsecond: Espada et al. 2009's
    // CO out to 84", Quillen et al. 2006's Spitzer dust to 150" and Oosterloo's HI beyond, to 6.5 kpc
    dustLane: [
      [720, 69, 150],
      [1440, 77, 133],
      [2160, 77, 101],
      [2880, 85, 94],
      [3600, 82, 111],
      [4320, 88, 124],
      [5050, 100, 131],
      [6010, 117, 127],
      [7210, 117, 125],
      [9010, 103, 126],
      [11700, 94, 117],
      [14700, 90, 110],
      [17700, 90, 105],
      [20700, 90, 102],
    ],
    // the inner lobes some 5 kpc out along the jets; the giant lobes take up 5 by 9 degrees of sky, north and
    // south, over 500 kpc end to end (Feain et al. 2011), turned some 45 degrees from the inner ones; the exact
    // angle each leans at is read off their picture by eye
    lobes: {
      innerLy: 18000,
      giant: [
        { ly: 490000, pa: 5, lengthLy: 490000, widthLy: 300000 },
        { ly: 490000, pa: 190, lengthLy: 490000, widthLy: 300000 },
      ],
    },
    clockSpeed: 2,
    seed: 5128,
  },
  // 66 billion suns (Shemmer et al. 2004, from the width of its hydrogen lines; other estimates run nearer
  // 40 billion), so a Schwarzschild radius of some 1,300 AU. About 20,000 K at the inner edge for a hole this
  // big at a tenth of the rate it could swallow at. The broad-line region from the radius-luminosity
  // relation (Bentz et al. 2013) at its brightness; the dust starts where the light no longer boils it off
  // (Barvainis 1987). Nobody has measured how the disk is turned. A broad-line quasar is seen not far off its
  // axis, down the opening of the dust, so it is tipped 20 degrees, toward an arbitrary angle. The inner edge
  // laps in about 3 years as we see it, so the clock starts at a year a second.
  'ton-618': {
    mass: 6.6e10,
    z: 2.219,
    tIn: 20000,
    outer: 36,
    blrLy: 2.4,
    torusInLy: 26,
    torusOutLy: 90,
    inclination: 20,
    tiltPa: 30,
    // its galaxy has not been seen in starlight; the quasar outshines it. Keck's KCWI found a nebula of glowing
    // hydrogen round it (Q1228+3128 in Cai et al. 2019) more than 124 kpc across, running off the edge of the
    // field, so at least 200,000 light years in radius, 0.52 as wide as long. No angle is given; Li et al.
    // (2021) find it near perpendicular to the cold gas they see going north-east at about 23 degrees, so 113.
    // ALMA finds a gas-rich galaxy 169 kpc off at 48 degrees (Li et al. 2023)
    nebula: { radiusLy: 202000, axisRatio: 0.52, pa: 113 },
    companions: [{ ly: 551000, pa: 48 }],
    clockSpeed: 4,
    seed: 618,
  },
  // GRAVITY (2018) resolved its broad-line region: a thick disk about 145 light days in radius, turning at the
  // speed 260 million suns give, seen 12 degrees off its axis, the axis along the jet (position angle 222).
  // A smaller hole runs hotter; the disk's middle is far past 40,000 K, which is as blue as colour gets.
  // The jet is drawn along the same axis, as long as it would have to be to reach the 22 arcseconds it shows
  // in pictures; the angle of its outer part is not known. The inner edge laps in about a day and a half, so
  // the clock starts at a day a second, where it goes round about every second and a half.
  '3c-273': {
    mass: 2.6e8,
    z: 0.158,
    tIn: 40000,
    outer: 30,
    blrLy: 0.4,
    torusInLy: 7,
    torusOutLy: 25,
    inclination: 12,
    tiltPa: 222,
    jetLy: 950000,
    // an E4 elliptical with half its light within 2.3 arcseconds (Bahcall et al. 1997; Martel et al. 2003 find
    // 2.3 to 2.6), some 19,000 light years at its distance, and the long way at 56 degrees, the angle Ren et al.
    // (2024) measure for its core; how deep it is along our line of sight is not known, so as deep as it is long
    host: { reLy: 19000, axisRatio: 0.6, pa: 56 },
    clockSpeed: 3,
    seed: 273,
  },
  // The galaxy in the middle of the Phoenix Cluster, at z 0.597. Papers use 6.75 kpc an arcsecond; at the app's
  // distance it is 6.23, so sizes below are the measured angles at the app's scale, 3,012 light years to a paper's
  // kpc. Nobody has weighed its hole: 18 billion suns is McDonald et al. 2012's guess from the galaxy's 3 trillion
  // suns of stars, so a Schwarzschild radius of some 355 AU (the 100 billion often quoted is a model's scenario,
  // Brockamp et al. 2016). It is a quasar hidden in dust, a type 2, feeding at about a fifth of the most it could
  // (Ueda et al. 2013), so hot like TON 618's and seen from well off its axis, 70 degrees, a guess. Its jets run
  // north-south (McDonald et al. 2019). The dust from where its light, 6e47 erg/s, no longer boils it off. The inner
  // edge laps in about 150 days as we see it, so the clock starts at a day a second
  'phoenix-a': {
    mass: 1.8e10,
    z: 0.597,
    tIn: 30000,
    outer: 30,
    blrLy: 2,
    torusInLy: 30,
    torusOutLy: 100,
    inclination: 70,
    tiltPa: 0,
    // a giant elliptical, half its light within 17 kpc (McDonald et al. 2013); near round in pictures, its angle
    // not measured
    host: { reLy: 51200, axisRatio: 0.9, pa: 0 },
    // the X-ray cavities the jets blew, 17.3 kpc out (McDonald et al. 2015), filled with the radio lobes
    lobes: { innerLy: 52100, giant: [] },
    // the most luminous hydrogen nebula of any cool core, over 30 kpc (McDonald et al. 2014); its filaments of gas
    // and young stars run some 60 kpc north, a little west, and 40 south ([O II] in McDonald et al. 2019)
    nebula: {
      radiusLy: 90400,
      axisRatio: 0.8,
      pa: 0,
      glow: 0.3,
      filaments: [
        { pa: 350, ly: 180700, widthLy: 9000 },
        { pa: 180, ly: 120500, widthLy: 9000 },
      ],
    },
    // the cluster's other 31 galaxies with redshifts that make them members (Bayliss et al. 2016), where they are on
    // the sky. How far along our line of sight each is, is not known (their redshifts are mostly their motion), so
    // made up, spread as widely as they are across the sky. Each as bright as its r magnitude, and as big as an
    // elliptical that bright tends to be, 24,000 light years for the brightest; two without one are taken as 22.3
    companions: [
      { ly: 300100, pa: 192.7, deepLy: -933000, reLy: 24000, light: 1.0, member: true },
      { ly: 3263000, pa: 320.2, deepLy: 913000, reLy: 19300, light: 0.65, member: true },
      { ly: 544100, pa: 232.9, deepLy: -573000, reLy: 18700, light: 0.61, member: true },
      { ly: 2648400, pa: 74.9, deepLy: 1310000, reLy: 18200, light: 0.58, member: true },
      { ly: 1109200, pa: 122.6, deepLy: 490000, reLy: 18000, light: 0.56, member: true },
      { ly: 732900, pa: 86.0, deepLy: 2768000, reLy: 16800, light: 0.49, member: true },
      { ly: 3190100, pa: 249.0, deepLy: -301000, reLy: 16500, light: 0.47, member: true },
      { ly: 2335900, pa: 41.2, deepLy: -933000, reLy: 16300, light: 0.46, member: true },
      { ly: 1658800, pa: 251.4, deepLy: -830000, reLy: 16300, light: 0.46, member: true },
      { ly: 1138800, pa: 135.5, deepLy: -1147000, reLy: 15900, light: 0.44, member: true },
      { ly: 2337800, pa: 110.0, deepLy: 1733000, reLy: 15500, light: 0.42, member: true },
      { ly: 624000, pa: 332.0, deepLy: 14000, reLy: 15200, light: 0.4, member: true },
      { ly: 1884400, pa: 95.6, deepLy: 1688000, reLy: 14700, light: 0.37, member: true },
      { ly: 1233700, pa: 215.3, deepLy: 239000, reLy: 14200, light: 0.35, member: true },
      { ly: 1247200, pa: 84.5, deepLy: 2647000, reLy: 14100, light: 0.34, member: true },
      { ly: 1669500, pa: 300.4, deepLy: 369000, reLy: 14100, light: 0.34, member: true },
      { ly: 1526200, pa: 318.2, deepLy: -664000, reLy: 13700, light: 0.33, member: true },
      { ly: 2575600, pa: 40.2, deepLy: -514000, reLy: 13000, light: 0.29, member: true },
      { ly: 2632600, pa: 269.8, deepLy: 422000, reLy: 12700, light: 0.28, member: true },
      { ly: 1604700, pa: 226.1, deepLy: 2842000, reLy: 12500, light: 0.27, member: true },
      { ly: 2182000, pa: 123.4, deepLy: 99000, reLy: 12300, light: 0.26, member: true },
      { ly: 3733800, pa: 346.1, deepLy: -192000, reLy: 11700, light: 0.24, member: true },
      { ly: 1774100, pa: 276.6, deepLy: 627000, reLy: 9900, light: 0.17, member: true },
      { ly: 1810300, pa: 293.4, deepLy: 1161000, reLy: 9900, light: 0.17, member: true },
      { ly: 1593200, pa: 136.2, deepLy: 700000, reLy: 9600, light: 0.16, member: true },
      { ly: 2164700, pa: 143.6, deepLy: 1474000, reLy: 9600, light: 0.16, member: true },
      { ly: 2457100, pa: 265.8, deepLy: 64000, reLy: 8400, light: 0.12, member: true },
      { ly: 4547300, pa: 321.7, deepLy: -1045000, reLy: 6800, light: 0.08, member: true },
      { ly: 387200, pa: 218.6, deepLy: -1974000, reLy: 5500, light: 0.08, member: true },
      { ly: 869800, pa: 146.2, deepLy: -2518000, reLy: 9700, light: 0.16, member: true }, // no magnitude, taken as 22.3
      { ly: 4017000, pa: 242.2, deepLy: -1668000, reLy: 9700, light: 0.16, member: true }, // no magnitude, taken as 22.3
    ],
    // the hot gas, out to R500, 1.3 Mpc (McDonald et al. 2012). Nobody publishes a fitted profile; this beta model,
    // a core of 30 kpc and beta 0.6, is made to fall off as steeply as the 1.29 measured at 0.04 R500 (McDonald et
    // al. 2013). Near round, as its inner isophotes are (axis ratio 0.97, Kitayama et al. 2020)
    icm: { rcLy: 90400, beta: 0.6, outerLy: 3920000 },
    clockSpeed: 3,
    seed: 2344,
  },
};

/** How many cells a side a galaxy with a dust lane is cut into (see `cells`). */
const GRID = 7;

const vert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
#include <clipping_planes_pars_vertex>
attribute vec3 aAxis;
attribute float aOmega;
attribute vec3 aColor;
attribute float aSize;
attribute float aAlpha;
uniform float year;
uniform float scale;
uniform float gain;
uniform vec2 near;
varying vec3 vColor;
varying float vAlpha;
void main() {
  float th = aOmega * year;
  vec3 v = position;
  vec3 p = v * cos(th) + cross(aAxis, v) * sin(th) + aAxis * dot(aAxis, v) * (1.0 - cos(th));
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  // each cloud its real size on screen, held at a pixel and a half and fainter for being held
  float px = aSize * scale / max(-mvPosition.z, 1e-6);
  // held under 64 px too: tens of thousands of big soft points over the screen cost the GPU more than the
  // disk does, and slow frames make the disk drop its resolution
  gl_PointSize = clamp(px, 1.5, 64.0);
  float held = min(1.0, px / 1.5);
  // a clump of dust or a speck of young stars, flown in among, would only be a disc stuck at the size cap
  float off = 1.0 - smoothstep(near.x, near.y, px);
  vColor = aColor * gain * off;
  vAlpha = aAlpha * held * held * off;
  ${LOGDEPTH_VERT}
  #include <clipping_planes_vertex>
}
`;

const frag = /* glsl */ `
${LOGDEPTH_FRAG_PARS}
#include <clipping_planes_pars_fragment>
varying vec3 vColor;
varying float vAlpha;
void main() {
  #include <clipping_planes_fragment>
  ${LOGDEPTH_FRAG}
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = vAlpha * (1.0 - smoothstep(0.2, 1.0, d));
  // premultiplied: the colour is light the cloud gives off, the alpha what it takes away. An alpha past 1 is a
  // cloud thick enough to hide nearly all of what is behind it over most of its width
  gl_FragColor = vec4(vColor * a, min(a, 0.98));
  #include <colorspace_fragment>
}
`;

// A galaxy's stars, as Sgr A*'s cluster and bulge are drawn (sgra.ts), without the orbits or the Milky Way's dust
export const starVert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
#include <clipping_planes_pars_vertex>
attribute vec3 aColor;
attribute float aSize;
attribute float aFull;
attribute float aPick;
uniform float ppa;
uniform float dist;
uniform float boost;
uniform float pr;
uniform float gain;
varying vec3 vColor;
${EXTINCTION}
void main() {
  // past about one a pixel toward the middle, keep only a share there, brighter
  float rpx = length(position) * ppa;
  float keep = clamp(rpx * rpx / 3000.0, 0.002, 1.0);
  if (aPick > keep) {
    gl_PointSize = 0.0;
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  // from further than aFull they crowd together on screen as 1/d^2, so each is dimmed as much
  float f = aFull / dist;
  vec3 c = aColor * min(1.0, f * f) * boost * gain / keep;
  if (dust > 0.0) {
    // ours, seen from inside: dimmed and reddened by the dust between, as the bulge's stars are (sgra.ts)
    c *= pow(vec3(10.0), -0.4 * extinction(position / 206265.0) * vec3(0.75, 1.0, 1.3));
  }
  // a point brighter than white would be cut to white and its light lost, which left a galaxy's crowded middle
  // dark from afar: it spreads over more pixels instead
  float over = clamp(max(c.r, max(c.g, c.b)), 1.0, 4.0);
  gl_PointSize = aSize * pr * sqrt(over);
  vColor = c / over;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  ${LOGDEPTH_VERT}
  #include <clipping_planes_vertex>
}
`;
export const starFrag = /* glsl */ `
${LOGDEPTH_FRAG_PARS}
#include <clipping_planes_pars_fragment>
varying vec3 vColor;
void main() {
  #include <clipping_planes_fragment>
  ${LOGDEPTH_FRAG}
  float d = length(gl_PointCoord - 0.5) * 2.0;
  gl_FragColor = vec4(vColor, 1.0 - smoothstep(0.35, 1.0, d));
  #include <colorspace_fragment>
}
`;
/** How near, in Hernquist scale radii, a galaxy's stars come up to full brightness (see starVert). */
const STAR_SPREAD = 4.5;
/** How bright a galaxy's stars are all told, against the rest of the model. */
const STAR_GAIN = 1;

// Particles streaming out along a jet at nearly the speed of light. Each runs over its own stretch, from `aBand`
// out to twice that, and starts again, so the flow shows at every scale from the hole out to the far end.
const jetVert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
#include <clipping_planes_pars_vertex>
attribute vec3 aDir;
attribute float aBand;
attribute float aPhase;
attribute float aSide;
attribute vec3 aColor;
attribute float aAlpha;
uniform vec3 axis;
uniform float year;
uniform float speed;
uniform float scale;
uniform float gain;
uniform float near;
uniform float far;
uniform float earthCos;
varying vec3 vColor;
varying float vAlpha;
// how much brighter or fainter the flow looks for coming toward the camera or going away, relative to how it
// looks from Earth coming toward us: the Doppler factor to the 2.7 for a jet whose spectrum falls as nu^-0.7
float beaming(float gamma, float cosT) {
  float beta = sqrt(1.0 - 1.0 / (gamma * gamma));
  return pow((1.0 - beta * earthCos) / (1.0 - beta * cosT), 2.7);
}
void main() {
  float f = fract(aPhase + year * speed / aBand);
  float s = aBand * (1.0 + f);
  // a cone a couple of degrees wide, a little wider further out
  vec3 p = axis * s * aSide + aDir * s * 0.03;
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  float px = s * 0.03 * scale / max(-mvPosition.z, 1e-6);
  gl_PointSize = clamp(px, 1.5, 128.0);
  float held = min(1.0, px / 1.5);
  // fast near the hole, slowing outward: a Lorentz factor of 10 at the base, 3 at the far end
  float gamma = 10.0 * pow(0.3, clamp(log(s / near) / log(far / near), 0.0, 1.0));
  vec3 vel = normalize((modelViewMatrix * vec4(axis * aSide, 0.0)).xyz);
  float boost = min(beaming(gamma, dot(vel, normalize(-mvPosition.xyz))), 10.0);
  vColor = aColor * gain;
  vAlpha = aAlpha * boost * held * held * smoothstep(0.0, 0.25, f) * (1.0 - smoothstep(0.75, 1.0, f));
  ${LOGDEPTH_VERT}
  #include <clipping_planes_vertex>
}
`;

/**
 * A quasar up close, as a model: a supermassive black hole swallowing gas fast enough to outshine its galaxy
 * many times over. The disk is ray traced like Sgr A*'s but coloured by its temperature; round it are the gas
 * clouds of the broad-line region, further out a ring of dust, and for some a jet.
 */
export class Quasar implements Hole {
  readonly id: string;
  readonly group = new Group();
  readonly disk: HoleDisk;
  readonly clockReach: number;
  readonly clockSpeed: number;
  readonly cut = new Plane(new Vector3(), 1);
  close = false;
  private readonly clouds: Points;
  private readonly glow: Points;
  private readonly hostDot: Points | null = null;
  readonly unbent: Object3D[];
  private readonly dust: Points;
  private readonly jet: Points | null = null;
  /** The galaxy's stars, and how many. */
  private readonly stars: Points | null = null;
  private starCount = 0;
  private readonly nebula: Points | null = null;
  private readonly lane: Points | null = null;
  /** What is drawn of the stars: all of them in one, or with a dust lane, a share in each cell. */
  private readonly starParts: { points: Points; count: number }[] = [];
  /**
   * With a dust lane, the stars and the dust cut into a grid of cells, each cell its own draw, and the cells drawn
   * far to near, dust then stars in each: dust dims only what is drawn before it, so this way it dims what is
   * behind it and not what is in front, from any side. Each point is drawn once, and cells out of view not at all.
   */
  private readonly cells: { centre: Vector3; stars: Points[]; lane?: Points }[] = [];
  /**
   * Square to the dust lane's plane through the middle: a cell's stars are split by which side of it they lie,
   * and those on the far side drawn before its dust, or a thin lane hid none of the stars in its own cell.
   */
  private readonly laneUp = new Vector3();
  private readonly lobes: Points | null = null;
  private readonly wind: Points | null = null;
  /** The galaxy's stars and dust, which turn together about `spinAxis` at `spinRate` radians a million years. */
  private readonly spin = new Group();
  private readonly spinBack = new Quaternion();
  private readonly spinAxis = new Vector3();
  private spinRate = 0;
  /** Where it is, an array the World moves along the timeline. */
  private readonly at: Vec;
  /** How far its stars have come in, 0 to 1, for a model of it from afar to give way to. */
  starsIn = 0;
  /**
   * For the Milky Way, how much of it the World shows: none round the Sun, where the stars of the sky are real
   * ones, coming in a few thousand light years out, as galaxy.ts's model of it did.
   */
  presence = 1;
  /** How far it has gone into a bigger galaxy it merged with, on the Local Group's future: 1 is gone. */
  gone = 0;
  /** How far its stars here give way to those followed through the Local Group's future (mergerstars.ts). */
  byStars = 0;
  /** Where the galaxies near it are, from the quasar, for their names on screen. */
  readonly companions: Vec[] = [];
  /** Each companion's name, if it has one. */
  readonly companionNames: (string | undefined)[] = [];
  private readonly m: QuasarModel;
  private readonly rs: number;
  private readonly reach: number;
  /** How far the giant radio lobes reach, which are not counted in `reach`: the rest is close long before. */
  private readonly lobeReach: number;

  constructor(id: string, parent: Group, pos: Vec, ra: number, dec: number) {
    this.id = id;
    const m = QUASARS[id];
    this.m = m;
    this.rs = 1.974e-8 * m.mass;
    this.reach =
      Math.max(
        m.jetLy ?? m.torusOutLy,
        (m.host?.reLy ?? 0) * 8,
        m.starDisk?.outerLy ?? 0,
        m.nebula?.radiusLy ?? 0,
        ...(m.nebula?.filaments ?? []).map((f) => f.ly),
        ...(m.companions ?? []).map((c) => c.ly),
        m.icm?.outerLy ?? 0,
      ) * AU_PER_LY;
    this.lobeReach =
      Math.max(...(m.lobes?.giant ?? []).map((g) => g.ly + g.lengthLy), (m.lobes?.innerLy ?? 0) * 1.5) *
      AU_PER_LY;
    this.clockReach = m.torusOutLy * AU_PER_LY * 30;
    this.clockSpeed = m.clockSpeed;
    this.at = pos;
    this.group.position.set(...pos);
    parent.add(this.group);
    const axes = skyAxes(ra, dec);
    this.disk = new HoleDisk({
      rs: this.rs,
      outer: m.outer,
      hot: !m.quiet,
      tIn: m.tIn,
      inclination: m.inclination,
      tiltPa: m.tiltPa,
      axes,
      // its gas goes round in the same number of its own Schwarzschild radii, so as many times slower, and we
      // see it 1 + z times slower again
      timeScale: (this.rs / 0.0848) * (1 + m.z),
    });
    this.group.add(this.disk.quad);
    const n = this.disk.normal;
    this.clouds = m.quiet ? this.points([], [], [], [], [], [], true) : this.makeClouds(n);
    this.dust = m.quiet ? this.points([], [], [], [], [], [], true) : this.makeDust(n);
    this.group.add(this.clouds, this.dust);
    if (m.jetLy) {
      this.jet = this.makeJet(n, m.jetLy);
      this.group.add(this.jet);
    }
    if (m.host) {
      this.stars = this.makeStars(axes, m.host, m.starDisk);
    }
    if (m.nebula || m.companions || m.icm) {
      this.nebula = this.makeNebula(axes, m.nebula, m.companions ?? []);
      this.group.add(this.nebula);
    }
    if (m.dustLane) {
      this.lane = this.makeLane(axes, m.dustLane, m.dustRing);
      (this.lane.material as ShaderMaterial).uniforms.near.value.set(8, 24);
      const out = m.dustRing ? m.dustRing.ly + m.dustRing.widthLy : m.dustLane[m.dustLane.length - 1][0];
      const reach = out * AU_PER_LY * 1.1;
      // the lane's plane half way out, where a warped one is
      const [, inc, pa] = m.dustLane[Math.floor(m.dustLane.length / 2)];
      this.laneUp.set(...this.plane(axes, inc, pa).up).normalize();
      const byKey = new Map<number, (typeof this.cells)[number]>();
      for (const c of intoCells(this.lane, reach, GRID)) {
        byKey.set(c.key, { centre: c.centre, stars: [], lane: c.points });
        this.spin.add(c.points);
      }
      for (const c of this.stars ? intoCells(this.stars, reach, GRID, this.laneUp) : []) {
        const cell = byKey.get(c.key) ?? { centre: c.centre, stars: [] };
        // [below the plane, above it]
        cell.stars[c.side] = c.points;
        byKey.set(c.key, cell);
        this.spin.add(c.points);
        this.starParts.push({ points: c.points, count: c.count });
      }
      this.cells.push(...byKey.values());
    } else if (this.stars) {
      this.spin.add(this.stars);
      this.starParts.push({ points: this.stars, count: this.starCount });
    }
    this.group.add(this.spin);
    if (m.spin && m.starDisk) {
      const [north, east, away] = axes;
      const p = this.plane(axes, m.starDisk.inclination, m.starDisk.pa);
      const up = new Vector3(...p.up);
      if (m.spin.recedingPa === undefined) {
        // the way the arm angle grows
        this.spinAxis.set(...cross(p.major, p.across)).normalize();
      } else {
        // turned the way that takes the receding side away from us
        const a = m.spin.recedingPa * MathUtils.DEG2RAD;
        const side = new Vector3(
          ...([0, 1, 2].map((k) => Math.cos(a) * north[k] + Math.sin(a) * east[k]) as Vec),
        );
        side.addScaledVector(up, -side.dot(up));
        const goes = up
          .clone()
          .cross(side)
          .dot(new Vector3(...away));
        this.spinAxis.copy(up).multiplyScalar(Math.sign(goes));
      }
      this.spinRate = (m.spin.kmsKpc * 1.0227) / 1000;
    }
    if (m.wind && m.starDisk) {
      this.wind = this.makeWind(axes, m.starDisk, m.wind);
      this.group.add(this.wind);
    }
    if (m.lobes) {
      this.lobes = this.makeLobes(axes, n, m.lobes);
      this.group.add(this.lobes);
    }
    // from far off a quasar is a point of light, brighter than anything round it; it gives way to the disk
    // once that is big enough to see
    this.glow = new Points(
      new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(3), 3)),
      new PointsMaterial({
        color: '#e8efff',
        map: haze(),
        size: 64,
        sizeAttenuation: false,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    );
    this.glow.frustumCulled = false;
    this.glow.renderOrder = 999;
    this.group.add(this.glow);
    this.unbent = [this.glow];
    // and its galaxy a smudge of starlight, till there is room for the stars themselves
    if (m.host && !m.farCloud) {
      this.hostDot = new Points(
        new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(3), 3)),
        new PointsMaterial({
          color: '#ffdcae',
          map: haze(),
          size: 2,
          sizeAttenuation: false,
          transparent: true,
          depthWrite: false,
          blending: AdditiveBlending,
        }),
      );
      this.hostDot.frustumCulled = false;
      this.group.add(this.hostDot);
      this.unbent.push(this.hostDot);
    }
  }

  /** Which way its disk turns, a unit vector in the scene, if it is known. */
  get spinDir(): Vec | null {
    return this.spinRate > 0 ? [this.spinAxis.x, this.spinAxis.y, this.spinAxis.z] : null;
  }

  /** Whether anything of it is drawn this frame. */
  get shown() {
    return this.group.visible;
  }

  /** A point `at` from the quasar, in the frame the quasar is placed in. */
  placeOf(at: Vec): Vec {
    const g = this.group.position;
    return [g.x + at[0], g.y + at[1], g.z + at[2]];
  }

  get split() {
    return [
      this.clouds,
      this.dust,
      this.jet,
      this.nebula,
      this.lobes,
      this.wind,
      ...this.starParts.map((s) => s.points),
      ...this.cells.flatMap((c) => (c.lane ? [c.lane] : [])),
    ].filter((x): x is Points => x !== null);
  }

  /**
   * A nebula of hydrogen lit by the quasar, thinning out exponentially from it, pink as hydrogen's red and blue
   * lines make it to the eye (it is mapped in Lyman alpha, ultraviolet), and companions as small warm smudges.
   * How deep it goes along our line of sight is not known, so as deep as it is long.
   */
  private makeNebula(
    axes: [Vec, Vec, Vec],
    h: QuasarModel['nebula'],
    companions: NonNullable<QuasarModel['companions']>,
  ) {
    const rand = rng(this.m.seed + 4000);
    const [north, east, away] = axes;
    const onSky = (deg: number) => {
      const a = deg * MathUtils.DEG2RAD;
      return [0, 1, 2].map((k) => Math.cos(a) * north[k] + Math.sin(a) * east[k]);
    };
    const pos: number[] = [];
    const axis: number[] = [];
    const omega: number[] = [];
    const col: number[] = [];
    const size: number[] = [];
    const alpha: number[] = [];
    const pink = new Color('#ff7aa8');
    const major = onSky(h?.pa ?? 0);
    const minor = onSky((h?.pa ?? 0) + 90);
    const scale = ((h?.radiusLy ?? 0) * AU_PER_LY) / 4;
    for (let i = 0; i < (h ? 9000 : 0); i++) {
      // an exponential fall-off, with lumps
      const r = -scale * Math.log(1 - rand() * 0.98);
      const d = unit(rand);
      for (let k = 0; k < 3; k++) {
        pos.push(r * (d[0] * major[k] + d[1] * (h?.axisRatio ?? 1) * minor[k] + d[2] * away[k]));
      }
      axis.push(0, 0, 1);
      omega.push(0);
      const c = pink.clone().multiplyScalar((0.004 + rand() * 0.006) * (h?.glow ?? 1));
      col.push(c.r, c.g, c.b);
      size.push(Math.max(r, scale * 0.3) * (0.3 + rand() * 0.3));
      alpha.push(0.5);
    }
    const blue = new Color('#cfdcff');
    for (const f of h?.filaments ?? []) {
      const along = onSky(f.pa);
      const across = onSky(f.pa + 90);
      // a gentle bend, so it is not ruled straight; which way is made up
      const bend = (rand() - 0.5) * 0.3;
      const w = f.widthLy * AU_PER_LY;
      for (let i = 0; i < 3000; i++) {
        const s = 0.1 + 0.9 * Math.sqrt(rand());
        const r = s * f.ly * AU_PER_LY;
        const off = bend * s * s * f.ly * AU_PER_LY;
        const g = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand()) * w * 0.4;
        const a = g();
        const b = g();
        for (let k = 0; k < 3; k++) {
          pos.push(r * along[k] + (off + a) * across[k] + b * away[k]);
        }
        axis.push(0, 0, 1);
        omega.push(0);
        const star = rand() < 0.25;
        const c = (star ? blue : pink)
          .clone()
          .multiplyScalar((star ? 0.006 : 0.008) * (0.5 + rand() * 0.5) * (1.3 - s));
        col.push(c.r, c.g, c.b);
        size.push(w * (star ? 0.25 : 0.6) * (0.5 + rand() * 0.5));
        alpha.push(0.5);
      }
    }
    const icm = this.m.icm;
    if (icm) {
      // X-ray glow in false colour, blue as in Chandra's pictures of clusters; sampled by rejection on r^3 n^2,
      // which is how much glows per step in log r
      const hot = new Color('#8fb4ff');
      const lo = Math.log(icm.rcLy * 0.02);
      const hi = Math.log(icm.outerLy);
      const w = (r: number) => r ** 3 * (1 + (r / icm.rcLy) ** 2) ** (-3 * icm.beta);
      let top = 0;
      for (let i = 0; i <= 400; i++) {
        top = Math.max(top, w(Math.exp(lo + ((hi - lo) * i) / 400)));
      }
      for (let n = 0; n < 40000; ) {
        const r = Math.exp(lo + (hi - lo) * rand());
        if (rand() * top > w(r)) {
          continue;
        }
        n++;
        const d = unit(rand);
        for (let k = 0; k < 3; k++) {
          pos.push(r * AU_PER_LY * d[k]);
        }
        axis.push(0, 0, 1);
        omega.push(0);
        const c = hot.clone().multiplyScalar(0.001 + rand() * 0.001);
        col.push(c.r, c.g, c.b);
        size.push(Math.max(r, icm.rcLy * 0.3) * AU_PER_LY * (0.2 + rand() * 0.2));
        alpha.push(0.5);
      }
    }
    const warm = new Color('#ffe2b8');
    for (const cmp of companions) {
      const sky = onSky(cmp.pa);
      const at = [0, 1, 2].map((k) => (sky[k] * cmp.ly + away[k] * (cmp.deepLy ?? 0)) * AU_PER_LY);
      const re = (cmp.reLy ?? 10000) * AU_PER_LY;
      this.companions.push(at as Vec);
      this.companionNames.push(cmp.member ? '' : cmp.name);
      for (let i = 0; i < Math.round(4000 * (cmp.light ?? 1)); i++) {
        const u = Math.sqrt(rand() * 0.86);
        const r = (re / 1.8153) * (u / (1 - u));
        const d = unit(rand);
        pos.push(at[0] + r * d[0], at[1] + r * d[1], at[2] + r * d[2]);
        axis.push(0, 0, 1);
        omega.push(0);
        const c = warm.clone().multiplyScalar((0.0025 + rand() * 0.002) * (cmp.member ? 2.5 : 1));
        col.push(c.r, c.g, c.b);
        size.push(Math.max(r, re * 0.25) * (0.35 + rand() * 0.25));
        alpha.push(0.5);
      }
    }
    return this.points(pos, axis, omega, col, size, alpha, true);
  }

  /**
   * Gas a starburst blows out of its disk, in two cones along its axis: filaments of hydrogen glowing red-pink,
   * thinning out with distance. Where each filament is, is made up; how far and how wide follow what is measured.
   */
  private makeWind(
    axes: [Vec, Vec, Vec],
    d: NonNullable<QuasarModel['starDisk']>,
    w: NonNullable<QuasarModel['wind']>,
  ) {
    const rand = rng(this.m.seed + 8000);
    const up = norm(this.plane(axes, d.inclination, d.pa).up);
    // two directions square to it, to spread each cone
    const side = norm(cross(up, Math.abs(up[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
    const side2 = cross(up, side);
    const pos: number[] = [];
    const axis: number[] = [];
    const omega: number[] = [];
    const col: number[] = [];
    const size: number[] = [];
    const alpha: number[] = [];
    const red = new Color('#ff5a7a');
    const half = w.halfAngle * MathUtils.DEG2RAD;
    for (let i = 0; i < 14000; i++) {
      const dir = rand() < 0.5 ? 1 : -1;
      // along filaments: a few hundred directions, each with its gas strung out along it
      const strand = Math.floor(rand() * 300);
      const sr = rng(this.m.seed + 9000 + strand);
      const tilt = half * Math.sqrt(sr());
      const turn = sr() * 2 * Math.PI;
      // most of the glow within a few kpc, thinning out to the farthest seen
      const l = (w.lengthLy / 7) * -Math.log(1 - rand() * 0.999) * AU_PER_LY;
      const a = tilt + gauss(rand) * 0.03;
      for (let k = 0; k < 3; k++) {
        const across = Math.cos(turn) * side[k] + Math.sin(turn) * side2[k];
        pos.push(l * (dir * Math.cos(a) * up[k] + Math.sin(a) * across));
      }
      axis.push(0, 0, 1);
      omega.push(0);
      const c = red.clone().multiplyScalar(0.002 + rand() * 0.003);
      col.push(c.r, c.g, c.b);
      size.push(Math.max(l, 300 * AU_PER_LY) * (0.02 + rand() * 0.03));
      alpha.push(0.5);
    }
    return this.points(pos, axis, omega, col, size, alpha, true);
  }

  /**
   * The warped disk: each particle on the ring its radius falls on, the rings' tilt and turn on the sky
   * interpolated between those measured. Mostly dust, dark against the stars behind, with pink knots of glowing
   * hydrogen and blue young clusters strung along it, as in pictures of it. The gas goes round in a hundred
   * million years or so, too slow to show, so it stands still.
   */
  private makeLane(
    axes: [Vec, Vec, Vec],
    rings: [number, number, number][],
    ring?: NonNullable<QuasarModel['dustRing']>,
  ) {
    const rand = rng(this.m.seed + 5000);
    const ringAt = (r: number) => {
      const i = Math.max(0, Math.min(rings.length - 2, rings.findIndex((g) => g[0] > r) - 1));
      const [a, b] = [rings[i], rings[i + 1]];
      const f = MathUtils.clamp((r - a[0]) / (b[0] - a[0]), 0, 1);
      return [a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
    };
    const r0 = rings[0][0];
    const r1 = rings[rings.length - 1][0];
    const pos: number[] = [];
    const axis: number[] = [];
    const omega: number[] = [];
    const col: number[] = [];
    const size: number[] = [];
    const alpha: number[] = [];
    const dark = new Color('#1c120c');
    const pink = new Color('#ff6f9a');
    const blue = new Color('#9fc2ff');
    for (let i = 0; i < 24000; i++) {
      // denser inward, as the dust lane is, and thinning out at its edge; or about a ring
      const sp = this.m.spiral;
      const disk = this.m.starDisk;
      let ly = 0;
      // with arms and a ring both, half the dust in each
      const inRing = ring !== undefined && !(sp && disk && rand() < 0.5);
      if (sp && disk && !inRing) {
        // in a spiral, the dust and the young stars lie along the arms, thinning out as the disk does
        do {
          ly = -disk.scaleLy * Math.log(rand() * rand());
        } while (ly < r0 || ly > r1);
      } else {
        ly = inRing
          ? MathUtils.clamp(ring.ly + gauss(rand) * ring.widthLy * 0.5, r0, r1)
          : r0 + (r1 - r0) * rand() ** 1.8;
      }
      const [inc, pa] = ringAt(ly);
      const { major, across, up } = this.plane(axes, inc, pa);
      // dust on the inner edge of each arm, a little behind it as it turns
      const f =
        sp && disk && !inRing
          ? (this.armAngle(sp, disk.scaleLy, ly, rand) ?? rand() * 2 * Math.PI) -
            sp.winding * 0.12 +
            gauss(rand) * 0.1
          : rand() * 2 * Math.PI;
      // a thin disk, a few hundred light years thick
      const h = gauss(rand) * 0.025 * ly;
      const r = ly * AU_PER_LY;
      for (let k = 0; k < 3; k++) {
        pos.push(r * (Math.cos(f) * major[k] + Math.sin(f) * across[k]) + h * AU_PER_LY * up[k]);
      }
      axis.push(0, 0, 1);
      omega.push(0);
      const kind = rand();
      // a ring of dust is where the galaxy makes its stars, so more of them there and brighter: they are what
      // shows it as a ring from where there is little behind it to hide
      const lit = inRing ? 4 : 1;
      if (kind < 0.015 * lit) {
        // premultiplied, so what it gives off is the colour times the alpha: bright, and hiding little
        const c = pink.clone().multiplyScalar((1 + rand()) * lit);
        col.push(c.r, c.g, c.b);
        size.push(r * (0.008 + rand() * 0.01));
        alpha.push(0.05);
      } else if (kind < 0.03 * lit) {
        const c = blue.clone().multiplyScalar((1 + rand()) * lit);
        col.push(c.r, c.g, c.b);
        size.push(r * (0.01 + rand() * 0.015));
        alpha.push(0.04);
      } else {
        col.push(dark.r * 0.2, dark.g * 0.2, dark.b * 0.2);
        // a ring's dust is no wider than the ring, a spiral's than its arms; the lane's spreads with its radius
        size.push(
          inRing
            ? ring.widthLy * AU_PER_LY * (0.25 + rand() * 0.25)
            : sp
              ? (300 + ly * 0.025) * AU_PER_LY * (1 + rand())
              : r * (0.07 + rand() * 0.08),
        );
        // patchy, in lanes and clumps round the disk, as it is in pictures
        const patch = 0.5 + 0.5 * Math.sin(f * 3 + ly / 900) * Math.sin(ly / 1700 + f);
        // all the ring's dust is on one radius, so many more deep along each line of sight
        alpha.push((0.06 + rand() * 0.12) * (0.3 + patch) * (inRing ? 3 : 1));
      }
    }
    return this.points(pos, axis, omega, col, size, alpha, false);
  }

  /**
   * Radio lobes, which no eye could see: plasma the jets have blown out, glowing in radio. Drawn faint, in false
   * colour, as radio pictures are. Their depth along our line of sight is not known, so as deep as they are wide.
   */
  private makeLobes(axes: [Vec, Vec, Vec], n: Vec, l: NonNullable<QuasarModel['lobes']>) {
    const rand = rng(this.m.seed + 6000);
    const [north, east, away] = axes;
    const onSky = (deg: number) => {
      const a = deg * MathUtils.DEG2RAD;
      return [0, 1, 2].map((k) => Math.cos(a) * north[k] + Math.sin(a) * east[k]);
    };
    const pos: number[] = [];
    const axis: number[] = [];
    const omega: number[] = [];
    const col: number[] = [];
    const size: number[] = [];
    const alpha: number[] = [];
    const tint = new Color('#c77dff');
    const gauss = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
    // lumps, so it is not a smooth egg: each particle near one of a few dozen knots in its lobe
    const blob = (
      centre: number[],
      along: number[],
      length: number,
      width: number,
      count: number,
      bright: number,
    ) => {
      const side = norm(cross(along as Vec, away));
      const deep = cross(along as Vec, side);
      const knots = Array.from({ length: 40 }, () => {
        const u = unit(rand);
        const s = Math.cbrt(rand());
        return [u[0] * s * length, u[1] * s * width, u[2] * s * width];
      });
      for (let i = 0; i < count; i++) {
        const kn = knots[Math.floor(rand() * knots.length)];
        const spread = width * 0.25;
        const a = kn[0] + gauss() * spread;
        const b = kn[1] + gauss() * spread;
        const c = kn[2] + gauss() * spread;
        for (let k = 0; k < 3; k++) {
          pos.push((centre[k] + a * along[k] + b * side[k] + c * deep[k]) * AU_PER_LY);
        }
        axis.push(0, 0, 1);
        omega.push(0);
        const t = tint.clone().multiplyScalar(bright * (0.5 + rand() * 0.5));
        col.push(t.r, t.g, t.b);
        size.push(width * AU_PER_LY * (0.25 + rand() * 0.25));
        alpha.push(0.5);
      }
    };
    for (const s of [1, -1]) {
      const along = n.map((x) => x * s);
      blob(
        along.map((x) => x * l.innerLy),
        along,
        l.innerLy * 0.5,
        l.innerLy * 0.35,
        3000,
        0.0025,
      );
    }
    for (const g of l.giant) {
      const along = onSky(g.pa);
      blob(
        along.map((x) => x * g.ly),
        along,
        g.lengthLy,
        g.widthLy,
        8000,
        0.0025,
      );
    }
    return this.points(pos, axis, omega, col, size, alpha, true);
  }

  /**
   * The galaxy's stars as a glow of points, thinning out from the middle as an elliptical's light does: a
   * Hernquist profile, which follows de Vaucouleurs' law as seen on the sky, out to eight times `reLy`. They
   * take a hundred million years or more to go round, so they stand still.
   */
  /**
   * The galaxy's stars as Sgr A*'s bulge is drawn (sgra.ts): points a pixel or two across, each dimmed as the
   * camera backs off so the whole keeps the same surface brightness, a smudge from far that breaks up into stars
   * on the way in. Most follow the light: a Hernquist profile with half of it within `reLy`, and the disk of stars
   * if it has one. The rest crowd in toward the middle, as many in each step of radius halved, and each only comes
   * up to full brightness once the camera is within a few times its own radius, so flying in to the black hole is
   * flying through ever more stars, and from far off they add up to the cusp the profile has there anyway.
   */
  /**
   * The disk's frame at a tilt and position angle on our sky: along its long axis, where the arm angle is 0;
   * across it in its plane, the way the angle grows; and square to it. The Milky Way's, which we are in, is its
   * own: toward the Sun, the way the Galaxy turns, and to its north pole.
   */
  private plane(axes: [Vec, Vec, Vec], inc: number, pa: number) {
    if (this.m.galactic) {
      const c = galactic(0, 0, 0);
      const dir = (p: Vec) => norm([p[0] - c[0], p[1] - c[1], p[2] - c[2]]);
      return {
        major: dir(galactic(1, 0, 0)),
        across: dir(galactic(1, Math.PI / 2, 0)),
        up: dir(galactic(0, 0, 1)),
      };
    }
    const [north, east, away] = axes;
    const onSky = (deg: number) => {
      const a = deg * MathUtils.DEG2RAD;
      return [0, 1, 2].map((k) => Math.cos(a) * north[k] + Math.sin(a) * east[k]);
    };
    const major = onSky(pa);
    const minor = onSky(pa + 90);
    const ci = Math.cos(inc * MathUtils.DEG2RAD);
    const si = Math.sin(inc * MathUtils.DEG2RAD);
    return {
      major: major as Vec,
      across: [0, 1, 2].map((k) => minor[k] * ci - away[k] * si) as Vec,
      up: [0, 1, 2].map((k) => minor[k] * si + away[k] * ci) as Vec,
    };
  }

  /** The angle at `ly` out along an arm picked at random, or null where that arm is not drawn. */
  private armAngle(sp: NonNullable<QuasarModel['spiral']>, scaleLy: number, ly: number, rand: () => number) {
    const list = this.m.armList;
    if (!list) {
      return armAt(sp, scaleLy, ly, rand);
    }
    let w = rand() * list.reduce((s, a) => s + a.weight, 0);
    let arm = list[list.length - 1];
    for (const a of list) {
      w -= a.weight;
      if (w < 0) {
        arm = a;
        break;
      }
    }
    const f =
      arm.beta * MathUtils.DEG2RAD -
      Math.log(Math.max(ly, 1) / arm.ly) / Math.tan(arm.pitch * MathUtils.DEG2RAD);
    const deg = f * MathUtils.RAD2DEG;
    return arm.span && (deg < arm.span[0] || deg > arm.span[1]) ? null : f;
  }

  private makeStars(axes: [Vec, Vec, Vec], h: NonNullable<QuasarModel['host']>, d: QuasarModel['starDisk']) {
    const rand = rng(this.m.seed + 3000);
    const [north, east, away] = axes;
    const onSky = (deg: number) => {
      const a = deg * MathUtils.DEG2RAD;
      return [0, 1, 2].map((k) => Math.cos(a) * north[k] + Math.sin(a) * east[k]);
    };
    const major = onSky(h.pa);
    const minor = onSky(h.pa + 90);
    const a = (h.reLy * AU_PER_LY) / 1.8153;
    const pos: number[] = [];
    const col: number[] = [];
    const size: number[] = [];
    const full: number[] = [];
    const giant = new Color('#ffb27a');
    const yellow = new Color('#fff0d8');
    const blue = new Color('#cfe0ff');
    const add = (p: number[], reach: number, glow = h.glow ?? 1) => {
      pos.push(...p);
      const c = (h.young ? blue : rand() < (h.giants ?? 0.7) ? giant : yellow)
        .clone()
        .multiplyScalar(glow * (0.3 + rand() * 0.45));
      col.push(c.r, c.g, c.b);
      size.push(rand() < 0.03 ? 2.6 : 1.5);
      full.push(reach);
    };
    const flat = this.m.galactic ? this.plane(axes, 0, 0) : null;
    const inBulge = (r: number) => {
      const u = unit(rand);
      return [0, 1, 2].map((k) =>
        flat
          ? r * (u[0] * flat.major[k] + u[1] * flat.across[k] + u[2] * h.axisRatio * flat.up[k])
          : r * (u[0] * major[k] + u[1] * h.axisRatio * minor[k] + u[2] * away[k]),
      );
    };
    // no fainter from afar than the disk round it, or a whole galaxy seen from outside had a dark middle
    const spread = Math.max(a * STAR_SPREAD, d ? d.scaleLy * AU_PER_LY * 4 : 0);
    const count = h.count ?? (d ? 90000 : 120000);
    // seen in projection a Gaussian keeps its form, half its light within 1.1774 of its sigma
    const sigma = (h.reLy * AU_PER_LY) / 1.1774;
    for (let i = 0; i < count; i++) {
      if (h.exponential) {
        // a 2D exponential's radius is a gamma variate of shape 2; half the light within 1.678 scale lengths
        const s = (h.reLy * AU_PER_LY) / 1.678;
        const r = -s * Math.log(rand() * rand());
        const ph = rand() * 2 * Math.PI;
        const deep = gauss(rand) * s * h.axisRatio;
        add(
          [0, 1, 2].map(
            (k) => r * Math.cos(ph) * major[k] + r * Math.sin(ph) * h.axisRatio * minor[k] + deep * away[k],
          ),
          s * STAR_SPREAD,
        );
        continue;
      }
      if (h.even) {
        const p = [gauss(rand), gauss(rand), gauss(rand)].map((x) => x * sigma);
        add(
          [0, 1, 2].map((k) => p[0] * major[k] + p[1] * h.axisRatio * minor[k] + p[2] * away[k]),
          sigma * STAR_SPREAD,
        );
        continue;
      }
      // the radius holding a fraction u of the light, cut at eight half-light radii or where it is said to end
      const u = Math.sqrt(rand() * (h.edgeRe ? (h.edgeRe / (h.edgeRe + 1 / 1.8153)) ** 2 : 0.86));
      add(inBulge((a * u) / (1 - u)), spread);
    }
    const gc = this.m.clusters;
    for (const [e, n, mag] of gc?.at ?? []) {
      // each its share of the galaxy's light; along the line of sight it is put somewhere the galaxy's stars are
      const share = 10 ** (-0.4 * (mag - (gc?.ofV ?? 0)));
      const depth = gauss(rand) * sigma;
      const centre = [0, 1, 2].map((k) => (n * north[k] + e * east[k]) * AU_PER_LY + depth * away[k]);
      for (let i = 0; i < Math.round(count * share); i++) {
        // half its light within some 6 parsecs
        const r = gauss(rand) * 17 * AU_PER_LY;
        const u = unit(rand);
        add(
          [0, 1, 2].map((k) => centre[k] + r * u[k]),
          sigma * STAR_SPREAD,
        );
      }
    }
    const bar = this.m.bar;
    if (bar && flat) {
      const t = bar.angle * MathUtils.DEG2RAD;
      for (let i = 0; i < bar.count; i++) {
        const [sa, sb, sz] = bar.sigmaLy.map((s) => gauss(rand) * s * AU_PER_LY);
        const x = sa * Math.cos(t) - sb * Math.sin(t);
        const y = sa * Math.sin(t) + sb * Math.cos(t);
        add(
          [0, 1, 2].map((k) => x * flat.major[k] + y * flat.across[k] + sz * flat.up[k]),
          bar.sigmaLy[0] * AU_PER_LY * 4,
        );
      }
    }
    const r0 = 0.3 * AU_PER_LY;
    for (let i = 0; i < (this.m.noCore ? 0 : 100000); i++) {
      const r = r0 * (a / r0) ** rand();
      add(inBulge(r), r * 5);
    }
    if (d) {
      const dp = this.plane(axes, d.inclination, d.pa);
      const sp = this.m.spiral;
      const young = new Color('#cfe0ff');
      for (let i = 0; i < d.count; i++) {
        let ly = 0;
        const roll = rand();
        let below = 0;
        const ring = d.rings?.find((q) => {
          below += q.share;
          return roll < below;
        });
        if (ring) {
          ly = Math.abs(ring.ly + (gauss(rand) * ring.widthLy) / 2.355);
        } else {
          do {
            ly = -d.scaleLy * Math.log(rand() * rand());
          } while (ly > d.outerLy);
        }
        const arm = sp && rand() < sp.share ? this.armAngle(sp, d.scaleLy, ly, rand) : null;
        const inArm = arm !== null;
        const f = inArm ? arm + gauss(rand) * (sp?.widthLy ? sp.widthLy / ly : 0.28) : rand() * 2 * Math.PI;
        const z = gauss(rand) * 0.02 * d.scaleLy * AU_PER_LY;
        const r = ly * AU_PER_LY;
        add(
          [0, 1, 2].map((k) => r * (Math.cos(f) * dp.major[k] + Math.sin(f) * dp.across[k]) + z * dp.up[k]),
          // a disk spreads over its own scale, which can be many times the bulge's
          d.scaleLy * AU_PER_LY * 4,
          d.glow,
        );
        // the arms and rings are where stars are being born: bluer
        if ((inArm || ring) && rand() < (ring ? 0.8 : 0.5)) {
          const c = young.clone().multiplyScalar(d.glow * (0.4 + rand() * 0.5));
          col.splice(col.length - 3, 3, c.r, c.g, c.b);
        }
      }
    }
    // shuffled, so the first so many drawn are a fair share of the whole
    const n = full.length;
    const order = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const pick = (src: number[], k: number) => {
      const out = new Float32Array(n * k);
      for (const [to, from] of order.entries()) {
        for (let c = 0; c < k; c++) {
          out[to * k + c] = src[from * k + c];
        }
      }
      return out;
    };
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pick(pos, 3), 3));
    g.setAttribute('aColor', new BufferAttribute(pick(col, 3), 3));
    g.setAttribute('aSize', new BufferAttribute(pick(size, 1), 1));
    g.setAttribute('aFull', new BufferAttribute(pick(full, 1), 1));
    g.setAttribute(
      'aPick',
      new BufferAttribute(
        Float32Array.from({ length: n }, () => rand()),
        1,
      ),
    );
    this.starCount = n;
    const p = new Points(
      g,
      new ShaderMaterial({
        vertexShader: starVert,
        fragmentShader: starFrag,
        uniforms: {
          ppa: { value: 1 },
          dist: { value: 1 },
          boost: { value: 1 },
          pr: { value: 1 },
          gain: { value: 1 },
          cam: { value: new Vector3() },
          gpole: { value: new Vector3(0, 0, 1) },
          dust: { value: 0 },
          cloudTex: { value: cloudTexture() },
        },
        transparent: true,
        depthWrite: false,
        clipping: true,
        clippingPlanes: [this.cut],
        blending: AdditiveBlending,
      }),
    );
    p.frustumCulled = false;
    return p;
  }

  private points(
    pos: number[],
    axis: number[],
    omega: number[],
    col: number[],
    size: number[],
    alpha: number[],
    additive: boolean,
  ) {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('aAxis', new BufferAttribute(new Float32Array(axis), 3));
    g.setAttribute('aOmega', new BufferAttribute(new Float32Array(omega), 1));
    g.setAttribute('aColor', new BufferAttribute(new Float32Array(col), 3));
    g.setAttribute('aSize', new BufferAttribute(new Float32Array(size), 1));
    g.setAttribute('aAlpha', new BufferAttribute(new Float32Array(alpha), 1));
    const p = new Points(
      g,
      new ShaderMaterial({
        vertexShader: vert,
        fragmentShader: frag,
        uniforms: {
          year: { value: 0 },
          scale: { value: 1 },
          gain: { value: 1 },
          near: { value: new Vector2(1e9, 2e9) },
        },
        transparent: true,
        depthWrite: false,
        clipping: true,
        clippingPlanes: [this.cut],
        blending: additive ? AdditiveBlending : CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneMinusSrcAlphaFactor,
      }),
    );
    p.frustumCulled = false;
    return p;
  }

  /** A circular orbit `r` AU out, in radians a year as we see it. */
  private omega(r: number) {
    return (2 * Math.PI) / (Math.sqrt(r ** 3 / this.m.mass) * (1 + this.m.z));
  }

  /**
   * The broad-line region: clouds of gas lit by the disk, going round at thousands of km/s, which is what
   * broadens its lines. Their orbits are tilted every way but lean toward the disk's plane, as the line
   * profiles of quasars suggest. Glowing in hydrogen's red and blue lines, pink to the eye.
   */
  private makeClouds(n: Vec) {
    const rand = rng(this.m.seed);
    const pos: number[] = [];
    const axis: number[] = [];
    const omega: number[] = [];
    const col: number[] = [];
    const size: number[] = [];
    const alpha: number[] = [];
    const pink = new Color('#ff8fb4');
    const white = new Color('#ffd8e4');
    for (let i = 0; i < 5000; i++) {
      const gauss = Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
      const r = MathUtils.clamp(this.m.blrLy * Math.exp(0.45 * gauss), 0.7, 7) * AU_PER_LY;
      const u = unit(rand);
      const ax = norm([n[0] + 0.9 * u[0], n[1] + 0.9 * u[1], n[2] + 0.9 * u[2]]);
      const d = norm(cross(ax, unit(rand)));
      pos.push(d[0] * r, d[1] * r, d[2] * r);
      axis.push(...ax);
      omega.push(this.omega(r));
      // lit by the disk, so brighter further in
      const c = pink
        .clone()
        .lerp(white, rand() * 0.5)
        .multiplyScalar(Math.min(2, (this.m.blrLy * AU_PER_LY) / r) * 0.35);
      col.push(c.r, c.g, c.b);
      size.push(r * (0.008 + rand() * 0.012));
      alpha.push(0.5);
    }
    return this.points(pos, axis, omega, col, size, alpha, true);
  }

  /**
   * The dust round it: a thick ring in the disk's plane, thinning outward, and a fainter wind of dust blown
   * up along the walls of a cone over each pole, as interferometers see in nearby active galaxies (Hönig 2019).
   * Dust this near the quasar is heated to some 1,500 K, so its inner edge glows a dull red; further out it
   * only hides what is behind.
   */
  private makeDust(n: Vec) {
    const rand = rng(this.m.seed + 1000);
    const pos: number[] = [];
    const axis: number[] = [];
    const omega: number[] = [];
    const col: number[] = [];
    const size: number[] = [];
    const alpha: number[] = [];
    const p = norm(cross(n, Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
    const q = cross(n, p);
    const hot = new Color('#c4442a');
    const cold = new Color('#3a2418');
    for (let i = 0; i < 10000; i++) {
      const ly = this.m.torusInLy * (this.m.torusOutLy / this.m.torusInLy) ** (rand() ** 1.6);
      const r = ly * AU_PER_LY;
      const f = rand() * 2 * Math.PI;
      // about 15 degrees thick either side of the plane, open above and below, which is the way we see in
      const gauss = Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
      const e = MathUtils.clamp(gauss * 0.26, -0.7, 0.7);
      const dir = [0, 1, 2].map(
        (k) => Math.cos(e) * (Math.cos(f) * p[k] + Math.sin(f) * q[k]) + Math.sin(e) * n[k],
      );
      pos.push(dir[0] * r, dir[1] * r, dir[2] * r);
      // a free orbit goes round the centre, so a clump off the plane is on one tipped through where it is,
      // going the disk's way, and bobs from one side of the plane to the other
      const t = [0, 1, 2].map((k) => -Math.sin(f) * p[k] + Math.cos(f) * q[k]) as Vec;
      axis.push(...norm(cross(dir as Vec, t)));
      omega.push(this.omega(r));
      const heat = (this.m.torusInLy / ly) ** 3;
      const c = cold
        .clone()
        .lerp(hot, heat)
        .multiplyScalar(0.03 + 0.5 * heat);
      col.push(c.r, c.g, c.b);
      size.push(r * (0.03 + rand() * 0.05));
      alpha.push(0.17 + rand() * 0.25);
    }
    // the polar wind: along cone walls about 40 degrees off the axis, from the inner edge out to a few times it.
    // Its outflow, some hundreds of km/s, would take thousands of years to show, so it only turns, as at launch
    const warm = new Color('#8a3a22');
    for (let i = 0; i < 3000; i++) {
      const ly = this.m.torusInLy * (0.6 + 3.4 * rand() ** 1.8);
      const r = ly * AU_PER_LY;
      const f = rand() * 2 * Math.PI;
      const gauss = Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
      const off = (40 + gauss * 6) * MathUtils.DEG2RAD;
      const up = rand() < 0.5 ? 1 : -1;
      const dir = [0, 1, 2].map(
        (k) => Math.sin(off) * (Math.cos(f) * p[k] + Math.sin(f) * q[k]) + up * Math.cos(off) * n[k],
      );
      pos.push(dir[0] * r, dir[1] * r, dir[2] * r);
      axis.push(...n);
      const launch = this.m.torusInLy * 0.6 * AU_PER_LY;
      // keeping the turn it was launched with, slower the further it is from the axis
      omega.push(this.omega(launch) * (launch / (r * Math.sin(off))) ** 2);
      const heat = Math.min(1, (this.m.torusInLy / ly) ** 2);
      const c = cold
        .clone()
        .lerp(warm, heat)
        .multiplyScalar(0.03 + 0.3 * heat);
      col.push(c.r, c.g, c.b);
      size.push(r * (0.04 + rand() * 0.05));
      alpha.push(0.06 + rand() * 0.1);
    }
    return this.points(pos, axis, omega, col, size, alpha, false);
  }

  /**
   * The jet: blue-white with synchrotron light, from close to the hole out to `ly`, one each way. How bright each
   * looks goes with the angle the camera sees it at: from Earth the one coming toward us is boosted and the one
   * going away dimmed some 10^5 times, which is why no counter-jet has been found in 3C 273, and seen from the
   * side both fade. Faint: in visible
   * light the core outshines the whole jet some hundreds of times, and only the knots toward the far end show
   * at all; the inner part is seen in radio.
   */
  private makeJet(n: Vec, ly: number) {
    const rand = rng(this.m.seed + 2000);
    const dir: number[] = [];
    const band: number[] = [];
    const phase: number[] = [];
    const side: number[] = [];
    const col: number[] = [];
    const alpha: number[] = [];
    const blue = new Color('#b8ccff');
    const p = norm(cross(n, Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
    const q = cross(n, p);
    const near = 20 * this.rs;
    const far = (ly * AU_PER_LY) / 2;
    for (let i = 0; i < 30000; i++) {
      const a = near * (far / near) ** rand();
      const back = rand() < 0.15;
      const r = Math.sqrt(rand());
      const f = rand() * 2 * Math.PI;
      dir.push(...[0, 1, 2].map((k) => r * (Math.cos(f) * p[k] + Math.sin(f) * q[k])));
      band.push(a);
      phase.push(rand());
      side.push(back ? -1 : 1);
      // the knots: brighter in a few stretches of the outer half
      const t = Math.log(a / near) / Math.log(far / near);
      const knot = t > 0.8 ? 0.6 + 0.8 * Math.max(0, Math.sin(t * 90)) : 0.12;
      col.push(blue.r * knot, blue.g * knot, blue.b * knot);
      alpha.push(0.18);
    }
    const g = new BufferGeometry();
    // a placeholder: the shader places each particle
    g.setAttribute('position', new BufferAttribute(new Float32Array(band.length * 3), 3));
    g.setAttribute('aDir', new BufferAttribute(new Float32Array(dir), 3));
    g.setAttribute('aBand', new BufferAttribute(new Float32Array(band), 1));
    g.setAttribute('aPhase', new BufferAttribute(new Float32Array(phase), 1));
    g.setAttribute('aSide', new BufferAttribute(new Float32Array(side), 1));
    g.setAttribute('aColor', new BufferAttribute(new Float32Array(col), 3));
    g.setAttribute('aAlpha', new BufferAttribute(new Float32Array(alpha), 1));
    const pts = new Points(
      g,
      new ShaderMaterial({
        vertexShader: jetVert,
        fragmentShader: frag,
        uniforms: {
          axis: { value: new Vector3(...n) },
          year: { value: 0 },
          // nearly light speed, so about a light year a year, slowed by 1 + z as we see it
          speed: { value: (0.98 * AU_PER_LY) / (1 + this.m.z) },
          scale: { value: 1 },
          gain: { value: 1 },
          near: { value: near },
          far: { value: far * 2 },
          earthCos: { value: Math.cos(this.m.inclination * MathUtils.DEG2RAD) },
        },
        transparent: true,
        depthWrite: false,
        clipping: true,
        clippingPlanes: [this.cut],
        blending: AdditiveBlending,
      }),
    );
    pts.frustumCulled = false;
    return pts;
  }

  /** Whether it has a black hole drawn, to be the one the camera is near. */
  get hasHole() {
    return !this.m.noHole;
  }

  /** To where the World has moved it on the timeline. */
  follow() {
    this.group.position.set(...this.at);
  }

  /** Turned as it will have in `myr` million years. */
  setMyr(myr: number) {
    this.spin.quaternion.setFromAxisAngle(this.spinAxis, this.spinRate * myr);
  }

  update(day: number, toCam: Vec, pxPerAu: number, trueSize: boolean, _orbits: boolean, pr: number) {
    const camDist = Math.hypot(...toCam);
    if (this.cells.length) {
      // the group only moves, never turns, so `toCam` turned back by the spin is where the camera is among the
      // cells. The spin is about the lane's own axis, which it leaves where it is
      const cam = new Vector3(...toCam).applyQuaternion(this.spin.quaternion.clone().invert());
      const order = this.cells
        .map((c) => [c, c.centre.distanceToSquared(cam)] as const)
        .sort((a, b) => b[1] - a[1]);
      const above = cam.dot(this.laneUp) >= 0 ? 1 : 0;
      order.forEach(([c], i) => {
        if (c.lane) {
          c.lane.renderOrder = 2 + 3 * i;
        }
        const [below, over] = c.stars;
        // the side the camera is not on is behind the dust
        const far = above ? below : over;
        const near = above ? over : below;
        if (far) {
          far.renderOrder = 1 + 3 * i;
        }
        if (near) {
          near.renderOrder = 3 + 3 * i;
        }
      });
    }
    this.disk.update(day, pxPerAu, trueSize);
    this.close = camDist < Math.max(this.clockReach * 10, this.reach * 4);
    // nothing of it is a pixel across from further out; the label is all there is. Not held back till the
    // camera is close, or it all switched on at once part way in
    const span = 2 * this.reach * pxPerAu * pr;
    // radio lobes no eye would see: drawn only when the camera has come out to them, not seen from the next
    // galaxies over as a violet cloud
    const lobeNear = 1 - MathUtils.smoothstep(camDist, this.lobeReach * 4, this.lobeReach * 6);
    const lobeSpan = 2 * this.lobeReach * pxPerAu * pr * (lobeNear > 0 ? 1 : 0);
    // the particles wait for `spread` below, so this costs only the points of light
    this.group.visible = Math.max(span, lobeSpan) > 0.2;
    this.disk.quad.visible = this.group.visible && this.close && !this.m.noHole;
    // A hundred thousand particles each held to at least 1.5 px, piled on the few pixels a far quasar covers,
    // made every frame (Sgr A* included) twice as slow; till they can spread out the glow stands in for them
    const spread = span > 24 && (!this.m.home || this.presence > 0.001);
    // and come in gradually from there, or the whole galaxy round a near one, like M87's, pops up at once
    const grown = MathUtils.smoothstep(span, 24, 160);
    this.starsIn = this.m.host ? grown : 0;
    const fade = grown * (this.m.home ? this.presence : 1) * (1 - this.gone) * (1 - this.byStars);
    if (this.hostDot && this.m.host) {
      const px = 2 * this.m.host.reLy * AU_PER_LY * pxPerAu * pr;
      const dot = this.hostDot.material as PointsMaterial;
      // the haze texture fades to its edge, so under 4 px it hardly shows
      dot.size = MathUtils.clamp(px * 1.5, 4, 48);
      dot.opacity = 0.9 * MathUtils.smoothstep(px, 0.1, 2) * (1 - fade);
    }
    // the point of light grows with the ring of dust on screen, from a dot to a haze, and gives way to the disk
    // by the size the shadow would be on screen, not the disk grown to stay visible
    const ring = 2 * this.m.torusOutLy * AU_PER_LY * pxPerAu * pr;
    const glow = this.glow.material as PointsMaterial;
    // a hole feeding slowly is no brighter than the stars round it; a quasar's light stays a point, or on the way in
    // it swelled into a white ball round the hole before the disk took over
    glow.size = MathUtils.clamp(ring, 2, 8);
    glow.opacity =
      this.m.quiet || this.m.noHole
        ? 0
        : MathUtils.smoothstep(ring, 0.3, 3) *
          (1 - MathUtils.smoothstep(5.2 * this.rs * pxPerAu, 3, 20)) *
          (1 - this.gone);
    const year = day / 365.25;
    if (this.stars && this.m.host) {
      // drawn only so many as the galaxy has room for on screen: all of them piled onto a few pixels stall the GPU
      // across the whole of it, disk and all, or a galaxy with a small bulge and a big disk got a few stars
      const across = 2 * this.reach * pxPerAu * pr;
      // ours works out the dust before each of its stars: half of them, each the brighter, can't be told from all
      const share = this.m.home ? 0.5 : 1;
      const k = Math.max(1, Math.ceil(Math.min(this.starCount, across * across * 0.3) * share));
      for (const s of this.starParts) {
        s.points.geometry.setDrawRange(0, Math.ceil((s.count * k) / this.starCount));
      }
      // the cells share the one material
      const u = (this.stars.material as ShaderMaterial).uniforms;
      u.ppa.value = pxPerAu * pr;
      u.dist.value = camDist;
      u.pr.value = pr;
      u.boost.value = (this.starCount / k) * STAR_GAIN;
      u.gain.value = fade;
      if (this.m.home) {
        // the camera among the stars, which turn with the spin about the Galaxy's pole, in pc from the hole
        u.cam.value
          .set(...toCam)
          .applyQuaternion(this.spinBack.copy(this.spin.quaternion).invert())
          .divideScalar(206265);
        u.gpole.value.set(...GALACTIC_POLE).applyQuaternion(this.spinBack);
        // as the bulge's (sgra.ts)
        u.dust.value = 0.0015;
      }
    }
    for (const pts of this.split) {
      if (pts.material === this.stars?.material) {
        pts.visible = spread;
        continue;
      }
      const lobes = pts === this.lobes;
      // dust darkens what is behind it however faint its gain, so it goes with the stars
      pts.visible = lobes ? lobeSpan > 24 : spread && fade > 0.001;
      const u = (pts.material as ShaderMaterial).uniforms;
      u.gain.value = lobes ? MathUtils.smoothstep(lobeSpan, 24, 160) * lobeNear : fade;
      u.year.value = year;
      // pixels across of one AU one AU away, for the size of a cloud on screen
      u.scale.value = pxPerAu * camDist * pr;
    }
  }

  cutAt(cam: Vector3 | null, front = false) {
    cutAcross(this.cut, this.group, cam, front);
  }
}

/**
 * `src`'s points sorted into a grid of `n` cells a side over ±`reach` (those past it into the edge cells), each
 * cell its own Points on `src`'s material, keeping their order, with the middle of what is in it.
 */
function intoCells(src: Points, reach: number, n: number, up?: Vector3) {
  const g = src.geometry;
  const pos = g.getAttribute('position').array as Float32Array;
  const at = (v: number) => MathUtils.clamp(Math.floor(((v / reach + 1) / 2) * n), 0, n - 1);
  const members = new Map<number, number[]>();
  for (let i = 0; i < pos.length / 3; i++) {
    const [x, y, z] = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
    // and with `up`, which side of the plane square to it through the middle, as the last bit
    const side = up && x * up.x + y * up.y + z * up.z >= 0 ? 1 : 0;
    const key = (at(x) + n * (at(y) + n * at(z))) * 2 + side;
    const list = members.get(key) ?? [];
    list.push(i);
    members.set(key, list);
  }
  // dust is drawn its real size: a cloud at a cell's edge reaches past it by as much
  const sizes = g.getAttribute('aSize').array as Float32Array;
  const margin =
    src.material instanceof ShaderMaterial && src.material.vertexShader === vert ? Math.max(...sizes) : 0;
  return [...members].map(([key, idx]) => {
    const geo = new BufferGeometry();
    for (const [name, a] of Object.entries(g.attributes) as [string, BufferAttribute][]) {
      const k = a.itemSize;
      const arr = new Float32Array(idx.length * k);
      idx.forEach((i, j) => {
        for (let c = 0; c < k; c++) {
          arr[j * k + c] = a.array[i * k + c];
        }
      });
      geo.setAttribute(name, new BufferAttribute(arr, k));
    }
    geo.computeBoundingSphere();
    const sphere = geo.boundingSphere as NonNullable<BufferGeometry['boundingSphere']>;
    const centre = new Vector3();
    for (const i of idx) {
      centre.x += pos[i * 3];
      centre.y += pos[i * 3 + 1];
      centre.z += pos[i * 3 + 2];
    }
    centre.divideScalar(idx.length);
    sphere.radius += margin;
    const points = new Points(geo, src.material);
    return { key: key >> 1, side: key & 1, points, centre, count: idx.length };
  });
}

/** The angle in the disk, from its long axis, of one of `sp`'s arms at `ly` out, picked at random among them. */
function armAt(sp: NonNullable<QuasarModel['spiral']>, scaleLy: number, ly: number, rand: () => number) {
  const k = Math.floor(rand() * sp.arms);
  const tanP = Math.tan(sp.pitch * MathUtils.DEG2RAD);
  return (
    sp.phase * MathUtils.DEG2RAD +
    (sp.winding * Math.log(Math.max(ly, 1) / scaleLy)) / tanP +
    (2 * Math.PI * k) / sp.arms
  );
}

/** A draw from the standard normal. */
function gauss(rand: () => number) {
  return Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
}

function unit(rand: () => number): Vec {
  const z = rand() * 2 - 1;
  const a = rand() * 2 * Math.PI;
  const k = Math.sqrt(1 - z * z);
  return [k * Math.cos(a), k * Math.sin(a), z];
}

function cross(a: Vec | number[], b: Vec | number[]): Vec {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function norm(v: Vec): Vec {
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
}
