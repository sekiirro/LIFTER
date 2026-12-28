'use client';

/** What is typed and not saved, how far it reaches, and one button. */
import { Check, LoaderCircle } from 'lucide-react';
import { useEffect } from 'react';
import type { Exercise } from '../../../lib/exercise-catalog/types';
import { nameOf } from './model';
import { useLibrary } from './store';

export function DockBar() {
  const {
    t,
    dock,
    setDock,
    typing,
    count: saved,
    drafts,
    save,
    discard,
    undo,
    takeBack,
    takeTheirs,
    restore,
    workspace,
    locale,
  } = useLibrary();
  const many = Object.keys(drafts).length;
  const count = saved + (typing ? 1 : 0);
  const show = count > 0 || dock.state !== 'idle';
  const putBack = async (before: Exercise[]) =>
    setDock(
      (await restore(before))
        ? { state: 'idle' }
        : { state: 'told', text: t.notDone, bad: true, before },
    );
  useEffect(() => {
    if (dock.state !== 'saved' && dock.state !== 'told') return;
    const id = setTimeout(() => setDock({ state: 'idle' }), 10_000);
    return () => clearTimeout(id);
  }, [dock, setDock]);
  useEffect(() => {
    const key = (k: KeyboardEvent) => {
      if (!(k.ctrlKey || k.metaKey)) return;
      if (k.key.toLowerCase() === 's') {
        k.preventDefault();
        // A number still being typed is finished first, then everything is saved.
        (document.activeElement as HTMLElement | null)?.blur();
        requestAnimationFrame(() =>
          document.querySelector<HTMLButtonElement>('[data-xlb-save]')?.click(),
        );
      } else if (
        k.key.toLowerCase() === 'z' &&
        !k.shiftKey &&
        !(k.target as HTMLElement).closest(
          'textarea, [data-typing], .xlb-line-edit, .xlb-find, .xlb-make',
        )
      ) {
        if (undo()) k.preventDefault();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [undo]);
  return (
    <div className="xlb-dock-place" data-on={show || undefined} inert={!show}>
      <div
        className="xlb-dock"
        data-state={dock.state}
        role="region"
        aria-label={t.changes(count, many)}
      >
        <span role="status" className="xlb-dock-say">
          {dock.state === 'saving' && !count ? (
            t.saving
          ) : dock.state === 'saved' ? (
            <>
              <Check aria-hidden size={17} />
              {workspace ? t.savedOnly(workspace.name) : t.saved}
            </>
          ) : dock.state === 'failed' ? (
            <span className="xlb-dock-bad">
              {dock.undo ? t.undoFailed : t.failed}
            </span>
          ) : dock.state === 'told' ? (
            <span className={dock.bad ? 'xlb-dock-bad' : undefined}>
              {dock.text}
            </span>
          ) : dock.state === 'conflict' ? (
            t.conflict(nameOf(dock.theirs, locale))
          ) : (
            <>
              <b>{t.changes(count, many)}</b>
              {!workspace && <small>{t.plansKeep}</small>}
            </>
          )}
        </span>
        {dock.state === 'saved' && !count ? (
          <button
            type="button"
            className="xlb-quiet"
            onClick={() => void takeBack(dock.undo)}
          >
            {t.undo}
          </button>
        ) : dock.state === 'conflict' ? (
          <>
            <button
              type="button"
              className="xlb-quiet"
              onClick={() => takeTheirs(dock.theirs, dock.own)}
            >
              {t.takeTheirs}
            </button>
            <button
              type="button"
              className="xlb-go"
              onClick={() => void save(true)}
            >
              {t.keepMine}
            </button>
          </>
        ) : dock.state === 'told' ? (
          <>
            {dock.before && (
              <button
                type="button"
                className="xlb-quiet"
                onClick={() => void putBack(dock.before!)}
              >
                {dock.bad ? t.retry : t.undo}
              </button>
            )}
            <button
              type="button"
              className="xlb-quiet"
              onClick={() => setDock({ state: 'idle' })}
            >
              {t.close}
            </button>
          </>
        ) : dock.state === 'failed' && dock.undo ? (
          <>
            <button
              type="button"
              className="xlb-quiet"
              onClick={() => setDock({ state: 'idle' })}
            >
              {t.leaveIt}
            </button>
            <button
              type="button"
              className="xlb-go"
              onClick={() => dock.undo && void takeBack(dock.undo)}
            >
              {t.retry}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="xlb-quiet"
              disabled={dock.state === 'saving'}
              onClick={discard}
            >
              {t.discard}
            </button>
            <button
              type="button"
              className="xlb-go"
              data-xlb-save=""
              data-own={workspace ? '' : undefined}
              disabled={dock.state === 'saving'}
              onClick={() => void save()}
            >
              {dock.state === 'saving' ? (
                <>
                  <LoaderCircle aria-hidden size={16} className="xlb-spin" />
                  {t.saving}
                </>
              ) : dock.state === 'failed' ? (
                t.retry
              ) : workspace ? (
                t.forOnly(workspace.name)
              ) : (
                t.forEveryone
              )}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
