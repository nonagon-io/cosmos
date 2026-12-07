import { dayOf } from './astro/ephemeris';
import type { Body, Dataset, Region, SpaceEvent } from './data/schema';

export type Selection =
  | { kind: 'body'; body: Body }
  | { kind: 'region'; region: Region }
  | { kind: 'event'; event: SpaceEvent }
  | null;

export interface Layers {
  orbits: boolean;
  labels: boolean;
  smallBodies: boolean;
  oort: boolean;
  spacecraft: boolean;
  trueSize: boolean;
  sdss: boolean;
  desi: boolean;
  quaia: boolean;
  area: boolean;
  constellations: boolean;
  streamBright: boolean;
}

interface Events {
  day: number;
  speed: number;
  play: boolean;
  select: Selection;
  layers: Layers;
  deep: boolean;
  timeline: boolean;
  hole: HoleClock;
  myr: number;
  cosmic: boolean;
  gyr: number;
  leo: boolean;
  future: boolean;
  fgyr: number;
  futurePath: FuturePath;
  futureReach: boolean;
  futureNear: boolean;
  deepWide: boolean;
}

type Handler<T> = (v: T) => void;

/** Which of the Local Group's futures Andromeda follows: Sawala et al.'s most likely, or one that stands for
 * those where it merges with the Milky Way, or for those where it doesn't. */
export type FuturePath = 'likely' | 'merge' | 'miss';

/** The clock of the Galaxy's centre, run on its own while the camera is there, where the timeline is not. */
export interface HoleClock {
  shown: boolean;
  day: number;
  playing: boolean;
  speedIndex: number;
  // the region it belongs to, and whether that is a black hole or a pulsar, which turns far faster
  id: string;
  kind: 'hole' | 'pulsar' | 'binary' | 'eclipse' | 'giant' | 'orbit' | 'merger' | 'disk';
  /** whether the camera follows the clock, for a merger */
  follow?: boolean;
}

/** Days per second for that clock: real time, a minute, an hour, a day, a year and ten years a second. */
export const HOLE_SPEEDS = [1 / 86400, 1 / 1440, 1 / 24, 1, 365.25, 3652.5] as const;
// and a pulsar's: a thousandth, a hundredth and a tenth of real time, and real time
export const PULSAR_SPEEDS = [1 / 86400000, 1 / 8640000, 1 / 864000, 1 / 86400] as const;
// and one with something in orbit, round in hours to months: a thousandth of real time to see it spin, real
// time, then a minute, an hour, a day and a week a second
export const BINARY_SPEEDS = [
  1 / 86400000,
  1 / 8640000,
  1 / 864000,
  1 / 86400,
  1 / 1440,
  1 / 24,
  1,
  7,
] as const;
/** Days per second round a binary of long period, like WR 140's 7.9 years: real time, then a day, a week, a
 * month, a year and ten years a second. */
export const ORBIT_SPEEDS = [1 / 86400, 1, 7, 30.44, 365.25, 3652.5] as const;
/** Days per second round a young star's disk, whose rings take decades to centuries to go round and whose
 * envelope tens of thousands of years: real time, then a year, ten, a hundred and a thousand years a second. */
export const DISK_SPEEDS = [1 / 86400, 365.25, 3652.5, 36525, 365250] as const;
/** Days per second round a merger, whose last orbits take a second and whose glow lasts years: a hundredth and a
 * tenth of real time, real time, then a minute, an hour, a day, a month and a year a second. */
export const MERGER_SPEEDS = [
  // automatic, worked out from the moment by the merger itself
  0,
  1 / 8640000,
  1 / 864000,
  1 / 86400,
  1 / 1440,
  1 / 24,
  1,
  30.44,
  365.25,
] as const;
/** Days per second round an eclipsing star a few days a turn: real time, then an hour, a day, a week. */
export const ECLIPSE_SPEEDS = [1 / 86400, 1 / 24, 1, 7] as const;
/** Days per second round a star whose light changes over months: real time, then a week, a month, a year, ten. */
export const GIANT_SPEEDS = [1 / 86400, 7, 30.44, 365.25, 3652.5] as const;
export const clockSpeeds = (kind: HoleClock['kind']): readonly number[] =>
  kind === 'eclipse'
    ? ECLIPSE_SPEEDS
    : kind === 'giant'
      ? GIANT_SPEEDS
      : kind === 'pulsar'
        ? PULSAR_SPEEDS
        : kind === 'binary'
          ? BINARY_SPEEDS
          : kind === 'orbit'
            ? ORBIT_SPEEDS
            : kind === 'merger'
              ? MERGER_SPEEDS
              : kind === 'disk'
                ? DISK_SPEEDS
                : HOLE_SPEEDS;

/** Days per second of playback. */
export const SPEEDS = [1 / 86400, 15 / 1440, 30 / 1440, 1 / 24, 1, 7, 30.44, 365.25, 3652.5] as const;
/** Days per second while centred on something in low Earth orbit, round the Earth every hour and a half:
 * real time, and 1, 5, 10 and 15 minutes a second. */
export const LEO_SPEEDS = [1 / 86400, 1 / 1440, 5 / 1440, 10 / 1440, 15 / 1440] as const;
/** Millions of years per second, on the Galaxy's own timeline. */
export const DEEP_SPEEDS = [0.1, 1, 10] as const;
/** That timeline runs this many million years either side of now, about one turn of the Sun round the Galaxy. */
export const DEEP_RANGE = 250;
/** At the Antennae and the Cartwheel it runs further, to well before the galaxies met and long after. */
export const WIDE_RANGE = 500;
/** Billions of years per second, on the universe's own timeline. */
export const COSMIC_SPEEDS = [0.1, 0.5, 2] as const;
/** That timeline goes back this many billion years, to when the universe was about 400 million years old. */
export const COSMIC_RANGE = 13.4;
/** Billions of years per second on the Local Group's future, which runs ten billion years ahead. */
// the stars are worked out in the browser at some 0.8 Gyr a second, so no faster than they keep up with
export const FUTURE_SPEEDS = [0.05, 0.1, 0.25] as const;
export const FUTURE_RANGE = 10;

// flat ΛCDM with Planck's numbers, for the age of the universe and its size through time
const H0 = 67.7;
const OMEGA_M = 0.31;
const GYR_PER_HUBBLE = 977.8 / H0;
// lookback time in Gyr against scale factor, from a = 0.005 to 1
const EXPANSION = (() => {
  const n = 2000;
  const as: number[] = [];
  const ts: number[] = [];
  let t = 0;
  let prev = 0;
  for (let i = 0; i <= n; i++) {
    const a = 0.005 + (i / n) * 0.995;
    // dt = da / (a H), with H = H0 sqrt(Ωm / a³ + ΩΛ)
    const f = (x: number) => 1 / (x * Math.sqrt(OMEGA_M / x ** 3 + (1 - OMEGA_M)));
    if (i > 0) {
      t += ((f(prev) + f(a)) / 2) * (a - prev);
    }
    as.push(a);
    ts.push(t * GYR_PER_HUBBLE);
    prev = a;
  }
  // the few million years before a = 0.005 are near enough nothing here
  const t0 = ts[n];
  return { as, back: ts.map((x) => t0 - x), age: t0 };
})();

/** The universe's age now, in billions of years. */
export const COSMIC_AGE = EXPANSION.age;

/** How big the universe was `gyr` billion years from now (negative, in the past) against today. */
export function scaleFactor(gyr: number) {
  const back = -gyr;
  if (back <= 0) {
    return 1;
  }
  const { as, back: bs } = EXPANSION;
  for (let i = bs.length - 1; i > 0; i--) {
    if (bs[i - 1] >= back) {
      const f = (back - bs[i]) / (bs[i - 1] - bs[i]);
      return as[i] + f * (as[i - 1] - as[i]);
    }
  }
  return as[0];
}

export class Store {
  readonly bodyById = new Map<string, Body>();
  readonly regionById = new Map<string, Region>();
  readonly start: number;
  readonly end: number;
  day: number;
  speedIndex = SPEEDS.indexOf(7);
  reverse = false;
  playing = false;
  /** Zoomed out to the Galaxy, where the timeline counts millions of years instead of days. */
  deep = false;
  /** Millions of years from now on that timeline. The Solar System keeps its own date meanwhile. */
  myr = 0;
  deepSpeedIndex = 1;
  /** Zoomed out further, to billions of light years: the timeline counts billions of years of expansion. */
  cosmic = false;
  /** Billions of years from now on that timeline, never ahead of now. */
  gyr = 0;
  cosmicSpeedIndex = 1;
  /** The Local Group's next ten billion years, asked for from the deep timeline, in place of its millions. */
  future = false;
  /** Billions of years ahead on that timeline. */
  fgyr = 0;
  futurePath: FuturePath = 'likely';
  /** Whether the camera is close enough to the Local Group for its future to show. */
  futureReach = true;
  /** On the future, the camera kept on the Milky Way and Andromeda, close enough to both to see them merge. */
  futureNear = false;
  /** The camera at a galaxy encounter, where the Galaxy's timeline runs WIDE_RANGE either side of now. */
  deepWide = false;
  futureSpeedIndex = 2;
  /** Centred on something in low Earth orbit, where the timeline runs at most 15 minutes a second. */
  leo = false;
  leoSpeedIndex = 1;
  /** Whether time means anything for what the camera is on: the Solar System, or the Galaxy and beyond. */
  timeline = true;
  hole: HoleClock = { shown: false, day: 0, playing: false, speedIndex: 1, id: '', kind: 'hole' };
  stopAtEvents = false;
  selection: Selection = null;
  layers: Layers = {
    orbits: true,
    labels: true,
    smallBodies: true,
    oort: true,
    spacecraft: true,
    trueSize: true,
    sdss: true,
    desi: true,
    quaia: true,
    area: true,
    constellations: false,
    streamBright: false,
  };
  private readonly handlers: { [K in keyof Events]?: Handler<Events[K]>[] } = {};

  /** A view kept on a pulsar or its companion stands for the pulsar's region; anything else for itself. */
  regionFocus(focus: string): string {
    const v = focus.startsWith('view:') ? this.data.views.find((x) => `view:${x.id}` === focus) : undefined;
    return v?.on ? `region:${v.focus}` : focus;
  }

  /** What a view kept on a pulsar or its companion is called: the name of the closest view on it. */
  onName(focus: string): string | undefined {
    const v = focus.startsWith('view:') ? this.data.views.find((x) => `view:${x.id}` === focus) : undefined;
    if (!v?.on) {
      return undefined;
    }
    const same = this.data.views.filter((x) => x.focus === v.focus && x.on === v.on);
    return same.reduce((a, b) => (b.distance < a.distance ? b : a)).name;
  }

  constructor(readonly data: Dataset) {
    for (const b of data.bodies) {
      this.bodyById.set(b.id, b);
    }
    for (const r of data.regions) {
      this.regionById.set(r.id, r);
    }
    this.start = dayOf(new Date(`${data.timeline.start}T00:00:00Z`));
    this.end = dayOf(new Date(`${data.timeline.end}T23:59:59Z`));
    this.day = Math.min(this.end, Math.max(this.start, dayOf(new Date())));
  }

  on<K extends keyof Events>(k: K, fn: Handler<Events[K]>) {
    const list = (this.handlers[k] ?? []) as Handler<Events[K]>[];
    list.push(fn);
    this.handlers[k] = list as (typeof this.handlers)[K];
  }

  private emit<K extends keyof Events>(k: K, v: Events[K]) {
    for (const fn of (this.handlers[k] ?? []) as Handler<Events[K]>[]) {
      fn(v);
    }
  }

  get speed() {
    return (this.leo ? LEO_SPEEDS[this.leoSpeedIndex] : SPEEDS[this.speedIndex]) * (this.reverse ? -1 : 1);
  }

  get deepSpeed() {
    return DEEP_SPEEDS[this.deepSpeedIndex] * (this.reverse ? -1 : 1);
  }

  get cosmicSpeed() {
    return COSMIC_SPEEDS[this.cosmicSpeedIndex] * (this.reverse ? -1 : 1);
  }

  get futureSpeed() {
    return FUTURE_SPEEDS[this.futureSpeedIndex] * (this.reverse ? -1 : 1);
  }

  /** The future's timeline is on only while the deep one would be. */
  get inFuture() {
    return this.future && this.deep && !this.cosmic && this.futureReach;
  }

  /** The speed of whichever timeline shows, in its own units per second. */
  get modeSpeed() {
    return this.cosmic
      ? this.cosmicSpeed
      : this.inFuture
        ? this.futureSpeed
        : this.deep
          ? this.deepSpeed
          : this.speed;
  }

  /** The chosen speed's index in whichever list the timeline shows. */
  get modeSpeedIndex() {
    return this.cosmic
      ? this.cosmicSpeedIndex
      : this.inFuture
        ? this.futureSpeedIndex
        : this.deep
          ? this.deepSpeedIndex
          : this.leo
            ? this.leoSpeedIndex
            : this.speedIndex;
  }

  setLeo(on: boolean) {
    this.leo = on;
    this.emit('leo', on);
    this.emit('speed', this.modeSpeed);
  }

  setDeep(on: boolean) {
    this.deep = on;
    this.emit('deep', on);
    this.emit('speed', this.modeSpeed);
  }

  setTimeline(on: boolean) {
    this.timeline = on;
    // a timeline running when it goes away would carry on unseen
    if (!on && this.playing) {
      this.setPlaying(false);
    }
    this.emit('timeline', on);
  }

  /** Updates the centre's clock; it starts from the Solar System's date each time it comes up. */
  setHole(h: Partial<HoleClock>) {
    const next = { ...this.hole, ...h };
    // it starts from the Solar System's date and runs at once, at a minute a second, where the disk visibly turns
    if (h.shown && (!this.hole.shown || h.id !== this.hole.id)) {
      next.day = h.day ?? this.day;
      next.playing = h.playing ?? true;
      next.speedIndex = h.speedIndex ?? 1;
      next.follow = h.follow ?? false;
    }
    if (!next.shown) {
      next.playing = false;
    }
    this.hole = next;
    this.emit('hole', next);
  }

  setCosmic(on: boolean) {
    this.cosmic = on;
    this.emit('cosmic', on);
    this.emit('speed', this.modeSpeed);
  }

  /** Into the Local Group's future, from now, the Galaxy's own clock put back to the present; or out of it. */
  setFuture(on: boolean) {
    if (on === this.future) {
      return;
    }
    this.future = on;
    this.setPlaying(false);
    this.setMyr(0);
    this.setFgyr(0);
    this.emit('future', on);
    this.emit('speed', this.modeSpeed);
  }

  setFgyr(v: number) {
    const g = Math.min(FUTURE_RANGE, Math.max(0, v));
    if (g === this.fgyr) {
      return;
    }
    this.fgyr = g;
    this.emit('fgyr', g);
  }

  setFutureReach(on: boolean) {
    this.futureReach = on;
    this.emit('futureReach', on);
  }

  setFutureNear(on: boolean) {
    if (on === this.futureNear) {
      return;
    }
    this.futureNear = on;
    this.emit('futureNear', on);
  }

  setFuturePath(p: FuturePath) {
    this.futurePath = p;
    this.emit('futurePath', p);
  }

  setGyr(v: number) {
    const g = Math.min(0, Math.max(-COSMIC_RANGE, v));
    if (g === this.gyr) {
      return;
    }
    this.gyr = g;
    this.emit('gyr', g);
  }

  /** How far either side of now the Galaxy's timeline runs, where the camera is. */
  get deepRange() {
    return this.deepWide ? WIDE_RANGE : DEEP_RANGE;
  }

  setDeepWide(on: boolean) {
    if (on === this.deepWide) {
      return;
    }
    this.deepWide = on;
    this.emit('deepWide', on);
    // back to the narrow range, a time past its end is brought in to it
    this.setMyr(this.myr);
  }

  setMyr(v: number) {
    const r = this.deepRange;
    const m = Math.min(r, Math.max(-r, v));
    if (m === this.myr) {
      return;
    }
    this.myr = m;
    this.emit('myr', m);
  }

  setDay(d: number) {
    const v = Math.min(this.end, Math.max(this.start, d));
    if (v === this.day) {
      return;
    }
    this.day = v;
    this.emit('day', v);
  }

  /** `index` is into the list the timeline shows now: SPEEDS, or DEEP_SPEEDS while zoomed out to the Galaxy. */
  setSpeed(index: number, reverse = this.reverse) {
    if (this.cosmic) {
      this.cosmicSpeedIndex = Math.max(0, Math.min(COSMIC_SPEEDS.length - 1, index));
    } else if (this.inFuture) {
      this.futureSpeedIndex = Math.max(0, Math.min(FUTURE_SPEEDS.length - 1, index));
    } else if (this.deep) {
      this.deepSpeedIndex = Math.max(0, Math.min(DEEP_SPEEDS.length - 1, index));
    } else if (this.leo) {
      this.leoSpeedIndex = Math.max(0, Math.min(LEO_SPEEDS.length - 1, index));
    } else {
      this.speedIndex = Math.max(0, Math.min(SPEEDS.length - 1, index));
    }
    this.reverse = reverse;
    this.emit('speed', this.modeSpeed);
  }

  /** Plays the Solar System's timeline forward at `daysPerSecond`, which must be one of SPEEDS. */
  playAt(daysPerSecond: number) {
    const i = SPEEDS.indexOf(daysPerSecond as (typeof SPEEDS)[number]);
    if (i >= 0) {
      this.speedIndex = i;
    }
    this.reverse = false;
    this.emit('speed', this.modeSpeed);
    this.setPlaying(true);
  }

  setPlaying(p: boolean) {
    this.playing = p;
    this.emit('play', p);
  }

  select(s: Selection) {
    this.selection = s;
    this.emit('select', s);
  }

  setLayer(k: keyof Layers, on: boolean) {
    this.layers = { ...this.layers, [k]: on };
    this.emit('layers', this.layers);
  }

  eventDay(e: SpaceEvent) {
    if (e.myr !== undefined) {
      return dayOf(new Date()) + e.myr * 1e6 * 365.25;
    }
    const t = e.time ?? '12:00';
    return dayOf(new Date(`${e.date}T${t.length === 5 ? `${t}:00` : t}Z`));
  }
}
