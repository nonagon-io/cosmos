import { type AstroTime, MakeTime } from 'astronomy-engine';
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Group,
  Line,
  LineBasicMaterial,
  LineDashedMaterial,
  MathUtils,
  PerspectiveCamera,
  Points,
  PointsMaterial,
  Scene,
  type ShaderMaterial,
  Sprite,
  SpriteMaterial,
  Vector3,
  WebGLRenderer,
} from 'three';
import { type Ephemeris, J2000, leoPeriod, type OrbitData, type Path } from '../astro/ephemeris';
import { type PeriElements, periodDays, type Vec } from '../astro/kepler';
import type { Body, Kind } from '../data/schema';
import { locale, t } from '../i18n';
import { COSMIC_AGE, clockSpeeds, DEEP_RANGE, type Store, scaleFactor } from '../store';
import { ALGOL } from './algol';
import { ALPHA_CEN } from './alphacen';
import { Area } from './area';
import { BARNARD } from './barnard';
import { R_STAR as BETELGEUSE_R, Betelgeuse } from './betelgeuse';
import { BH_BINARIES, BhBinary } from './bhbinary';
import { BodyVisual } from './bodies';
import { CameraRig } from './camera';
import { Cluster, GLOBULARS } from './cluster';
import { Cmb } from './cmb';
import { Constellations } from './constellations';
import { Cosmicflows, SEEN, WEB_LAYER } from './cosmicflows';
import { CraftScene, type Frame } from './craft';
import { Dust } from './dust';
import { Encounter, LOOKS } from './encounter';
import { EPS_AUR } from './epsaur';
import { EtaCar } from './etacar';
import { FOMALHAUT } from './fomalhaut';
import {
  ARMS,
  armBeta,
  GALACTIC_TURN,
  GALACTIC_TURN_GLSL,
  Galaxy,
  galactic,
  LY_PER_KPC,
  toEcliptic,
} from './galaxy';
import { Gw170817, MERGER_DAY, MERGER_END_S, mergerRate } from './gw170817';
import { HaloStars } from './halostars';
import { Heliosphere } from './heliosphere';
import {
  appears,
  HistoricSupernovae,
  pulsarAt,
  remnantCentre,
  remnantGrowth,
  sensibleDay,
} from './historicsn';
import { HlTau } from './hltau';
import { type Hole, skyAxes } from './hole';
import { HR_8799 } from './hr8799';
import { KEPLER_16 } from './kepler16';
import { type LabelEntry, Labels } from './labels';
import { LensPass } from './lens';
import { type FutureBody, LocalGroupFuture } from './lgfuture';
import { LocalBubble } from './localbubble';
import { LocalGroup, type LocalGroupRow, M31_SYSTEM } from './localgroup';
import { LocalStars } from './localstars';
import { LocalVolume, type LocalVolumeRow } from './localvolume';
import { LowResPass } from './lowres';
import { integrate, moved } from './magorbit';
import { MergerStars, STAR_GALAXIES } from './mergerstars';
import { SETUPS, sgrLeft } from './mergerstars.setup';
import { type IrPhoto, Nebulae } from './nebulae';
import { ellipseHead, ellipseLoop, OrbitLine, pathLine, sampleLoop } from './orbits';
import { type ElementSets, OORT_GONE, OortCloud, SmallBodies } from './particles';
import { PEG_51 } from './peg51';
import { PlanetSystem } from './planets';
import { PROXIMA } from './proxima';
import { PULSARS, Pulsar } from './pulsar';
import { QUASARS, Quasar } from './quasar';
import { SgrStream } from './sagittarius';
import { SgrA } from './sgra';
import { SIRIUS } from './sirius';
import { Sn1987a } from './sn1987a';
import { AU_PER_LY, eclipticDir, type StarData, type StarField, Stars3D, skyStars } from './stars';
import {
  HERCULES_WALL,
  HERCULES_WALL_FAR,
  SUPER_FAR,
  SUPERSTRUCTURES,
  Superstructures,
  superstructurePoints,
  wallPoints,
} from './superstructures';
import { Survey, type SurveyManifest, type SurveyName } from './survey';
import { CometTails } from './tails';
import { haze } from './textures';
import { TRAPPIST_1 } from './trappist1';
import { Wr140 } from './wr140';

const LY_PER_PC = 3.26156;
// views that follow a point of a star system rather than of a pulsar or a black hole pair
const onSystem = (on: string | undefined): on is 'pair' | 'primary' => on === 'pair' || on === 'primary';
// star names shown at once out among the stars
const STAR_LABELS = 24;
// where along each spiral arm its name goes, as a galactocentric radius in kpc
// camera distances in light years where the timeline turns to millions of years and back, apart so it
// doesn't flicker between the two
// past the Oort cloud, in AU, the Solar System's timeline goes
const SOLAR_OUT = 4e5;
const DEEP_IN = 6000;
const DEEP_OUT = 4500;
// and out at billions of light years from the Sun it counts billions of years of the universe's expansion
const COSMIC_IN = 1.5e9;
// the Local Group's future is shown out to this many light years from the Sun, short of the galaxies past it
const FUTURE_OUT = 8e6;
// the view kept on the Milky Way and Andromeda on the future, and how close it comes: near enough for the stars
// of the merged galaxy, still seen whole, to show
const PAIR = 'view:future-pair';
const PAIR_MIN_LY = 300_000;
// how near an encounter the Galaxy's timeline runs the wider range, AU: a few times its whole view
const ENCOUNTER_WIDE = 3e6 * AU_PER_LY;
// what moves with the Milky Way or in the model of the Local Group's future, by region
// in the Milky Way's halo, on orbits of their own rather than round with the disk: the globular clusters, and
// Gaia BH3, a halo star from the ED-2 stream
const HALO = new Set(['gaia-bh3']);
// the Milky Way's own, out to its farthest globular clusters
const IN_GALAXY_LY = 2e5;
const LOCAL_GROUP = new Set([
  'milky-way',
  'sgr-a',
  'sagittarius-dwarf',
  'lmc',
  'smc',
  'andromeda',
  'triangulum',
]);
const NONE = new Map<number, Vec>();
const COSMIC_OUT = 1e9;
// light years from the Sun beyond which the dwarf galaxies get names
const LOCAL_GROUP_LABELS = 500000;
// zoom, in light years, from which the Milky Way behind starts to dim, and the least of its light it keeps,
// reached at 1 AU
const BACKDROP_LY = 400;
const BACKDROP_LEAST = 0.05;
// zoom, in light years, out to which the galaxy points need no extra exposure
const WEB_EXPOSE_LY = 2e9;
// device pixels the black hole's disk starts out allowed to trace, and the size past which frame times adjust
// that; the layer it is drawn on when scaled down
const HOLE_BUDGET = 300000;
const HOLE_SLOW_AREA = 50000;
const HOLE_LAYER = 1;
// what is between the camera and the hole, drawn again after the frame is bent
const FRONT_LAYER = 3;
// the same for a black hole in a binary: a layer of its own, as Sgr A*'s stars sit on FRONT_LAYER for good and
// would be drawn unbent over this hole's shadow
const BIN_FRONT_LAYER = 4;
const ARM_LABEL_R: Record<string, number> = {
  'scutum-centaurus': 5.6,
  'sagittarius-carina': 6.4,
  local: 8.6,
  perseus: 10.6,
  outer: 14,
};

const PRIORITY: Record<Kind, number> = {
  star: 80,
  planet: 70,
  dwarf: 52,
  spacecraft: 46,
  interstellar: 40,
  comet: 36,
  moon: 30,
  asteroid: 30,
};

// spacecraft have no size; this is how close the camera may get to their marker
const CRAFT_RADIUS_AU = 3e-9;
const LONG_PERIOD = 200 * 365.25;
// how far beyond Earth, away from the Sun, the L2 point lies, and when a craft bound there got into its loop
const L2_AU = 0.01;
const CRUISE_END: Record<string, string> = { jwst: '2022-01-24' };

type OrbitKind =
  | { kind: 'loop'; period: number; samples: number; rebuild: number }
  | { kind: 'ellipse'; el: PeriElements }
  | { kind: 'path'; span: number }
  // a path held in the frame that turns with the Earth–Sun line
  | { kind: 'halo'; span: number };

interface Orbit {
  line: OrbitLine;
  spec: OrbitKind;
}

interface Projected {
  x: number;
  y: number;
  r: number;
  dist: number;
}

const v3 = new Vector3();
// px a frame of orbital motion past which a label is hidden, and below which it comes back
const LABEL_TOO_FAST = 12;
const LABEL_SLOW_AGAIN = 5;

/** Owns the renderer, the scene graph and the per-frame update of everything in it. */
// how bright, against full, the galaxies round a void stay seen from deep inside it
const VOID_LEAST = 0.3;

export class World {
  readonly renderer: WebGLRenderer;
  readonly rig: CameraRig;
  readonly positions = new Map<string, Vec>();
  // camera position in the ecliptic frame, AU from the Sun
  private camPos: Vec = [0, 0, 0];
  // clusters and nebulae: fixed ecliptic positions in AU, and a glow for the nebulae
  // `pos` is where it is drawn; for things fixed to the Galaxy rather than near the Sun it moves with the
  // Galaxy's timeline, away from `base`, where it is now
  private readonly crafts = new CraftScene();
  // where the Magellanic Clouds go through the clock's span, integrated once (magorbit.ts)
  private readonly cloudPaths = integrate(DEEP_RANGE + 10);
  private readonly cloudTrails = new Group();
  private readonly deepSky: {
    id: string;
    pos: Vec;
    base: Vec;
    galactic: boolean;
    // sits in another galaxy and moves with it
    inside?: boolean;
    host?: string;
    // a void out in the Hubble flow, which moves with the expansion
    expands: boolean;
    radius: number;
    glow: Sprite | null;
  }[] = [];
  readonly projected = new Map<string, Projected>();
  // each body's place relative to its parent last frame, and how fast that moves on screen
  private readonly lastRel = new Map<string, Vec>();
  private readonly labelSpeed = new Map<string, number>();
  private readonly fastLabels = new Set<string>();
  private readonly scene = new Scene();
  private readonly world = new Group();
  private readonly sky = new Scene();
  private readonly skyCamera = new PerspectiveCamera(45, 1, 0.1, 10);
  private readonly visuals = new Map<string, BodyVisual>();
  private readonly orbits = new Map<string, Orbit>();
  private readonly order: Body[];
  private readonly smallBodies: SmallBodies;
  private readonly oort: OortCloud;
  private readonly heliosphere: Heliosphere;
  private readonly localBubble: LocalBubble;
  private readonly sgrStream: SgrStream;
  /** The Local Group's next ten billion years: exposed for the timeline and the card. */
  readonly lgFuture: LocalGroupFuture;
  readonly mergerStars: MergerStars;
  private futureShown = false;
  private futureOut = false;
  // where the view of the Local Group looks on its future
  private futureFocus: Vec | null = null;
  // between the Milky Way and Andromeda as drawn, for the view kept on both
  private pairFocus: Vec | null = null;
  private pairApart = 0;
  private pairFlown = false;
  // the empty point JWST loops round, and the Sun–Earth line it lies on
  private readonly l2 = new Group();
  private readonly l2Line: Line;
  private readonly l2Mark: Points;
  private l2Pos: Vec | null = null;
  private readonly tails: CometTails;
  private readonly stars3d: Stars3D;
  private readonly constellations: Constellations;
  private readonly localStars: LocalStars;
  private readonly haloStars: HaloStars;
  private wr140: Wr140 | null = null;
  private sn1987a: Sn1987a | null = null;
  private historicSn!: HistoricSupernovae;
  private gw170817: Gw170817 | null = null;

  /** Going to another of its stops, the merger's clock starts over at a pace for that stop. */
  restartClock(id: string, dist: number) {
    if (!this.gw170817 || id !== this.gw170817.id) {
      return false;
    }
    if (this.store.hole.shown && this.store.hole.id === id) {
      this.store.setHole({ ...this.gw170817.clockStart(dist), playing: true });
    } else {
      // not there yet: its clock starts so on arriving
      this.clockQueue = { id, dist };
    }
    return true;
  }

  /** Arriving anywhere but by one of the merger's own stops or its event, its clock waits at the timeline's date. */
  clearClockQueue() {
    this.clockQueue = null;
  }

  private readonly areas: Area[] = [];
  private readonly planetSystems: PlanetSystem[] = [];
  private betelgeuse?: Betelgeuse;
  private hlTau?: HlTau;
  private readonly encounters: Encounter[] = [];
  private clockQueue: { id: string; dist: number } | null = null;

  private mergerStart(gw: Gw170817) {
    const q = this.clockQueue?.id === gw.id ? this.clockQueue : null;
    this.clockQueue = null;
    return q ? { ...gw.clockStart(q.dist), playing: true } : { playing: false, follow: false };
  }

  /** On the merger's clock, the camera keeps to what is happening, till the user moves it themselves. */
  private followMerger(dt: number) {
    const h = this.store.hole;
    const gw = this.gw170817;
    if (!gw || !h.shown || h.id !== gw.id || !h.follow || this.rig.focusId !== `region:${gw.id}`) {
      return;
    }
    const f = gw.frame(h.day);
    this.rig.steer(f.distance, f.dir, dt, f.shift);
  }
  private etaCar: EtaCar | null = null;
  private readonly bhBinaries: BhBinary[] = [];
  private lensBin: BhBinary | null = null;
  // globular clusters, drawn star by made-up star
  private readonly clusters: Cluster[] = [];
  private readonly dust: Dust;
  /** Whether the made-up stars round the camera show now. */
  get madeUpStars() {
    return this.localStars.shown > 0.3 || this.clusters.some((c) => c.shown > 0.3);
  }
  private readonly nebulae: Nebulae;
  private readonly galaxy: Galaxy;
  private readonly localGroup: LocalGroup;
  private readonly localVolume: LocalVolume;
  private readonly cosmicflows: Cosmicflows;
  private readonly superstructures: Superstructures;
  private readonly herculesWall: Superstructures;
  private readonly cmb: Cmb;
  private readonly surveys: Survey[] = [];
  /** Galaxies other than ours, where the Solar System's dates mean nothing however close the camera is. */
  private readonly otherGalaxies: Set<string>;
  // Sgr A*'s disk is ray traced per pixel, which filling the screen can cost more than a slow GPU has. It gets a
  // pixel budget, past which it is drawn smaller and scaled up; the budget grows while frames keep up and shrinks
  // while they don't, so a fast GPU ends up at full resolution.
  private readonly holePass = new LowResPass();
  private readonly webPass = new LowResPass(true);
  private holeScale = 1;
  private readonly lensPass = new LensPass();
  private wasLensing = false;
  private lensing = false;
  private readonly holeView = new Vector3();
  // on a void, out among the galaxies: everything is true to size and nothing of the Milky Way's own shows
  private onVoid = false;
  private holeBudget = HOLE_BUDGET;
  // A slow frame isn't always the disk's doing (the lensing pass, say). Each cut in its budget is a trial: if a
  // second later frames are no faster, the budget goes back and the frame time is taken as what the rest costs.
  private holeTrial: { budget: number; ms: number; frames: number } | null = null;
  private restMs = 0;
  private restUntil = 0;
  private frameMs = 1000 / 60;
  private readonly sgr: SgrA | null = null;
  private readonly holes: Hole[] = [];
  private readonly pulsars: Pulsar[] = [];
  private readonly hazeEl = document.getElementById('haze');
  // where the world is drawn from this frame: the focus, or a pulsar binary's centre (see frame)
  private origin: Vec = [0, 0, 0];
  // the nearest of them, the only one that can be close
  private hole: Hole | null = null;
  private readonly skyMat: ShaderMaterial;
  private readonly labels: Labels;
  private width = 1;
  private height = 1;
  private lastDay = Number.NaN;

  constructor(
    canvas: HTMLCanvasElement,
    labelRoot: HTMLElement,
    private readonly store: Store,
    private readonly eph: Ephemeris,
    private readonly orbitData: OrbitData,
    elementSets: ElementSets,
    readonly stars: StarData,
    field: StarField,
    localGroup: LocalGroupRow[],
    localVolume: LocalVolumeRow[],
    onPick: (id: string) => void,
  ) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.autoClear = false;
    this.renderer.setClearColor(0x020308, 1);
    this.renderer.localClippingEnabled = true;

    // ecliptic (x, y, z) is scene (x, z, -y): y up is ecliptic north
    const root = new Group();
    root.rotation.x = -Math.PI / 2;
    root.add(this.world);
    this.scene.add(root);
    const skyRoot = new Group();
    skyRoot.rotation.x = -Math.PI / 2;
    this.sky.add(skyRoot);
    this.skyMat = skyStars(skyRoot, stars);

    // parents before their moons, so each frame can add the parent's position
    const depth = (b: Body): number => (b.parent ? 1 + depth(store.bodyById.get(b.parent) as Body) : 0);
    this.order = [...store.data.bodies].sort((a, b) => depth(a) - depth(b));

    for (const b of store.data.bodies) {
      const v = new BodyVisual(b);
      this.visuals.set(b.id, v);
      this.world.add(v.group);
      if (b.model) {
        this.crafts.add(b.id, b.model);
      }
      const orbit = this.makeOrbit(b);
      if (orbit) {
        this.orbits.set(b.id, orbit);
        this.world.add(orbit.line.line);
      }
    }
    this.smallBodies = new SmallBodies(this.world, elementSets);
    this.oort = new OortCloud(this.world);
    this.heliosphere = new Heliosphere(this.world);
    this.localBubble = new LocalBubble(this.world);
    this.l2Line = new Line(
      new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(6), 3)),
      new LineDashedMaterial({
        color: '#9fb3d1',
        dashSize: 0.0012,
        gapSize: 0.0012,
        transparent: true,
        depthWrite: false,
      }),
    );
    this.l2Line.frustumCulled = false;
    const ring = document.createElement('canvas');
    ring.width = ring.height = 32;
    const g = ring.getContext('2d');
    if (g) {
      g.strokeStyle = '#fff';
      g.lineWidth = 3;
      g.beginPath();
      g.arc(16, 16, 11, 0, Math.PI * 2);
      g.stroke();
    }
    this.l2Mark = new Points(
      new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(3), 3)),
      new PointsMaterial({
        color: '#c4de54',
        size: 11,
        sizeAttenuation: false,
        map: new CanvasTexture(ring),
        transparent: true,
        depthWrite: false,
      }),
    );
    this.l2Mark.frustumCulled = false;
    this.l2.add(this.l2Line, this.l2Mark);
    this.l2.visible = false;
    this.world.add(this.l2);
    this.tails = new CometTails(this.world, store.data.bodies, (id) => eph.perihelion(id));
    this.stars3d = new Stars3D(this.world, field, { glsl: GALACTIC_TURN_GLSL, uniforms: GALACTIC_TURN });
    this.constellations = new Constellations(this.world, this.stars3d);
    const gl = this.renderer.getContext();
    this.nebulae = new Nebulae(
      this.world,
      store.data.regions,
      gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE)[1],
    );
    this.labels = new Labels(labelRoot, onPick);
    for (const r of store.data.regions) {
      if (!r.at) {
        continue;
      }
      const dir = eclipticDir(r.at.ra, r.at.dec);
      const d = r.at.ly * AU_PER_LY;
      const pos: Vec = [dir[0] * d, dir[1] * d, dir[2] * d];
      let glow: Sprite | null = null;
      if (r.at.glow) {
        glow = new Sprite(
          new SpriteMaterial({
            map: haze(),
            color: r.at.glow,
            blending: AdditiveBlending,
            depthWrite: false,
            transparent: true,
            opacity: 0.6,
          }),
        );
        glow.position.set(...pos);
        glow.scale.setScalar(r.at.radius * AU_PER_LY * 2.5);
        this.world.add(glow);
      }
      this.deepSky.push({
        id: `region:${r.id}`,
        pos,
        base: [...pos],
        galactic: r.at.type === 'galaxy' || r.at.type === 'blackhole',
        expands: ['void', 'supercluster', 'claimed', 'quasar'].includes(r.at.type),
        radius: r.at.radius * AU_PER_LY,
        glow,
      });
    }
    // what sits in another galaxy, like the Tarantula in the Large Magellanic Cloud, goes where it goes
    const galaxies = this.deepSky.filter(
      (o) =>
        o.galactic &&
        o.id !== 'region:milky-way' &&
        store.regionById.get(o.id.slice(7))?.at?.type === 'galaxy',
    );
    for (const o of this.deepSky) {
      if (
        !o.galactic &&
        galaxies.some(
          (g) => Math.hypot(o.base[0] - g.base[0], o.base[1] - g.base[1], o.base[2] - g.base[2]) < g.radius,
        )
      ) {
        o.galactic = true;
        o.inside = true;
        o.host = galaxies.find(
          (g) => Math.hypot(o.base[0] - g.base[0], o.base[1] - g.base[1], o.base[2] - g.base[2]) < g.radius,
        )?.id;
      }
    }
    // the Magellanic Clouds' paths past the Milky Way, drawn in its frame
    for (const id of ['lmc', 'smc'] as const) {
      const at = this.deepSky.find((o) => o.id === `region:${id}`)?.base;
      if (!at) {
        continue;
      }
      const pts: number[] = [];
      for (let m = -DEEP_RANGE; m <= DEEP_RANGE; m += 2) {
        const d = toEcliptic(...moved(this.cloudPaths, id, m));
        pts.push(at[0] + d[0], at[1] + d[1], at[2] + d[2]);
      }
      const line = new Line(
        new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(pts), 3)),
        new LineBasicMaterial({ color: '#9fb3d1', transparent: true, opacity: 0.35, depthWrite: false }),
      );
      line.frustumCulled = false;
      this.cloudTrails.add(line);
    }
    this.world.add(this.cloudTrails);
    this.sgrStream = new SgrStream(this.world);
    this.lgFuture = new LocalGroupFuture(this.world);
    this.mergerStars = new MergerStars(this.world);
    // and the Sagittarius dwarf's, once its file is in
    void this.sgrStream.ready.then(() => {
      const at = this.deepSky.find((o) => o.id === 'region:sagittarius-dwarf')?.base;
      if (!at) {
        return;
      }
      const pts: number[] = [];
      for (let m = -DEEP_RANGE; m <= DEEP_RANGE; m += 2) {
        const d = this.sgrStream.coreMoved(m);
        if (d) {
          pts.push(at[0] + d[0], at[1] + d[1], at[2] + d[2]);
        }
      }
      const line = new Line(
        new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(pts), 3)),
        new LineBasicMaterial({ color: '#9fb3d1', transparent: true, opacity: 0.35, depthWrite: false }),
      );
      line.frustumCulled = false;
      this.cloudTrails.add(line);
    });
    this.galaxy = new Galaxy(
      this.world,
      this.deepSky.filter((o) => store.regionById.get(o.id.slice(7))?.at?.type === 'galaxy' && o.glow),
      new Map(this.deepSky.map((o) => [o.id.slice(7), o.pos])),
    );
    this.dust = new Dust(this.scene);
    this.haloStars = new HaloStars(this.scene);
    this.localStars = new LocalStars(
      this.world,
      this.galaxy.centre,
      this.galaxy.normal,
      () => this.pulsars.map((p) => [p.group.position.x, p.group.position.y, p.group.position.z] as Vec),
      (p) => this.galaxy.satelliteDensity(p),
    );
    const spirals = this.deepSky.flatMap((o) => {
      const at = store.regionById.get(o.id.slice(7))?.at;
      return at && M31_SYSTEM.has(o.id.slice(7)) ? [{ ...o, id: o.id.slice(7), ra: at.ra, dec: at.dec }] : [];
    });
    const home = this.deepSky.find((o) => store.regionById.get(o.id.slice(7))?.at?.home);
    this.localGroup = new LocalGroup(this.world, localGroup, spirals, home?.base ?? [0, 0, 0]);
    this.otherGalaxies = new Set(
      store.data.regions.filter((r) => r.at?.type === 'galaxy' && !r.at.home).map((r) => `region:${r.id}`),
    );
    this.cosmicflows = new Cosmicflows(this.world);
    this.superstructures = new Superstructures(this.world, SUPERSTRUCTURES, SUPER_FAR);
    void superstructurePoints(`${import.meta.env.BASE_URL}data/superstructures.json`).then(
      (d) => d && this.superstructures.load(d.points, d.links),
    );
    this.herculesWall = new Superstructures(this.world, [HERCULES_WALL], HERCULES_WALL_FAR);
    void wallPoints(`${import.meta.env.BASE_URL}data/hercules-wall.json`).then(
      (d) => d && this.herculesWall.load(d.points, d.links),
    );
    this.cmb = new Cmb(this.world, `${import.meta.env.BASE_URL}textures/cmb_planck.png`);
    this.localVolume = new LocalVolume(
      this.world,
      localVolume,
      this.deepSky.map((o) => o.base),
      this.deepSky.filter((o) => QUASARS[o.id.slice(7)]?.host).map((o) => o.base),
    );
    const hole = store.data.regions.find((r) => r.at?.type === 'blackhole');
    const holePos = hole && this.deepSky.find((o) => o.id === `region:${hole.id}`)?.pos;
    if (hole?.at && holePos) {
      this.sgr = new SgrA(hole.id, this.world, holePos, hole.at.ra, hole.at.dec, hole.at.ly / LY_PER_PC);
      this.holes.push(this.sgr);
    }
    for (const r of store.data.regions) {
      const p = this.deepSky.find((o) => o.id === `region:${r.id}`)?.pos;
      // and a galaxy modelled the same way, with no black hole to show
      if (
        (r.at?.type === 'quasar' || r.at?.type === 'agn' || r.at?.type === 'galaxy') &&
        p &&
        QUASARS[r.id]
      ) {
        this.holes.push(new Quasar(r.id, this.world, p, r.at.ra, r.at.dec));
      }
      if (r.at?.type === 'pulsar' && p && PULSARS[r.id]) {
        this.pulsars.push(new Pulsar(r.id, this.world, p, r.at.ra, r.at.dec));
      }
    }
    for (const o of this.holes.flatMap((h) => h.split)) {
      o.layers.enable(FRONT_LAYER);
    }
    for (const r of store.data.regions) {
      const p = this.deepSky.find((o) => o.id === `region:${r.id}`)?.pos;
      const g = GLOBULARS[r.id];
      if (r.at?.type === 'cluster' && p && g) {
        this.clusters.push(new Cluster(this.world, p, null, g, skyAxes(r.at.ra, r.at.dec)));
      }
    }
    this.clusters.push(...this.pulsars.flatMap((p) => (p.cluster ? [p.cluster] : [])));
    for (const look of Object.values(LOOKS)) {
      const r = store.regionById.get(look.model);
      const p = this.deepSky.find((o) => o.id === `region:${look.model}`)?.pos;
      if (r?.at && p) {
        this.encounters.push(new Encounter(this.world, p, r.at.ra, r.at.dec, look));
      }
    }
    const wr = store.regionById.get('wr-140');
    const wrPos = this.deepSky.find((o) => o.id === 'region:wr-140')?.pos;
    if (wr?.at && wrPos) {
      this.wr140 = new Wr140(this.world, wrPos, wr.at.ra, wr.at.dec);
    }
    const sn = store.regionById.get('sn-1987a');
    const snPos = this.deepSky.find((o) => o.id === 'region:sn-1987a')?.pos;
    if (sn?.at && snPos) {
      this.sn1987a = new Sn1987a(this.world, snPos, sn.at.ra, sn.at.dec);
    }
    this.historicSn = new HistoricSupernovae(this.world, (id) => {
      const o = this.deepSky.find((x) => x.id === `region:${id}`);
      const ly = store.regionById.get(id)?.at?.ly;
      return o && ly ? { pos: [...o.pos] as Vec, ly } : undefined;
    });
    const gw = store.regionById.get('gw170817');
    const gwPos = this.deepSky.find((o) => o.id === 'region:gw170817')?.pos;
    if (gw?.at && gwPos) {
      this.gw170817 = new Gw170817(this.world, gwPos, gw.at.ra, gw.at.dec, gw.at.radius);
    }
    for (const r of store.data.regions) {
      const o = this.deepSky.find((x) => x.id === `region:${r.id}`);
      if (r.area && r.at && o) {
        this.areas.push(
          new Area(this.world, o.id, (r.area === true ? r.at.radius : r.area) * AU_PER_LY, r.outline),
        );
      }
    }
    for (const spec of [
      TRAPPIST_1,
      HR_8799,
      PROXIMA,
      PEG_51,
      FOMALHAUT,
      KEPLER_16,
      ALPHA_CEN,
      SIRIUS,
      ALGOL,
      EPS_AUR,
      BARNARD,
    ]) {
      const r = store.regionById.get(spec.id);
      const pos = this.deepSky.find((o) => o.id === `region:${spec.id}`)?.pos;
      if (r?.at && pos) {
        this.planetSystems.push(new PlanetSystem(this.world, pos, r.at.ra, r.at.dec, spec));
        if (spec.mv !== undefined) {
          // the catalogue's own point for it, if it has one, at an older distance
          const ly = Math.hypot(...pos) / AU_PER_LY;
          // far off, the catalogue's distance can be well out from the one used here
          // one that crosses the sky fast has moved off the catalogue's J2000 place by its own epoch
          this.stars3d.hideNear(
            pos.map((v) => v / (ly * AU_PER_LY)) as Vec,
            ly,
            Math.max(10, ly / 2),
            spec.motion ? 0.1 : 0.01,
          );
        }
      }
    }
    const be = store.regionById.get('betelgeuse');
    const bePos = this.deepSky.find((o) => o.id === 'region:betelgeuse')?.pos;
    if (be?.at && bePos) {
      this.betelgeuse = new Betelgeuse(this.world, bePos, be.at.ra, be.at.dec);
      // the catalogue has it at Hipparcos's 152 pc
      const ly = Math.hypot(...bePos) / AU_PER_LY;
      this.stars3d.hideNear(bePos.map((v) => v / (ly * AU_PER_LY)) as Vec, ly, 100);
    }
    const hl = store.regionById.get('hl-tau');
    const hlPos = this.deepSky.find((o) => o.id === 'region:hl-tau')?.pos;
    if (hl?.at && hlPos) {
      this.hlTau = new HlTau(this.world, hlPos, hl.at.ra, hl.at.dec);
    }
    const eta = store.regionById.get('eta-carinae');
    const etaPos = this.deepSky.find((o) => o.id === 'region:eta-carinae')?.pos;
    if (eta?.at && etaPos) {
      this.etaCar = new EtaCar(this.world, etaPos, eta.at.ra, eta.at.dec);
    }
    for (const r of store.data.regions) {
      const spec = BH_BINARIES[r.id];
      const p = this.deepSky.find((o) => o.id === `region:${r.id}`)?.pos;
      if (spec && r.at && p) {
        this.bhBinaries.push(new BhBinary(this.world, r.id, p, r.at.ra, r.at.dec, spec));
      }
    }
    for (const c of this.clusters) {
      c.surround(this.localStars.density(c.centre) / AU_PER_LY ** 3, this.world);
    }

    const { focus, distance } = store.data.timeline.initialView;
    this.rig = new CameraRig(
      canvas,
      focus,
      distance,
      (id) => this.positions.get(id) ?? null,
      (id) => this.minDistance(id),
    );
    this.rig.zoomOnWheel(labelRoot);
    // zooming by hand lets go of the view kept on both galaxies
    this.rig.onUserZoom = () => store.setFutureNear(false);
    this.rig.onUserMove = () => {
      if (store.hole.follow) {
        store.setHole({ follow: false });
      }
    };
  }

  /** For a nebula with an infrared model: whether it is shown, after setting it if `on` is given. */
  infrared(id: string, on?: boolean): boolean | null {
    if (!this.nebulae.hasInfrared(id)) {
      return null;
    }
    if (on !== undefined) {
      this.nebulae.setInfrared(id, on);
    }
    return this.nebulae.isInfrared(id);
  }

  private inSolarSystem(focus: string): boolean {
    const { store } = this;
    if (store.bodyById.has(focus)) {
      return true;
    }
    if (focus.startsWith('region:')) {
      const r = store.regionById.get(focus.slice(7));
      return !!r && !r.at && !r.stars && !r.galaxies;
    }
    if (focus.startsWith('view:')) {
      const v = store.data.views.find((x) => x.id === focus.slice(5));
      return !!v && (store.bodyById.has(v.focus) || this.inSolarSystem(`region:${v.focus}`));
    }
    return false;
  }

  /** Where to look from to see a black hole's disk nearly edge on, if there is one. */
  holeLook(id: string): { look: Vec; roll: number } | undefined {
    return this.holes.find((h) => h.id === id)?.disk.diskLook();
  }

  /** Where to look at a pulsar from, when our own line of sight would show its orbit edge on. */
  pulsarLook(id: string): Vec | undefined {
    return this.pulsars.find((p) => p.id === id)?.look();
  }

  gwLook(id: string, distance: number): Vec | undefined {
    return this.gw170817 && id === this.gw170817.id ? this.gw170817.look(distance) : undefined;
  }

  planetsLook(id: string, distance: number): Vec | undefined {
    return (
      this.planetSystems.find((s) => s.id === id)?.look(distance) ??
      (this.betelgeuse && id === this.betelgeuse.id ? this.betelgeuse.look() : undefined)
    );
  }

  binaryLook(id: string, distance: number): Vec | undefined {
    return this.bhBinaries.find((b) => b.id === id)?.look(distance);
  }

  infraredFromPhoto(id: string): IrPhoto | undefined {
    return this.nebulae.infraredFromPhoto(id);
  }

  eyeFromPhoto(id: string): boolean {
    return this.nebulae.eyeFromPhoto(id);
  }

  minDistance(id: string) {
    const b = this.store.bodyById.get(id);
    if (!b) {
      const r = id.startsWith('region:') ? this.store.regionById.get(id.slice(7))?.at : undefined;
      // stop short of the ring around a black hole
      return r?.type === 'blackhole' || r?.type === 'quasar' || r?.type === 'agn' || r?.type === 'pulsar'
        ? r.radius * AU_PER_LY * 1.5
        : // a neutron star is a dozen km across
          id === 'region:gw170817'
          ? 1e-7
          : r?.type === 'planetary'
            ? 0.0008
            : r?.type === 'star'
              ? BETELGEUSE_R * 1.15
              : r?.type === 'disk'
                ? 2
                : 1e-6;
    }
    return b.kind === 'spacecraft' && !b.model ? CRAFT_RADIUS_AU : (this.visuals.get(id)?.radiusAu ?? 1e-6);
  }

  private makeOrbit(b: Body): Orbit | null {
    if (b.id === 'sun') {
      return null;
    }
    if (b.orbit === 'leo' && b.leo) {
      const period = leoPeriod(b.leo.alt);
      // the plane swings round by several degrees a day
      return { line: new OrbitLine(b, false), spec: { kind: 'loop', period, samples: 256, rebuild: 0.05 } };
    }
    if (b.orbit === 'craft') {
      const c = this.orbitData.craft[b.id];
      if (!c) {
        return null;
      }
      if (b.parent === 'earth') {
        // seen from a fixed direction the loop round L2 is smeared out along Earth's year
        const line = new OrbitLine(b, true);
        pathLine(line, this.corotating(c.path));
        const span = 365.25;
        line.material.uniforms.span.value = span;
        line.material.uniforms.future.value = 0.15;
        line.material.uniforms.pastFloor.value = 0.22;
        // the month-long trip out from Earth is dashed, so the loop itself reads as the orbit
        const until = CRUISE_END[b.id];
        if (until) {
          line.material.uniforms.dashUntil.value =
            Date.parse(`${until}T00:00:00Z`) / 86400000 + 2440587.5 - J2000;
          line.material.uniforms.dash.value = 0.0006;
        }
        return { line, spec: { kind: 'halo', span } };
      }
      const line = new OrbitLine(b, true);
      pathLine(line, c.path);
      line.material.uniforms.span.value = 365.25 * 40;
      line.material.uniforms.future.value = 0.1;
      line.material.uniforms.pastFloor.value = 0.22;
      return { line, spec: { kind: 'path', span: 365.25 * 40 } };
    }
    if (b.orbit === 'named') {
      const n = this.orbitData.named[b.id];
      if (!n) {
        return null;
      }
      const el = n.elements;
      const period = el.e < 1 ? periodDays(el.q / (1 - el.e)) : Number.POSITIVE_INFINITY;
      if (period > LONG_PERIOD && el.e < 1) {
        // one lap is longer than the data; the ellipse is the whole orbit
        const line = new OrbitLine(b, false);
        ellipseLoop(line, el, 2048);
        return { line, spec: { kind: 'ellipse', el } };
      }
      const line = new OrbitLine(b, true);
      pathLine(line, n.path);
      const span = Number.isFinite(period) ? period : 365.25 * 30;
      line.material.uniforms.span.value = span;
      return { line, spec: { kind: 'path', span } };
    }
    const period = b.period ?? 365;
    const line = new OrbitLine(b, false);
    const planet = !b.parent;
    return {
      line,
      spec: {
        kind: 'loop',
        period,
        samples: planet ? 1024 : 480,
        // orbit shapes drift slowly; planets are rebuilt every 20 years, moons every 30 days (their nodes precess)
        rebuild: planet ? 365.25 * 20 : Math.max(30, period * 2),
      },
    };
  }

  /** Earth's longitude round the Sun at `day`, radians. */
  private earthAngle(day: number) {
    const e = this.eph.position('earth', day);
    return e ? Math.atan2(e[1], e[0]) : 0;
  }

  /** A path round Earth turned into the frame where the Sun stays on the -x axis, velocities included. */
  private corotating(path: Path): Path {
    const w = (2 * Math.PI) / 365.256;
    return path.map((row) => {
      const a = -this.earthAngle(row[0] - J2000);
      const c = Math.cos(a);
      const s = Math.sin(a);
      const x = c * row[1] - s * row[2];
      const y = s * row[1] + c * row[2];
      const vx = c * row[4] - s * row[5];
      const vy = s * row[4] + c * row[5];
      return [row[0], x, y, row[3], vx + w * y, vy - w * x, row[6]];
    });
  }

  resize(w: number, h: number) {
    this.width = w;
    this.height = h;
    this.renderer.setSize(w, h, false);
  }

  /** A survey's galaxies, which arrive after the rest. `name` is its layer. */
  loadGalaxies(data: Uint16Array) {
    this.cosmicflows.load(data);
  }

  addSurvey(name: SurveyName, manifest: SurveyManifest) {
    const s = new Survey(this.world, name, manifest);
    this.surveys.push(s);
    return s;
  }

  /**
   * With the view kept on the Milky Way and Andromeda, the camera at a distance that fits both, each frame, and
   * flown there when it is turned on; turned off on leaving the future, or once the camera is sent elsewhere.
   */
  private keepPair() {
    const { store } = this;
    if (!store.futureNear) {
      this.pairFlown = false;
      return;
    }
    if (!store.inFuture || !this.pairFocus || (this.pairFlown && this.rig.focusId !== PAIR)) {
      if (!store.future || (this.pairFlown && this.rig.focusId !== PAIR)) {
        store.setFutureNear(false);
      }
      return;
    }
    // the two well inside the edges of the picture, across or up it, whichever is narrower, clear of the card
    const half = Math.tan(MathUtils.degToRad(this.rig.camera.fov / 2)) * Math.min(1, this.rig.camera.aspect);
    const d = Math.max((this.pairApart / 2 / half) * 1.6, PAIR_MIN_LY * AU_PER_LY);
    if (!this.pairFlown) {
      this.pairFlown = true;
      this.rig.flyTo(PAIR, d);
    } else {
      this.rig.fit(d);
    }
  }

  /** Whether the camera is closer to one of the Local Group's big galaxies than where it is seen whole. */
  private insideGalaxy() {
    const c = this.camPos;
    return STAR_GALAXIES.some((id) => {
      const reg = this.store.data.regions.find((r) => r.id === id);
      const at = this.deepSky.find((o) => o.id === `region:${id}`)?.pos;
      const gone = this.galaxy.gone.get(id) ?? this.localGroup.gone.get(id) ?? 0;
      return (
        !!reg?.view &&
        !!at &&
        gone < 0.5 &&
        Math.hypot(c[0] - at[0], c[1] - at[1], c[2] - at[2]) < 0.7 * reg.view
      );
    });
  }

  /** Whether the camera is more than `ly` light years from the Sun. */
  outPast(ly: number) {
    return Math.hypot(...this.camPos) > ly * AU_PER_LY;
  }

  /** The galaxies that merge on the Local Group's future fade into the ones that take them in. */
  private placeFuture(on: boolean, mwMoved: Vec) {
    const { futurePath: path, fgyr } = this.store;
    const gone = on ? this.lgFuture.gone(path, fgyr) : { lmc: 0, triangulum: 0 };
    this.galaxy.gone.set('lmc', gone.lmc);
    this.galaxy.gone.set('smc', gone.lmc);
    // torn apart, the Sagittarius dwarf has no middle left to name
    this.galaxy.gone.set('sagittarius-dwarf', on ? 1 - sgrLeft(fgyr * 1000) : 0);
    this.localGroup.gone.set('triangulum', gone.triangulum);
    const m33 = this.holes.find((h): h is Quasar => h instanceof Quasar && h.id === 'triangulum');
    if (m33) {
      m33.gone = gone.triangulum;
    }
    const now = {} as Record<FutureBody, Vec>;
    for (const id of ['andromeda', 'triangulum', 'lmc', 'milky-way'] as const) {
      now[id] = this.deepSky.find((o) => o.id === `region:${id}`)?.base ?? [0, 0, 0];
    }
    this.lgFuture.update(on, path, fgyr, now, mwMoved, this.store.layers.orbits);
    this.placeStars(on);
    // the view of the whole group stays on a point fixed in it, not between the two as they move, so the Milky
    // Way is seen to go
    this.futureFocus = null;
    this.pairFocus = null;
    if (on) {
      const at = (id: string) => this.deepSky.find((o) => o.id === `region:${id}`)?.pos;
      const mw = at('milky-way');
      const m31 = at('andromeda');
      if (mw && m31) {
        this.pairFocus = [0, 1, 2].map((k) => (mw[k] + m31[k]) / 2) as Vec;
        this.pairApart = Math.hypot(mw[0] - m31[0], mw[1] - m31[1], mw[2] - m31[2]);
      }
      this.futureFocus = [
        (now['milky-way'][0] + now.andromeda[0]) / 2 - mwMoved[0],
        (now['milky-way'][1] + now.andromeda[1]) / 2 - mwMoved[1],
        (now['milky-way'][2] + now.andromeda[2]) / 2 - mwMoved[2],
      ];
    }
  }

  /**
   * The four galaxies' stars on the Local Group's future, each taking over from its drawn model once it is big
   * enough on screen to show its stars: from further off the models are drawn bigger than they are, to be seen.
   */
  private placeStars(on: boolean) {
    const at = (id: string) => this.deepSky.find((o) => o.id === `region:${id}`)?.pos;
    const mw = at('milky-way');
    const px = STAR_GALAXIES.map((id, g) => {
      const p = at(id);
      if (!on || !p || !this.mergerStars.ready) {
        return 0;
      }
      const d = Math.hypot(p[0] - this.camPos[0], p[1] - this.camPos[1], p[2] - this.camPos[2]);
      return 2 * SETUPS[g].cut * LY_PER_KPC * AU_PER_LY * this.rig.pxPerAu(d, this.height);
    });
    const close = px.map((x) => MathUtils.smoothstep(x, 12, 40));
    const hit = this.mergerStars.disturbed(this.store.futurePath, this.store.fgyr);
    const shown = close.map((s, g) => s * hit[g]);
    // tens of thousands piled on a small galaxy would burn white: each fainter the smaller it is on screen
    // and from far off, where no one could tell them apart, half of them do, each a little brighter
    const share = px.map((x) => (x < 400 ? 0.5 : 1));
    const light = px.map((x, g) => shown[g] * MathUtils.clamp(x / 1500, 0.2, 0.6) * (share[g] < 1 ? 1.6 : 1));
    // the Sagittarius dwarf and its stream wrap round the Milky Way, so come in with it: faint, as the real one is
    // too faint for any eye, unless the viewer asks for it brightened
    const mwLight = close[0] * MathUtils.clamp(px[0] / 1500, 0.2, 0.6) * (share[0] < 1 ? 1.6 : 1);
    light.push(MathUtils.clamp(mwLight * (this.store.layers.streamBright ? 2.5 : 0.6), 0, 1));
    share.push(share[0]);
    this.sgrStream.byStars = close[0];
    const quasar = (id: string) => this.holes.find((h): h is Quasar => h instanceof Quasar && h.id === id);
    this.mergerStars.update(
      on && !!mw,
      this.store.futurePath,
      this.store.fgyr,
      () => {
        const start = this.lgFuture.startOf(this.store.futurePath);
        const spins = [
          null,
          quasar('andromeda')?.spinDir ?? null,
          this.galaxy.spinOf('lmc'),
          quasar('triangulum')?.spinDir ?? null,
        ];
        return start ? { start, spins } : null;
      },
      mw ?? [0, 0, 0],
      light,
      share,
      close[0] > 0.01,
    );
    STAR_GALAXIES.forEach((id, g) => {
      const q = quasar(id);
      if (q) {
        q.byStars = shown[g];
      }
      this.galaxy.byStars.set(id, shown[g]);
      this.localGroup.byStars.set(id, shown[g]);
    });
  }

  /**
   * How a region in the Milky Way moves on the Galaxy's clock, or null for one elsewhere or round the Sun:
   * the disk's carried round at its circular speed, the halo's left where it is as the Sun goes round.
   */
  private inGalaxy(o: { id: string; base: Vec; galactic: boolean; expands: boolean }) {
    const rid = o.id.slice(7);
    const ly = Math.hypot(...o.base) / AU_PER_LY;
    if (
      o.galactic ||
      o.expands ||
      ly < 2 ||
      ly > IN_GALAXY_LY ||
      this.store.regionById.get(rid)?.at?.type === 'agn'
    ) {
      return null;
    }
    const myr = this.store.myr;
    const halo = HALO.has(rid) || !!GLOBULARS[rid] || !!this.pulsars.find((p) => p.id === rid)?.cluster;
    return (p: Vec) => (halo ? Galaxy.halo(p, myr) : Galaxy.turned(p, myr));
  }

  /** Each model in the Milky Way where its region now is. */
  private placeModels() {
    const at = (id: string) => this.positions.get(`region:${id}`);
    const put = (id: string, g: { position: Vector3 } | undefined) => {
      const p = at(id);
      if (p && g) {
        g.position.set(...p);
      }
    };
    for (const s of this.planetSystems) {
      put(s.id, s.group);
    }
    for (const p of this.pulsars) {
      put(p.id, p.group);
    }
    for (const b of this.bhBinaries) {
      const p = at(b.id);
      if (p) {
        b.place(p);
      }
    }
    put('betelgeuse', this.betelgeuse?.group);
    put('hl-tau', this.hlTau?.group);
    put('eta-carinae', this.etaCar?.group);
    put('wr-140', this.wr140?.group);
    for (const c of this.clusters) {
      c.place();
    }
    const myr = this.store.myr;
    this.stars3d.turnBy = (p) => Galaxy.turnBy(p, myr);
    this.historicSn.place((p) => Galaxy.turned(p, myr));
    this.localBubble.place(Galaxy.turned([0, 0, 0], myr));
  }

  /** Positions of every body at `day`, parents first. */
  private computePositions(day: number, time: AstroTime) {
    this.positions.clear();
    const shift = Galaxy.sunShift(this.store.myr);
    const inFuture = this.store.inFuture;
    if (inFuture && !this.lgFuture.ready) {
      void this.lgFuture.load();
    }
    // the run the stars are on, which eases merging galaxies together, where it has come; else the one written out
    const fut = inFuture
      ? (this.mergerStars.offsets(this.store.futurePath, this.store.fgyr) ??
        this.lgFuture.offsets(this.store.futurePath, this.store.fgyr))
      : null;
    // a future starts from its own draw of the measurements, a little off where each galaxy is drawn now
    const starts = fut ? this.lgFuture.startAt(this.store.futurePath) : null;
    const baseOf = (id: string) => this.deepSky.find((o) => o.id === `region:${id}`)?.base;
    const mwBase = baseOf('milky-way');
    if (fut && starts && mwBase) {
      for (const id of ['andromeda', 'lmc', 'triangulum'] as const) {
        const b = baseOf(id);
        if (b) {
          fut[id] = [0, 1, 2].map((k) => fut[id][k] + mwBase[k] + starts[id][k] - b[k]) as Vec;
        }
      }
    }
    const drift = fut?.andromeda ?? this.localGroup.driftAt(this.store.myr);
    // on the future everything is reckoned from the Milky Way, which carries the Sun; what is not in the model
    // stays put in the Local Group's frame, so it goes back as far as the Milky Way goes on
    const mwMoved: Vec = fut?.['milky-way'] ?? [0, 0, 0];
    const far: Vec = [shift[0] + mwMoved[0], shift[1] + mwMoved[1], shift[2] + mwMoved[2]];
    // the galaxies drawn turn on through the future, as their stars would
    const turn = this.store.myr + (inFuture ? this.store.fgyr * 1000 : 0);
    this.galaxy.setTime(this.store.myr, turn);
    this.localGroup.setTime(shift, drift, turn);
    for (const h of this.holes) {
      if (h instanceof Quasar) {
        h.setMyr(turn);
      }
    }
    for (const e of this.encounters) {
      e.setMyr(this.store.myr);
    }
    this.localGroup.move(
      inFuture ? this.lgFuture.dwarfOffsets(this.store.futurePath, this.store.fgyr) : NONE,
      drift,
    );
    this.localVolume.setTime(far);
    this.cosmicflows.setTime(far);
    this.superstructures.setTime(far);
    this.herculesWall.setTime(far);
    this.cmb.setTime(far);
    for (const s of this.surveys) {
      s.setTime(far);
    }
    // what is bound together, the Galaxy and its neighbours, keeps its size; everything further moves apart
    const a = scaleFactor(this.store.gyr);
    const fade = MathUtils.lerp(0.06, 1, MathUtils.smoothstep(COSMIC_AGE + this.store.gyr, 0.4, 3));
    this.cosmicflows.setExpansion(a, fade);
    this.superstructures.setExpansion(a);
    this.herculesWall.setExpansion(a);
    this.cmb.setExpansion(a);
    for (const s of this.surveys) {
      s.setExpansion(a, fade);
    }
    const clouds = new Map(
      (['lmc', 'smc'] as const).map((id) => [
        `region:${id}`,
        toEcliptic(...moved(this.cloudPaths, id, this.store.myr)),
      ]),
    );
    if (fut) {
      for (const id of ['region:lmc', 'region:smc']) {
        const c = clouds.get(id);
        if (c) {
          clouds.set(id, [c[0] + fut.lmc[0], c[1] + fut.lmc[1], c[2] + fut.lmc[2]]);
        }
      }
    }
    this.cloudTrails.visible = !inFuture;
    const sgrMoved = this.sgrStream.coreMoved(this.store.myr);
    const sgrFut = inFuture ? this.mergerStars.sgrMoved(this.store.futurePath, this.store.fgyr) : null;
    if (sgrMoved) {
      clouds.set(
        'region:sagittarius-dwarf',
        sgrFut ? (sgrMoved.map((c, k) => c + sgrFut[k]) as Vec) : sgrMoved,
      );
    }
    this.cloudTrails.position.set(-shift[0], -shift[1], -shift[2]);
    for (const o of this.deepSky) {
      if (o.expands) {
        for (let i = 0; i < 3; i++) {
          o.pos[i] = o.base[i] * a;
        }
      }
      if (o.galactic) {
        const moves = M31_SYSTEM.has(o.id.slice(7));
        // on the future Triangulum has a path of its own, not Andromeda's
        const own = fut && o.id === 'region:triangulum' ? fut.triangulum : drift;
        const away = LOCAL_GROUP.has((o.host ?? o.id).slice(7)) ? 0 : 1;
        for (let i = 0; i < 3; i++) {
          o.pos[i] =
            o.base[i] -
            shift[i] -
            away * mwMoved[i] +
            (moves ? own[i] : 0) +
            (clouds.get(o.host ?? o.id)?.[i] ?? 0);
        }
        o.glow?.position.set(...o.pos);
        if (o.inside) {
          this.nebulae.move(o.id.slice(7), o.pos);
          if (o.id === 'region:sn-1987a') {
            this.sn1987a?.group.position.set(...o.pos);
          }
        }
      }
      const rid = o.id.slice(7);
      if (o.galactic) {
        this.holes.find((h): h is Quasar => h instanceof Quasar && h.id === rid)?.follow();
      }
      // in the Milky Way: carried round with it on the Galaxy's clock
      const ours = this.inGalaxy(o);
      // a star on its own way through space, over the years
      const goes = this.planetSystems.find((s) => s.id === rid && s.spec.motion);
      if (goes) {
        const h = this.store.hole;
        const d = goes.drift(h.shown && h.id === rid ? h.day : day, o.base);
        const p = [0, 1, 2].map((i) => o.base[i] + d[i]) as Vec;
        const q = ours ? ours(p) : p;
        for (let i = 0; i < 3; i++) {
          o.pos[i] = q[i];
        }
      } else if (ours) {
        const p = ours(o.base);
        for (let i = 0; i < 3; i++) {
          o.pos[i] = p[i];
        }
        o.glow?.position.set(...o.pos);
        this.nebulae.move(rid, o.pos);
      }
      // a young remnant grows out of the point its star went off at
      const mid = remnantCentre(rid, o.base, day);
      if (mid !== o.base) {
        const p = ours ? ours(mid) : mid;
        for (let i = 0; i < 3; i++) {
          o.pos[i] = p[i];
        }
        o.glow?.position.set(...o.pos);
        this.nebulae.move(rid, o.pos);
      }
      // a pulsar back where it was then, when known: the camera on it, and the pulsar drawn, go with it
      const h = this.store.hole;
      const was = pulsarAt(rid, o.base, h.shown && h.id === rid ? h.day : day);
      if (was) {
        const p = ours ? ours(was) : was;
        for (let i = 0; i < 3; i++) {
          o.pos[i] = p[i];
        }
      }
      // a star going round another system, moved along its orbit: the camera on it, and it drawn, go with it
      const outer = this.planetSystems.find((s) => s.wideId === rid);
      if (outer) {
        const h = this.store.hole;
        const on = h.shown && (h.id === rid || h.id === outer.id) ? h.day : day;
        const m = outer.wideMoved(on);
        const p = ours ? ours(o.base) : o.base;
        for (let i = 0; i < 3; i++) {
          o.pos[i] = p[i] + m[i];
        }
      }
      this.positions.set(o.id, o.pos);
    }
    this.placeModels();
    for (const h of this.holes) {
      h.group.position.set(...(this.positions.get(`region:${h.id}`) ?? [0, 0, 0]));
    }
    for (const e of this.encounters) {
      e.group.position.set(...(this.positions.get(`region:${e.id}`) ?? [0, 0, 0]));
    }
    this.placeFuture(inFuture, mwMoved);
    for (const b of this.order) {
      if (!this.eph.exists(b.id, day)) {
        continue;
      }
      const local = this.eph.local(b.id, day, time);
      if (!local) {
        continue;
      }
      const parent = b.parent ? this.positions.get(b.parent) : undefined;
      if (b.parent && !parent) {
        continue;
      }
      this.positions.set(
        b.id,
        parent ? [local[0] + parent[0], local[1] + parent[1], local[2] + parent[2]] : local,
      );
    }
    // views framed on two things at once look at the point halfway
    const ref = (id: string) => (this.store.regionById.has(id) ? `region:${id}` : id);
    for (const v of this.store.data.views) {
      const a = this.positions.get(ref(v.focus));
      const b = v.also ? this.positions.get(ref(v.also)) : undefined;
      if (a && b) {
        this.positions.set(`view:${v.id}`, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]);
      }
      const sys = onSystem(v.on) && a ? this.planetSystems.find((q) => q.id === v.focus) : undefined;
      if (sys && a) {
        const clocked = this.store.hole.shown && this.store.hole.id === sys.id;
        const d = clocked ? this.store.hole.day : day;
        const o = v.on === 'primary' ? sys.primaryAt(d) : sys.pairCentre(d).ecl;
        this.positions.set(`view:${v.id}`, [a[0] + o.x, a[1] + o.y, a[2] + o.z]);
      }
      const p =
        v.on && !onSystem(v.on) && a
          ? (this.pulsars.find((q) => q.id === v.focus) ?? this.bhBinaries.find((q) => q.id === v.focus))
          : undefined;
      if (p && v.on && !onSystem(v.on) && a) {
        const clocked = this.store.hole.shown && this.store.hole.id === p.id;
        const o = p.offset(v.on, clocked ? this.store.hole.day : day);
        this.positions.set(`view:${v.id}`, [a[0] + o.x, a[1] + o.y, a[2] + o.z]);
      }
    }
    if (this.futureFocus) {
      this.positions.set('view:local-group', this.futureFocus);
    }
    if (this.pairFocus) {
      this.positions.set(PAIR, this.pairFocus);
    }
  }

  frame(dt: number) {
    const { store } = this;
    // far enough out, time on the scale of days stands still: switch the timeline to millions of years
    const out = this.otherGalaxies.has(this.rig.focusId) ? Infinity : this.rig.distance / AU_PER_LY;
    if (store.deep ? out < DEEP_OUT : out > DEEP_IN) {
      store.setDeep(!store.deep);
    }
    // the days only mean something in the Solar System, and on a supernova's remnant, which grows out of the
    // flash over the years; the millions of years only out among the galaxies. Close on any other nebula or
    // star there is nothing to run, and a place with a clock of its own shows that instead
    const remnant =
      this.rig.focusId.startsWith('region:') &&
      appears(this.rig.focusId.slice(7)) !== undefined &&
      !store.hole.shown;
    // nor zoomed into a galaxy past where it is seen whole, or onto a black hole with a clock of its own; an
    // encounter's model still runs on it close in
    const focusAt = this.otherGalaxies.has(this.rig.focusId)
      ? store.regionById.get(this.rig.focusId.slice(7))?.at
      : undefined;
    const intoGalaxy =
      !!focusAt &&
      !this.encounters.some((e) => this.rig.focusId === `region:${e.id}`) &&
      this.rig.distance < focusAt.radius * AU_PER_LY;
    const shown =
      (store.deep && !store.hole.shown && !intoGalaxy) ||
      remnant ||
      (this.inSolarSystem(this.rig.focusId) && this.rig.distance < SOLAR_OUT);
    if (shown !== store.timeline) {
      store.setTimeline(shown);
    }
    // round something in low Earth orbit a day a second is a blur of 16 laps; its timeline stops at 15 min/s
    const leo = !store.deep && !!store.bodyById.get(this.rig.focusId)?.leo;
    if (leo !== store.leo) {
      store.setLeo(leo);
    }
    const sunLy = Math.hypot(...this.camPos) / AU_PER_LY;
    // but not by an encounter, however far, as its model runs on the Galaxy's timeline
    const cosmic = store.deep && !store.deepWide && (store.cosmic ? sunLy >= COSMIC_OUT : sunLy > COSMIC_IN);
    if (cosmic !== store.cosmic) {
      store.setCosmic(cosmic);
    }
    // the future is the Local Group's: back in the Galaxy, or out among the far galaxies, it ends. Asked for from
    // the Solar System, it waits for the camera to get out there first
    const reach = sunLy < FUTURE_OUT;
    if (reach !== store.futureReach) {
      store.setFutureReach(reach);
    }
    // and zoomed in past where a galaxy is seen whole, which the stars can't show in any detail, it ends too; but
    // only once the camera has been out past that, as asked for from inside the Galaxy it starts in there, and not
    // part way through a flight, which may swing close to one on its way out
    const inside = this.insideGalaxy() && !this.rig.flying;
    if (!store.future) {
      this.futureOut = false;
    } else if (store.inFuture && !inside) {
      this.futureOut = true;
    }
    if (store.inFuture && inside && this.futureOut) {
      this.futureOut = false;
      store.setFuture(false);
    }
    this.keepPair();
    if (store.inFuture) {
      this.futureShown = true;
    } else if (store.future && this.futureShown) {
      this.futureShown = false;
      store.setFuture(false);
    }
    // ahead of the positions, so a view kept on a pulsar is where the pulsar is drawn
    if (store.hole.playing) {
      const h = store.hole;
      const rate =
        h.kind === 'merger' && h.speedIndex === 0
          ? mergerRate((h.day - MERGER_DAY) * 86400) / 86400
          : clockSpeeds(h.kind)[h.speedIndex];
      const next = h.day + rate * dt;
      // the merger's clock ends where its slider does
      const end = MERGER_DAY + MERGER_END_S / 86400;
      store.setHole(h.kind === 'merger' && next >= end ? { day: end, playing: false } : { day: next });
    }
    const day = store.day;
    const time = MakeTime(day);
    this.computePositions(day, time);
    const camOffset = this.rig.update(dt, this.width, this.height);
    const focus = this.rig.focusPos;
    const cam = this.rig.camera;
    const camDist = this.rig.distance;
    const layers = store.layers;
    const pr = this.renderer.getPixelRatio();
    // world camera position in the ecliptic frame
    const cx = focus[0] + camOffset[0];
    const cy = focus[1] + camOffset[1];
    const cz = focus[2] + camOffset[2];
    this.camPos = [cx, cy, cz];
    // Sitting on one star of a pulsar binary (the rig puts the focus right on its target once it has turned to
    // it), the world is drawn from the binary's centre of mass and the pulsar slides its stars by the star's
    // offset: the focus itself, rounded where the system is, would leave the star shaking by tens of km
    const followed = this.rig.focusId.startsWith('view:')
      ? this.store.data.views.find((v) => `view:${v.id}` === this.rig.focusId)
      : undefined;
    const target = this.positions.get(this.rig.focusId);
    const sitting =
      followed?.on && !onSystem(followed.on) && target?.every((x, c) => x === focus[c])
        ? this.pulsars.find((q) => q.id === followed.focus)
        : undefined;
    for (const p of this.pulsars) {
      p.track = p === sitting && followed?.on && !onSystem(followed.on) ? followed.on : null;
    }
    const origin: Vec = sitting
      ? [sitting.group.position.x, sitting.group.position.y, sitting.group.position.z]
      : focus;
    this.origin = origin;
    this.world.position.set(-origin[0], -origin[1], -origin[2]);
    this.world.updateMatrixWorld();
    const fr = this.rig.focusId.startsWith('region:')
      ? store.regionById.get(this.rig.focusId.slice(7))
      : undefined;
    this.onVoid = ['void', 'supercluster', 'claimed'].includes(fr?.at?.type ?? '');
    const onVoid = this.onVoid;
    const trueSize = layers.trueSize || onVoid;

    const view = cam.matrixWorldInverse;
    const sunView = v3.set(-focus[0], -focus[2], focus[1]).applyMatrix4(view).clone();
    const selectedId = store.selection?.kind === 'body' ? store.selection.body.id : null;
    const markerScale = Math.min(1.25, Math.max(0.85, this.height / 900));
    // past the Kuiper belt the planets are drawn true to size, as dots too small to hold up
    const shrink = MathUtils.smoothstep(Math.log10(Math.max(1e-9, Math.hypot(cx, cy, cz))), 2.3, 3);

    this.projected.clear();
    this.crafts.begin();
    const earth = this.positions.get('earth');
    for (const [id, vis] of this.visuals) {
      const p = this.positions.get(id);
      const shown =
        !onVoid &&
        p !== undefined &&
        (vis.body.kind !== 'spacecraft' || layers.spacecraft || id === this.rig.focusId);
      vis.group.visible = shown;
      if (!p || !shown) {
        continue;
      }
      vis.group.position.set(p[0], p[1], p[2]);
      if (vis.body.kind !== 'spacecraft') {
        vis.setOrientation(this.eph.axis(id, day, time), day);
      }
      vis.setCloudDrift(day);
      const dist = Math.max(1e-12, Math.hypot(p[0] - cx, p[1] - cy, p[2] - cz));
      const pxPerAu = this.rig.pxPerAu(dist, this.height);
      // from light years out every planet, moon and craft lands within a pixel or two of the Sun, and their
      // markers, each held a few pixels wide, pile up into a disk around it
      if (id !== 'sun' && id !== this.rig.focusId && id !== selectedId && Math.hypot(...p) * pxPerAu < 3) {
        vis.group.visible = false;
        continue;
      }
      const r = vis.update(
        sunView,
        view,
        pxPerAu,
        camDist,
        markerScale,
        trueSize,
        vis.body.id === 'sun' ? 0 : shrink,
      );
      if (earth && this.crafts.has(id)) {
        this.placeCraft(vis.body, p, earth, r, [p[0] - cx, p[1] - cy, p[2] - cz], vis.radiusAu, day, time);
      }
      // orbital motion on screen, leaving out the camera's own: sped up, a fast orbiter's label would
      // jump around from frame to frame
      const pp = this.positions.get(vis.body.parent ?? 'sun') ?? [0, 0, 0];
      const rel: Vec = [p[0] - pp[0], p[1] - pp[1], p[2] - pp[2]];
      const last = this.lastRel.get(id);
      const step = last ? Math.hypot(rel[0] - last[0], rel[1] - last[1], rel[2] - last[2]) * pxPerAu : 0;
      this.lastRel.set(id, rel);
      // capped so one jump of the timeline hides a label only for a moment
      const speed = Math.max(Math.min(step, LABEL_TOO_FAST * 3), (this.labelSpeed.get(id) ?? 0) * 0.8);
      this.labelSpeed.set(id, speed);
      // screen position, for labels and picking
      v3.set(p[0] - focus[0], p[2] - focus[2], -(p[1] - focus[1])).applyMatrix4(cam.matrixWorldInverse);
      const ahead = v3.z < 0;
      v3.applyMatrix4(cam.projectionMatrix);
      if (ahead && v3.z < 1 && Math.abs(v3.x) < 1.2 && Math.abs(v3.y) < 1.2) {
        this.projected.set(id, {
          x: ((v3.x + 1) / 2) * this.width,
          y: ((1 - v3.y) / 2) * this.height,
          r,
          dist,
        });
      }
    }

    this.hideOccluded();

    for (const [id, o] of this.orbits) {
      this.updateOrbit(id, o, day, cx, cy, cz, selectedId);
    }
    this.placeL2();

    const sunDist = Math.max(1e-9, Math.hypot(cx, cy, cz));
    // Zoomed in on something out there, the Milky Way behind dims so it shows, as an exposure made for it
    // would: evenly in magnitudes, so the eye sees it go steadily; not round the Sun, where the sky is as we see it
    const closeIn = 1 - MathUtils.smoothstep(Math.log10(camDist), 0, Math.log10(BACKDROP_LY * AU_PER_LY));
    Stars3D.backdrop = BACKDROP_LEAST ** (closeIn * MathUtils.clamp(Stars3D.exposure(sunDist), 0, 1));
    this.galaxy.backdrop = Stars3D.backdrop;
    Stars3D.near = 3 * camDist;
    Stars3D.focusDist = camDist;
    Stars3D.focusR = (fr?.at?.radius ?? 0) * AU_PER_LY;
    this.smallBodies.update(
      day,
      pr,
      layers.smallBodies,
      this.rig.pxPerAu(sunDist, this.height),
      this.height,
      trueSize,
    );
    this.oort.update(pr, layers.oort && !onVoid, sunDist, trueSize);
    this.heliosphere.update(!onVoid && (layers.oort || layers.spacecraft), camDist);
    this.localBubble.update(!onVoid && layers.area, sunDist, this.rig.focusId === 'region:local-bubble');
    this.sgrStream.update(this.store.myr, sunDist, Galaxy.sunShift(this.store.myr), layers.streamBright);
    this.tails.update(
      (id) => this.positions.get(id),
      (id) => this.eph.velocity(id, day),
      [cx, cy, cz],
      (p) => this.rig.pxPerAu(Math.max(1e-12, Math.hypot(p[0] - cx, p[1] - cy, p[2] - cz)), this.height),
      trueSize,
    );
    // the sky sphere only holds stars with no distance, nearly all far off: they stay put until the camera is
    // some hundreds of light years from the Sun, wherever it is looking
    this.skyMat.uniforms.opacity.value = onVoid ? 0 : 1 - Stars3D.away(sunDist);
    // gone, it is not worth drawing
    this.sky.visible = this.skyMat.uniforms.opacity.value > 0;
    // on something out past the Sun's neighbourhood, the Milky Way stays drawn as from out there even as the
    // camera passes the Sun, rather than giving way to the catalogue's stars there and coming back after
    const focusOut = Math.hypot(...focus);
    const galaxy = Galaxy.presence(Math.max(sunDist, focusOut));
    // set before the Galaxy, which scales and fades the glows of satellite galaxies on top
    for (const o of this.deepSky) {
      if (o.glow) {
        const d = Math.hypot(o.pos[0] - cx, o.pos[1] - cy, o.pos[2] - cz);
        // seen from inside, a nebula is too thin to glow like this
        const ours = onVoid && !o.galactic;
        (o.glow.material as SpriteMaterial).opacity = ours
          ? 0
          : 0.6 *
            MathUtils.smoothstep(d / o.radius, 1.5, 4) *
            Math.min(1, remnantGrowth(o.id.slice(7), day) * 5);
      }
    }
    for (const id of this.nebulae.ids()) {
      this.nebulae.setGrowth(id, remnantGrowth(id, day));
    }
    this.historicSn.update(day, pr);
    this.nebulae.update([cx, cy, cz], this.height, cam.fov, pr, !onVoid, trueSize);
    if (this.sgr) {
      const g = this.sgr.group.position;
      this.galaxy.dim = 1 - 0.875 * SgrA.nearness(Math.hypot(cx - g.x, cy - g.y, cz - g.z));
    }
    this.galaxy.update(this.height, cam.fov, [cx, cy, cz], trueSize, camDist, focusOut);
    // Andromeda and Triangulum from afar are clouds of the Local Group's, close up stars of their own models
    for (const h of this.holes) {
      if (h instanceof Quasar && M31_SYSTEM.has(h.id)) {
        this.localGroup.handOver.set(h.id, h.starsIn);
      }
      if (h instanceof Quasar && store.regionById.get(h.id)?.at?.home) {
        this.galaxy.handOver = h.starsIn;
        h.presence = this.galaxy.seen;
      }
    }
    this.localGroup.update(this.height, cam.fov, [cx, cy, cz], trueSize, camDist);
    this.localVolume.update(this.height, cam.fov, [cx, cy, cz], trueSize, camDist);
    SEEN.zoom.value = camDist;
    // deep in a void the galaxies round it stay faintly in view, more so the deeper in
    const voidR = fr?.at?.type === 'void' ? fr.at.radius * AU_PER_LY : 0;
    SEEN.least.value = voidR ? VOID_LEAST * (1 - MathUtils.smoothstep(camDist / voidR, 0.5, 1)) : 0;
    // the walls, about twice the radius off from inside
    SEEN.leastAt.value = voidR * 2 || 1;
    this.cosmicflows.update(Math.hypot(cx, cy, cz), pr);
    this.superstructures.update(Math.hypot(cx, cy, cz), pr, layers.area, fr?.id);
    this.herculesWall.update(Math.hypot(cx, cy, cz), pr, layers.area, fr?.id);
    this.cmb.update(Math.hypot(cx, cy, cz));
    for (const s of this.surveys) {
      s.update(Math.hypot(cx, cy, cz), pr, dt, this.frameMs, layers[s.name]);
    }
    // a black hole or pulsar the camera is close to runs on its own clock, since the timeline is gone there.
    // From the focus, so a pulsar 6,500 light years out is placed to the kilometre
    const rel = (g: Vector3): Vec => [
      focus[0] - g.x + camOffset[0],
      focus[1] - g.y + camOffset[1],
      focus[2] - g.z + camOffset[2],
    ];
    const clocked = [
      ...this.holes,
      ...this.pulsars,
      ...(this.wr140 ? [this.wr140] : []),
      ...this.planetSystems,
      ...(this.betelgeuse ? [this.betelgeuse] : []),
      ...(this.hlTau ? [this.hlTau] : []),
      ...(this.sn1987a ? [this.sn1987a] : []),
      ...(this.gw170817 ? [this.gw170817] : []),
      ...(this.etaCar ? [this.etaCar] : []),
      ...this.bhBinaries,
    ].find((o) => Math.hypot(...rel(o.group.position)) < o.clockReach);
    if ((store.hole.shown ? store.hole.id : '') !== (clocked?.id ?? '')) {
      store.setHole(
        clocked
          ? {
              shown: true,
              id: clocked.id,
              kind: 'clockKind' in clocked ? clocked.clockKind : 'hole',
              speedIndex: clocked.clockSpeed,
              // from the timeline's date, not wherever a clock somewhere else was left
              ...('clockStart' in clocked
                ? this.mergerStart(clocked)
                : { day: sensibleDay(clocked.id, store.day) }),
            }
          : { shown: false },
      );
    }
    let haze = 0;
    for (const p of this.pulsars) {
      // from its centre; sitting on one of its stars, the camera is that star's offset plus its own from it
      const day1 = clocked === p ? store.hole.day : day;
      const o = p === sitting && followed?.on && !onSystem(followed.on) ? p.offset(followed.on, day1) : null;
      const toCam: Vec = o
        ? [o.x + camOffset[0], o.y + camOffset[1], o.z + camOffset[2]]
        : rel(p.group.position);
      haze = Math.max(haze, p.hazeAt(Math.hypot(...toCam)));
      p.update(day1, toCam, (d) => this.rig.pxPerAu(d, this.height), pr, layers.orbits);
      if (onVoid) {
        p.group.visible = false;
      }
    }
    if (this.hazeEl) {
      this.hazeEl.style.opacity = onVoid ? '0' : haze.toFixed(3);
    }
    let hole: Hole | null = null;
    let holeDist = Number.POSITIVE_INFINITY;
    for (const h of this.holes) {
      const g = h.group.position;
      const d = Math.hypot(cx - g.x, cy - g.y, cz - g.z);
      // a galaxy with no black hole drawn, as the Milky Way's model round Sgr A*, is never the one to show
      if (d < holeDist && !(h instanceof Quasar && !h.hasHole)) {
        hole = h;
        holeDist = d;
      }
    }
    this.hole = hole;
    for (const h of this.holes) {
      if (h !== hole) {
        const g = h.group.position;
        const toCam: Vec = [cx - g.x, cy - g.y, cz - g.z];
        h.update(
          day,
          toCam,
          this.rig.pxPerAu(Math.hypot(...toCam), this.height),
          trueSize,
          layers.orbits,
          pr,
        );
        h.disk.quad.layers.set(0);
      }
    }
    this.lensing = false;
    if (hole) {
      const g = hole.group.position;
      const toCam: Vec = [cx - g.x, cy - g.y, cz - g.z];
      const ppa = this.rig.pxPerAu(Math.hypot(...toCam), this.height);
      const near = clocked === hole;
      hole.update(near ? store.hole.day : day, toCam, ppa, trueSize, layers.orbits, pr);
      const disk = hole.disk;
      const side = disk.quadPx(ppa) * pr;
      const area = Math.min(side * side, this.width * this.height * pr * pr);
      if (dt > 0) {
        this.frameMs += (dt * 1000 - this.frameMs) * 0.1;
      }
      // only blame the disk for slow frames while it is big enough to be the cause
      if (hole.close && area > HOLE_SLOW_AREA) {
        const now = performance.now();
        if (now > this.restUntil) {
          this.restMs = 0;
        }
        const floor = HOLE_BUDGET / 3;
        if (this.holeTrial) {
          if (++this.holeTrial.frames >= 40) {
            if (this.frameMs > this.holeTrial.ms * 0.92) {
              this.holeBudget = this.holeTrial.budget;
              this.restMs = this.holeTrial.ms;
              this.restUntil = now + 20000;
            }
            this.holeTrial = null;
          }
        } else if (this.frameMs > Math.max(22, this.restMs * 1.2)) {
          if (this.holeBudget > floor) {
            this.holeTrial = { budget: this.holeBudget, ms: this.frameMs, frames: 0 };
            this.holeBudget = Math.max(floor, this.holeBudget * 0.6);
          } else {
            // as low as it goes and still slow: whatever is slow, it isn't the disk
            this.restMs = this.frameMs;
            this.restUntil = now + 20000;
          }
        } else if (this.frameMs < Math.max(18, this.restMs * 1.08)) {
          this.holeBudget = Math.min(area * 1.1, this.holeBudget * 1.02);
        }
      }
      this.holeBudget = Math.max(this.holeBudget, HOLE_BUDGET / 3);
      this.holeScale = Math.min(1, Math.sqrt(this.holeBudget / Math.max(area, 1)));
      // only at its real size: a hole grown to stay visible would bend a patch of sky far bigger than it should.
      // Worth it once the Einstein ring, sqrt(2 Rs d) across at distance d, is a few pixels.
      this.lensing =
        hole.close && !disk.grown && !onVoid && Math.sqrt(2 * disk.rs * Math.hypot(...toCam)) * ppa * pr > 3;
      // while lensing, the disk is drawn after the frame is bent, so it isn't bent a second time
      disk.quad.layers.set(hole.close && (this.holeScale < 0.95 || this.lensing) ? HOLE_LAYER : 0);
      if (onVoid) {
        hole.group.visible = false;
      }
    }
    // a black hole in a binary bends the light behind it as Sgr A* does, once its Einstein ring shows
    this.lensBin = null;
    if (!this.lensing && !onVoid) {
      for (const b of this.bhBinaries) {
        if (!b.group.visible) {
          continue;
        }
        const d = this.rig.camera.position.distanceTo(b.holeAt(this.holeView));
        if (Math.sqrt(2 * b.rs * d) * this.rig.pxPerAu(d, this.height) * pr > 3) {
          this.lensBin = b;
          break;
        }
      }
    }
    for (const b of this.bhBinaries) {
      b.front(this.rig.camera.position, b === this.lensBin ? BIN_FRONT_LAYER : 0);
    }
    // from far out the catalogued stars are a small clump around the Sun; let the Galaxy model take over
    // the measured stars reach only a few thousand light years, so from out where the whole Galaxy shows they
    // would only pile up into a blob at the Sun
    const starsGone = MathUtils.smoothstep(Math.log10(sunDist / AU_PER_LY), 4.3, 4.9);
    this.constellations.update(layers.constellations && !onVoid, sunDist, this.store.myr);
    this.stars3d.update(1, sunDist, onVoid ? 0 : (1 - 0.75 * galaxy) * (1 - starsGone));
    // past the catalogue, made-up stars round the camera until it is far enough out for the Galaxy model alone
    const sgr = this.sgr?.group.position;
    const nearSgr = sgr ? SgrA.nearness(Math.hypot(cx - sgr.x, cy - sgr.y, cz - sgr.z)) : 0;
    // the Clouds' paths, from out where the Galaxy is seen whole
    this.cloudTrails.visible = layers.orbits && !onVoid && !store.inFuture && sunDist > 3e4 * AU_PER_LY;
    this.localStars.update(
      [cx, cy, cz],
      sunDist,
      camDist,
      1,
      onVoid ? 0 : (1 - MathUtils.smoothstep(Math.log10(camDist / AU_PER_LY), 1.7, 2.3)) * (1 - nearSgr),
    );
    for (const b of this.bhBinaries) {
      const g = b.group.position;
      b.update(
        clocked === b ? store.hole.day : day,
        Math.hypot(cx - g.x, cy - g.y, cz - g.z),
        pr,
        layers.orbits,
        (d) => this.rig.pxPerAu(d, this.height),
        this.rig.camera.position,
        trueSize,
        Stars3D.exposure(sunDist),
      );
    }
    let wide = false;
    for (const e of this.encounters) {
      const g = e.group.position;
      const toCam: Vec = [cx - g.x, cy - g.y, cz - g.z];
      // near enough that it is what the timeline is for
      wide ||= Math.hypot(...toCam) < Math.max(ENCOUNTER_WIDE, 15 * e.reach);
      if (this.rig.focusId === `region:${e.id}` || this.rig.focusId.startsWith(`view:${e.id}`)) {
        e.prepare();
      }
      e.update(toCam, this.rig.pxPerAu(Math.hypot(...toCam), this.height), pr);
    }
    store.setDeepWide(wide);
    if (this.wr140) {
      const g = this.wr140.group.position;
      this.wr140.update(
        clocked === this.wr140 ? store.hole.day : day,
        Math.hypot(cx - g.x, cy - g.y, cz - g.z),
        pr,
        layers.orbits,
        this.height / (2 * Math.tan(MathUtils.degToRad(cam.fov / 2))),
      );
    }
    if (this.betelgeuse) {
      const b = this.betelgeuse;
      b.update(
        clocked === b ? store.hole.day : day,
        rel(b.group.position),
        (d) => this.rig.pxPerAu(d, this.height),
        pr,
        layers.orbits,
        Stars3D.exposure(sunDist),
      );
    }
    for (const s of this.planetSystems) {
      // from the focus: 40 light years out, the camera's own position can't be told from the planets' to the km
      s.update(
        clocked === s ? store.hole.day : day,
        rel(s.group.position),
        (d) => this.rig.pxPerAu(d, this.height),
        pr,
        layers.orbits,
        Stars3D.exposure(sunDist),
      );
    }
    if (this.hlTau) {
      const d = Math.hypot(...rel(this.hlTau.group.position));
      this.hlTau.update(
        clocked === this.hlTau ? store.hole.day : day,
        d,
        this.rig.pxPerAu(d, this.height),
        pr,
        Stars3D.exposure(sunDist),
      );
    }
    for (const area of this.areas) {
      const o = this.deepSky.find((x) => x.id === area.id);
      if (o) {
        const p = new Vector3(...o.pos);
        area.update(
          o.pos,
          o.expands ? scaleFactor(store.gyr) : 1,
          Math.hypot(...rel(p)),
          this.rig.distance,
          layers.area,
          area.id === this.rig.focusId,
        );
      }
    }
    if (this.gw170817) {
      this.gw170817.showArea = layers.area;
      this.followMerger(dt);
      // from the focus, as for the clocks: 130 million light years out, the camera's own position can't be told
      // from the merger's to the km
      this.gw170817.update(
        clocked === this.gw170817 ? store.hole.day : day,
        Math.hypot(...rel(this.gw170817.group.position)),
        pr,
        this.height / (2 * Math.tan(MathUtils.degToRad(cam.fov / 2))),
      );
    }
    if (this.sn1987a) {
      const g = this.sn1987a.group.position;
      this.sn1987a.update(
        clocked === this.sn1987a ? store.hole.day : day,
        Math.hypot(cx - g.x, cy - g.y, cz - g.z),
        pr,
        this.height / (2 * Math.tan(MathUtils.degToRad(cam.fov / 2))),
      );
    }
    if (this.etaCar) {
      const g = this.etaCar.group.position;
      this.etaCar.update(
        clocked === this.etaCar ? store.hole.day : day,
        Math.hypot(cx - g.x, cy - g.y, cz - g.z),
        pr,
        layers.orbits,
        this.height / (2 * Math.tan(MathUtils.degToRad(cam.fov / 2))),
      );
    }
    // zoomed in from 1500 to 25 light years on Terzan 5, half its stars, so what is in it shows
    const lz = Math.log10(camDist / AU_PER_LY);
    const half = MathUtils.smoothstep(lz, 1.4, 1.55) * (1 - MathUtils.smoothstep(lz, 3.03, 3.18));
    for (const p of this.pulsars) {
      if (p.cluster) {
        p.cluster.thin = 1 - 0.5 * half;
      }
    }
    for (const c of this.clusters) {
      c.update([cx, cy, cz], sunDist, pr, onVoid ? 0 : 1, this.localStars.shown);
    }
    const cp = this.rig.camera.position;
    const sparse = this.localStars.sparse([cx, cy, cz]);
    this.dust.update(
      dt,
      [cp.x, cp.y, cp.z],
      camDist,
      pr,
      // out in the halo there is next to no dust; its stars (halostars.ts) show the movement instead
      onVoid ? 0 : this.localStars.away([cx, cy, cz], sunDist) * (1 - nearSgr) * (1 - sparse),
      this.rig.settled,
    );
    this.haloStars.update(
      [cp.x, cp.y, cp.z],
      camDist,
      pr,
      this.localStars.halo([cx, cy, cz]),
      Stars3D.exposure(sunDist),
      onVoid ? 0 : this.localStars.away([cx, cy, cz], sunDist) * (1 - nearSgr) * sparse,
    );

    // Drawn again over the hole, cut to what is in front of it: the hole itself and a galaxy round it with no
    // black hole of its own, as the Milky Way's model is round Sgr A*. Any other galaxy, drawn whole over the
    // shadow, showed through it
    const lens = this.lensing ? this.hole : null;
    const withHole = (h: Hole) =>
      !!lens &&
      (h === lens ||
        (h instanceof Quasar &&
          !h.hasHole &&
          h.group.position.distanceTo(lens.group.position) < 1e-6 * lens.group.position.length() + 1000));
    for (const h of this.holes) {
      const front = withHole(h);
      // the quasar's point of light, bent with what lies behind, drew a bright Einstein ring round its own disk
      for (const o of h.unbent ?? []) {
        o.layers.set(front ? FRONT_LAYER : 0);
      }
      for (const o of h.split) {
        if (front) {
          o.layers.enable(FRONT_LAYER);
        } else {
          o.layers.disable(FRONT_LAYER);
        }
      }
    }
    this.renderer.clear();
    this.skyCamera.quaternion.copy(cam.quaternion);
    this.skyCamera.fov = cam.fov;
    this.skyCamera.aspect = cam.aspect;
    this.skyCamera.updateProjectionMatrix();
    this.renderer.render(this.sky, this.skyCamera);
    this.renderer.clearDepth();
    if (this.lensing || this.lensBin) {
      // with nothing cut away round the hole, for the light bent off the frame or from behind the camera
      for (const h of this.holes) {
        h.cutAt(null);
      }
      this.lensPass.updateSky(this.renderer, this.scene, cam, !this.wasLensing);
    }
    this.wasLensing = this.lensing || !!this.lensBin;
    // only what is behind the hole is bent: the rest of the orbits and stars round it are drawn afterwards
    for (const h of this.holes) {
      h.cutAt(withHole(h) ? cam.position : null);
    }
    this.renderer.render(this.scene, cam);
    if (this.cosmicflows.visible || this.surveys.some((s) => s.visible)) {
      // zoomed in among the galaxies they spread out over the screen, few to a pixel: expose for longer
      const zoomLy = this.rig.distance / AU_PER_LY;
      this.webPass.gain.value = 4 * MathUtils.clamp((WEB_EXPOSE_LY / zoomLy) ** 0.7, 1, 30);
      this.webPass.render(this.renderer, this.scene, cam, WEB_LAYER, 1);
    }
    if (this.hole && this.lensing) {
      this.hole.group.getWorldPosition(this.holeView).applyMatrix4(cam.matrixWorldInverse);
      this.lensPass.render(this.renderer, cam, this.holeView, this.hole.disk.rs);
    }
    if (this.lensBin) {
      this.lensBin.holeAt(this.holeView).applyMatrix4(cam.matrixWorldInverse);
      this.lensPass.render(this.renderer, cam, this.holeView, this.lensBin.rs);
      const mask = cam.layers.mask;
      cam.layers.set(BIN_FRONT_LAYER);
      this.renderer.render(this.scene, cam);
      cam.layers.mask = mask;
    }
    if (this.hole?.disk.quad.layers.isEnabled(HOLE_LAYER)) {
      if (this.holeScale < 0.95) {
        this.holePass.render(this.renderer, this.scene, cam, HOLE_LAYER, this.holeScale);
      } else {
        const mask = cam.layers.mask;
        cam.layers.set(HOLE_LAYER);
        this.renderer.render(this.scene, cam);
        cam.layers.mask = mask;
      }
    }
    if (this.hole && this.lensing) {
      for (const h of this.holes) {
        if (withHole(h)) {
          h.cutAt(cam.position, true);
        }
      }
      const mask = cam.layers.mask;
      cam.layers.set(FRONT_LAYER);
      this.renderer.render(this.scene, cam);
      cam.layers.mask = mask;
    }

    this.crafts.render(this.renderer, cam);

    if (layers.labels) {
      this.layoutLabels(selectedId, camDist);
    } else {
      this.labels.render([]);
    }
    this.lastDay = day;
  }

  /** Drops bodies hidden behind a sphere that is big on screen, so their labels don't show through it. */
  private placeCraft(
    b: Body,
    p: Vec,
    earth: Vec,
    px: number,
    rel: Vec,
    radius: number,
    day: number,
    time: AstroTime,
  ) {
    const frame: Frame = {
      toEarth: [earth[0] - p[0], earth[1] - p[1], earth[2] - p[2]],
      toSun: [-p[0], -p[1], -p[2]],
    };
    // the models are drawn over everything else, so one behind the planet it circles has to be left out here
    const q = b.parent ? this.positions.get(b.parent) : undefined;
    const R = b.parent ? (this.visuals.get(b.parent)?.radiusAu ?? 0) : 0;
    if (q && R) {
      const o: Vec = [q[0] - p[0] + rel[0], q[1] - p[1] + rel[1], q[2] - p[2] + rel[2]];
      const len = Math.hypot(...rel);
      const along = (o[0] * rel[0] + o[1] * rel[1] + o[2] * rel[2]) / len;
      if (along > 0 && along < len && Math.hypot(...o) ** 2 - along ** 2 < R * R) {
        return;
      }
    }
    if (b.orbit === 'leo') {
      // round Earth in 90 minutes, so the hour-wide difference in eph.velocity is far too coarse
      const dt = 30 / 86400;
      const a = this.eph.local(b.id, day - dt);
      const c = this.eph.local(b.id, day + dt);
      const up = this.eph.local(b.id, day, time);
      if (a && c && up) {
        frame.velocity = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        frame.up = up;
      }
    }
    this.crafts.place(b.id, px, rel, radius, frame);
  }

  private hideOccluded() {
    const disks = [...this.projected.values()].filter((p) => p.r > 3);
    if (!disks.length) {
      return;
    }
    for (const [id, p] of this.projected) {
      for (const d of disks) {
        if (d !== p && p.dist > d.dist && Math.hypot(p.x - d.x, p.y - d.y) < d.r) {
          this.projected.delete(id);
          break;
        }
      }
    }
  }

  private updateOrbit(
    id: string,
    o: Orbit,
    day: number,
    cx: number,
    cy: number,
    cz: number,
    selectedId: string | null,
  ) {
    const { line, spec } = o;
    const body = line.body;
    const p = this.positions.get(id);
    const parentId = body.parent ?? 'sun';
    const parent = this.positions.get(parentId);
    const craftHidden = body.kind === 'spacecraft' && !this.store.layers.spacecraft;
    if (!this.store.layers.orbits || this.onVoid || !p || !parent || craftHidden) {
      line.line.visible = false;
      return;
    }
    if (spec.kind === 'loop' && Number.isNaN(line.builtAt)) {
      sampleLoop(line, this.eph, day, spec.period, spec.samples);
    }
    const u = line.material.uniforms;
    if (spec.kind === 'loop') {
      u.head.value = ((((day - line.builtAt) / spec.period) % 1) + 1) % 1;
    } else if (spec.kind === 'ellipse') {
      u.head.value = ellipseHead(spec.el, day + J2000);
    } else {
      u.now.value = day;
    }
    line.line.position.set(parent[0], parent[1], parent[2]);
    if (spec.kind === 'halo') {
      line.line.rotation.z = this.earthAngle(day);
    }

    // fade orbits that are tiny on screen, and the focused body's own orbit when the camera is right on it
    const parentDist = Math.max(1e-12, Math.hypot(parent[0] - cx, parent[1] - cy, parent[2] - cz));
    const sizePx = line.size * this.rig.pxPerAu(parentDist, this.height);
    const bodyDist = Math.hypot(p[0] - cx, p[1] - cy, p[2] - cz);
    const r = Math.max(this.minDistance(id), 1e-9);
    let alpha = MathUtils.smoothstep(sizePx, 8, 40) * MathUtils.smoothstep(bodyDist / r, 25, 220);
    // an orbit many screens wide only crosses the view as a straight line; keep those quiet
    alpha *= 1 - 0.7 * MathUtils.smoothstep(sizePx, this.height * 4, this.height * 40);
    if (id === selectedId) {
      alpha = Math.min(1, alpha * 1.6);
    }
    line.line.visible = alpha > 0.01;
    u.opacity.value = 0.55 * alpha;
    // resample drifting loops only while they show, and at fast playback no more than twice a second
    const stale = Math.max(spec.kind === 'loop' ? spec.rebuild : 0, Math.abs(this.store.speed) * 0.5);
    if (spec.kind === 'loop' && line.line.visible && Math.abs(day - line.builtAt) > stale) {
      sampleLoop(line, this.eph, day, spec.period, spec.samples);
    }
  }

  /** Shows L2 while JWST's loop round it does, as far beyond Earth as it is, straight away from the Sun. */
  private placeL2() {
    const loop = this.orbits.get('jwst')?.line;
    const e = this.positions.get('earth');
    const shown = !!loop?.line.visible && !!e;
    this.l2.visible = shown;
    this.l2Pos = null;
    if (!shown || !loop || !e) {
      return;
    }
    const r = Math.hypot(...e);
    const p: Vec = [e[0] * (1 + L2_AU / r), e[1] * (1 + L2_AU / r), e[2] * (1 + L2_AU / r)];
    this.l2Pos = p;
    const a = loop.material.uniforms.opacity.value as number;
    const line = this.l2Line.geometry.getAttribute('position') as BufferAttribute;
    line.setXYZ(1, p[0], p[1], p[2]);
    line.needsUpdate = true;
    this.l2Line.computeLineDistances();
    (this.l2Line.material as LineDashedMaterial).opacity = a * 0.7;
    const mark = this.l2Mark.geometry.getAttribute('position') as BufferAttribute;
    mark.setXYZ(0, p[0], p[1], p[2]);
    mark.needsUpdate = true;
    (this.l2Mark.material as PointsMaterial).opacity = Math.min(1, a * 1.6);
  }

  private layoutLabels(selectedId: string | null, camDist: number) {
    // on a void, only what the observer at this zoom could see is named, as with the galaxies' brightness
    const reach = SEEN.reach.value * 3 * camDist;
    const place = (p: Vec) =>
      this.onVoid && Math.hypot(p[0] - this.camPos[0], p[1] - this.camPos[1], p[2] - this.camPos[2]) > reach
        ? null
        : this.screenOf(p);
    const entries: LabelEntry[] = [];
    const sun = this.projected.get('sun');
    for (const [id, pr] of this.projected) {
      const b = this.store.bodyById.get(id) as Body;
      const parent = this.projected.get(b.parent ?? 'sun');
      const important = id === selectedId || id === this.rig.focusId;
      // the camera follows what it is focused on, so only that one's label holds still
      const speed = this.labelSpeed.get(id) ?? 0;
      const fast = this.fastLabels.has(id) ? speed > LABEL_SLOW_AGAIN : speed > LABEL_TOO_FAST;
      if (fast) {
        this.fastLabels.add(id);
      } else {
        this.fastLabels.delete(id);
      }
      if (fast && id !== this.rig.focusId) {
        continue;
      }
      // with the Galaxy drawn bigger than it is the Sun's real place no longer lines up with it, and from the
      // Local Group its name would only crowd out the Galaxy's
      const lg = Math.hypot(...this.camPos) > LOCAL_GROUP_LABELS * AU_PER_LY;
      // on the Local Group's future the Sun has moved on, and is labelled where it has gone
      if (id === 'sun' && this.store.inFuture && this.mergerStars.sunShown) {
        continue;
      }
      if (id === 'sun' && (this.galaxy.grow > 1.05 || lg) && !important) {
        continue;
      }
      // small things far beyond what the camera is looking at only line up by chance; leave them unlabelled
      const minor = b.kind !== 'planet' && b.kind !== 'star' && b.kind !== 'dwarf';
      if (!important && minor && pr.dist > camDist * 30) {
        continue;
      }
      if (!important && id !== 'sun') {
        // a label crowding its parent says nothing; wait until the two are apart on screen
        const ref = parent ?? sun;
        const sep = ref ? Math.hypot(pr.x - ref.x, pr.y - ref.y) : 1e9;
        if (sep < (b.parent ? 22 : 16)) {
          continue;
        }
      }
      let priority = PRIORITY[b.kind] + Math.log10(b.radius ?? 1) * 2;
      if (important) {
        priority += 100;
      }
      entries.push({
        id,
        text: b.name,
        x: pr.x,
        y: pr.y,
        priority,
        color: b.color,
        className: `k-${b.kind}${id === selectedId ? ' sel' : ''}`,
        offset: Math.max(7, pr.r + 5),
      });
    }

    // regions get a label at the scales where they make sense
    for (const reg of this.store.data.regions) {
      // a galaxy merged away on the Local Group's future has no name of its own any more
      if ((this.galaxy.gone.get(reg.id) ?? this.localGroup.gone.get(reg.id) ?? 0) > 0.5) {
        continue;
      }
      const at = this.deepSky.find((o) => o.id === `region:${reg.id}`);
      // a cluster is labelled by how far the camera is from it, a shell around the Sun by the zoom
      const d = at
        ? Math.hypot(at.pos[0] - this.camPos[0], at.pos[1] - this.camPos[1], at.pos[2] - this.camPos[2])
        : camDist;
      // galaxies stand alone in empty space, so their names can stay on much further out
      const far =
        reg.at?.type === 'galaxy'
          ? reg.at.home || M31_SYSTEM.has(reg.id)
            ? Number.POSITIVE_INFINITY
            : reg.view * 20
          : reg.at?.type === 'blackhole'
            ? 1e9
            : reg.at?.type === 'quasar' || reg.at?.type === 'agn'
              ? Number.POSITIVE_INFINITY
              : // inside its nebula only, whose label it would sit on from further, unless it has a halo of its
                // own, drawn and seen from far off
                reg.at?.type === 'pulsar'
                ? PULSARS[reg.id]?.halo && this.pulsars.find((p) => p.id === reg.id)?.group.visible
                  ? Number.POSITIVE_INFINITY
                  : 2e5
                : // a nebula on screen can be named from however far it is drawn
                  reg.at?.type === 'nebula' && this.nebulae.shown.has(reg.id)
                  ? Number.POSITIVE_INFINITY
                  : // the label goes with the cloud's outer shell
                    reg.id === 'oort-cloud'
                    ? OORT_GONE
                    : reg.view * 6;
      if (
        d <
          (reg.at?.type === 'blackhole' ||
          reg.at?.type === 'quasar' ||
          reg.at?.type === 'agn' ||
          reg.at?.type === 'pulsar'
            ? 0
            : reg.view / 9) ||
        d > far
      ) {
        continue;
      }
      // a quasar is named near it or out at the scale of the galaxy maps, not over the sky from anywhere else
      if ((reg.at?.type === 'quasar' || reg.at?.type === 'agn') && d > 1e12 && camDist < 1e13) {
        continue;
      }
      // out on a void the Galaxy is a speck; what lies inside it is not labelled
      if (
        this.onVoid &&
        reg.at?.type !== 'galaxy' &&
        !['void', 'supercluster', 'claimed'].includes(reg.at?.type ?? '')
      ) {
        continue;
      }
      // nor while zoomed in on something small, as the galaxies themselves fade then
      if (reg.at?.type === 'galaxy' && !reg.at.home && Galaxy.presence(camDist) < 0.3) {
        continue;
      }
      // a void is named, like its sphere, only once the zoom reaches its scale: from inside the Galaxy, one
      // hundreds of millions of light years off would seem to hang among the stars
      if (
        ['void', 'supercluster', 'claimed'].includes(reg.at?.type ?? '') &&
        camDist < 0.05 * (reg.at?.radius ?? 0) * AU_PER_LY
      ) {
        continue;
      }
      if (at) {
        const pz = reg.at?.type === 'pulsar' ? this.pulsars.find((q) => q.id === reg.id) : undefined;
        const s = pz ? this.screenOfRel(pz.centreFrom(this.origin)) : place(at.pos);
        if (s) {
          entries.push({
            id: `region:${reg.id}`,
            text: reg.name,
            x: s.x,
            y: s.y,
            priority: 90,
            color: '#c9b8ff',
            className: 'region dso',
            offset: 10,
          });
        }
        continue;
      }
      const inner = reg.inner ?? 0;
      const outer = reg.outer ?? 0;
      const mid = reg.id === 'oort-cloud' ? outer * 0.8 : (inner + outer) / 2;
      const ang = MathUtils.degToRad(reg.id === 'oort-cloud' ? 40 : 205);
      const s = place([Math.cos(ang) * mid, Math.sin(ang) * mid, reg.id === 'oort-cloud' ? mid * 0.35 : 0]);
      if (s) {
        entries.push({
          id: `region:${reg.id}`,
          text: reg.name,
          x: s.x,
          y: s.y,
          priority: 20,
          color: '#9fb3d1',
          className: 'region',
          offset: -((reg.name.length * 6.6) / 2),
        });
      }
    }

    if (this.l2Pos) {
      const s = place(this.l2Pos);
      if (s) {
        entries.push({
          id: 'l2',
          text: t.l2,
          x: s.x,
          // above the ring, centred, as JWST's own name sits to the right and it is usually close by
          y: s.y - 16,
          // under JWST's, which it would otherwise hide whenever they touch
          priority: 38,
          color: '#c4de54',
          className: 'region',
          offset: -(t.l2.length * 6.6 + 8) / 2,
        });
      }
    }
    for (const l of this.planetSystems.flatMap((s) =>
      s.labels(this.origin, this.store.layers.orbits ? t.habitableZone : undefined),
    )) {
      const s = this.screenOfRel(l.rel);
      if (s) {
        // planets' letters are lower case, not shouted like a region's name
        entries.push({ ...l, x: s.x, y: s.y, priority: 40, className: 'exo', offset: 8 });
      }
    }
    for (const l of this.betelgeuse?.labels(locale, this.origin) ?? []) {
      const s = this.screenOfRel(l.rel);
      if (s) {
        entries.push({ ...l, x: s.x, y: s.y, priority: 40, className: 'exo', offset: 8 });
      }
    }
    for (const p of this.pulsars) {
      for (const l of p.labels(locale, this.origin)) {
        const s = this.screenOfRel(l.rel);
        if (s) {
          entries.push({ ...l, x: s.x, y: s.y, priority: 40, className: 'region', offset: 8 });
        }
      }
    }
    const galaxy = Galaxy.presence(Math.hypot(...this.camPos));
    if (this.sgr?.close) {
      for (const [k, name] of this.sgr.stars.entries()) {
        const s = place(this.sgr.positionOf(k));
        if (s) {
          entries.push({
            id: `sstar:${name}`,
            text: name,
            x: s.x,
            y: s.y,
            priority: 40,
            color: '#cfe0ff',
            className: 'region',
            offset: 8,
          });
        }
      }
    }
    // the arms are the model's, not the stars followed into the future
    // nor once something has pulled the Milky Way out of shape, which it has no arms left to name
    const armsDrawn =
      !this.store.inFuture ||
      ((this.galaxy.byStars.get('milky-way') ?? 0) < 0.5 &&
        this.mergerStars.disturbed(this.store.futurePath, this.store.fgyr)[0] < 0.5);
    if (galaxy > 0.5 && !this.onVoid && armsDrawn) {
      for (const arm of ARMS) {
        const r = ARM_LABEL_R[arm.id];
        const s = place(this.galaxy.place(galactic(r, armBeta(arm, r), 0)));
        if (s) {
          const text = t.arms.get(arm.id) ?? arm.id;
          entries.push({
            id: `arm:${arm.id}`,
            text,
            x: s.x,
            y: s.y,
            priority: 30,
            color: '#a598f0',
            className: 'region',
            offset: -((text.length * 6.6) / 2),
          });
        }
      }
    }
    // the brighter dwarf galaxies, once out at the scale of the Local Group
    const sunLy = Math.hypot(...this.camPos) / AU_PER_LY;
    if (sunLy > LOCAL_GROUP_LABELS && sunLy < 3e7 && Galaxy.presence(camDist) > 0.3) {
      for (const d of this.localGroup.named) {
        const s = place(this.localGroup.placeOf(d));
        if (s) {
          entries.push({
            id: `lg:${d.name}`,
            text: d.name,
            x: s.x,
            y: s.y,
            priority: 25 - d.mag,
            color: '#b9c6e6',
            className: 'region',
            offset: 7,
          });
        }
      }
    }
    for (const c of this.cosmicflows.clusters) {
      if (!Cosmicflows.labelled(Math.hypot(...this.camPos))) {
        continue;
      }
      const s = place(this.cosmicflows.placeOf(c.at));
      if (s) {
        entries.push({
          id: `cf:${c.id}`,
          text: t.clusters[c.id as keyof typeof t.clusters],
          x: s.x,
          y: s.y,
          priority: 60,
          color: '#e8d9b8',
          className: 'region',
          offset: -((t.clusters[c.id as keyof typeof t.clusters].length * 6.6) / 2),
        });
      }
    }
    // the brightest galaxies past the Local Group, once out among them
    if (
      LocalVolume.labelled(Math.hypot(...this.camPos)) &&
      Galaxy.presence(camDist) > 0.3 &&
      Math.hypot(...this.camPos) < 1.2e8 * AU_PER_LY
    ) {
      for (const d of this.localVolume.named) {
        const s = place(this.localVolume.placeOf(d.at));
        if (s) {
          entries.push({
            id: `lv:${d.name}`,
            text: d.name,
            x: s.x,
            y: s.y,
            priority: 20 - d.mag,
            color: '#b9c6e6',
            className: 'region',
            offset: 7,
          });
        }
      }
    }
    // the galaxies found round a quasar, while it is drawn, and only once they stand apart from it on screen, or
    // from far off a neighbour's label would sit on the galaxy itself and stand in for it
    for (const h of this.holes) {
      if (!(h instanceof Quasar) || !h.shown) {
        continue;
      }
      const host = place(h.placeOf([0, 0, 0]));
      for (const [i, at] of h.companions.entries()) {
        const s = place(h.placeOf(at));
        if (s && (!host || Math.hypot(s.x - host.x, s.y - host.y) > 120)) {
          const name = h.companionNames[i];
          // a cluster's members go unnamed
          if (name === '') {
            continue;
          }
          entries.push({
            id: `qc:${h.id}:${i}`,
            text: name ?? t.companionGalaxy,
            x: s.x,
            y: s.y,
            priority: 10,
            color: '#e8d9b8',
            className: 'region',
            offset: 7,
          });
        }
      }
    }
    if (Stars3D.presence(camDist) > 0.3 && galaxy < 0.5 && !this.onVoid) {
      const exposure = Stars3D.exposure(Math.hypot(...this.camPos));
      const bright: { i: number; name: string; mag: number; x: number; y: number }[] = [];
      for (const [i, name] of this.stars.labels) {
        const sp = this.stars3d.position(i);
        const d = Math.hypot(sp[0] - this.camPos[0], sp[1] - this.camPos[1], sp[2] - this.camPos[2]);
        // label the ones that look brightest from here
        const mag = this.stars3d.absmag(i) + 5 * Math.log10(d / 206264.806) - 5 - exposure;
        const p = mag < 3 ? place(sp) : null;
        if (p) {
          bright.push({ i, name, mag, x: p.x, y: p.y });
        }
      }
      bright.sort((a, b) => a.mag - b.mag);
      for (const s of bright.slice(0, STAR_LABELS)) {
        entries.push({
          id: `star:${s.i}`,
          text: t.starNames.get(s.name) ?? s.name,
          x: s.x,
          y: s.y,
          priority: 60 - s.mag * 4,
          color: '#ffe9c4',
          className: 'star',
          offset: 8,
        });
      }
    }
    // the Sun, among the stars followed through the Local Group's future
    const sunNow = this.store.inFuture ? this.mergerStars.sunNow : null;
    const mwAt = this.deepSky.find((o) => o.id === 'region:milky-way')?.pos;
    if (sunNow && mwAt && this.mergerStars.sunShown) {
      const p = place([mwAt[0] + sunNow.at[0], mwAt[1] + sunNow.at[1], mwAt[2] + sunNow.at[2]]);
      if (p) {
        entries.push({
          id: 'future-sun',
          text: t.futureSun,
          x: p.x,
          y: p.y,
          priority: 200,
          color: '#ffd54a',
          className: 'star',
          offset: 8,
        });
      }
    }
    this.labels.render(entries);
  }

  /** Screen position of an ecliptic point, or null when it is off screen. */
  screenOf(p: Vec) {
    const f = this.rig.focusPos;
    return this.screenOfRel([p[0] - f[0], p[1] - f[1], p[2] - f[2]]);
  }

  /** As screenOf, for a point given from the focus. */
  screenOfRel(r: Vec) {
    const cam = this.rig.camera;
    v3.set(r[0], r[2], -r[1]).applyMatrix4(cam.matrixWorldInverse);
    // behind the camera; far enough off, projecting alone loses the sign of that in 32-bit floats
    if (v3.z >= 0) {
      return null;
    }
    v3.applyMatrix4(cam.projectionMatrix);
    if (v3.z >= 1 || Math.abs(v3.x) > 1.1 || Math.abs(v3.y) > 1.1) {
      return null;
    }
    return { x: ((v3.x + 1) / 2) * this.width, y: ((1 - v3.y) / 2) * this.height };
  }

  /** The body under a screen point, if any. */
  pick(x: number, y: number): string | null {
    let best: string | null = null;
    let bestScore = Number.POSITIVE_INFINITY;
    for (const [id, p] of this.projected) {
      const d = Math.hypot(p.x - x, p.y - y);
      const reach = Math.max(14, p.r + 6);
      if (d < reach) {
        // prefer what is in front, then what is closest to the pointer
        const score = d / reach + p.dist * 1e-12;
        if (score < bestScore) {
          bestScore = score;
          best = id;
        }
      }
    }
    return best;
  }

  get day() {
    return this.lastDay;
  }
}
