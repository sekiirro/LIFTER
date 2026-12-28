import { deflateSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import {
  clearProblem,
  clearSpace,
  largestFree,
  OWN_DESIGN,
  readBones,
} from '../../../lib/documents/own-design';
import {
  checkOriginal,
  checkPage,
} from '../../../lib/documents/own-design.server';

vi.mock('server-only', () => ({}));

const bytes = (s: string) =>
  Uint8Array.from(s, (c) => c.charCodeAt(0) & 255) as Uint8Array<ArrayBuffer>;
const page = '3 0 obj\n<< /Type /Page /Parent 2 0 R >>\nendobj\n';
const pdf = (more = '', pages = 2) =>
  bytes(
    `%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n${page.repeat(pages)}${more}\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n`,
  );
const codes = (b: Uint8Array) => readBones(b).problems.map((p) => p.code);

describe('the bones of an uploaded PDF', () => {
  it('takes a plain file and counts its pages', () =>
    expect(readBones(pdf())).toEqual({ problems: [], pages: 2 }));
  it('refuses what is not a whole PDF', () => {
    expect(codes(bytes('GIF89a'))).toEqual(['not-pdf']);
    expect(codes(bytes('%PDF-1.7\nnothing'))).toEqual(['broken']);
    expect(codes(new Uint8Array(OWN_DESIGN.maxBytes + 1))).toEqual(['not-pdf']);
  });
  it.each([
    ['script', '/S /JavaScript /JS (app.alert)'],
    ['script', '/S /J#61vaScript'],
    ['script', '/S /Launch'],
    ['script', '/S /SubmitForm'],
    ['attached', '/EmbeddedFiles 9 0 R'],
    ['locked', '/Encrypt 9 0 R'],
  ])('refuses %s: %s', (code, more) =>
    expect(codes(pdf(`9 0 obj\n<< ${more} >>\nendobj\n`))).toEqual([code]),
  );
  it('keeps a link, which does nothing in a picture', () =>
    expect(codes(pdf('9 0 obj\n<< /S /URI /URI (x) >>\nendobj'))).toEqual([]));
  it('does not read words inside a stream as commands', () =>
    expect(
      codes(
        pdf(
          '9 0 obj\n<< /Length 11 >>\nstream\n/JavaScript\nendstream\nendobj',
        ),
      ),
    ).toEqual([]));
  it('finds a script packed inside an object stream on the server', () => {
    const packed = deflateSync(Buffer.from('1 0 << /S /JavaScript >>'));
    const file = pdf(
      `9 0 obj\n<< /Type /ObjStm /Length ${packed.length} >>\nstream\n${packed.toString('latin1')}\nendstream\nendobj`,
    );
    expect(codes(file)).toEqual([]);
    expect(checkOriginal(file, 2)).toMatchObject({ code: 'script' });
  });
  it('does not unpack without end', () => {
    const packed = deflateSync(Buffer.alloc(60 * 1024 * 1024));
    const file = pdf(
      `9 0 obj\n<< /Type /ObjStm /Length ${packed.length} >>\nstream\n${packed.toString('latin1')}\nendstream\nendobj`,
    );
    expect(checkOriginal(file, 2)).toEqual({ code: 'broken' });
  });
  it('refuses fewer pages than were said to be in it', () => {
    expect(checkOriginal(pdf('', 2), 3)).toEqual({ code: 'broken' });
    expect(checkOriginal(pdf('', 3), 3)).toMatchObject({
      contentType: 'application/pdf',
      width: null,
    });
  });
});

/** 480 by 800, one colour, with boxes of another. Measures are in millimetres of a 120 by 200 page. */
function picture(ground: number, ...boxes: [number, number, number, number][]) {
  const out = new Uint8ClampedArray(480 * 800 * 4).fill(ground);
  for (const [x, y, w, h] of boxes)
    for (let py = y * 4; py < (y + h) * 4; py++)
      for (let px = x * 4; px < (x + w) * 4; px++)
        out.fill(128, (py * 480 + px) * 4, (py * 480 + px) * 4 + 3);
  return out;
}
describe('where a plan may stand', () => {
  it('finds the largest empty rectangle', () => {
    expect(largestFree([1, 1, 0, 1, 1, 1, 0, 1, 1], 3, 3)).toEqual([
      0, 0, 2, 2,
    ]);
    expect(largestFree([0, 0, 0, 0], 2, 2)).toEqual([0, 0, 0, 0]);
  });
  it('keeps the margins of an empty page', () => {
    const c = clearSpace(picture(255), 'inside')!;
    expect(c.area).toEqual([8, 9, 104, 182]);
    expect(c.ink).toBe('dark');
    expect(clearProblem(c, 'inside', 2)).toBeNull();
  });
  it('writes light on a dark page', () =>
    expect(clearSpace(picture(12), 'cover')!.ink).toBe('light'));
  it('stays out of what is drawn', () =>
    expect(clearSpace(picture(255, [0, 0, 120, 30]), 'inside')!.area).toEqual([
      8, 30, 104, 161,
    ]));
  it('says how much is missing on a full page', () =>
    expect(
      clearProblem(
        clearSpace(picture(255, [0, 80, 120, 20]), 'inside'),
        'inside',
        2,
      ),
    ).toEqual({ code: 'busy', page: 2, a: '104 × 91', b: '88 × 140' }));
  it('refuses a ground no words can be read on', () =>
    expect(
      clearProblem(clearSpace(picture(118), 'inside'), 'inside', 1),
    ).toEqual({ code: 'contrast', page: 1 }));
  it('asks nothing of the last page', () =>
    expect(clearProblem(null, 'last', 4)).toBeNull());
});

describe('a picture of a page', () => {
  it('is refused when it is not one', () => {
    expect(checkPage(bytes('<svg onload=alert(1)>'))).toBeNull();
    expect(checkPage(pdf())).toBeNull();
  });
});
