// Takes each object's link-preview picture from the running dev server (npm run dev) into public/og/<id>.jpg.
// Regions with a real photo use that instead. A view that is too dark to show anything (a star as one dot) is
// listed in scripts/og-dark.json and left to the site's own picture. Only new ids are taken unless ids are given:
//   npm run og            # the missing ones
//   npm run og -- jupiter # just these, again
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { buildDataset } from '../src/data/schema.ts';

const BASE = process.env.OG_BASE ?? 'http://localhost:5173';
const root = join(import.meta.dirname, '..');
const out = join(root, 'public', 'og');
mkdirSync(out, { recursive: true });

const dataDir = join(root, 'data');
const d = buildDataset(
  Object.fromEntries(
    readdirSync(dataDir)
      .filter((f) => f.endsWith('.yaml'))
      .map((f) => [f, readFileSync(join(dataDir, f), 'utf8')]),
  ),
);
const all = [
  ...d.bodies.map((b) => b.id),
  ...d.regions.filter((r) => !r.photos?.length).map((r) => r.id),
  ...d.events.map((e) => e.id),
];
const darkFile = join(import.meta.dirname, 'og-dark.json');
const dark = new Set<string>(existsSync(darkFile) ? JSON.parse(readFileSync(darkFile, 'utf8')) : []);
const asked = process.argv.slice(2);
const ids = asked.length ? asked : all.filter((id) => !dark.has(id) && !existsSync(join(out, `${id}.jpg`)));

const DARK = 0.001;
const DIM = 0.004;

// the share of pixels bright enough to make out
async function litShare(b64: string) {
  const blob = await (await fetch(`data:image/jpeg;base64,${b64}`)).blob();
  const bmp = await createImageBitmap(blob);
  const ctx = new OffscreenCanvas(bmp.width, bmp.height).getContext(
    '2d',
  ) as OffscreenCanvasRenderingContext2D;
  ctx.drawImage(bmp, 0, 0);
  const px = ctx.getImageData(0, 0, bmp.width, bmp.height).data;
  let n = 0;
  for (let i = 0; i < px.length; i += 4) {
    if (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2] > 60) {
      n++;
    }
  }
  return n / (px.length / 4);
}

const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
const failed: string[] = [];
for (const [i, id] of ids.entries()) {
  try {
    await page.goto(`${BASE}/en/${id}/`);
    await page.waitForFunction(() => !document.documentElement.classList.contains('booting'), null, {
      timeout: 60000,
    });
    await page.evaluate(() => {
      const orbits = document.querySelector<HTMLInputElement>('input[data-layer=orbits]');
      if (orbits) {
        orbits.checked = false;
        orbits.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    // labels are left out so one picture serves both languages
    await page.addStyleTag({ content: 'body > :not(#view):not(#haze) { visibility: hidden !important; }' });
    // the longest flight is 6.5 s, and textures finish loading after
    await page.waitForTimeout(10000);
    const shoot = async () => {
      const jpg = await page.screenshot({ type: 'jpeg', quality: 82 });
      return { jpg, lit: await page.evaluate(litShare, jpg.toString('base64')) };
    };
    let shot = await shoot();
    // a star or a far cluster shows as a dot from where the app stops: come closer, but not into its face
    await page.mouse.move(600, 315);
    for (let step = 0; shot.lit < DIM && step < 7; step++) {
      for (let k = 0; k < 2; k++) {
        await page.mouse.wheel(0, -300);
        await page.waitForTimeout(80);
      }
      await page.waitForTimeout(1500);
      const next = await shoot();
      if (next.lit > 0.6) {
        break;
      }
      shot = next;
    }
    const lit = shot.lit;
    if (lit < DARK) {
      dark.add(id);
      rmSync(join(out, `${id}.jpg`), { force: true });
    } else {
      dark.delete(id);
      writeFileSync(join(out, `${id}.jpg`), shot.jpg);
    }
    console.log(`${i + 1}/${ids.length} ${id}${lit < DARK ? ' (too dark)' : ''}`);
  } catch (e) {
    failed.push(id);
    console.error(`${id}: ${(e as Error).message}`);
  }
}
await browser.close();
writeFileSync(darkFile, `${JSON.stringify([...dark].sort(), null, 2)}\n`);
if (failed.length) {
  console.error(`failed: ${failed.join(' ')}`);
  process.exit(1);
}
