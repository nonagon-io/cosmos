import { dateOf } from './astro/ephemeris';
import type { SpaceEvent } from './data/schema';
import { t } from './i18n';
import type { Store } from './store';

/** When an event was, as a date, or in millions of years for one too long ago for a date. */
export function eventWhen(store: Store, e: SpaceEvent, short = false) {
  if (e.myr !== undefined) {
    return t.myr(e.myr);
  }
  const d = dateOf(store.eventDay(e));
  return short ? t.dateShort(d) : t.date(d);
}
