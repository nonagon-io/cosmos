// Writes a copy of the built index.html for every body, region and event, in Thai at /<id>/ and English at
// /en/<id>/, each with its own title, description, link preview and card text, plus the sitemap and a 404 page.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { bodyCategory, CATEGORIES, regionCategory } from '../src/categories.ts';
import { localize, type Translations } from '../src/data/localize.ts';
import { buildDataset, type Dataset } from '../src/data/schema.ts';
import { formats } from '../src/fmt.ts';
import { en } from '../src/i18n/en.ts';
import { th } from '../src/i18n/th.ts';
import { type Lang, routeUrl } from '../src/route.ts';

const SITE = 'https://cosmos.nonagon.info';
const root = join(import.meta.dirname, '..');
const dist = join(root, 'dist');
const dataDir = join(root, 'data');

const yamlIn = (dir: string) =>
  Object.fromEntries(
    readdirSync(dir)
      .filter((f) => f.endsWith('.yaml'))
      .map((f) => [f, readFileSync(join(dir, f), 'utf8')]),
  );
const raw = yamlIn(dataDir);
const tr: Translations = Object.fromEntries(
  Object.entries(yamlIn(join(dataDir, 'i18n', 'en'))).map(([f, text]) => [
    f.replace('.yaml', ''),
    parse(text) ?? {},
  ]),
);
const data: Record<Lang, Dataset> = { th: buildDataset(raw), en: localize(buildDataset(raw), tr) };
const dict = { th, en };

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// cut at a space so a Thai phrase or an English word isn't split
const clip = (s: string, max = 160) => {
  const flat = s.replace(/\s+/g, ' ').trim();
  if (flat.length <= max) {
    return flat;
  }
  const cut = flat.slice(0, max - 1);
  const sp = cut.lastIndexOf(' ');
  return `${(sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,.;:·]+$/, '')}…`;
};

// Facebook shows no picture on a link's first share unless it is told the size up front
function imageSize(file: string): [number, number] {
  const b = readFileSync(file);
  if (b.readUInt32BE(0) === 0x89504e47) {
    return [b.readUInt32BE(16), b.readUInt32BE(20)];
  }
  // JPEG: walk the segments to the start-of-frame
  let i = 2;
  while (i < b.length) {
    const marker = b[i + 1];
    const len = b.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
    }
    i += 2 + len;
  }
  throw new Error(`no image size in ${file}`);
}

interface Page {
  id: string | null;
  // the data files the page is built from, for the sitemap's lastmod
  files?: string[];
  name?: string;
  desc: string;
  image?: string;
  // what the card shows besides the description, kept in the page for search and for readers without WebGL
  kind?: string;
  rows?: [string, string][];
  notes?: string[];
  sources?: { title: string; url: string }[];
  wikidata?: string;
  photos?: string[];
  related?: string[];
  // the category page it is listed on, or for a category page the ids it lists
  category?: string;
  members?: string[];
  // ids whose view from npm run og could stand for this page, best first
  shots?: string[];
}

const AU_PER_LY = 63241.077;

function pages(lang: Lang): Page[] {
  const d = data[lang];
  const t = dict[lang];
  const f = formats(t);
  const photo = (r: Dataset['regions'][number]) =>
    (r.photos?.find((p) => p.kind === 'visible') ?? r.photos?.[0])?.file;
  const nameOf = new Map<string, string>([
    ...d.bodies.map((b) => [b.id, b.name] as const),
    ...d.regions.map((r) => [r.id, r.name] as const),
    ...d.events.map((e) => [e.id, e.title] as const),
  ]);
  const when = (e: Dataset['events'][number]) =>
    e.myr !== undefined ? t.myr(e.myr) : t.date(new Date(`${e.date}T00:00:00Z`));
  const eventsOn = (id: string) => d.events.filter((e) => e.focus === id).map((e) => e.id);
  // the model notes a region's card shows, whichever list it is in
  const modelNote = (id: string) =>
    [t.pulsarModels, t.quasarModels, t.clusterModels, t.planetaryModels, t.binaryModels, t.remnantModels]
      .map((m) => (m as Record<string, string>)[id])
      .find(Boolean);

  const bodyPage = (b: Dataset['bodies'][number]): Page => {
    const rows: [string, string][] = [];
    if (b.shape) {
      const dims = b.shape.axes.map((a) => a * 2);
      rows.push([t.size, dims[0] >= 2 ? t.dimensionsKm(dims) : t.dimensionsM(dims.map((x) => x * 1000))]);
    } else if (b.radius && b.kind !== 'spacecraft') {
      rows.push([t.radius, t.km(b.radius)]);
    }
    if (b.mass) {
      rows.push([t.mass, f.fmtMass(b.mass)]);
    }
    if (b.period) {
      rows.push([t.orbitPeriod, f.fmtPeriod(b.period)]);
    }
    if (b.rotation) {
      const days = Math.abs(b.rotation) / 24;
      rows.push([t.day, days < 2 ? t.hours(Math.abs(b.rotation)) : t.days(days)]);
    }
    if (b.moons) {
      rows.push([t.moons, `${b.moons}`]);
    }
    if (b.launch) {
      rows.push([t.launched, t.date(new Date(`${b.launch}T00:00:00Z`))]);
    }
    const parent = b.parent ? d.bodies.find((x) => x.id === b.parent) : undefined;
    return {
      id: b.id,
      files: ['bodies.yaml'],
      name: b.name,
      desc: b.desc ?? '',
      kind: parent && b.kind === 'moon' ? t.moonOf(parent.name) : t.kinds[b.kind],
      rows,
      sources: b.sources,
      wikidata: b.wikidata,
      category: bodyCategory(b),
      shots: [b.id, ...eventsOn(b.id)],
      related: [
        ...(parent ? [parent.id] : []),
        ...d.bodies.filter((x) => x.parent === b.id).map((x) => x.id),
        ...eventsOn(b.id),
      ],
    };
  };

  const regionPage = (r: Dataset['regions'][number]): Page => {
    const at = r.at;
    const rows: [string, string][] = at
      ? [
          [at.home ? t.distCentre : t.distSun, f.fmtDistance(at.ly * AU_PER_LY)],
          [t.size, f.fmtDistance(at.radius * 2 * AU_PER_LY)],
        ]
      : [[t.span, `${f.fmtDistance(r.inner ?? 0)} – ${f.fmtDistance(r.outer ?? 0)}`]];
    const note = modelNote(r.id);
    return {
      id: r.id,
      files: ['regions.yaml'],
      name: r.name,
      desc: r.desc ?? '',
      image: photo(r),
      shots: [r.id, ...eventsOn(r.id)],
      kind: at ? t.dsoKinds[at.type] : t.region,
      rows,
      notes: note ? [note] : [],
      sources: r.sources,
      wikidata: r.wikidata,
      category: regionCategory(r),
      photos: r.photos?.map((p) => `${t.photoKind[p.kind]} · ${p.by} ${p.year} · ${p.credit}`),
      related: eventsOn(r.id),
    };
  };

  const eventPage = (e: Dataset['events'][number]): Page => ({
    id: e.id,
    files: ['events.yaml'],
    name: e.title,
    desc: e.desc ?? '',
    kind: `${t.event} · ${when(e)}`,
    notes: e.uncertain ? [e.uncertain] : [],
    sources: e.sources,
    wikidata: e.wikidata,
    category: 'events',
    // an event's own view is often an empty sky on its date; what it happened to shows better
    shots: [e.focus, e.id],
    image: (() => {
      const r = d.regions.find((x) => x.id === e.focus);
      return r && photo(r);
    })(),
    related: [e.focus, ...d.events.filter((x) => x.focus === e.focus && x.id !== e.id).map((x) => x.id)],
  });

  const objects = [...d.bodies.map(bodyPage), ...d.regions.map(regionPage), ...d.events.map(eventPage)];
  for (const p of objects) {
    if (!p.category) {
      throw new Error(`"${p.id}" is in no category`);
    }
  }
  const categories = CATEGORIES.map((c): Page => {
    const members = objects.filter((p) => p.category === c);
    return {
      id: c,
      files: [...new Set(members.flatMap((p) => p.files ?? []))],
      name: t.categories[c].name,
      desc: t.categories[c].intro,
      members: members.map((p) => p.id as string),
    };
  });
  const all: Page[] = [{ id: null, desc: t.metaDesc }, ...categories, ...objects];
  // links only to objects that have pages of their own, under their names
  for (const p of all) {
    p.related = [...new Set(p.related?.filter((id) => nameOf.has(id)))];
  }
  return all;
}

// an id named like one of the site's own folders would overwrite or shadow it
const taken = new Set(readdirSync(dist).concat('en'));
const seen = new Set<string>();
for (const p of pages('th')) {
  if (p.id && (taken.has(p.id) || seen.has(p.id))) {
    throw new Error(`id "${p.id}" clashes with dist/${p.id} or another page`);
  }
  seen.add(p.id ?? '');
}

const template = readFileSync(join(dist, 'index.html'), 'utf8');

function ld(
  lang: Lang,
  p: Page,
  url: string,
  desc: string,
  image: string,
  nameOf: Map<string | null, string | undefined>,
) {
  const t = dict[lang];
  const home = SITE + routeUrl(lang, null);
  const crumbs = [
    { name: t.title, item: home },
    ...(p.category ? [{ name: t.categories[p.category].name, item: SITE + routeUrl(lang, p.category) }] : []),
    { name: p.name, item: url },
  ];
  const breadcrumb = {
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, ...c })),
  };
  if (p.members) {
    return {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: p.name,
      url,
      description: desc,
      inLanguage: lang,
      isPartOf: { '@type': 'WebSite', name: t.title, url: home },
      breadcrumb,
      mainEntity: {
        '@type': 'ItemList',
        numberOfItems: p.members.length,
        itemListElement: p.members.map((id, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name: nameOf.get(id),
          url: SITE + routeUrl(lang, id),
        })),
      },
    };
  }
  if (!p.id) {
    return {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: t.title,
      url,
      description: t.metaDesc,
      applicationCategory: 'EducationalApplication',
      inLanguage: ['th', 'en'],
      isAccessibleForFree: true,
      creator: { '@type': 'Organization', name: 'Nonagon Co., Ltd.', url: 'https://nonagon.info' },
    };
  }
  return {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: p.name,
    url,
    description: desc,
    inLanguage: lang,
    primaryImageOfPage: image,
    isPartOf: { '@type': 'WebSite', name: t.title, url: home },
    about: {
      '@type': 'Thing',
      name: p.name,
      description: desc,
      sameAs: p.wikidata ? `https://www.wikidata.org/wiki/${p.wikidata}` : undefined,
    },
    citation: p.sources?.map((s) => ({ '@type': 'CreativeWork', name: s.title, url: s.url })),
    breadcrumb,
  };
}

// a category shows its first member that has a picture
const pictureOf = (p: Page, byId: Map<string | null, Page>): string | undefined =>
  p.image
    ? `photos/${p.image}`
    : p.members
      ? p.members.map((id) => pictureOf(byId.get(id) as Page, byId)).find(Boolean)
      : (p.shots ?? []).map((id) => `og/${id}.jpg`).find((f) => existsSync(join(dist, f)));

function render(lang: Lang, p: Page, all: Page[], extraHead = '') {
  const t = dict[lang];
  const title = p.name ? `${p.name} · ${t.title}` : t.metaTitle;
  const desc = clip(p.desc || t.metaDesc);
  const url = SITE + routeUrl(lang, p.id);
  const imagePath = pictureOf(p, new Map(all.map((x) => [x.id, x]))) ?? 'og.png';
  const image = `${SITE}/${imagePath}`;
  const [iw, ih] = imageSize(join(dist, imagePath));
  const nameOf = new Map(all.map((x) => [x.id, x.name]));
  const head = [
    `<meta name="description" content="${esc(desc)}">`,
    `<link rel="canonical" href="${url}">`,
    `<link rel="alternate" hreflang="th" href="${SITE}${routeUrl('th', p.id)}">`,
    `<link rel="alternate" hreflang="en" href="${SITE}${routeUrl('en', p.id)}">`,
    `<link rel="alternate" hreflang="x-default" href="${SITE}${routeUrl('th', p.id)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="${esc(t.title)}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(desc)}">`,
    `<meta property="og:url" content="${url}">`,
    `<meta property="og:image" content="${image}">`,
    `<meta property="og:image:type" content="${imagePath.endsWith('.png') ? 'image/png' : 'image/jpeg'}">`,
    `<meta property="og:image:width" content="${iw}">`,
    `<meta property="og:image:height" content="${ih}">`,
    `<meta property="og:image:alt" content="${esc(p.name ?? t.metaTitle)}">`,
    `<meta property="og:locale" content="${lang === 'en' ? 'en_US' : 'th_TH'}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<script type="application/ld+json">${JSON.stringify(ld(lang, p, url, desc, image, nameOf)).replace(/</g, '\\u003c')}</script>`,
    extraHead,
  ]
    .filter(Boolean)
    .join('\n  ');
  const list = (head: string, items: string[]) =>
    items.length ? `<h3>${head}</h3><ul>${items.map((x) => `<li>${x}</li>`).join('')}</ul>` : '';
  const link = (id: string | null) =>
    `<a href="${routeUrl(lang, id)}">${esc((id ? nameOf.get(id) : t.title) ?? id ?? '')}</a>`;
  // the home page links every object, by category, so crawlers find them without running the app
  const links = p.id
    ? ''
    : all
        .filter((x) => x.members)
        .map((c) => list(link(c.id), (c.members ?? []).map(link)))
        .join('');
  const body = [
    p.id ? `<nav>${[null, ...(p.category ? [p.category] : [])].map(link).join(' › ')}</nav>` : '',
    p.kind ? `<p>${esc(p.kind)}</p>` : '',
    p.rows?.length
      ? `<dl>${p.rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`
      : '',
    ...(p.desc || t.metaDesc)
      .split('\n')
      .filter(Boolean)
      .map((x) => `<p>${esc(x)}</p>`),
    ...(p.notes ?? []).map((x) => `<p>${esc(x)}</p>`),
    p.members ? `<ul>${p.members.map((id) => `<li>${link(id)}</li>`).join('')}</ul>` : '',
    list(esc(t.photos), (p.photos ?? []).map(esc)),
    list(
      esc(t.sources),
      (p.sources ?? []).map((s) => `<a href="${esc(s.url)}" rel="noopener">${esc(s.title)}</a>`),
    ),
    list(esc(t.seeAlso), (p.related ?? []).map(link)),
  ].join('');
  const about = `<div id="about" class="sr-only"><h2>${esc(p.name ?? t.metaTitle)}</h2>${body}${links}</div>`;
  return template
    .replace('<html lang="th"', `<html lang="${lang}"`)
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`)
    .replace('</head>', `  ${head}\n</head>`)
    .replace(/<body>/, `<body>\n  ${about}`);
}

const write = (path: string, html: string) => {
  const dir = join(dist, path);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.html'), html);
};

const urls: string[] = [];
for (const lang of ['th', 'en'] as const) {
  const all = pages(lang);
  for (const p of all) {
    write(routeUrl(lang, p.id), render(lang, p, all));
    if (lang === 'th') {
      urls.push(
        ['th', 'en']
          .map(
            (l) => `<xhtml:link rel="alternate" hreflang="${l}" href="${SITE}${routeUrl(l as Lang, p.id)}"/>`,
          )
          .join(''),
      );
    }
  }
}
// GitHub Pages serves this for any path it has no file for; the app then falls back to the home page
writeFileSync(
  join(dist, '404.html'),
  render('th', pages('th')[0], [], '<meta name="robots" content="noindex">').replace(
    /<link rel="canonical"[^>]*>\n\s*/,
    '',
  ),
);

// the last commit to the page's data or its English translation; needs the full history in the checkout
const changed = new Map<string, string>();
const lastmod = (files: string[]) => {
  const paths = files.flatMap((f) => [`data/${f}`, `data/i18n/en/${f}`]);
  const key = paths.join();
  if (!changed.has(key)) {
    const out = execFileSync('git', ['log', '-1', '--format=%cI', '--', ...paths], {
      cwd: root,
      encoding: 'utf8',
    });
    changed.set(key, out.trim().slice(0, 10));
  }
  return changed.get(key);
};
const thPages = pages('th');
const ids = thPages.map((p) => p.id);
const mods = thPages.map((p) => lastmod(p.files ?? ['bodies.yaml', 'regions.yaml', 'events.yaml']));
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${ids
  .flatMap((id, i) =>
    (['th', 'en'] as const).map(
      (l) =>
        `  <url><loc>${SITE}${routeUrl(l, id)}</loc>${mods[i] ? `<lastmod>${mods[i]}</lastmod>` : ''}${urls[i]}</url>`,
    ),
  )
  .join('\n')}
</urlset>
`;
writeFileSync(join(dist, 'sitemap.xml'), sitemap);
console.log(`pages: ${ids.length * 2}, sitemap and 404 written`);
const dark = new Set<string>(JSON.parse(readFileSync(join(import.meta.dirname, 'og-dark.json'), 'utf8')));
const unshot = thPages.filter(
  (p) => p.id && !p.members && !p.image && !dark.has(p.id) && !existsSync(join(dist, 'og', `${p.id}.jpg`)),
);
if (unshot.length) {
  console.warn(`no preview picture yet (npm run og): ${unshot.map((p) => p.id).join(' ')}`);
}
