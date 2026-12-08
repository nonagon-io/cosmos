import { dateOf, KM_PER_AU } from './astro/ephemeris';
import { periodDays, type Vec } from './astro/kepler';
import type { Body, Region, SpaceEvent, View } from './data/schema';
import { setAttr, setHidden } from './dom';
import { dropdown } from './dropdown';
import { esc, escTitle, fmtDistance, fmtLightTime, fmtMass, fmtPeriod } from './format';
import { t } from './i18n';
import { appears, remnantGrowth } from './scene/historicsn';
import { M31_SYSTEM } from './scene/localgroup';
import type { IrPhoto } from './scene/nebulae';
import { AU_PER_LY } from './scene/stars';
import type { FuturePath, Layers, Store } from './store';

const FUTURE_CARDS = new Set(['milky-way', 'andromeda', 'triangulum', 'lmc']);

import { ScaleWheel } from './wheel';
import { eventWhen } from './when';

const EARTH_RADIUS_KM = 6378.137;

export interface Actions {
  goToBody(b: Body): void;
  centerOn(b: Body): void;
  centerOnRegion(r: Region): void;
  centerOnEvent(e: SpaceEvent): void;
  infrared(id: string, on?: boolean): boolean | null;
  infraredFromPhoto(id: string): IrPhoto | undefined;
  eyeFromPhoto(id: string): boolean;
  canChase(): boolean;
  chase(on?: boolean): boolean;
  goToRegion(r: Region): void;
  goToEvent(e: SpaceEvent): void;
  goToView(view: View): void;
  resolveView(view: View): View;
  ladder(): View[];
  positionOf(id: string): Vec | null;
  velocityOf(id: string): Vec | null;
  camera(): { focus: string; distance: number; madeUp: boolean };
  named(id: string): { e: number; q: number; pathEnd: number; pathStart: number } | null;
  craftCoastFrom(id: string): number | null;
}

// about 30 light years: past the nearest stars, where the catalogue's thinning starts to show
const FIELD_NOTE_AU = 2e6;
// past the measured stars, until the measured galaxies
const FIELD_NOTE_END_AU = 3e9;
const GALAXY_NOTE_AU = 2.2e12;
// near enough the microwave background's sphere to see it
const CMB_NOTE_AU = 2.4e15;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const hypot = (a: Vec, b: Vec = [0, 0, 0]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// ESA/Hubble, ESA/Webb, ESO and NOIRLab release their pictures under CC BY 4.0; NASA's are public domain
const ccBy = (url: string) =>
  /^https:\/\/(www\.)?(esahubble\.org|esawebb\.org|eso\.org|noirlab\.edu)\//.test(url);

const licenseLinks: [string, string][] = [
  ['CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/'],
  ['CC BY-SA 4.0', 'https://creativecommons.org/licenses/by-sa/4.0/'],
  ['CC0', 'https://creativecommons.org/publicdomain/zero/1.0/'],
];

const licenseTag = (name: string) => {
  const href = licenseLinks.find(([n]) => n === name)?.[1];
  return href ? `<a href="${href}" target="_blank" rel="noopener">${esc(name)}</a>` : esc(name);
};

export function setupUI(store: Store, act: Actions) {
  for (const input of document.querySelectorAll<HTMLInputElement>('[data-layer]')) {
    const k = input.dataset.layer as keyof Layers;
    input.checked = store.layers[k];
    input.addEventListener('change', () => store.setLayer(k, input.checked));
  }

  // the layer toggles fold into a dropdown under the filter button
  dropdown($('layers-btn'), $('layers'));

  // scale ladder
  const views = $('views');
  const renderStops = (list: View[]) => {
    views.innerHTML = list
      .map(
        (v, i) =>
          `<li><button type="button" data-v="${i}"><span>${esc(v.name)}</span><b>${fmtDistance(v.distance)}</b></button></li>`,
      )
      .join('');
    return [...views.querySelectorAll('b')];
  };
  const keyOf = (list: View[]) => list.map((v) => `${v.id}:${v.name}`).join();
  let stops = act.ladder();
  let stopsKey = keyOf(stops);
  let stopDistances = renderStops(stops);
  const wheel = new ScaleWheel(views, stops, (v) => act.goToView(v));
  // the stops change with what the camera is on: the Solar System's, a region's own, or one framing the region
  const resolveViews = () => {
    stops = act.ladder();
    const key = keyOf(stops);
    if (key !== stopsKey) {
      stopsKey = key;
      stopDistances = renderStops(stops);
      wheel.replace(stops, act.camera().distance);
    }
    wheel.views = stops;
    for (const [i, v] of wheel.views.entries()) {
      const text = fmtDistance(v.distance);
      if (stopDistances[i].textContent !== text) {
        stopDistances[i].textContent = text;
      }
    }
  };
  const cam = $('cam');
  const chaseBtn = $<HTMLButtonElement>('chase');
  const fieldNote = $<HTMLButtonElement>('field-note');
  const fieldText = fieldNote.querySelector('span') as HTMLElement;
  let noteFor = 'star-field';
  fieldNote.addEventListener('click', () => {
    const r = store.regionById.get(noteFor === 'made-up' ? 'star-field' : noteFor);
    if (r) {
      store.select({ kind: 'region', region: r });
    }
  });
  // facing the way a body travels only means something while time runs and carries it along its orbit
  const moving = () => store.playing && !store.deep;
  const toggleChase = () => {
    if (act.canChase() && moving()) {
      act.chase(!act.chase());
      chaseBtn.setAttribute('aria-pressed', String(act.chase()));
    }
  };
  chaseBtn.addEventListener('click', toggleChase);
  let lastCam = '';
  const centerName = $('center-now').querySelector('strong') as HTMLElement;
  const renderCamera = () => {
    const { focus, distance, madeUp } = act.camera();
    const name =
      store.onName(focus) ??
      store.bodyById.get(focus)?.name ??
      (focus.startsWith('region:') ? store.regionById.get(focus.slice(7))?.name : undefined) ??
      (focus.startsWith('view:')
        ? store.data.views.find((v) => `view:${v.id}` === focus)?.name
        : undefined) ??
      (focus === 'view:future-pair' ? t.futurePair : undefined) ??
      '';
    if (name !== centerName.textContent) {
      centerName.textContent = name;
    }
    // centring does nothing on what is already the centre, or on a region with no place of its own (the belts,
    // the Oort cloud and the whole-sky layers all sit around the Sun), so the button goes
    const centreBtn = body.querySelector<HTMLElement>('[data-center]');
    if (centreBtn) {
      setHidden(centreBtn, centreUseless(focus));
    }
    const text = `${t.camera}<strong>${fmtDistance(distance)}</strong>${esc(t.from(name))}`;
    if (text !== lastCam) {
      cam.innerHTML = text;
      lastCam = text;
    }
    // out among the stars, and again among the galaxies, say up front that the catalogue thins with distance
    const galaxies = distance > GALAXY_NOTE_AU;
    // and past the catalogue, that the stars round the camera are made up
    setHidden(fieldNote, !madeUp && !galaxies && (distance < FIELD_NOTE_AU || distance > FIELD_NOTE_END_AU));
    const note =
      distance > CMB_NOTE_AU ? 'cmb' : galaxies ? 'galaxy-field' : madeUp ? 'made-up' : 'star-field';
    if (noteFor !== note) {
      noteFor = note;
      fieldText.textContent =
        note === 'cmb' ? t.cmbNote : galaxies ? t.galaxyNote : madeUp ? t.madeUpNote : t.fieldNote;
    }
    const can = act.canChase();
    setHidden(chaseBtn, !can);
    if (chaseBtn.disabled !== !moving()) {
      chaseBtn.disabled = !moving();
    }
    if ((!can || !moving()) && act.chase()) {
      act.chase(false);
    }
    setAttr(chaseBtn, 'aria-pressed', String(act.chase()));
    // the stop nearest in log distance is the one we are at
    resolveViews();
    let best = -1;
    let bestD = 0.35;
    for (const [i, v] of wheel.views.entries()) {
      const d = Math.abs(Math.log10(distance / v.distance));
      const at = v.also || v.on ? `view:${v.id}` : v.focus;
      if (d < bestD && (at === focus || `region:${at}` === focus || v.focus === 'sun')) {
        best = i;
        bestD = d;
      }
    }
    for (const b of views.querySelectorAll<HTMLElement>('[data-v]')) {
      setAttr(b, 'aria-current', String(Number(b.dataset.v) === best));
    }
  };

  // info card
  const info = $('info');
  const body = $('info-body');
  const regionTarget = (id: string) => (store.regionById.get(id)?.at ? `region:${id}` : null);
  const centreTarget = (): string | null => {
    const s = store.selection;
    if (!s) {
      return null;
    }
    if (s.kind === 'body') {
      return s.body.id;
    }
    if (s.kind === 'region') {
      return regionTarget(s.region.id);
    }
    return store.bodyById.has(s.event.focus) ? s.event.focus : regionTarget(s.event.focus);
  };
  const centreUseless = (focus = act.camera().focus) => {
    const id = centreTarget();
    return !id || id === focus || id === store.regionFocus(focus);
  };
  // drawn already hidden when it would be, or it shows for a frame each time the card is redrawn
  const hideCentre = () => (centreUseless() ? ' hidden' : '');
  $('info-x').addEventListener('click', () => store.select(null));
  body.addEventListener('click', (e) => {
    const s = store.selection;
    if (s && (e.target as HTMLElement).closest('[data-center]')) {
      if (s.kind === 'body') {
        act.centerOn(s.body);
      } else if (s.kind === 'region') {
        act.centerOnRegion(s.region);
      } else {
        act.centerOnEvent(s.event);
      }
      return;
    }
    if ((e.target as HTMLElement).closest('[data-future]')) {
      const v = store.data.views.find((x) => x.id === 'local-group');
      if (v) {
        act.goToView(v);
      }
      store.setFuture(true);
      return;
    }
    const path = (e.target as HTMLElement).closest<HTMLElement>('[data-path]');
    if (path) {
      store.setFuturePath(path.dataset.path as FuturePath);
      return;
    }
    const ir = (e.target as HTMLElement).closest<HTMLElement>('[data-ir]');
    if (ir && s?.kind === 'region') {
      act.infrared(s.region.id, ir.dataset.ir === '1');
      renderSelection();
      return;
    }
    const go = (e.target as HTMLElement).closest<HTMLElement>('[data-go]');
    if (!go || !s) {
      return;
    }
    if (s.kind === 'body') {
      act.goToBody(s.body);
    } else if (s.kind === 'region') {
      act.goToRegion(s.region);
    } else {
      act.goToEvent(s.event);
    }
  });

  const live = { el: null as HTMLElement | null };

  const renderSelection = () => {
    const s = store.selection;
    info.hidden = !s;
    live.el = null;
    if (!s) {
      return;
    }
    if (s.kind === 'body') {
      body.innerHTML = bodyCard(s.body);
      live.el = body.querySelector('[data-live]');
      renderLive();
    } else if (s.kind === 'region') {
      body.innerHTML = regionCard(s.region);
    } else {
      body.innerHTML = eventCard(s.event);
    }
    body.scrollTop = 0;
  };

  const kindLine = (b: Body) => {
    const parent = b.parent ? store.bodyById.get(b.parent) : undefined;
    return parent && b.kind === 'moon' ? t.moonOf(parent.name) : t.kinds[b.kind];
  };

  const bodyCard = (b: Body) => {
    const rows: [string, string][] = [];
    if (b.shape) {
      const d = b.shape.axes.map((a) => a * 2);
      rows.push([t.size, d[0] >= 2 ? t.dimensionsKm(d) : t.dimensionsM(d.map((x) => x * 1000))]);
    } else if (b.radius && b.kind !== 'spacecraft') {
      rows.push([t.radius, t.km(b.radius)]);
    }
    if (b.mass) {
      rows.push([t.mass, fmtMass(b.mass)]);
    }
    const n = act.named(b.id);
    const period = b.period ?? (n && n.e < 1 ? periodDays(n.q / (1 - n.e)) : undefined);
    if (period) {
      rows.push([t.orbitPeriod, fmtPeriod(period)]);
    }
    if (b.rotation) {
      const days = Math.abs(b.rotation) / 24;
      const val = days < 2 ? t.hours(Math.abs(b.rotation)) : t.days(days);
      const note = b.shape?.tumble ? t.tumbling : b.rotation < 0 ? t.retrograde : '';
      rows.push([t.day, note ? `${val} <small>${note}</small>` : val]);
    }
    if (b.moons) {
      rows.push([t.moons, `${b.moons} <small>${t.moonsNote}</small>`]);
    }
    if (b.launch) {
      rows.push([t.launched, t.date(new Date(`${b.launch}T00:00:00Z`))]);
    }
    const notes: string[] = [];
    if (b.illustrated) {
      notes.push(t.illustrated);
    }
    if (b.shape) {
      notes.push(b.shape.guess ? t.guessShape : t.modelShape);
    }
    if (b.tail) {
      notes.push(t.tailModel);
    }
    if (b.unmapped) {
      notes.push(t.unmapped);
    }
    const sub = b.en !== b.name ? `<p class="sub">${esc(b.en)}</p>` : '<p class="sub"></p>';
    return `
      <header class="info-head"><p class="eyebrow kind"><i style="background:${b.color}"></i>${esc(kindLine(b))}</p>
      <h2>${escTitle(b.name)}</h2>${sub}</header>
      <dl data-live></dl>
      <dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
      ${clockNote('instant')}
      ${notes.map((x) => `<p class="note">${esc(x)}</p>`).join('')}
      ${(b.desc ?? '')
        .split('\n')
        .filter(Boolean)
        .map((x) => `<p>${esc(x)}</p>`)
        .join('')}
      <p class="note" data-note hidden></p>
      ${sourceRow(b.sources)}
      <div class="go-row"><button type="button" class="go" data-go>${t.goTo}</button><button type="button" class="go" data-center${hideCentre()} title="${esc(t.centerTip)}">${t.centerOn}</button></div>`;
  };

  const regionCard = (r: Region) => {
    const at = r.at;
    const rows = at
      ? `<dt>${at.home ? t.distCentre : t.distSun}</dt><dd>${at.ly <= 1 ? t.aroundUs : fmtDistance(at.ly * AU_PER_LY)}</dd><dt>${t.size}</dt><dd>${fmtDistance(at.radius * 2 * AU_PER_LY)}</dd>`
      : `<dt>${t.span}</dt><dd>${fmtDistance(r.inner ?? 0)} – ${fmtDistance(r.outer ?? 0)}<small>${esc(t.lightTime(fmtLightTime(r.outer ?? 0)))}</small></dd>`;
    return `
      <header class="info-head"><p class="eyebrow">${at ? t.dsoKinds[at.type] : t.region}${r.model ? ` · ${t.model}` : ''}</p>
      <h2>${escTitle(r.name)}</h2><p class="sub"></p></header>
      <dl>${rows}</dl>
      ${at ? clockNote('seen', at.home ? 0 : at.ly) : clockNote('instant')}
      ${store.future ? futureBox(r.id) : ''}
      <p class="note" data-young hidden></p>
      ${r.stars ? `<p class="note">${esc(t.starField)}</p>` : ''}
      ${r.galaxies ? `<p class="note">${esc(t.galaxyField)}</p>` : ''}
      ${at?.home ? `<p class="note">${esc(t.galaxyModel)}</p>` : ''}
      ${at?.type === 'blackhole' ? `<p class="note">${esc(t.blackholeModel)}</p>` : at?.type === 'pulsar' && t.pulsarModels[r.id] ? `<p class="note">${esc(t.pulsarModels[r.id])}</p>` : (at?.type === 'quasar' || at?.type === 'agn') && t.quasarModels[r.id] ? `<p class="note">${esc(t.quasarModels[r.id])}</p>` : at?.type === 'cluster' && t.clusterModels[r.id] ? `<p class="note">${esc(t.clusterModels[r.id])}</p>` : (at?.type === 'planetary' || at?.type === 'disk' || at?.type === 'star') && t.planetaryModels[r.id] ? `<p class="note">${esc(t.planetaryModels[r.id])}</p>` : at?.type === 'binary' && t.binaryModels[r.id] ? `<p class="note">${esc(t.binaryModels[r.id])}</p>` : t.remnantModels[r.id] ? `<p class="note">${esc(t.remnantModels[r.id])}</p>` : ''}
      ${r.id === 'bootes-void' ? `<p class="note">${esc(t.voidNote)}</p>` : at?.type === 'void' && t.voidNotes[r.id] ? `<p class="note">${esc(t.voidNotes[r.id])}</p>` : ''}
      ${at?.type === 'supercluster' ? `<p class="note">${esc(t.superNote)}</p>` : ''}
      ${at?.type === 'claimed' && t.claimNotes[r.id] ? `<p class="note">${esc(t.claimNotes[r.id])}</p>` : ''}
      ${M31_SYSTEM.has(r.id) ? `<p class="note">${esc(t.spiralModel)}</p>` : ''}
      ${at?.glow ? `<p class="note">${esc(t.nebulaGlow)}</p>` : ''}
      ${r.id === 'bootes-void' ? `<p class="note">${esc(t.voidEye)}</p>` : ''}
      ${r.catalog ? `<p class="note">${esc(t.catalogDensity)}</p><p class="note">${esc(t.catalogDrift)}</p>` : ''}
      ${r.id === 'oort-cloud' ? `<p class="note">${esc(t.oortDensity)}</p>` : ''}
      ${irRow(r)}
      ${photoRow(r)}
      <p>${esc(r.desc)}</p>
      ${store.future ? '' : futureBox(r.id)}
      ${sourceRow(r.sources)}
      <div class="go-row"><button type="button" class="go" data-go>${t.goTo}</button><button type="button" class="go" data-center${hideCentre()} title="${esc(t.centerTipPlace)}">${t.centerOn}</button></div>`;
  };

  // the galaxies on the Local Group's future: the way into it, and once there, the future chosen told
  const futureBox = (id: string) => {
    if (!FUTURE_CARDS.has(id)) {
      return '';
    }
    if (!store.future) {
      return `<div class="go-row future-row"><button type="button" class="go" data-future>${t.futureCard}</button></div>`;
    }
    const paths = (['likely', 'merge', 'miss'] as const)
      .map(
        (p) =>
          `<button type="button" data-path="${p}" aria-pressed="${p === store.futurePath}" title="${esc(t.futurePathTips[p])}">${t.futurePaths[p]}</button>`,
      )
      .join('');
    return `<div class="future-box"><div class="seg" role="group" aria-label="${esc(t.futurePath)}">${paths}</div>
      <p>${esc(t.futureStory[store.futurePath])}</p><p class="note">${esc(t.futureDots)}</p>
      <p class="note">${esc(t.futureStars)}</p>
      <p class="note">${esc(t.futureModel)}</p><p class="note">${esc(t.futureDwarfs)}</p>
      <p class="sources">${t.sources}: <a href="https://arxiv.org/abs/2408.00064" target="_blank" rel="noopener">Sawala et al. 2025 (Nature Astronomy)</a> · <a href="https://ui.adsabs.harvard.edu/abs/1972ApJ...178..623T/abstract" target="_blank" rel="noopener">Toomre &amp; Toomre 1972</a> · <a href="https://arxiv.org/abs/1205.6865" target="_blank" rel="noopener">van der Marel et al. 2012</a> · <a href="https://arxiv.org/abs/1809.09116" target="_blank" rel="noopener">Cautun et al. 2019</a> · <a href="https://arxiv.org/abs/2009.10726" target="_blank" rel="noopener">Vasiliev, Belokurov &amp; Erkal 2021</a> · <a href="https://arxiv.org/abs/2006.02929" target="_blank" rel="noopener">Vasiliev &amp; Belokurov 2020</a></p></div>`;
  };

  // which way the app counts time for what a card is on, folded away till asked for
  const clockNote = (how: 'seen' | 'instant' | 'happened', ly = 0) => {
    const lt = ly >= 2 ? t.clockYears(ly) : fmtLightTime(ly * AU_PER_LY);
    const more =
      how === 'instant'
        ? t.clockInstant
        : how === 'seen'
          ? t.clockSeen(` ${lt} `)
          : t.clockHappened(` ${lt} `);
    return `<details class="clock"><summary><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5"/><path d="M8 4.5V8l2.5 1.5"/></svg>${esc(t.timeKind[how])}</summary><p>${esc(more)}</p></details>`;
  };

  const sourceRow = (list: { title: string; url: string }[] | undefined) =>
    list?.length
      ? `<p class="sources">${t.sources}: ${list.map((x) => `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title)}</a>`).join(' · ')}</p>`
      : '';

  const photoRow = (r: Region) => {
    if (!r.photos?.length) {
      return '';
    }
    const items = r.photos
      .map(
        (p) => `
        <figure>
          <a href="${esc(p.url)}" target="_blank" rel="noopener"><img src="${import.meta.env.BASE_URL}photos/${esc(p.file)}" alt="${esc(`${r.name}, ${p.by} ${p.year}`)}" loading="lazy"></a>
          <figcaption>${esc(t.photoKind[p.kind])} · ${esc(p.by)} ${p.year}${p.part ? `<em>${esc(t.photoPart[p.part])}</em>` : ''}${p.mapped ? `<span class="mapped">${esc(t.photoMapped(p.mapped))}</span>` : ''}<small>${esc(p.credit)}${p.license ? ` · ${licenseTag(p.license)}` : ccBy(p.url) ? ` · ${licenseTag(t.photoLicense)}` : ''}</small></figcaption>
        </figure>`,
      )
      .join('');
    return `<div class="photos">${items}</div><p class="note">${esc(t.photoNote)}</p>`;
  };

  const irRow = (r: Region) => {
    const ir = act.infrared(r.id);
    if (ir === null) {
      return '';
    }
    const photo = act.infraredFromPhoto(r.id);
    const irNote = photo
      ? {
          pillars: t.webbNote,
          eagle: t.eagleIrNote,
          'north-america': t.naIrNote,
          webb: t.webbPhotoNote,
          spitzer: t.spitzerPhotoNote,
          other: t.otherIrPhotoNote,
        }[photo]
      : t.irNote;
    const eyeNotes: Partial<Record<IrPhoto, string>> = {
      pillars: t.pillarsEyeNote,
      eagle: t.eagleEyeNote,
      'north-america': t.naEyeNote,
    };
    const eyeNote = photo && eyeNotes[photo];
    const note = ir ? irNote : (eyeNote ?? (act.eyeFromPhoto(r.id) ? t.eyePhotoNote : t.eyeNote));
    return `
      <div class="seg ir-seg" role="group" aria-label="${esc(t.lightKind)}">
        <button type="button" data-ir="0" aria-pressed="${!ir}">${t.eyeLight}</button>
        <button type="button" data-ir="1" aria-pressed="${ir}">${photo === 'north-america' || photo === 'spitzer' ? t.spitzerLight : photo === 'other' ? t.photoIrLight : photo ? t.webbLight : t.irLight}</button>
      </div>
      <p class="note">${esc(note)}</p>`;
  };

  const eventClock = (e: SpaceEvent) => {
    const at = store.regionById.get(e.focus)?.at;
    if (!at || at.home) {
      return clockNote('instant');
    }
    return clockNote(e.clock === 'happened' ? 'happened' : 'seen', at.ly);
  };

  const eventCard = (e: SpaceEvent) => {
    const target = store.bodyById.get(e.focus);
    return `
      <header class="info-head"><p class="eyebrow">${t.event} · ${eventWhen(store, e)}</p>
      <h2>${escTitle(e.title)}</h2>
      <p class="sub">${target ? esc(target.name) : ''}</p></header>
      ${eventClock(e)}
      ${e.desc ? `<p>${esc(e.desc)}</p>` : ''}
      ${e.uncertain ? `<p class="note">${esc(e.uncertain)}</p>` : ''}
      ${sourceRow(e.sources)}
      <div class="go-row"><button type="button" class="go" data-go>${t.eventGo}</button><button type="button" class="go" data-center${hideCentre()} title="${esc(t.centerTipPlace)}">${t.centerOn}</button></div>`;
  };

  // replacing the rows under a resting mouse makes Chrome flick the cursor, so only write what changed
  const written = new WeakMap<HTMLElement, string>();
  const setLive = (html: string) => {
    if (live.el && written.get(live.el) !== html) {
      live.el.innerHTML = html;
      written.set(live.el, html);
    }
  };
  // distances and speed change every frame; refresh them a few times a second
  const renderLive = () => {
    const s = store.selection;
    if (!live.el || s?.kind !== 'body') {
      return;
    }
    const b = s.body;
    const p = act.positionOf(b.id);
    const note = body.querySelector<HTMLElement>('[data-note]');
    if (!p) {
      const ended = b.end && new Date(`${b.end}T23:59:59Z`) < dateOf(store.day);
      setLive(
        ended
          ? `<dt>${t.shownUntil}</dt><dd>${t.date(new Date(`${b.end}T00:00:00Z`))}</dd>`
          : b.launch
            ? `<dt>${t.launched}</dt><dd>${t.notLaunched}</dd>`
            : '',
      );
      return;
    }
    const rows: string[] = [];
    if (b.id !== 'sun') {
      const r = hypot(p);
      rows.push(
        `<dt>${t.distSun}</dt><dd>${fmtDistance(r)}<small>${esc(t.lightTime(fmtLightTime(r)))}</small></dd>`,
      );
    }
    const earth = act.positionOf('earth');
    if (earth && b.leo) {
      // what matters round Earth is the height and the speed over the ground below, not 30 km/s round the Sun
      rows.push(`<dt>${t.altitude}</dt><dd>${t.km(hypot(p, earth) * KM_PER_AU - EARTH_RADIUS_KM)}</dd>`);
      rows.push(
        `<dt>${t.speedEarth}</dt><dd>${t.kmps(Math.sqrt(398600.4418 / (EARTH_RADIUS_KM + b.leo.alt)))}</dd>`,
      );
      setLive(rows.join(''));
      return;
    }
    if (earth && b.id !== 'earth') {
      const r = hypot(p, earth);
      rows.push(
        `<dt>${t.distEarth}</dt><dd>${fmtDistance(r)}<small>${esc(t.lightTime(fmtLightTime(r)))}</small></dd>`,
      );
    }
    const v = b.id === 'sun' ? null : act.velocityOf(b.id);
    if (v) {
      rows.push(`<dt>${t.speedSun}</dt><dd>${t.kmps((hypot(v) * KM_PER_AU) / 86400)}</dd>`);
    }
    setLive(rows.join(''));
    if (note) {
      const coast = act.craftCoastFrom(b.id);
      const n = act.named(b.id);
      const jd = store.day + 2451545;
      let text = '';
      if (coast !== null && jd > coast) {
        text = t.coasting;
      } else if (n && (jd < n.pathStart || jd > n.pathEnd)) {
        text = t.twoBody;
      }
      if (note.textContent !== text) {
        note.textContent = text;
      }
      setHidden(note, !text);
    }
  };

  // a supernova's remnant on a date it was not yet there, or far smaller than modelled
  const renderYoung = () => {
    const s = store.selection;
    const el = body.querySelector<HTMLElement>('[data-young]');
    if (!el || s?.kind !== 'region') {
      return;
    }
    const id = s.region.id;
    const born = appears(id);
    const h = store.hole;
    const d = h.shown && h.id === id ? h.day : store.day;
    const year = dateOf(d).getUTCFullYear();
    const text =
      born === undefined
        ? ''
        : d < born
          ? t.remnantNotYet(year)
          : remnantGrowth(id, d) < 0.3
            ? t.remnantYoung(year)
            : '';
    if (el.textContent !== text) {
      el.textContent = text;
    }
    setHidden(el, !text);
  };

  store.on('select', renderSelection);
  store.on('future', renderSelection);
  store.on('futurePath', renderSelection);
  renderSelection();

  // notices for events crossed during playback
  const toast = $<HTMLButtonElement>('toast');
  let toastEvent: SpaceEvent | null = null;
  let toastTimer = 0;
  toast.addEventListener('click', () => {
    if (toastEvent) {
      act.goToEvent(toastEvent);
    }
    toast.hidden = true;
  });
  const showToast = (e: SpaceEvent) => {
    toastEvent = e;
    toast.innerHTML = `<b>${eventWhen(store, e, true)}</b>${esc(e.title)}`;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toast.hidden = true;
    }, 4500);
  };

  // panels above the timeline sit on its real height, which changes with wrapping
  const tl = document.querySelector<HTMLElement>('.timeline') as HTMLElement;
  const hc = document.getElementById('hole-clock') as HTMLElement;
  const bar = new ResizeObserver(() => {
    const h = Math.max(tl.offsetHeight, hc.offsetHeight);
    document.documentElement.style.setProperty('--tl-h', `${h}px`);
    // the room the bar takes with its gap, nothing when it is hidden, so a phone's info box can run to the bottom
    document.documentElement.style.setProperty('--tl-space', h ? `${h + 26}px` : '0px');
  });
  bar.observe(tl);
  bar.observe(hc);

  let acc = 0;
  return {
    showToast,
    toggleChase,
    tick(dt: number) {
      wheel.tick(dt, act.camera().distance);
      acc += dt;
      if (acc > 0.2) {
        acc = 0;
        renderLive();
        renderYoung();
        renderCamera();
      }
    },
  };
}
