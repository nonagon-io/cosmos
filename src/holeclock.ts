import { dateOf, dayOf } from './astro/ephemeris';
import { setAttr, setHidden, setText } from './dom';
import { t } from './i18n';
import { clockSpeeds, type Store } from './store';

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

  let kind = '';
  speeds.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (b) {
      store.setHole({ speedIndex: Number(b.dataset.s), playing: true });
    }
  });
  play.addEventListener('click', () => store.setHole({ playing: !store.hole.playing }));
  panel
    .querySelector('.ghost-btn')
    ?.addEventListener('click', () => store.setHole({ day: dayOf(new Date()) }));

  let last = '';
  let playing: boolean | undefined;
  const render = () => {
    const h = store.hole;
    setHidden(panel, !h.shown);
    if (!h.shown) {
      return;
    }
    const d = dateOf(h.day);
    if (h.kind !== kind) {
      kind = h.kind;
      const names =
        h.kind === 'pulsar'
          ? t.pulsarSpeeds
          : h.kind === 'binary'
            ? t.binarySpeeds
            : h.kind === 'orbit'
              ? t.orbitSpeeds
              : h.kind === 'merger'
                ? t.mergerSpeeds
                : t.holeSpeeds;
      speeds.innerHTML = names.map((s, i) => `<button type="button" data-s="${i}">${s}</button>`).join('');
    }
    const speed = clockSpeeds(h.kind)[h.speedIndex];
    // a year a second or faster the day and month only flicker past; the year is all that can be read
    const date = speed >= 365 ? t.yearOnly(d.getUTCFullYear()) : t.date(d);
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
    const name = r?.at && r.at.type !== 'blackhole' ? t.quasarClock(r.name) : t.holeClock;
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
