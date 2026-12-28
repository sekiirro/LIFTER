/**
 * What a PDF has to be to carry a workspace's plans, and where on its pages a plan may stand. Pure: the browser and the server
 * ask the same questions, tests feed it numbers.
 */
import type { ArtworkRole } from './types';

export const OWN_DESIGN = {
  /** The app's own limit for one file is 9 MB with everything around it. */
  maxBytes: 8 * 1024 * 1024,
  maxPixels: 40_000_000,
  /** Wide against high. 120 x 200 mm, or 1080 x 1800 pixels. */
  ratio: 3 / 5,
  /** Pixels across a page: 300 to the inch on paper. */
  width: 1425,
  height: 2375,
} as const;

export const ROLES: Record<number, readonly ArtworkRole[]> = {
  2: ['cover', 'inside'],
  3: ['cover', 'opening', 'inside'],
  4: ['cover', 'opening', 'inside', 'last'],
};
/** The least clear space, on a page of 120 by 200. */
export const LEAST: Record<ArtworkRole, readonly [number, number]> = {
  cover: [84, 60],
  opening: [84, 60],
  inside: [88, 140],
  last: [0, 0],
};

export type ProblemCode =
  | 'not-pdf'
  | 'too-big'
  | 'broken'
  | 'locked'
  | 'pages'
  | 'shape'
  | 'script'
  | 'attached'
  | 'outside'
  | 'font'
  | 'giant'
  | 'slow'
  | 'busy'
  | 'contrast'
  /* These two are said, and the file is taken. */
  | 'links'
  | 'blurry';
export type Problem = {
  code: ProblemCode;
  page?: number;
  a?: string | number;
  b?: string | number;
};
export const stops = (p: Problem) => p.code !== 'links' && p.code !== 'blurry';

/* ------------------------------------------------------------ the file */

const latin = (bytes: Uint8Array) => {
  let out = '';
  for (let i = 0; i < bytes.length; i += 32768)
    out += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return out;
};
const ACTS =
  /\/(?:JavaScript|JS|Launch|SubmitForm|ImportData|RichMedia|XFA|Rendition)(?![A-Za-z0-9])/;
const FILES = /\/(?:EmbeddedFiles?|GoToE|AF)(?![A-Za-z0-9])/;

/**
 * Reads the bones of a PDF without opening it: everything outside its streams, and the streams that hold more bones. `inflate`
 * opens those; it throws when one is larger than allowed. The file is kept as it came, so nothing that acts may be in it.
 */
export function readBones(
  bytes: Uint8Array,
  inflate?: (packed: Uint8Array) => Uint8Array,
): { problems: Problem[]; pages: number } {
  const no = (code: ProblemCode, more?: Partial<Problem>) => ({
    problems: [{ code, ...more }],
    pages: 0,
  });
  if (latin(bytes.subarray(0, 5)) !== '%PDF-') return no('not-pdf');
  if (bytes.length > OWN_DESIGN.maxBytes)
    return no('too-big', { a: (bytes.length / 1024 / 1024).toFixed(1) });
  if (!latin(bytes.subarray(-1024)).includes('%%EOF')) return no('broken');
  const text = latin(bytes);
  const bones: string[] = [];
  const problems: Problem[] = [];
  let at = 0;
  for (;;) {
    const i = text.indexOf('stream', at);
    if (i < 0) break;
    const head = text.slice(at, i);
    bones.push(head);
    const from =
      i + 6 + (text[i + 6] === '\r' ? (text[i + 7] === '\n' ? 2 : 1) : 1);
    const dict = head.slice(Math.max(0, head.lastIndexOf(' obj')));
    const long = Number(
      /\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(dict)?.[1] ?? NaN,
    );
    const said =
      Number.isSafeInteger(long) &&
      /^\s{0,3}endstream/.test(text.slice(from + long, from + long + 14));
    const to = said ? from + long : text.indexOf('endstream', from);
    if (to < 0) return no('broken');
    if (/\/F\s*(?:\(|<<|\d+\s+\d+\s+R)|\/FS\s*\/URL/.test(dict))
      problems.push({ code: 'outside' });
    if (/\/Subtype\s*\/Image(?![A-Za-z])/.test(dict)) {
      const [w, h] = ['Width', 'Height'].map((k) =>
        Number(new RegExp(`/${k}\\s+(\\d+)`).exec(dict)?.[1] ?? 0),
      ) as [number, number];
      if (w * h > OWN_DESIGN.maxPixels)
        problems.push({
          code: 'giant',
          a: w.toLocaleString('en-US'),
          b: h.toLocaleString('en-US'),
        });
    }
    if (inflate && /\/Type\s*\/ObjStm/.test(dict)) {
      try {
        bones.push(latin(inflate(bytes.subarray(from, to))));
      } catch {
        return no('broken');
      }
    }
    at = text.indexOf('endstream', to) + 9;
  }
  bones.push(text.slice(at));
  /* A name may be written with its letters as numbers: /J#61vaScript is /JavaScript. */
  const all = bones
    .join('\n')
    .replace(/#([0-9a-f]{2})/gi, (_, h: string) =>
      String.fromCharCode(parseInt(h, 16)),
    );
  if (/\/Encrypt\s*(?:<<|\d+\s+\d+\s+R)/.test(all)) return no('locked');
  if (ACTS.test(all)) problems.push({ code: 'script' });
  if (FILES.test(all)) problems.push({ code: 'attached' });
  return {
    problems,
    pages: (all.match(/\/Type\s*\/Page(?![A-Za-z])/g) ?? []).length,
  };
}

/* ----------------------------------------------------------- the pages */

/** The largest rectangle of free cells: x, y, how wide, how high. */
export function largestFree(
  free: ArrayLike<number | boolean>,
  cols: number,
  rows: number,
): [number, number, number, number] {
  const up = new Int32Array(cols);
  let best: [number, number, number, number] = [0, 0, 0, 0];
  let most = 0;
  for (let y = 0; y < rows; y++) {
    const stack: [number, number][] = [];
    for (let x = 0; x <= cols; x++) {
      if (x < cols) up[x] = free[y * cols + x] ? up[x]! + 1 : 0;
      const high = x < cols ? up[x]! : 0;
      let from = x;
      while (stack.length && stack.at(-1)![1] >= high) {
        const [at, h] = stack.pop()!;
        if (h * (x - at) > most) {
          most = h * (x - at);
          best = [at, y - h + 1, x - at, h];
        }
        from = at;
      }
      stack.push([from, high]);
    }
  }
  return best;
}

const linear = Float64Array.from({ length: 256 }, (_, v) => {
  const s = v / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
});
export type Clear = {
  area: [number, number, number, number];
  ink: 'dark' | 'light';
  /** Of the words against the least favourable spot of that space. */
  contrast: number;
};
/**
 * The clear space of one page, from its picture at 480 by 800 (four pixels to a millimetre). Where a plan is read, free means
 * nothing at all is drawn there. On a cover or a day's opening a quiet pattern of close tones may lie under the few large words.
 */
export function clearSpace(
  rgba: ArrayLike<number>,
  role: ArtworkRole,
): Clear | null {
  const cols = 120;
  const rows = 200;
  const free = new Uint8Array(cols * rows);
  const lo = new Float64Array(cols * rows);
  const hi = new Float64Array(cols * rows);
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      const least = [255, 255, 255];
      const most = [0, 0, 0];
      let dark = 1;
      let light = 0;
      /* One pixel into the next cell, so a band of flat colour that begins exactly between two cells has an edge too. */
      const down = Math.min(5, (rows - y) * 4);
      const along = Math.min(5, (cols - x) * 4);
      for (let py = 0; py < down; py++)
        for (let px = 0; px < along; px++) {
          const i = ((y * 4 + py) * cols * 4 + x * 4 + px) * 4;
          for (let k = 0; k < 3; k++) {
            const v = rgba[i + k]!;
            if (v < least[k]!) least[k] = v;
            if (v > most[k]!) most[k] = v;
          }
          const l =
            0.2126 * linear[rgba[i]!]! +
            0.7152 * linear[rgba[i + 1]!]! +
            0.0722 * linear[rgba[i + 2]!]!;
          if (l < dark) dark = l;
          if (l > light) light = l;
        }
      const c = y * cols + x;
      lo[c] = dark;
      hi[c] = light;
      /* 8 at the sides and 9 at the top and foot stay empty whatever is drawn there. */
      free[c] =
        x < 8 || x >= cols - 8 || y < 9 || y >= rows - 9
          ? 0
          : role === 'inside'
            ? Number(Math.max(...most.map((v, k) => v - least[k]!)) < 14)
            : Number((light + 0.05) / (dark + 0.05) < 1.6);
    }
  const area = largestFree(free, cols, rows);
  const [ax, ay, aw, ah] = area;
  if (!aw || !ah) return null;
  let darkest = 1;
  let lightest = 0;
  for (let y = ay; y < ay + ah; y++)
    for (let x = ax; x < ax + aw; x++) {
      darkest = Math.min(darkest, lo[y * cols + x]!);
      lightest = Math.max(lightest, hi[y * cols + x]!);
    }
  const black = (darkest + 0.05) / 0.05;
  const white = 1.05 / (lightest + 0.05);
  return {
    area,
    ink: black >= white ? 'dark' : 'light',
    contrast: Math.max(black, white),
  };
}
/** What is wrong with the clear space of a page, if anything. */
export function clearProblem(
  clear: Clear | null,
  role: ArtworkRole,
  page: number,
): Problem | null {
  const [w, h] = LEAST[role];
  if (!w) return null;
  const [, , aw, ah] = clear?.area ?? [0, 0, 0, 0];
  if (aw < w || ah < h)
    return { code: 'busy', page, a: `${aw} × ${ah}`, b: `${w} × ${h}` };
  return clear!.contrast < 7 ? { code: 'contrast', page } : null;
}
