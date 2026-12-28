/**
 * How the three columns share the width. Pure: the screen only draws it.
 * The day stands at the start, the meals are written in the middle, and the client, the calculator and the versions stand
 * at the end. Any column may be a rail; one is always open. When the window is too narrow the side column opened longest
 * ago gives way first. A tool asked for from its rail opens the end column for as long as it is used.
 */
export type ColId = 'plan' | 'meals' | 'editor';
export type Cols<T> = Record<ColId, T>;
/** The widths a coach pulled. `wide` is the end column's while the editor is folded and the two sides have the desk. */
export type Sizes = {
  plan: number | null;
  meals: number | null;
  wide?: number | null;
};

export const RAIL = 56;
export const DIVIDE = 12;
export const PAD = 12;
export const LOW: Cols<number> = { plan: 296, meals: 268, editor: 520 };
export const HIGH = { plan: 500, meals: 460 } as const;
/** While a tool is open for a moment the editor may be narrower, never hidden, and the tool itself a little too. */
export const EDITOR_TIGHT = 396;
export const TOOL_TIGHT = 280;
/** Past the smallest width a column resists for this long, then folds. */
export const PULL = 84;
/** Coming back this far opens it again, so it never flickers on the edge. */
export const BACK = 36;

export type Shape = {
  rail: Cols<boolean>;
  widths: Cols<number>;
  /** The end column is folded, and open only for the tool that was asked for. */
  lent: boolean;
  /** There is no room for the day, the editor and a tool side by side. */
  tight: boolean;
};

const between = (low: number, value: number, high: number) =>
  Math.min(high, Math.max(low, value));

export const startWidth = (id: 'plan' | 'meals', width: number) =>
  id === 'plan' ? (width > 1500 ? 360 : 304) : width > 1500 ? 336 : 272;

/** The end column's width while the editor is a rail: it may be anything that leaves the day its smallest width. */
export const wideWidth = (room: number, sizes: Sizes, width: number) =>
  between(
    LOW.plan,
    sizes.wide ?? sizes.plan ?? startWidth('plan', width),
    Math.max(LOW.plan, room - RAIL - LOW.meals),
  );

export function share(input: {
  width: number;
  folded: Cols<boolean>;
  sizes: Sizes;
  /** Opened last comes first. */
  recent: readonly ColId[];
  /** A tool asked for while the end column is a rail. */
  tool: boolean;
  focus: boolean;
}): Shape {
  const { width, folded, sizes, recent, tool, focus } = input;
  const room = Math.max(320, width - PAD * 2 - DIVIDE * 2);
  const rail: Cols<boolean> = focus
    ? { plan: true, meals: true, editor: false }
    : { ...folded };
  if (rail.plan && rail.meals && rail.editor) rail.editor = false;
  const need = (editor: number) =>
    (Object.keys(rail) as ColId[]).reduce(
      (sum, id) => sum + (rail[id] ? RAIL : id === 'editor' ? editor : LOW[id]),
      0,
    );
  const age = (id: ColId) => {
    const at = recent.indexOf(id);
    return at < 0 ? 9 : at;
  };
  const giving = (['plan', 'meals'] as const)
    .slice()
    .sort((a, b) => age(b) - age(a) || (a === 'plan' ? -1 : 1));
  for (const id of giving) {
    if (need(LOW.editor) <= room) break;
    /* The last open column stays open, however narrow the window. */
    if (rail.editor && rail[id === 'plan' ? 'meals' : 'plan']) break;
    rail[id] = true;
  }

  const tight = room < LOW.meals + EDITOR_TIGHT + LOW.plan;
  const lent = tool && rail.plan;
  if (lent) {
    rail.plan = false;
    if (need(EDITOR_TIGHT) > room) rail.meals = true;
  }
  const low = lent ? EDITOR_TIGHT : LOW.editor;

  const want = (id: 'plan' | 'meals') =>
    rail[id]
      ? RAIL
      : between(LOW[id], sizes[id] ?? startWidth(id, width), HIGH[id]);
  let plan = want('plan');
  let meals = want('meals');
  if (rail.editor) {
    if (rail.meals) plan = room - RAIL * 2;
    else {
      if (!rail.plan) plan = wideWidth(room, sizes, width);
      meals = room - plan - RAIL;
    }
  } else {
    let over = plan + meals + low - room;
    if (over > 0 && !rail.plan) {
      const give = Math.min(over, plan - (lent ? TOOL_TIGHT : LOW.plan));
      plan -= give;
      over -= give;
    }
    if (over > 0 && !rail.meals) meals -= Math.min(over, meals - LOW.meals);
  }
  plan = Math.round(plan);
  meals = Math.round(meals);
  return {
    rail,
    lent,
    tight,
    widths: { plan, meals, editor: room - plan - meals },
  };
}

/** How far a column still gives once its smallest width is passed: less and less, never more than 26 px. */
export const resist = (past: number) => 26 * (1 - Math.exp(-past / 60));
