// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { known } from '../../../components/po/tours-studio/known';
import { Start } from '../../../components/po/tours-studio/Start';
import { WordsScope } from '../../../components/po/tours-studio/ui';
import { Tooltip } from 'radix-ui';

const LOOK = { locale: 'en', theme: 'light' } as const;

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal('scrollTo', () => {});
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }));
  Element.prototype.scrollIntoView = () => {};
  HTMLImageElement.prototype.decode = () => Promise.resolve();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function open(props: Partial<Parameters<typeof Start>[0]> = {}) {
  const onChoose = vi.fn();
  const onBack = vi.fn();
  const onAt = vi.fn();
  render(
    <WordsScope locale={props.look?.locale ?? 'en'}>
      <Tooltip.Provider>
        <Start
          look={LOOK}
          known={known}
          at={null}
          empty={false}
          phase="asleep"
          opens="from-part"
          onAt={onAt}
          onChoose={onChoose}
          onBack={onBack}
          onRisen={() => {}}
          {...props}
        />
      </Tooltip.Provider>
    </WordsScope>,
  );
  return {
    onChoose,
    onBack,
    onAt,
    field: screen.getByRole('combobox', { hidden: true }),
    lit: () =>
      screen
        .getAllByRole('option')
        .find((o) => o.getAttribute('aria-selected') === 'true')?.textContent,
    who: () =>
      screen
        .getAllByRole('button')
        .find((b) => b.getAttribute('aria-pressed') === 'true')?.textContent,
  };
}

describe('New tour', () => {
  it('waits with the caret in the question and the first page lit', () => {
    const { field, lit, who } = open();
    expect(document.activeElement).toBe(field);
    expect(who()).toBe('Trainers');
    expect(lit()).toBe('Today');
    expect(screen.getAllByRole('option')).toHaveLength(6);
  });

  it('opens on the page that was looked at last, or on the people the list was about', () => {
    const a = open({ at: 'client:/progress' });
    expect([a.who(), a.lit()]).toEqual(['Clients', 'Progress']);
    cleanup();
    const b = open({ at: 'sales:' });
    expect([b.who(), b.lit()]).toEqual(['Sales', 'Home']);
  });

  it('is walked with the arrows and entered with Enter', () => {
    const { field, lit, who, onChoose } = open();
    fireEvent.keyDown(field, { key: 'ArrowDown' });
    expect(lit()).toBe('Priorities');
    fireEvent.keyDown(field, { key: 'ArrowRight' });
    expect([who(), lit()]).toEqual(['Workspace owners', 'Home']);
    fireEvent.keyDown(field, { key: 'ArrowLeft' });
    // Each kind of people keeps its place.
    expect([who(), lit()]).toEqual(['Trainers', 'Priorities']);
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(onChoose).toHaveBeenCalledTimes(1);
    expect(onChoose.mock.calls[0]![0]).toMatchObject({
      page: { portal: 'trainer', path: '/priority' },
      anchor: null,
    });
  });

  it('leaves the words alone while the pointer crosses them on its way to the page', () => {
    vi.useFakeTimers();
    const { lit } = open();
    const word = (n: number) => screen.getAllByRole('option')[n]!;
    const move = (n: number, x: number, y: number) =>
      fireEvent.pointerMove(word(n), {
        pointerType: 'mouse',
        clientX: x,
        clientY: y,
      });
    // Down the list: every word answers at once.
    move(1, 900, 300);
    expect(lit()).toBe('Priorities');
    act(() => void vi.advanceTimersByTime(300));
    // Across to the page, over the words below, from where it stood still.
    move(2, 840, 340);
    move(3, 780, 380);
    expect(lit()).toBe('Priorities');
    // It stopped there after all.
    act(() => void vi.advanceTimersByTime(300));
    expect(lit()).toBe('Food requests');
    vi.useRealTimers();
  });

  it('finds a part of a page, and starts with it', () => {
    const { field, lit, onChoose } = open();
    fireEvent.change(field, { target: { value: 'your pay' } });
    expect(lit()).toContain('Your pay');
    expect(lit()).toContain('My work');
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(onChoose.mock.calls[0]![0]).toMatchObject({
      page: { path: '/me' },
      anchor: 'tp-my-pay',
    });
  });

  it('says so when nothing has that name, and starts nothing', () => {
    const { field, onChoose } = open();
    fireEvent.change(field, { target: { value: 'zebra' } });
    expect(screen.getByText(/Nothing is called/)).toBeTruthy();
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(onChoose).not.toHaveBeenCalled();
  });

  it('gives up what is typed first, and the question after that', () => {
    const { field, lit, onBack } = open();
    fireEvent.change(field, { target: { value: 'reports' } });
    act(() => void fireEvent.keyDown(field, { key: 'Escape' }));
    expect((field as HTMLInputElement).value).toBe('');
    expect(onBack).not.toHaveBeenCalled();
    expect(lit()).toBe('Reports');
    act(() => void fireEvent.keyDown(field, { key: 'Escape' }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('speaks Arabic, right to left', () => {
    const { field, lit } = open({ look: { locale: 'ar', theme: 'dark' } });
    expect(lit()).toBe('النهارده');
    // Right to left, the next people are on the left.
    fireEvent.keyDown(field, { key: 'ArrowLeft' });
    expect(lit()).toBe('الرئيسية');
    fireEvent.change(field, { target: { value: 'مرتبك' } });
    expect(lit()).toContain('مرتبك');
  });

  it('answers to nothing any more once a page is chosen', () => {
    open({ phase: 'rising' });
    const root = document.querySelector('.tg-start')!;
    expect(root.getAttribute('aria-hidden')).toBe('true');
    expect(root.hasAttribute('inert')).toBe(true);
  });
});
