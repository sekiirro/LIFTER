'use client';

/**
 * Opens a PDF in the Platform Owner's own browser and draws its pages. Nothing in the file is run and no server opens it:
 * what a client's book gets from it are these pictures.
 */
import {
  clearProblem,
  clearSpace,
  OWN_DESIGN,
  readBones,
  ROLES,
  stops,
  type Problem,
} from '../../../../lib/documents/own-design';
import type { NewPage } from '../port';

/* The little of pdf.js that is used here. The library itself is served from `public/vendor/pdfjs`, only when a file is chosen. */
type Matrix = readonly number[];
type Ops = { fnArray: number[]; argsArray: unknown[][] };
type PdfPage = {
  view: readonly [number, number, number, number];
  rotate: number;
  userUnit: number;
  commonObjs: Iterable<[string, unknown]>;
  getViewport: (o: { scale: number }) => { width: number; height: number };
  getOperatorList: (o: { annotationMode: number }) => Promise<Ops>;
  getAnnotations: () => Promise<{ subtype: string }[]>;
  getJSActions: () => Promise<unknown>;
  render: (o: {
    canvas: HTMLCanvasElement;
    viewport: unknown;
    annotationMode: number;
    background: string;
  }) => { promise: Promise<void>; cancel: () => void };
};
type PdfFile = {
  numPages: number;
  getPage: (n: number) => Promise<PdfPage>;
  getJSActions: () => Promise<unknown>;
  getAttachments: () => Promise<unknown>;
};
type PdfJs = {
  OPS: Record<string, number>;
  AnnotationMode: { DISABLE: number };
  GlobalWorkerOptions: { workerSrc: string };
  getDocument: (o: Record<string, unknown>) => {
    promise: Promise<PdfFile>;
    onPassword: () => void;
    destroy: () => Promise<void>;
  };
};
const HOME = '/vendor/pdfjs/';
let library: Promise<PdfJs> | null = null;
const load = () =>
  (library ??= (
    import(
      /* webpackIgnore: true */ /* turbopackIgnore: true */ `${HOME}pdf.js`
    ) as Promise<PdfJs>
  )
    .then((lib) => {
      lib.GlobalWorkerOptions.workerSrc = `${HOME}pdf.worker.js`;
      return lib;
    })
    .catch((e) => {
      library = null;
      throw e;
    }));

export type Reading =
  | { ok: true; pages: NewPage[]; warnings: Problem[] }
  | { ok: false; problems: Problem[] };
/** The library did not load, or this browser cannot draw. Nothing about the file is known. */
export class CannotRead extends Error {}

const SECONDS = 25;
const blobOf = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((done, fail) =>
    canvas.toBlob(
      (b) => (b ? done(b) : fail(new CannotRead())),
      'image/webp',
      0.88,
    ),
  );
/** Safari has no WebP to write and gives a PNG, which a photograph makes too heavy to send. It then goes a little smaller. */
async function pictureOf(canvas: HTMLCanvasElement): Promise<Blob> {
  const whole = await blobOf(canvas);
  if (whole.size < 7.5 * 1024 * 1024) return whole;
  const less = document.createElement('canvas');
  less.width = 1080;
  less.height = 1800;
  const g = less.getContext('2d');
  if (!g) throw new CannotRead();
  g.imageSmoothingQuality = 'high';
  g.drawImage(canvas, 0, 0, less.width, less.height);
  return blobOf(less);
}
const times = (a: Matrix, b: Matrix) => [
  a[0]! * b[0]! + a[2]! * b[1]!,
  a[1]! * b[0]! + a[3]! * b[1]!,
  a[0]! * b[2]! + a[2]! * b[3]!,
  a[1]! * b[2]! + a[3]! * b[3]!,
  a[0]! * b[4]! + a[2]! * b[5]! + a[4]!,
  a[1]! * b[4]! + a[3]! * b[5]! + a[5]!,
];
/** The poorest large picture of a page, in dots to the inch where the page is 120.65 mm wide. */
function poorest(ops: Ops, OPS: PdfJs['OPS'], width: number): number | null {
  const stack: Matrix[] = [];
  let at: Matrix = [1, 0, 0, 1, 0, 0];
  let worst: number | null = null;
  ops.fnArray.forEach((fn, i) => {
    const args = ops.argsArray[i] ?? [];
    if (fn === OPS.save) stack.push(at);
    else if (fn === OPS.restore) at = stack.pop() ?? at;
    else if (fn === OPS.transform) at = times(at, args as number[]);
    else if (fn === OPS.paintFormXObjectBegin) {
      stack.push(at);
      if (Array.isArray(args[0])) at = times(at, args[0] as number[]);
    } else if (fn === OPS.paintFormXObjectEnd) at = stack.pop() ?? at;
    else if (fn === OPS.paintImageXObject) {
      const wide = Math.hypot(at[0]!, at[1]!) / width;
      if (wide < 0.2 || typeof args[1] !== 'number') return;
      const dpi = args[1] / (wide * 4.75);
      if (worst === null || dpi < worst) worst = dpi;
    }
  });
  return worst;
}

/** `drawn` is called with every page as it appears. */
export async function readPdf(
  file: File,
  drawn: (page: number, picture: Blob, of: number) => void,
  signal: AbortSignal,
): Promise<Reading> {
  const no = (...problems: Problem[]): Reading => ({ ok: false, problems });
  if (file.size > OWN_DESIGN.maxBytes)
    return no({ code: 'too-big', a: (file.size / 1024 / 1024).toFixed(1) });
  const bytes = new Uint8Array(await file.arrayBuffer());
  const bones = readBones(bytes);
  if (bones.problems.some(stops)) return no(...bones.problems);
  const lib = await load().catch(() => {
    throw new CannotRead();
  });
  const task = lib.getDocument({
    data: bytes,
    isEvalSupported: false,
    enableXfa: false,
    maxImageSize: OWN_DESIGN.maxPixels,
    wasmUrl: `${HOME}wasm/`,
    iccUrl: `${HOME}iccs/`,
  });
  let late = false;
  let end = () => {};
  const over = new Promise<never>((_, fail) => {
    end = () => fail(new Error('over'));
  });
  over.catch(() => {});
  const clock = window.setTimeout(() => {
    late = true;
    end();
  }, SECONDS * 1000);
  signal.addEventListener('abort', end, { once: true });
  let locked = false;
  task.onPassword = () => {
    locked = true;
    end();
  };
  const inTime = <T>(p: Promise<T>) => Promise.race([p, over]);
  try {
    const doc = await inTime(task.promise);
    const roles = ROLES[doc.numPages];
    if (!roles) return no({ code: 'pages', a: doc.numPages });
    const problems: Problem[] = [];
    if (await inTime(doc.getJSActions())) problems.push({ code: 'script' });
    if (await inTime(doc.getAttachments())) problems.push({ code: 'attached' });
    const all = await inTime(
      Promise.all(roles.map((_, i) => doc.getPage(i + 1))),
    );
    all.forEach((p, i) => {
      const { width, height } = p.getViewport({ scale: p.userUnit || 1 });
      if (Math.abs(width / height - OWN_DESIGN.ratio) > 0.004)
        problems.push({
          code: 'shape',
          page: i + 1,
          a: Math.round((width / 72) * 25.4),
          b: Math.round((height / 72) * 25.4),
        });
    });
    if (problems.length) return no(...problems);
    const warnings: Problem[] = [];
    const pages: NewPage[] = [];
    let links = 0;
    const small = document.createElement('canvas');
    small.width = 480;
    small.height = 800;
    const eye = small.getContext('2d', { willReadFrequently: true });
    if (!eye) throw new CannotRead();
    eye.imageSmoothingQuality = 'high';
    for (const [i, page] of all.entries()) {
      const n = i + 1;
      const mode = lib.AnnotationMode.DISABLE;
      if (await inTime(page.getJSActions())) return no({ code: 'script' });
      links += (await inTime(page.getAnnotations())).filter(
        (a) => a.subtype === 'Link',
      ).length;
      const ops = await inTime(page.getOperatorList({ annotationMode: mode }));
      for (const [, data] of page.commonObjs) {
        const font = data as {
          missingFile?: boolean;
          loadedName?: string;
        } | null;
        if (font?.missingFile)
          return no({
            code: 'font',
            page: n,
            a: (font.loadedName ?? '').replace(/^[A-Z]{6}\+/, ''),
          });
      }
      const one = page.getViewport({ scale: 1 });
      const dpi = poorest(ops, lib.OPS, one.width);
      if (dpi !== null && dpi < 150)
        warnings.push({ code: 'blurry', page: n, a: Math.round(dpi) });
      const canvas = document.createElement('canvas');
      canvas.width = OWN_DESIGN.width;
      canvas.height = OWN_DESIGN.height;
      await inTime(
        page.render({
          canvas,
          viewport: page.getViewport({ scale: OWN_DESIGN.width / one.width }),
          annotationMode: mode,
          background: '#FFFFFF',
        }).promise,
      );
      eye.drawImage(canvas, 0, 0, 480, 800);
      const role = roles[i]!;
      const clear = clearSpace(eye.getImageData(0, 0, 480, 800).data, role);
      const wrong = clearProblem(clear, role, n);
      if (wrong) problems.push(wrong);
      const picture = await pictureOf(canvas);
      canvas.width = 0;
      drawn(i, picture, roles.length);
      pages.push({
        role,
        area: clear?.area ?? [8, 9, 104, 182],
        ink: clear?.ink ?? 'dark',
        picture,
      });
    }
    if (problems.length) return no(...problems);
    if (links) warnings.push({ code: 'links', a: links });
    return { ok: true, pages, warnings };
  } catch (e) {
    if (e instanceof CannotRead) throw e;
    if (signal.aborted) throw e;
    return no({ code: locked ? 'locked' : late ? 'slow' : 'broken' });
  } finally {
    window.clearTimeout(clock);
    signal.removeEventListener('abort', end);
    void task.destroy().catch(() => {});
  }
}
