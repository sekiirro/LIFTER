// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Tips } from '../../../components/po/deck/Tips';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it.each([
  ['ltr', 12, 76],
  ['rtl', 1205, 1189],
])(
  'a folded card at the foot of the window has its name beside it (%s)',
  async (dir, left, x) => {
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(
      1265,
    );
    window.innerHeight = 800;
    const { getByRole } = render(
      <div className="dk-shell">
        <div className="dk-card" data-tip="Nile Strength Club Heliopolis">
          <button type="button">NS</button>
        </div>
        <Tips dir={dir} />
      </div>,
    );
    const button = getByRole('button');
    vi.spyOn(button.parentElement!, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(left, 740, 48, 48),
    );
    vi.spyOn(button, 'matches').mockReturnValue(true);
    act(() => button.focus());
    await vi.waitFor(() => {
      const tip = document.querySelector<HTMLElement>('.dk-tip');
      expect(tip?.dataset.rail).toBe('true');
      expect(tip!.style.transform).toContain(`translateX(${x}px)`);
      expect(tip!.style.transform).toContain('translateY(764px)');
    });
  },
);
