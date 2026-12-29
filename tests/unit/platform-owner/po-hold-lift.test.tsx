// @vitest-environment jsdom
import { act, createRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../../../components/po/approvals/parts', () => ({
  useWords: () => ({ t: {}, rtl: false }),
  useKeys: () => {},
}));
import { Hold } from '../../../components/po/approvals/Hold';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

/* The button that is held may be gone before the finger lifts. What took its place was not pressed. */
let root: Root;
let host: HTMLDivElement;
const pointer = (type: string, id = 7) =>
  Object.assign(new MouseEvent(type, { bubbles: true, button: 0 }), {
    pointerId: id,
    isPrimary: true,
    pointerType: 'touch',
    width: 20,
    height: 20,
    pressure: 0.5,
  });
beforeEach(async () => {
  vi.useFakeTimers();
  host = document.body.appendChild(document.createElement('div'));
  HTMLElement.prototype.setPointerCapture = () => {};
  root = createRoot(host);
  const w = 'x';
  await act(async () =>
    root.render(
      <Hold
        ref={createRef()}
        subject="p1"
        tone="go"
        ready
        busy={false}
        done={false}
        words={{
          idle: w,
          idleShort: w,
          idleTwice: w,
          holding: w,
          armed: w,
          busy: w,
          done: w,
        }}
        onNote={() => {}}
        onConfirm={async () => {}}
      />,
    ),
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.useRealTimers();
});

describe('lifting the finger after a hold', () => {
  const other = () => {
    const pressed = vi.fn();
    const b = document.body.appendChild(document.createElement('button'));
    b.addEventListener('click', pressed);
    return { b, pressed };
  };
  it('never presses what appeared under it, and leaves the next press alone', async () => {
    await act(async () =>
      host.querySelector('button')!.dispatchEvent(pointer('pointerdown')),
    );
    const { b, pressed } = other();
    b.dispatchEvent(pointer('pointerup'));
    b.click();
    expect(pressed).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    b.click();
    expect(pressed).toHaveBeenCalledTimes(1);
    b.remove();
  });
  it('lets a new press through at once', async () => {
    await act(async () =>
      host.querySelector('button')!.dispatchEvent(pointer('pointerdown')),
    );
    const { b, pressed } = other();
    b.dispatchEvent(pointer('pointerup'));
    b.dispatchEvent(pointer('pointerdown', 9));
    b.dispatchEvent(pointer('pointerup', 9));
    b.click();
    expect(pressed).toHaveBeenCalledTimes(1);
    b.remove();
  });
  it('has nothing to say about another finger, or about a press that began elsewhere', async () => {
    const { b, pressed } = other();
    b.dispatchEvent(pointer('pointerup'));
    b.click();
    expect(pressed).toHaveBeenCalledTimes(1);
    await act(async () =>
      host.querySelector('button')!.dispatchEvent(pointer('pointerdown')),
    );
    b.dispatchEvent(pointer('pointerup', 8));
    b.click();
    expect(pressed).toHaveBeenCalledTimes(2);
    b.remove();
  });
});
