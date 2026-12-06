import { dateOf, dayOf } from './astro/ephemeris';
import type { SpaceEvent } from './data/schema';
import { esc } from './format';
import { t } from './i18n';
import type { LocalGroupFuture } from './scene/lgfuture';
import { COSMIC_AGE, COSMIC_RANGE, FUTURE_RANGE, type FuturePath, type Store, scaleFactor } from './store';
import { eventWhen } from './when';

const SLIDER_MAX = 10000;
const IMPORTANCE_COLOR = { 1: 'var(--event-1)', 2: 'var(--nebula)', 3: 'var(--accent)' } as const;
const IMPORTANCE_HEIGHT = { 1: 7, 2: 10, 3: 13 } as const;
const MARK_GAP = 12;
const LANE_STEP = 9;

/** Piecewise-linear mapping between days and slider position (0..1), stretched where the events are. */
export class DayScale {
  private readonly pts: [number, number][];

  constructor(points: [string, number][]) {
    this.pts = points.map(([d, v]) => [dayOf(new Date(`${d}T00:00:00Z`)), v]);
  }

  toPos(day: number) {
    const p = this.pts;
    if (day <= p[0][0]) {
      return p[0][1];
    }
    for (let i = 1; i < p.length; i++) {
      const [da, a] = p[i - 1];
      const [db, b] = p[i];
      if (day <= db) {
        return a + ((day - da) / (db - da)) * (b - a);
      }
    }
    return p[p.length - 1][1];
  }

  toDay(v: number) {
    const p = this.pts;
    if (v <= p[0][1]) {
      return p[0][0];
    }
    for (let i = 1; i < p.length; i++) {
      const [da, a] = p[i - 1];
      const [db, b] = p[i];
      if (v <= b) {
        return da + ((v - a) / (b - a)) * (db - da);
      }
    }
    return p[p.length - 1][0];
  }
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const PATHS: FuturePath[] = ['likely', 'merge', 'miss'];

/** `future` the Local Group's future, and `enterFuture` what to do to show it: into it and out to see it. */
export function setupTimeline(
  store: Store,
  goToEvent: (e: SpaceEvent) => void,
  future: LocalGroupFuture,
  enterFuture: () => void,
  sunLy: () => number | null,
) {
  const scale = new DayScale(store.data.timeline.scale);
  const slider = $<HTMLInputElement>('slider');
  const marks = $('ev-marks');
  const ticks = $('ticks');
  const tip = $('ev-tip');
  const dMain = $('d-main');
  const dAlt = $('d-alt');
  const playBtn = $<HTMLButtonElement>('play');
  const speeds = $('speeds');
  const reverse = $<HTMLButtonElement>('reverse');
  const panel = speeds.closest<HTMLElement>('.timeline') as HTMLElement;
  const stopOpt = $('opt-stop').closest<HTMLElement>('label') as HTMLElement;
  const prevBtn = $<HTMLButtonElement>('prev-ev');
  const nextBtn = $<HTMLButtonElement>('next-ev');

  const pct = (day: number) => `${(scale.toPos(day) * 100).toFixed(3)}%`;
  // where an event sits on its track: on the years, or for one long ago, on the millions of years
  const posOf = (e: (typeof store.data.events)[number]) =>
    e.myr !== undefined ? (e.myr / store.deepRange + 1) / 2 : scale.toPos(store.eventDay(e));

  // ticks, with the current year highlighted
  const nowYear = new Date().getUTCFullYear();
  const yearTicks = store.data.timeline.ticks
    .map((y) => {
      const day = dayOf(new Date(Date.UTC(y, 0, 1)));
      return `<span style="left:${pct(day)}"${y === nowYear ? ' class="now"' : ''}>${t.year(y)}</span>`;
    })
    .join('');
  const deepTicks = () =>
    Array.from({ length: 11 }, (_, i) => {
      const m = Math.round(-store.deepRange + (i * store.deepRange) / 5);
      return `<span style="left:${i * 10}%"${m === 0 ? ' class="now"' : ''}>${t.myrTick(m)}</span>`;
    }).join('');
  // billions of years back to the young universe, every two
  const cosmicTicks = [-12, -10, -8, -6, -4, -2, 0]
    .map((g) => {
      const at = (1 + g / COSMIC_RANGE) * 100;
      // the last tick sits at the very end, so it hangs left of its mark rather than over the edge
      const pin = g === 0 ? ';transform:translateX(-100%);white-space:nowrap' : '';
      return `<span style="left:${at.toFixed(2)}%${pin}"${g === 0 ? ' class="now"' : ''}>${t.gyrTick(g)}</span>`;
    })
    .join('');
  // billions of years ahead, every two
  const futureTicks = [0, 2, 4, 6, 8, 10]
    .map((g) => {
      const pin = g === FUTURE_RANGE ? ';transform:translateX(-100%);white-space:nowrap' : '';
      return `<span style="left:${(g / FUTURE_RANGE) * 100}%${pin}"${g === 0 ? ' class="now"' : ''}>${t.futureTick(g)}</span>`;
    })
    .join('');
  ticks.innerHTML = yearTicks;
  const futureBtn = $<HTMLButtonElement>('future-btn');
  const paths = $('future-paths');
  paths.innerHTML = PATHS.map(
    (p) =>
      `<button type="button" data-p="${p}" title="${esc(t.futurePathTips[p])}">${t.futurePaths[p]}</button>`,
  ).join('');
  paths.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-p]');
    if (b) {
      store.setFuturePath(b.dataset.p as FuturePath);
    }
  });
  const syncPaths = () => {
    for (const b of paths.querySelectorAll<HTMLElement>('[data-p]')) {
      b.setAttribute('aria-pressed', String(b.dataset.p === store.futurePath));
    }
  };
  futureBtn.addEventListener('click', () => (store.future ? store.setFuture(false) : enterFuture()));
  const nearBtn = $<HTMLButtonElement>('future-near');
  nearBtn.textContent = t.futureNear;
  nearBtn.title = t.futureNearTip;
  nearBtn.addEventListener('click', () => store.setFutureNear(!store.futureNear));
  const syncNear = () => nearBtn.setAttribute('aria-pressed', String(store.futureNear));
  syncNear();
  store.on('futureNear', syncNear);

  // on the future, when the smaller galaxies go into the bigger ones on the path shown, and the two big ones merge
  const pins = $('fut-marks');
  const PinColor = { lmc: '#d8e6c4', m33: '#9cc8ff', m31: '#ffb3c8' } as const;
  let pinsFor = '';
  const renderPins = () => {
    const at = future.mergers(store.futurePath);
    const key = `${store.futurePath}${at.join()}`;
    if (key === pinsFor) {
      return;
    }
    pinsFor = key;
    pins.innerHTML = (['lmc', 'm33', 'm31'] as const)
      .map((k, i) => ({ k, g: at[i] }))
      .filter((p): p is { k: 'lmc' | 'm33' | 'm31'; g: number } => p.g !== null)
      .map(
        ({ k, g }) =>
          `<button type="button" data-g="${g}" data-k="${k}" style="left:${((g / FUTURE_RANGE) * 100).toFixed(3)}%;--c:${PinColor[k]};--h:${k === 'm31' ? 22 : 14}px" aria-label="${esc(t.futurePins[k])}"></button>`,
      )
      .join('');
  };
  pins.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-g]');
    if (b) {
      store.setFgyr(Number(b.dataset.g));
    }
  });
  pins.addEventListener('pointerover', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-g]');
    if (!b) {
      return;
    }
    const r = b.getBoundingClientRect();
    tip.innerHTML = `<b>${esc(t.fgyr(Number(b.dataset.g)))}</b>${esc(t.futurePins[b.dataset.k as 'lmc'])}`;
    tip.hidden = false;
    const w = tip.offsetWidth;
    tip.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`;
    tip.style.top = `${r.top - tip.offsetHeight - 8}px`;
  });
  pins.addEventListener('pointerout', () => {
    tip.hidden = true;
  });

  // events: the more important, the taller. Marks closer than MARK_GAP px step up into another lane, the more
  // important ones keeping the lowest lanes.
  marks.innerHTML = store.data.events
    .map((e, i) => {
      const cls = [e.uncertain ? 'unc' : '', e.myr !== undefined ? 'myr' : ''].filter(Boolean).join(' ');
      const style = `left:${(posOf(e) * 100).toFixed(3)}%;--c:${IMPORTANCE_COLOR[e.importance]}`;
      return `<button type="button" data-i="${i}"${cls ? ` class="${cls}"` : ''} style="${style}" aria-label="${esc(e.title)}"></button>`;
    })
    .join('');
  const layoutMarks = () => {
    const width = marks.clientWidth;
    // on a narrow track the lanes would climb out of the strip and over the speed buttons, so they stop at
    // what fits; past that a mark takes the lane where it crowds the others least
    const maxLanes = Math.max(1, Math.floor((marks.clientHeight - IMPORTANCE_HEIGHT[3] - 6) / LANE_STEP) + 1);
    // the years and the millions of years are never on show together, so each has lanes of its own
    const tracks: Record<string, number[][]> = { day: [], myr: [] };
    const order = store.data.events.map((e, i) => ({ e, i })).sort((a, b) => b.e.importance - a.e.importance);
    const buttons = marks.querySelectorAll<HTMLElement>('[data-i]');
    for (const { e, i } of order) {
      const lanes = tracks[e.myr !== undefined ? 'myr' : 'day'];
      const x = posOf(e) * width;
      let lane = lanes.findIndex((xs) => xs.every((o) => Math.abs(o - x) >= MARK_GAP));
      if (lane < 0 && lanes.length < maxLanes) {
        lane = lanes.push([]) - 1;
      } else if (lane < 0) {
        const room = lanes.map((xs) => Math.min(...xs.map((o) => Math.abs(o - x))));
        lane = room.indexOf(Math.max(...room));
      }
      lanes[lane].push(x);
      // the millions of years run further at the galaxy encounters, so those marks move with the range
      buttons[i].style.left = `${(posOf(e) * 100).toFixed(3)}%`;
      buttons[i].style.setProperty('--h', `${IMPORTANCE_HEIGHT[e.importance] + lane * LANE_STEP}px`);
    }
  };
  // on a narrow track, drop year labels that would run into the one before
  const layoutTicks = () => {
    let right = -Infinity;
    for (const el of ticks.querySelectorAll<HTMLElement>('span')) {
      el.hidden = false;
      const r = el.getBoundingClientRect();
      el.hidden = r.left < right + 6;
      if (!el.hidden) {
        right = r.right;
      }
    }
  };
  new ResizeObserver(() => {
    layoutMarks();
    layoutTicks();
  }).observe(marks);
  const eventAt = (el: EventTarget | null) => {
    const b = (el as HTMLElement | null)?.closest<HTMLElement>('[data-i]');
    return b ? store.data.events[Number(b.dataset.i)] : null;
  };
  marks.addEventListener('click', (e) => {
    const ev = eventAt(e.target);
    if (ev) {
      goToEvent(ev);
    }
  });
  marks.addEventListener('pointerover', (e) => {
    const ev = eventAt(e.target);
    if (!ev) {
      return;
    }
    const r = (e.target as HTMLElement).getBoundingClientRect();
    tip.innerHTML = `<b>${eventWhen(store, ev, true)}</b>${esc(ev.title)}`;
    tip.hidden = false;
    const w = tip.offsetWidth;
    tip.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`;
    tip.style.top = `${r.top - tip.offsetHeight - 8}px`;
  });
  marks.addEventListener('pointerout', () => {
    tip.hidden = true;
  });

  slider.addEventListener('input', () => {
    const v = Number(slider.value) / SLIDER_MAX;
    if (store.cosmic) {
      store.setGyr((v - 1) * COSMIC_RANGE);
    } else if (store.inFuture) {
      store.setFgyr(v * FUTURE_RANGE);
    } else if (store.deep) {
      store.setMyr((v * 2 - 1) * store.deepRange);
    } else {
      store.setDay(scale.toDay(v));
    }
  });

  const renderSpeeds = () => {
    const labels = store.cosmic
      ? t.cosmicSpeeds
      : store.inFuture
        ? t.futureSpeeds
        : store.deep
          ? t.deepSpeeds
          : store.leo
            ? t.leoSpeeds
            : t.speeds;
    speeds.innerHTML = labels.map((l, i) => `<button type="button" data-s="${i}">${l}</button>`).join('');
  };
  renderSpeeds();
  // zoomed out to the Galaxy, days stand still: the timeline counts millions of years, with its own events
  const modeChanged = () => {
    const on = store.deep;
    panel.classList.toggle('deep', on);
    panel.classList.toggle('cosmic', store.cosmic);
    panel.classList.toggle('future', store.inFuture);
    layoutMarks();
    ticks.innerHTML = store.cosmic
      ? cosmicTicks
      : store.inFuture
        ? futureTicks
        : on
          ? deepTicks()
          : yearTicks;
    layoutTicks();
    stopOpt.hidden = on;
    futureBtn.hidden = !on || store.cosmic || !store.futureReach;
    futureBtn.textContent = store.inFuture ? t.futureOut : t.futureIn;
    futureBtn.title = store.inFuture ? t.futureOutTip : t.futureInTip;
    paths.hidden = !store.inFuture;
    nearBtn.hidden = !store.inFuture;
    pins.hidden = !store.inFuture;
    syncPaths();
    prevBtn.disabled = on;
    nextBtn.disabled = on;
    renderSpeeds();
    syncSpeed();
    shown = '';
    render();
  };
  store.on('deep', modeChanged);
  store.on('deepWide', modeChanged);
  store.on('timeline', (on: boolean) => {
    panel.hidden = !on;
  });
  store.on('cosmic', modeChanged);
  store.on('future', modeChanged);
  store.on('futureReach', modeChanged);
  store.on('futurePath', () => {
    syncPaths();
    shown = '';
    render();
  });
  store.on('leo', modeChanged);
  speeds.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-s]');
    if (b) {
      store.setSpeed(Number(b.dataset.s));
      if (!store.playing) {
        store.setPlaying(true);
      }
    }
  });
  reverse.addEventListener('click', () => store.setSpeed(store.modeSpeedIndex, !store.reverse));
  const syncSpeed = () => {
    for (const b of speeds.querySelectorAll<HTMLElement>('[data-s]')) {
      const on = Number(b.dataset.s) === store.modeSpeedIndex;
      b.setAttribute('aria-pressed', String(on));
      // on phones the row scrolls; keep the chosen speed in sight
      if (on && speeds.scrollWidth > speeds.clientWidth) {
        speeds.scrollLeft = Math.max(0, b.offsetLeft - (speeds.clientWidth - b.offsetWidth) / 2);
      }
    }
    reverse.setAttribute('aria-pressed', String(store.reverse));
  };
  store.on('speed', syncSpeed);
  new ResizeObserver(syncSpeed).observe(speeds);

  playBtn.addEventListener('click', () => store.setPlaying(!store.playing));
  const syncPlay = () => {
    const icon = store.playing
      ? '<path d="M2 1h3v10H2zM7 1h3v10H7z" fill="currentColor"/>'
      : '<path d="M2 1l9 5-9 5z" fill="currentColor"/>';
    playBtn.innerHTML = `<svg viewBox="0 0 12 12" aria-hidden="true">${icon}</svg><span>${store.playing ? t.pause : t.play}</span>`;
  };
  store.on('play', syncPlay);
  syncPlay();

  $('now').addEventListener('click', () =>
    store.cosmic
      ? store.setGyr(0)
      : store.inFuture
        ? store.setFgyr(0)
        : store.deep
          ? store.setMyr(0)
          : store.setDay(dayOf(new Date())),
  );
  $<HTMLInputElement>('opt-stop').addEventListener('change', (e) => {
    store.stopAtEvents = (e.target as HTMLInputElement).checked;
  });

  const step = (dir: 1 | -1) => {
    // on the millions of years, only the events placed on them
    const now = store.deep ? store.day + store.myr * 1e6 * 365.25 : store.day;
    const list = store.data.events.filter((e) => (e.myr !== undefined) === store.deep);
    const ev =
      dir > 0
        ? list.find((e) => store.eventDay(e) > now + 0.5)
        : list.findLast((e) => store.eventDay(e) < now - 0.5);
    if (ev) {
      goToEvent(ev);
    }
  };
  $('prev-ev').addEventListener('click', () => step(-1));
  $('next-ev').addEventListener('click', () => step(1));

  let shown = '';
  const render = () => {
    if (store.cosmic) {
      const text = t.gyr(store.gyr);
      const note = t.cosmicNote(COSMIC_AGE + store.gyr, scaleFactor(store.gyr));
      if (text + note === shown) {
        return;
      }
      shown = text + note;
      dMain.textContent = text;
      dAlt.textContent = note;
      if (document.activeElement !== slider) {
        slider.value = String(Math.round((1 + store.gyr / COSMIC_RANGE) * SLIDER_MAX));
      }
      return;
    }
    if (store.inFuture) {
      const g = store.fgyr;
      const path = store.futurePath;
      const m31 = future.mergers(path)[2];
      const text = t.fgyr(g);
      const note = t.futureNote(
        m31 !== null && g >= m31 ? null : future.distanceLy(path, g),
        future.shareMerged(g),
        sunLy(),
      );
      renderPins();
      if (text + note === shown) {
        return;
      }
      shown = text + note;
      dMain.textContent = text;
      dAlt.textContent = note;
      if (document.activeElement !== slider) {
        slider.value = String(Math.round((g / FUTURE_RANGE) * SLIDER_MAX));
      }
      return;
    }
    if (store.deep) {
      const text = t.myr(store.myr);
      if (text === shown) {
        return;
      }
      shown = text;
      dMain.textContent = text;
      dAlt.textContent = t.deepNote;
      if (document.activeElement !== slider) {
        slider.value = String(Math.round(((store.myr / store.deepRange + 1) / 2) * SLIDER_MAX));
      }
      return;
    }
    const day = store.day;
    const d = dateOf(day);
    const speed = store.playing ? Math.abs(store.speed) : 0;
    const minute = `${Math.floor(day * 1440)}${speed}`;
    if (minute === shown) {
      return;
    }
    shown = minute;
    // running a month a second or faster the day only flickers past, and a year a second the month too
    dMain.textContent =
      speed >= 365 ? t.yearOnly(d.getUTCFullYear()) : speed >= 30 ? t.monthYear(d) : t.date(d);
    // the clock only means something when time moves slowly enough to read it
    const slow = speed <= 1;
    dAlt.textContent = [t.dateAlt(d), slow ? t.clock(d) : ''].filter(Boolean).join(' · ');
    if (document.activeElement !== slider) {
      slider.value = String(Math.round(scale.toPos(day) * SLIDER_MAX));
    }
    for (const b of marks.querySelectorAll<HTMLElement>('button')) {
      const e = store.data.events[Number(b.dataset.i)];
      b.classList.toggle('on', store.selection?.kind === 'event' && store.selection.event === e);
    }
  };
  store.on('day', render);
  store.on('play', render);
  store.on('speed', render);
  store.on('myr', render);
  store.on('gyr', render);
  store.on('fgyr', render);
  store.on('select', () => {
    shown = '';
    render();
  });
  render();

  return { step, refresh: render };
}
