// Chrome re-picks the mouse cursor after any DOM write, even one that changes nothing, and with writes every
// frame the cursor over a link flicks to the arrow as the mouse moves; per-frame code writes through these
export const setAttr = (el: Element, name: string, value: string) => {
  if (el.getAttribute(name) !== value) {
    el.setAttribute(name, value);
  }
};

export const setHidden = (el: HTMLElement, hidden: boolean) => {
  if (el.hidden !== hidden) {
    el.hidden = hidden;
  }
};

export const setText = (el: HTMLElement, text: string) => {
  if (el.textContent !== text) {
    el.textContent = text;
  }
};
