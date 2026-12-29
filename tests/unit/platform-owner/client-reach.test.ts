// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bring, room } from '../../../components/po/clients/reach';

/** A phone of 390 by 700 with the frame's bars; `kb`: the keyboard lies over the page, as on an iPhone. */
function phone(kb = 0, card = false) {
  const rects: Record<string, [number, number]> = {
    '.dk-ph-top': [0, 56],
    '.dk-ph-tabs': [640, 60],
    '.dk-sel .dk-card-in': [592, 160],
  };
  const el = (q: string) => ({
    getBoundingClientRect: () => ({
      top: rects[q]![0],
      bottom: rects[q]![0] + rects[q]![1],
      width: 390,
      height: rects[q]![1],
    }),
  });
  vi.spyOn(document, 'querySelector').mockImplementation(
    (q) => (q === '.dk-ph-top' ? el(q) : null) as never,
  );
  vi.spyOn(document, 'querySelectorAll').mockImplementation(
    () =>
      ['.dk-ph-tabs', ...(card ? ['.dk-sel .dk-card-in'] : [])].map(
        el,
      ) as never,
  );
  vi.stubGlobal('visualViewport', { offsetTop: 0, height: 700 - kb });
}
const moved = (top: number, bottom: number) => {
  const by = vi.fn();
  vi.stubGlobal('scrollBy', by);
  bring({ getBoundingClientRect: () => ({ top, bottom }) } as never);
  return (by.mock.calls[0]?.[0] as { top: number } | undefined)?.top ?? 0;
};

describe('what was opened on a phone stays in reach', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  it('knows the room between the head and the tabs, the gym card or the keyboard', () => {
    phone();
    expect(room()).toEqual({ top: 64, bottom: 628 });
    phone(0, true);
    expect(room()).toEqual({ top: 64, bottom: 580 });
    phone(300, true);
    expect(room()).toEqual({ top: 64, bottom: 388 });
  });
  it('moves only as far as needed, and not at all when everything is there', () => {
    phone();
    expect(moved(300, 600)).toBe(0);
    expect(moved(500, 700)).toBe(72);
    expect(moved(20, 200)).toBe(-44);
  });
  it('keeps the button when the whole does not fit, also when asked twice', () => {
    phone(300);
    expect(moved(100, 500)).toBe(112);
    /* Where that left it: its beginning is under the head, its end is right. */
    expect(moved(-12, 388)).toBe(0);
  });
});
