/** What the drawing under the people is made of, in page pixels. The page says where everything is; `ground.ts` paints it. */

/** One step: from x0 to x1, its edge at y. `melt` is how far its face reaches down, `a` how present it is, `l` and `r` how softly its ends dissolve, `tone` 0 grey to 1 the accent. */
export type Step = {
  x0: number;
  x1: number;
  y: number;
  melt: number;
  a: number;
  l: number;
  r: number;
  tone: number;
  /** How deep its tread looks. */ d: number;
  /** 1: a wide step seen from the front, with a solid face; then `l` is how much narrower its far edge is on each side and `r` how softly both ends dissolve. 0.8: a post standing on its own. */ wide: number;
};
export type Shade = { x: number; y: number; w: number; a: number };
export type Pool = { x: number; y: number; r: number; a: number };
export type Air = {
  floor: number;
  /** Which way shadows fall: across, and down (over a face) or up (over a tread). */ cast: {
    x: number;
    y: number;
  };
  /** 1 when the steps climb to the right. */ dir: 1 | -1;
  steps: Step[];
  shades: Shade[];
  pool: Pool;
  /** Where the wide light comes from, in page pixels. */ sun: {
    x: number;
    y: number;
    r: number;
    a: number;
    /** Which way it leans, in turns of the steps, and how long it is drawn. */ lean: number;
    long: number;
  };
};
