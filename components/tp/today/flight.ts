/**
 * The hand-over between two people. Everything is measured where it stands on the screen at the press, the state changes
 * at once, and what moved is played from the old place to the new one. A second press measures the moving things, so it
 * turns around from where they are. Reading a position after something started to move makes the browser work out the
 * whole page again, so every position is read first, in one go, and only then does anything move.
 */
const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';
/* For what crosses the screen: it leaves and lands softly. */
const CROSS = 'cubic-bezier(0.4, 0, 0.2, 1)';
type Box = { x: number; y: number; w: number; h: number };
/** Where somebody stands: a panel of the row, or of the strip on a phone. */
const SEAT = '.tdy-seat, .tdy-strip > .tdy-slat';
/** A place in the line, and how far it has come in; `rank` is its place in time. */
type Seated = Box & { el: HTMLElement; rank: number; seen: number };
export type Before = {
  seats: Map<string, Seated>;
  faces: Map<string, Box>;
  /** The two counters of the dial, where whoever is older or later comes from. */
  ends: Map<string, Box>;
  air: string[];
  star: { who: string; box: Box } | null;
};

export class Flight {
  private live: Animation[] = [];
  private made: HTMLElement[] = [];
  private inAir = new Map<string, HTMLElement>();
  /** Panels on their way out. They finish leaving whatever is pressed next, unless their person comes back. */
  private leaving = new Map<string, HTMLElement>();
  /** Where things stand, read once before anything moves. */
  private still = new Map<Element, Box>();
  constructor(
    private root: HTMLElement,
    private layer: HTMLElement,
  ) {}

  private read(els: Iterable<Element>) {
    const o = this.layer.getBoundingClientRect();
    this.still = new Map(
      [...els].map((el) => {
        const r = el.getBoundingClientRect();
        return [
          el,
          { x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height },
        ];
      }),
    );
  }
  private box(el: Element): Box {
    if (!this.still.has(el)) this.read([...this.still.keys(), el]);
    return this.still.get(el)!;
  }
  private seen<T extends HTMLElement>(sel: string) {
    return [...this.root.querySelectorAll<T>(sel)].filter(
      (x) => x.offsetParent,
    );
  }

  before(): Before {
    const seats = new Map<string, Seated>();
    const busy = this.live.some((a) => a.playState === 'running');
    const faces = new Map<string, Box>();
    this.read([
      ...this.seen(
        `${SEAT}, .tdy-slat .tdy-face, .tdy-star[data-who] .tdy-face, .tdy-agenda .tdy-face, .tdy-pin[data-who] .tdy-face, .tdy-end b`,
      ),
      ...this.leaving.values(),
      ...this.inAir.values(),
    ]);
    const place = (el: HTMLElement) =>
      seats.set(el.dataset.who!, {
        ...this.box(el),
        el,
        rank: Number(el.dataset.rank),
        seen: busy ? Number(getComputedStyle(el).opacity) : 1,
      });
    this.leaving.forEach(place);
    this.seen<HTMLElement>(SEAT).forEach(place);
    const ends = new Map<string, Box>();
    for (const el of this.seen<HTMLElement>('.tdy-end'))
      ends.set(el.dataset.k!, this.box(el.querySelector('b')!));
    for (const el of this.seen<HTMLElement>('.tdy-pin[data-who]')) {
      const face = el.querySelector('.tdy-face');
      if (face) faces.set(el.dataset.who!, this.box(face));
    }
    for (const el of this.seen<HTMLElement>('.tdy-agenda [data-who]')) {
      const face = el.querySelector('.tdy-face');
      if (face) faces.set(el.dataset.who!, this.box(face));
    }
    for (const el of this.seen<HTMLElement>('.tdy-slat')) {
      const face = el.querySelector('.tdy-face');
      if (face) faces.set(el.dataset.who!, this.box(face));
    }
    for (const [who, el] of this.inAir) faces.set(who, this.box(el));
    const star = this.seen<HTMLElement>('.tdy-star[data-who]')[0];
    const starFace = star?.querySelector('.tdy-face');
    return {
      seats,
      faces,
      ends,
      air: [...this.inAir.keys()],
      star:
        star && starFace
          ? {
              who: star.dataset.who!,
              box:
                faces.get(star.dataset.who!) &&
                this.inAir.has(star.dataset.who!)
                  ? faces.get(star.dataset.who!)!
                  : this.box(starFace),
            }
          : null,
    };
  }

  stop() {
    for (const a of this.live) a.cancel();
    for (const el of this.made) el.remove();
    this.live = [];
    this.made = [];
    this.inAir.clear();
  }
  private run(
    el: Element,
    frames: Keyframe[],
    ms: number,
    delay = 0,
    easing = EASE,
  ) {
    const a = el.animate(frames, {
      duration: ms,
      delay,
      easing,
      fill: 'backwards',
    });
    this.live.push(a);
    return a;
  }
  private put(node: HTMLElement, b: Box, cls: string) {
    node.classList.add('tdy-air', cls);
    node.setAttribute('aria-hidden', 'true');
    node.inert = true;
    Object.assign(node.style, {
      left: `${b.x}px`,
      top: `${b.y}px`,
      width: `${b.w}px`,
      height: `${b.h}px`,
    });
    this.layer.append(node);
    this.made.push(node);
    return node;
  }
  /**
   * Who left the line. React has let go of their panel, so the panel itself walks out, under those who come in: towards
   * the earlier side when what is shown now is later than them, and the other way round.
   */
  private leave(
    gone: Seated[],
    toward: (rank: number) => number,
    done: boolean,
    delay: number,
  ) {
    const wake = this.seen<HTMLElement>('.tdy-wake')[0];
    const row = wake?.parentElement;
    if (!wake || !row) return;
    const o = wake.getBoundingClientRect();
    const l = this.layer.getBoundingClientRect();
    const span = row.getBoundingClientRect();
    const out = gone
      .filter(
        (b) => b.x + l.left < span.right && b.x + b.w + l.left > span.left,
      )
      .sort((a, b) => a.x - b.x);
    let last: Animation | undefined;
    out.forEach((b, n) => {
      const { el } = b;
      const who = el.dataset.who!;
      const side = toward(b.rank);
      el.inert = true;
      el.setAttribute('aria-hidden', 'true');
      el.classList.add('tdy-gone');
      Object.assign(el.style, {
        left: `${b.x + l.left - o.left}px`,
        top: `${b.y + l.top - o.top}px`,
        width: `${b.w}px`,
        height: `${b.h}px`,
      });
      wake.append(el);
      this.leaving.set(who, el);
      const nth = side < 0 ? n : out.length - 1 - n;
      const a = el.animate(
        [
          { opacity: b.seen, translate: '0 0' },
          /* Gone from sight before anybody stands in their place. */
          { opacity: 0, offset: 0.5 },
          { opacity: 0, translate: done ? '0 18px' : `${side * 72}px 0` },
        ],
        {
          duration: 190,
          delay: delay + Math.min(nth, 6) * 10,
          easing: 'cubic-bezier(0.3, 0, 0.9, 0.7)',
          fill: 'both',
        },
      );
      /* All let go together, after the last: one change to the page instead of one per person. */
      if (nth === Math.min(out.length - 1, 6)) last = a;
    });
    if (last)
      last.onfinish = () => {
        for (const { el } of out) {
          el.remove();
          if (this.leaving.get(el.dataset.who!) === el)
            this.leaving.delete(el.dataset.who!);
        }
      };
  }
  /** One figure from box to box, as a copy above everything; the real one waits hidden until it has landed. */
  private fly(
    who: string,
    real: Element,
    from: Box,
    ms: number,
    delay: number,
    ground: 'in' | 'out' | null,
    window?: Element,
  ) {
    const to = this.box(real);
    const copy = this.put(
      real.cloneNode(true) as HTMLElement,
      to,
      'tdy-air-face',
    );
    this.inAir.set(who, copy);
    /* On a phone the name stands right under the dial, so the figure is seen only inside the dial and rises into it. */
    let view: HTMLElement | null = null;
    if (window) {
      const v = this.box(window);
      view = this.put(
        document.createElement('div'),
        { ...v, h: to.y + to.h - v.y },
        'tdy-air-view',
      );
      copy.style.left = `${to.x - v.x}px`;
      copy.style.top = `${to.y - v.y}px`;
      view.append(copy);
    }
    /* Two people pass each other: whoever arrives takes the high way, whoever returns the low one. */
    const dx = from.x - to.x;
    const dy = from.y - to.y;
    const k = from.w / to.w;
    const lift = Math.min(46, Math.abs(dx) / 9) * (ground === 'in' ? -1 : 1);
    this.run(
      copy,
      [
        { transform: `translate(${dx}px, ${dy}px) scale(${k})` },
        {
          transform: `translate(${dx * 0.42}px, ${dy * 0.42 + lift}px) scale(${1 + (k - 1) * 0.42})`,
          offset: 0.36,
        },
        { transform: 'none' },
      ],
      ms,
      delay,
      CROSS,
    );
    const box = copy.querySelector('.ptr-pk-ground');
    if (box && ground)
      this.run(
        box,
        ground === 'in'
          ? [{ opacity: 0 }, { opacity: 1 }]
          : [{ opacity: 1 }, { opacity: 0 }],
        ms,
        delay,
      );
    const hold = real.animate([{ opacity: 0 }, { opacity: 0 }], {
      duration: ms + delay,
    });
    this.live.push(hold);
    hold.onfinish = () => {
      copy.remove();
      view?.remove();
      if (this.inAir.get(who) === copy) this.inAir.delete(who);
    };
  }

  after(was: Before, o: { delay?: number; done?: string | null }) {
    this.stop();
    const delay = o.delay ?? 0;
    const star = this.seen<HTMLElement>('.tdy-star[data-who]')[0];
    const now = star?.dataset.who ?? null;
    const starFace = star?.querySelector('.tdy-face');
    const rtl = getComputedStyle(this.root).direction === 'rtl';
    const seats = this.seen<HTMLElement>(SEAT);
    const place = this.seen<HTMLElement>('.tdy-place')[0];
    const homes = new Map(
      this.seen<HTMLElement>('.tdy-row .tdy-slat .tdy-face').map((x) => [
        x.closest<HTMLElement>('.tdy-slat')!.dataset.who!,
        x,
      ]),
    );
    const arch = this.seen<HTMLElement>(".tdy-dial[data-shape='arch']")[0];
    const spot = o.done
      ? this.seen<HTMLElement>(`.tdy-doneat[data-item~="${o.done}"]`)[0]
      : undefined;
    this.read([
      ...seats,
      ...homes.values(),
      ...[place, starFace, spot, arch].filter((x) => !!x),
    ]);

    /* The line is a stretch of time, so everyone enters and leaves on the side where their hour lies. */
    const middle = (all: number[]) =>
      all.sort((a, b) => a - b)[Math.floor(all.length / 2)] ?? 0;
    const ahead = rtl ? -1 : 1;
    const sideOf = (shown: number[]) => {
      const m = middle(shown);
      return (rank: number) => (rank < m ? -ahead : ahead);
    };
    const here = new Set(seats.map((el) => el.dataset.who!));
    for (const who of here) this.leaving.get(who)?.remove();
    for (const who of here) this.leaving.delete(who);
    const gone = [...was.seats].filter(
      ([who, b]) =>
        !here.has(who) && !this.leaving.has(who) && !b.el.isConnected,
    );
    const comes = sideOf([...was.seats.values()].map((b) => b.rank));
    const news = seats.filter((el) => !was.seats.has(el.dataset.who!));
    const early = news.filter(
      (el) => comes(Number(el.dataset.rank)) === -ahead,
    ).length;
    this.leave(
      gone.map(([, b]) => b),
      sideOf(seats.map((el) => Number(el.dataset.rank))),
      !!o.done,
      delay,
    );
    /*
     * Whoever stays keeps their ground. Newcomers who would have to pass them appear in their own places instead, all with
     * the same short step, so they never run into each other either.
     */
    const stays = seats
      .filter((el) => was.seats.has(el.dataset.who!))
      .map((el) => this.box(el));
    const run = (to: Box, side: number) =>
      stays.some((b) => (b.x - to.x) * side > 0 && Math.abs(b.y - to.y) < to.h)
        ? 8
        : 88;
    let k = 0;
    for (const el of seats) {
      const from = was.seats.get(el.dataset.who!);
      const to = this.box(el);
      /* Seats are laid from the reading start, so that edge is the one that travels. */
      if (from) {
        const dx = rtl ? from.x + from.w - (to.x + to.w) : from.x - to.x;
        if (Math.abs(dx) > 0.5 || from.seen < 1)
          this.run(
            el,
            [
              { translate: `${dx}px 0`, opacity: from.seen },
              { opacity: 1, offset: 0.4 },
              { translate: '0 0', opacity: 1 },
            ],
            420,
            delay,
          );
      } else {
        const side = comes(Number(el.dataset.rank));
        /* Whoever stands nearest to those already there comes first. */
        const nth = side === ahead ? k - early : early - 1 - k;
        k += 1;
        this.run(
          el,
          [
            { opacity: 0, translate: `${side * run(to, side)}px 0` },
            { opacity: 1, offset: 0.18 },
            { opacity: 1, translate: '0 0' },
          ],
          400,
          delay + (gone.length ? 150 : 0) + Math.min(Math.max(0, nth), 7) * 22,
        );
      }
    }
    /* Only the words change, coming from the side of the ring; the actions stay under the hand. */
    if (place && now !== was.star?.who)
      for (const c of place.children)
        if (!c.classList.contains('tdy-acts'))
          this.run(
            c,
            [
              { opacity: 0.2, translate: `${rtl ? -10 : 10}px 0` },
              { opacity: 1, translate: '0 0' },
            ],
            220,
            delay,
            'ease-out',
          );
    if (starFace && now && now !== was.star?.who) {
      /* From where they stood: their panel, their mark on the clock, or the counter they were counted in. */
      const rank = Number(
        seats.find((el) => el.dataset.who === now)?.dataset.rank,
      );
      const from =
        was.faces.get(now) ??
        (rank < 0
          ? was.ends.get('late')
          : rank >= 1440 && rank < 3e6 - 1440
            ? was.ends.get('later')
            : undefined);
      if (from)
        this.fly(now, starFace, from, arch ? 320 : 400, delay, 'in', arch);
      else
        this.run(
          starFace,
          [
            { opacity: 0, scale: 0.94 },
            { opacity: 1, scale: 1 },
          ],
          200,
          delay,
        );
      const words = star!.querySelector('p');
      if (words)
        this.run(
          words,
          [
            { opacity: 0, translate: '0 6px' },
            { opacity: 1, translate: '0 0' },
          ],
          180,
          delay + 230,
        );
      const back = was.star && homes.get(was.star.who);
      if (back && was.star)
        this.fly(was.star.who, back, was.star.box, 360, delay, 'out');
    }
    /* Pressed again before an earlier one was home: at most two people are ever on the way, that one is simply back. */
    for (const who of was.air)
      if (who !== now && who !== was.star?.who) {
        const home = homes.get(who);
        if (home) this.run(home, [{ opacity: 0 }, { opacity: 1 }], 140);
      }
    if (o.done) this.stamp(was, spot);
  }

  /** The task gets its check where its person stands, and the check goes to the hour it happened. Then the next one comes. */
  private stamp(was: Before, spot: HTMLElement | undefined) {
    if (!was.star) return;
    const s = was.star.box;
    const size = 46;
    const at: Box = {
      x: s.x + s.w - size * 0.72,
      y: s.y + s.h - size * 0.8,
      w: size,
      h: size,
    };
    const mark = document.createElement('div');
    mark.innerHTML =
      '<svg viewBox="0 0 24 24"><path d="M6.500 12.500l3.800 3.800 7.200-8.400" pathLength="1"/></svg>';
    this.put(mark, at, 'tdy-air-stamp');
    this.run(
      mark.querySelector('path')!,
      [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }],
      160,
      40,
      'ease-out',
    );
    const to = spot ? this.box(spot) : at;
    const dx = to.x + to.w / 2 - at.x - at.w / 2;
    const dy = to.y + to.h / 2 - at.y - at.h / 2;
    this.run(
      mark,
      [
        { transform: 'scale(0.7)', opacity: 0, easing: EASE },
        { transform: 'scale(1)', opacity: 1, offset: 0.2 },
        { transform: 'scale(1)', opacity: 1, offset: 0.46, easing: CROSS },
        {
          transform: `translate(${dx}px, ${dy}px) scale(${spot ? to.w / size : 1})`,
          opacity: spot ? 1 : 0,
        },
      ],
      560,
      0,
      'linear',
    ).onfinish = () => mark.remove();
    if (spot)
      this.live.push(
        spot.animate([{ opacity: 0 }, { opacity: 0 }], { duration: 540 }),
      );
  }
  /** Reduced motion and keyboard: nothing travels. */
  fade() {
    this.stop();
    for (const el of this.seen<HTMLElement>('.tdy-place, .tdy-star'))
      this.run(el, [{ opacity: 0.4 }, { opacity: 1 }], 120, 0, 'ease');
  }
}
