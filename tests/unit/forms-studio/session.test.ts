// @vitest-environment jsdom
// M3 unsaved guard, M4 undo/redo identity, M5 autosave resumes after an edit.
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { useStudioSession } from '../../../components/tp/forms-studio/useStudioSession';
import type { FormsStaffAdapter } from '../../../lib/forms/staff-contracts';
import {
  draft,
  fakeAdapter,
  flush,
  installDom,
  published,
  snapshotOf,
} from './harness';

let root: Root | undefined;

async function mount(adapter: FormsStaffAdapter) {
  const ref = {} as { current: ReturnType<typeof useStudioSession> };
  function Probe() {
    const session = useStudioSession(adapter, 'wo');
    ref.current = session;
    return null;
  }
  root = createRoot(document.createElement('div'));
  await act(async () => root!.render(createElement(Probe)));
  await flush();
  return ref;
}

const run = async (fn: () => unknown) => {
  await act(async () => {
    await fn();
  });
};
const titled = (form: typeof draft, en: string) => ({
  ...form,
  title: { ...form.title, en },
});

describe('forms studio session', () => {
  beforeAll(installDom);
  afterEach(async () => {
    if (root) await act(async () => root!.unmount());
    root = undefined;
    vi.useRealTimers();
  });

  it('warns before unload only while there are unsaved edits', async () => {
    const s = await mount(fakeAdapter(snapshotOf([draft])));
    await run(() => s.current.open(draft));
    const fire = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(fire()).toBe(false);
    await run(() => s.current.edit(titled(draft, 'Changed')));
    expect(fire()).toBe(true);
    await run(() => s.current.save());
    expect(fire()).toBe(false);
  });

  it('keeps the server revision through undo and redo, so the next save does not conflict', async () => {
    const adapter = fakeAdapter(snapshotOf([draft]));
    const s = await mount(adapter);
    await run(() => s.current.open(draft));
    await run(() => s.current.edit(titled(draft, 'Changed')));
    await run(() => s.current.save());
    expect(s.current.form?.revision).toBe(5);
    await run(() => s.current.undo());
    expect(s.current.form?.title.en).toBe('Intake draft');
    expect(s.current.form?.revision).toBe(5);
    await run(() => s.current.redo());
    expect(s.current.form?.title.en).toBe('Changed');
    expect(s.current.form?.revision).toBe(5);
  });

  it('resets history when a published form becomes a new draft', async () => {
    const s = await mount(fakeAdapter(snapshotOf([published])));
    await run(() => s.current.open(published));
    await run(() => s.current.edit(titled(published, 'Before editing')));
    expect(s.current.canUndo).toBe(true);
    await run(() => s.current.startEditing());
    expect(s.current.form?.status).toBe('draft');
    expect(s.current.canUndo).toBe(false);
  });

  it('clears a failed-save problem on the next edit and autosaves again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const saveDraft = vi
      .fn<FormsStaffAdapter['saveDraft']>()
      .mockResolvedValueOnce({ status: 'invalid' })
      .mockImplementation(async (_r, form) => ({ status: 'ok', form }));
    const s = await mount(fakeAdapter(snapshotOf([draft]), { saveDraft }));
    await run(() => s.current.open(draft));
    await run(() => s.current.edit(titled(draft, 'One')));
    await run(() => vi.advanceTimersByTimeAsync(2000));
    expect(s.current.issue).toBe('invalid');
    await run(() => s.current.edit(titled(draft, 'Two')));
    expect(s.current.issue).toBeNull();
    await run(() => vi.advanceTimersByTimeAsync(11_000));
    expect(saveDraft).toHaveBeenCalledTimes(2);
    expect(s.current.dirty).toBe(false);
  });

  it('keeps a conflict until reload', async () => {
    const s = await mount(
      fakeAdapter(snapshotOf([draft]), {
        saveDraft: vi.fn(async () => ({ status: 'conflict' as const })),
      }),
    );
    await run(() => s.current.open(draft));
    await run(() => s.current.edit(titled(draft, 'Mine')));
    await run(() => s.current.save());
    await run(() => s.current.edit(titled(draft, 'Mine too')));
    expect(s.current.issue).toBe('conflict');
    await run(() => s.current.reloadOpen());
    expect(s.current.issue).toBeNull();
    expect(s.current.form?.title.en).toBe('Intake draft');
    expect(s.current.dirty).toBe(false);
  });

  it('refuses to save a condition cycle', async () => {
    const adapter = fakeAdapter(snapshotOf([draft]));
    const s = await mount(adapter);
    await run(() => s.current.open(draft));
    await run(() =>
      s.current.edit({
        ...draft,
        questions: draft.questions.map((q) =>
          q.id === 'q1'
            ? {
                ...q,
                when: {
                  mode: 'all' as const,
                  conditions: [
                    { questionId: 'q2', operator: 'isAnswered' as const },
                  ],
                },
              }
            : q,
        ),
      }),
    );
    await run(() => s.current.save());
    expect(s.current.issue).toBe('cycle');
    expect(adapter.saveDraft).not.toHaveBeenCalled();
  });
});
