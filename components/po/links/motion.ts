/** Animations that remember themselves. Asking the browser what is running makes it work out every style first, so
    nothing here asks: reads happen together, then writes, and the first frame comes straight after the press. */
const live = new WeakMap<Element, Set<Animation>>();

export function play(
  el: Element,
  frames: Keyframe[],
  timing: number | KeyframeAnimationOptions,
) {
  const a = el.animate(frames, timing);
  let set = live.get(el);
  if (!set) live.set(el, (set = new Set()));
  set.add(a);
  const drop = () => set.delete(a);
  /* One that holds its last frame is still in charge after it has finished. */
  const holds = /both|forwards/.test(a.effect?.getTiming().fill ?? '');
  if (!holds) a.addEventListener('finish', drop);
  a.addEventListener('cancel', drop);
  return a;
}
export const moving = (el: Element) => !!live.get(el)?.size;
export function stop(...all: (Element | null | undefined)[]) {
  for (const el of all) {
    const set = el && live.get(el);
    if (!set) continue;
    for (const a of [...set]) a.cancel();
    set.clear();
  }
}
/** Work nobody is waiting for: after the frame that answers the press. */
export const afterPaint = (fn: () => void) =>
  requestAnimationFrame(() => setTimeout(fn));

/** A picture of what is about to go, so a change never cuts: it stays where it was while something else takes it away. */
export function ghostOf(el: HTMLElement | null, into: HTMLElement | null) {
  if (!el || !into) return null;
  const a = el.getBoundingClientRect();
  const copy = el.cloneNode(true) as HTMLElement;
  copy.inert = true;
  copy.ariaHidden = 'true';
  copy.classList.add('lrs-ghost');
  for (const x of copy.querySelectorAll('[id]')) x.removeAttribute('id');
  /* A copied choice with the same name would take the mark off the real one. */
  for (const x of copy.querySelectorAll('[name]')) x.removeAttribute('name');
  return (frames: Keyframe[], timing: KeyframeAnimationOptions) => {
    const b = into.getBoundingClientRect();
    Object.assign(copy.style, {
      left: `${a.left - b.left}px`,
      top: `${a.top - b.top}px`,
      width: `${a.width}px`,
      height: `${a.height}px`,
    });
    into.append(copy);
    const run = copy.animate(frames, { ...timing, fill: 'both' });
    run.onfinish = run.oncancel = () => copy.remove();
  };
}
