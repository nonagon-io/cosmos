import { setHidden } from '../dom';

export interface LabelEntry {
  id: string;
  text: string;
  x: number;
  y: number;
  priority: number;
  color: string;
  className: string;
  /** px to the right of the point where the text starts */
  offset: number;
}

const HEIGHT = 16;
// the page's panels, which labels keep out from under
const BLOCKERS = '.panel:not([hidden]), .brand';

/** DOM labels placed in screen space, highest priority first, skipping any that would overlap. */
export class Labels {
  private readonly els = new Map<string, HTMLButtonElement>();
  private blockers: [number, number, number, number][] = [];
  private blockersAt = 0;

  constructor(
    private readonly root: HTMLElement,
    onClick: (id: string) => void,
  ) {
    root.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-id]');
      if (el?.dataset.id) {
        onClick(el.dataset.id);
      }
    });
  }

  render(entries: LabelEntry[]) {
    entries.sort((a, b) => b.priority - a.priority);
    // panels open, close and resize now and then; reading their boxes a few times a second is plenty
    const now = performance.now();
    if (now - this.blockersAt > 250) {
      this.blockersAt = now;
      this.blockers = [...document.querySelectorAll<HTMLElement>(BLOCKERS)]
        .map((el) => el.getBoundingClientRect())
        .filter((r) => r.width > 0 && r.height > 0)
        .map((r) => [r.left, r.top, r.right, r.bottom]);
    }
    const placed: [number, number, number, number][] = [...this.blockers];
    const shown = new Set<string>();
    for (const e of entries) {
      const w = e.text.length * 6.6 + 8;
      const x0 = e.x + e.offset;
      const y0 = e.y - HEIGHT / 2;
      const box: [number, number, number, number] = [x0 - 2, y0 - 1, x0 + w + 2, y0 + HEIGHT + 1];
      const off = box[0] < 0 || box[1] < 0 || box[2] > innerWidth || box[3] > innerHeight;
      if (off || placed.some((p) => box[0] < p[2] && box[2] > p[0] && box[1] < p[3] && box[3] > p[1])) {
        continue;
      }
      placed.push(box);
      shown.add(e.id);
      let el = this.els.get(e.id);
      if (!el) {
        el = document.createElement('button');
        el.type = 'button';
        el.dataset.id = e.id;
        this.root.append(el);
        this.els.set(e.id, el);
      }
      if (el.textContent !== e.text) {
        el.textContent = e.text;
      }
      const cls = `label ${e.className}`;
      if (el.className !== cls) {
        el.className = cls;
      }
      if (el.style.getPropertyValue('--c') !== e.color) {
        el.style.setProperty('--c', e.color);
      }
      const tr = `translate(${Math.round(x0)}px, ${Math.round(y0)}px)`;
      if (el.style.transform !== tr) {
        el.style.transform = tr;
      }
      setHidden(el, false);
    }
    for (const [id, el] of this.els) {
      if (!shown.has(id)) {
        setHidden(el, true);
      }
    }
  }
}
