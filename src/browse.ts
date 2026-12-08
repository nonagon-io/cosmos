import { bodyCategory, CATEGORIES, type Category, regionCategory } from './categories';
import { esc } from './format';
import { t } from './i18n';
import type { Hit } from './search';
import type { Store } from './store';
import { eventWhen } from './when';

interface Tab {
  key: Category;
  // items, under optional subheadings
  groups: { title?: string; hits: Hit[] }[];
}

/** A button by the search that opens everything there is to visit, by category; returns a way to open it at one. */
export function setupBrowse(store: Store, choose: (h: Hit) => void) {
  const { bodies, regions, events } = store.data;
  const hits = (c: Category): Hit[] => [
    ...bodies.filter((b) => bodyCategory(b) === c).map((b): Hit => ({ kind: 'body', item: b })),
    ...regions.filter((r) => regionCategory(r) === c).map((r): Hit => ({ kind: 'region', item: r })),
  ];
  const parents = bodies.filter((b) => bodies.some((m) => m.kind === 'moon' && m.parent === b.id));

  const cats: Tab[] = CATEGORIES.map((key): Tab => {
    if (key === 'moons') {
      return {
        key,
        groups: parents.map((p) => ({
          title: t.moonOf(p.name),
          hits: bodies
            .filter((m) => m.kind === 'moon' && m.parent === p.id)
            .map((m): Hit => ({ kind: 'body', item: m })),
        })),
      };
    }
    if (key === 'events') {
      return {
        key,
        groups: [
          {
            hits: [...events]
              .sort((a, b) => store.eventDay(a) - store.eventDay(b))
              .map((e): Hit => ({ kind: 'event', item: e })),
          },
        ],
      };
    }
    return { key, groups: [{ hits: hits(key) }] };
  }).filter((c) => c.groups.some((g) => g.hits.length));

  const dialog = document.getElementById('browse') as HTMLDialogElement;
  const tabs = dialog.querySelector('.browse-tabs') as HTMLElement;
  const list = dialog.querySelector('.browse-list') as HTMLElement;
  let current = 0;
  let shown: Hit[] = [];

  const count = (c: Tab) => c.groups.reduce((n, g) => n + g.hits.length, 0);
  const item = (h: Hit) => {
    const i = shown.push(h) - 1;
    if (h.kind === 'body') {
      const b = h.item;
      return `<button type="button" data-i="${i}"><i style="background:${b.color}"></i><span>${esc(b.name)}</span><small>${b.en !== b.name ? esc(b.en) : ''}</small></button>`;
    }
    if (h.kind === 'region') {
      const r = h.item;
      return `<button type="button" data-i="${i}"><i style="background:var(--label-region)"></i><span>${esc(r.name)}</span><small>${r.en !== r.name ? esc(r.en) : ''}</small></button>`;
    }
    const e = h.item;
    return `<button type="button" data-i="${i}"><i style="background:var(--accent)"></i><span>${esc(e.title)}</span><small>${eventWhen(store, e, true)}</small></button>`;
  };

  const render = () => {
    tabs.innerHTML = cats
      .map(
        (c, i) =>
          `<button type="button" role="tab" data-c="${i}" aria-selected="${i === current}">${esc(t.categories[c.key].name)}<small>${count(c)}</small></button>`,
      )
      .join('');
    shown = [];
    list.innerHTML = `<p class="browse-intro">${esc(t.categories[cats[current].key].intro)}</p>${cats[
      current
    ].groups
      .map(
        (g) =>
          `${g.title ? `<h3>${esc(g.title)}</h3>` : ''}<div class="browse-items">${g.hits.map(item).join('')}</div>`,
      )
      .join('')}`;
    list.scrollTop = 0;
  };

  tabs.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-c]');
    if (b) {
      current = Number(b.dataset.c);
      render();
    }
  });
  list.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-i]');
    const h = b ? shown[Number(b.dataset.i)] : undefined;
    if (h) {
      dialog.close();
      choose(h);
    }
  });
  // a click on the backdrop lands on the dialog itself
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) {
      dialog.close();
    }
  });
  dialog.querySelector('.close')?.addEventListener('click', () => dialog.close());
  const open = (key?: Category) => {
    const i = cats.findIndex((c) => c.key === key);
    if (i >= 0) {
      current = i;
    }
    render();
    dialog.showModal();
  };
  document.getElementById('browse-btn')?.addEventListener('click', () => open());
  return open;
}
