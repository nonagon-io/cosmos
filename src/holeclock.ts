import { dateOf, dayOf } from './astro/ephemeris';
import { setAttr, setHidden, setText } from './dom';
import { esc } from './format';
import { t } from './i18n';
import { MERGER_DAY, MERGER_END_S, mergerRate } from './scene/gw170817';
import { remnantOf } from './scene/historicsn';
import { LIGHT_CURVES } from './scene/lightcurves';
import { clockSpeeds, type Store } from './store';
import { DayScale } from './timeline';

// The merger's slider runs on a log scale either side of the merger, from 100 seconds before, when LIGO started
// to hear it, to ten years after, so that both the last second and the months of the afterglow have room
const T0 = 1e-3;
const pos = (s: number) => Math.sign(s) * Math.log10(1 + Math.abs(s) / T0);
const LO = pos(-100);
const HI = pos(MERGER_END_S);
const fracOf = (s: number) => (pos(Math.min(Math.max(s, -100), MERGER_END_S)) - LO) / (HI - LO);
const secondsAt = (f: number) => {
  const v = LO + f * (HI - LO);
  return Math.sign(v) * T0 * (10 ** Math.abs(v) - 1);
};
// seconds from the merger: the GRB from Abbott et al. 2017, the collapse from Gill et al. 2019, the kilonova's
// discovery at 23:33 UT from Coulter et al. 2017, the afterglow's peak from Mooley et al. 2018
const MARKS = [
  ['heard', -100],
  ['merge', 0],
  ['collapse', 0.98],
  ['gamma', 1.74],
  ['found', 10.87 * 3600],
  ['afterglow', 150 * 86400],
] as const;
// the merger's own pin is labelled, so its tick is not; the ones marked minor give way on a phone
// where the thumb's centre is at that moment: it runs 7px short of either end of the track
const at = (s: number) => `calc(7px + ${fracOf(s).toFixed(4)} * (100% - 14px))`;

const TICKS = [-100, -1, 0, 1, 3600, 86400, 30.44 * 86400, MERGER_END_S];
const MINOR = new Set([-1, 3600, 30.44 * 86400]);

const PLAY = '<path d="M2 1l9 5-9 5z" fill="currentColor"/>';
const PAUSE = '<path d="M2 1h3v10H2zM7 1h3v10H7z" fill="currentColor"/>';

/** The play control for a black hole or a pulsar, which runs what is round it on a clock of its own. */
export function setupHoleClock(store: Store) {
  const panel = document.getElementById('hole-clock') as HTMLElement;
  const play = panel.querySelector<HTMLButtonElement>('.btn') as HTMLButtonElement;
  const speeds = panel.querySelector<HTMLElement>('.seg') as HTMLElement;
  const main = panel.querySelector<HTMLElement>('strong') as HTMLElement;
  const alt = panel.querySelector<HTMLElement>('.date span') as HTMLElement;
  const title = panel.querySelector<HTMLElement>('.hole-title') as HTMLElement;

  const track = panel.querySelector<HTMLElement>('.m-track') as HTMLElement;
  const slider = track.querySelector<HTMLInputElement>('.m-slider') as HTMLInputElement;
  (track.querySelector('.m-marks') as HTMLElement).innerHTML = MARKS.map(
    ([k, s]) =>
      `<button type="button" class="${k === 'merge' ? 'big' : ''}" data-s="${s}" title="${t.mergerMarks[k]}" aria-label="${t.mergerMarks[k]}" style="left:${at(s)}">${k === 'merge' ? `<span>${t.mergerMarks[k]}</span>` : ''}</button>`,
  ).join('');
  (track.querySelector('.m-ticks') as HTMLElement).innerHTML = TICKS.map((s, i) =>
    s === 0
      ? ''
      : `<span class="${MINOR.has(s) ? 'minor' : ''}${i === 0 ? ' first' : ''}${i === TICKS.length - 1 ? ' last' : ''}" style="left:${at(s)}">${t.mergerTicks[i]}</span>`,
  ).join('');
  track.querySelector('.m-marks')?.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (b) {
      const s = Number(b.dataset.s);
      store.setHole({ day: MERGER_DAY + s / 86400, playing: false, speedIndex: 0, follow: true });
    }
  });
  // held while the thumb is pressed, not between input and change: let go where it started and no change comes,
  // which would leave the thumb stuck while the clock plays on
  let dragging = false;
  slider.addEventListener('pointerdown', () => {
    dragging = true;
  });
  const release = () => {
    dragging = false;
  };
  addEventListener('pointerup', release);
  addEventListener('pointercancel', release);
  slider.addEventListener('blur', release);
  slider.addEventListener('input', () => {
    const s = secondsAt(Number(slider.value) / 10000);
    store.setHole({ day: MERGER_DAY + s / 86400, playing: false, speedIndex: 0, follow: true });
  });

  // every other clock has the timeline's years to move along: dragging it moves the timeline's date too
  const years = panel.querySelector<HTMLElement>('.y-track') as HTMLElement;
  const ySlider = years.querySelector<HTMLInputElement>('.m-slider') as HTMLInputElement;
  const scale = new DayScale(store.data.timeline.scale);
  const yAt = (day: number) => `calc(7px + ${scale.toPos(day).toFixed(4)} * (100% - 14px))`;
  // the centuries before 1900 are squeezed into the first few per cent: only the first year is labelled there
  const yTicks = store.data.timeline.ticks.filter(
    (y, i, all) => i === 0 || i === all.length - 1 || y === 1950 || y === 2000,
  );
  (years.querySelector('.m-ticks') as HTMLElement).innerHTML = yTicks
    .map(
      (y, i) =>
        `<span class="${i === 0 ? 'first' : ''}${i === yTicks.length - 1 ? ' last' : ''}" style="left:${yAt(dayOf(new Date(Date.UTC(y, 0, 1))))}">${y}</span>`,
    )
    .join('');
  const yMarks = years.querySelector('.m-marks') as HTMLElement;
  let marksFor = '';
  const setYear = (day: number) => {
    store.setDay(day);
    store.setHole({ day, playing: false });
  };
  yMarks.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (b) {
      setYear(Number(b.dataset.d));
    }
  });
  let yDragging = false;
  ySlider.addEventListener('pointerdown', () => {
    yDragging = true;
  });
  const yRelease = () => {
    yDragging = false;
  };
  addEventListener('pointerup', yRelease);
  addEventListener('pointercancel', yRelease);
  ySlider.addEventListener('blur', yRelease);
  ySlider.addEventListener('input', () => setYear(scale.toDay(Number(ySlider.value) / 10000)));

  let kind = '';
  speeds.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (b) {
      store.setHole({ speedIndex: Number(b.dataset.s), playing: true });
    }
  });
  play.addEventListener('click', () =>
    store.setHole({
      playing: !store.hole.playing,
      ...(store.hole.kind === 'merger' ? { follow: true } : {}),
    }),
  );
  panel
    .querySelector('.ghost-btn')
    ?.addEventListener('click', () => store.setHole({ day: dayOf(new Date()) }));

  // a star whose light changes: its light curve round the clock's time, which sits in the middle, the curve
  // sliding past as the clock runs; brighter is up, as magnitudes run the other way
  const lc = panel.querySelector<HTMLElement>('.lc') as HTMLElement;
  const lcLine = lc.querySelector('.lc-line') as SVGPathElement;
  const lcDot = lc.querySelector<HTMLElement>('.lc-dot') as HTMLElement;
  const lcSvg = lc.querySelector('svg') as SVGSVGElement;
  let lcFor = '';
  let lo = 0;
  let hi = 1;
  const drawCurve = () => {
    const h = store.hole;
    const c = h.shown ? LIGHT_CURVES[h.id] : undefined;
    setHidden(lc, !c);
    if (!c) {
      return;
    }
    const span = c.period * 1.25;
    if (lcFor !== h.id) {
      lcFor = h.id;
      lo = c.range?.[0] ?? Number.POSITIVE_INFINITY;
      hi = c.range?.[1] ?? Number.NEGATIVE_INFINITY;
      for (let i = 0; i <= 2000 && !c.range; i++) {
        const m = c.mag((i / 2000) * c.period);
        lo = Math.min(lo, m);
        hi = Math.max(hi, m);
      }
      const pad = (hi - lo) * 0.12;
      lo -= pad;
      hi += pad;
      setText(
        lc.querySelector('figcaption') as HTMLElement,
        c.measured ? t.lightCurveMeasured : t.lightCurve,
      );
      setText(lc.querySelector('.lc-top') as HTMLElement, (lo + pad).toFixed(1));
      setText(lc.querySelector('.lc-bottom') as HTMLElement, (hi - pad).toFixed(1));
      setText(lc.querySelector('.lc-left') as HTMLElement, t.daysAgo(span));
      setText(lc.querySelector('.lc-mid') as HTMLElement, t.lightNow);
      setText(lc.querySelector('.lc-right') as HTMLElement, t.daysAhead(span));
    }
    const y = (m: number) => ((m - lo) / (hi - lo)) * 80;
    // a gap where nothing was measured breaks the line
    const pts: string[] = [];
    let pen = false;
    for (let i = 0; i <= 280; i++) {
      const x = i * 2;
      const m = c.mag(h.day + ((x - 280) / 280) * span);
      if (Number.isNaN(m)) {
        pen = false;
        continue;
      }
      pts.push(`${pen ? 'L' : 'M'}${x} ${y(m).toFixed(2)}`);
      pen = true;
    }
    lcLine.setAttribute('d', pts.join(''));
    const now = c.mag(h.day);
    setHidden(lcDot, Number.isNaN(now));
    if (!Number.isNaN(now)) {
      lcDot.style.top = `${18 + (y(now) / 80) * lcSvg.clientHeight}px`;
      lcDot.textContent = now.toFixed(2);
    }
  };

  let last = '';
  let playing: boolean | undefined;
  const render = () => {
    const h = store.hole;
    setHidden(panel, !h.shown);
    drawCurve();
    if (!h.shown) {
      return;
    }
    const d = dateOf(h.day);
    if (h.kind !== kind) {
      kind = h.kind;
      const names =
        h.kind === 'pulsar'
          ? t.pulsarSpeeds
          : h.kind === 'eclipse'
            ? t.eclipseSpeeds
            : h.kind === 'giant'
              ? t.giantSpeeds
              : h.kind === 'binary'
                ? t.binarySpeeds
                : h.kind === 'orbit'
                  ? t.orbitSpeeds
                  : h.kind === 'merger'
                    ? t.mergerSpeeds
                    : h.kind === 'disk'
                      ? t.diskSpeeds
                      : t.holeSpeeds;
      speeds.innerHTML = names.map((s, i) => `<button type="button" data-s="${i}">${s}</button>`).join('');
    }
    setHidden(track, h.kind !== 'merger');
    setHidden(years, h.kind === 'merger');
    if (h.kind !== 'merger') {
      if (marksFor !== h.id) {
        marksFor = h.id;
        const about = new Set([h.id, remnantOf(h.id)]);
        yMarks.innerHTML = store.data.events
          .filter((e) => e.date && about.has(e.focus))
          .map((e) => {
            const day = store.eventDay(e);
            return `<button type="button" data-d="${day}" title="${esc(e.title)}" aria-label="${esc(e.title)}" style="left:${yAt(day)}"></button>`;
          })
          .join('');
      }
      if (!yDragging) {
        ySlider.value = String(Math.round(scale.toPos(h.day) * 10000));
      }
    }
    if (h.kind === 'merger' && !dragging) {
      slider.value = String(Math.round(fracOf((h.day - MERGER_DAY) * 86400) * 10000));
    }
    const speed =
      h.kind === 'merger' && h.speedIndex === 0
        ? mergerRate((h.day - MERGER_DAY) * 86400) / 86400
        : clockSpeeds(h.kind)[h.speedIndex];
    // while it runs a month a second or faster the day only flickers past, and a year a second the month too
    const date = !h.playing
      ? t.date(d)
      : speed >= 365
        ? t.yearOnly(d.getUTCFullYear())
        : speed >= 30
          ? t.monthYear(d)
          : t.date(d);
    const slow = !h.playing || speed <= 1;
    // a pulsar turns in hundredths of a second, so its clock runs to the millisecond, till its orbit is played fast
    const ms = h.kind === 'pulsar' || ((h.kind === 'binary' || h.kind === 'merger') && speed <= 1 / 86400);
    const time = ms ? `${d.toISOString().slice(11, 23)} UTC` : t.clock(d);
    const text = `${h.id}${h.playing}${h.speedIndex}${date}${slow || ms ? time : ''}`;
    if (text === last) {
      return;
    }
    last = text;
    const r = store.regionById.get(h.id);
    const name =
      h.kind === 'merger' && r
        ? t.mergerClock(r.name)
        : r?.at && r.at.type !== 'blackhole'
          ? t.quasarClock(r.name)
          : t.holeClock;
    setText(title, name);
    setAttr(panel, 'aria-label', name);
    if (playing !== h.playing) {
      playing = h.playing;
      play.innerHTML = `<svg viewBox="0 0 12 12" aria-hidden="true">${h.playing ? PAUSE : PLAY}</svg><span>${h.playing ? t.pause : t.play}</span>`;
    }
    for (const b of speeds.querySelectorAll<HTMLButtonElement>('button')) {
      setAttr(b, 'aria-pressed', String(Number(b.dataset.s) === h.speedIndex));
    }
    setText(main, date);
    setText(alt, slow || ms ? time : '');
  };
  store.on('hole', render);
  render();
}
