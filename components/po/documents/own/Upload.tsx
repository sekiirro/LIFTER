'use client';

/** A PDF becomes an own design. Everything about it is found out here, in this browser, before anything is sent. */
import { FileUp, LoaderCircle, X } from 'lucide-react';
import { useEffect, useRef, useState, type DragEvent } from 'react';
import { ROLES, type Problem } from '../../../../lib/documents/own-design';
import { DeckDialog } from '../../deck/shared';
import { css } from '../../studio/parts';
import { useStudio } from '../../studio/store';
import type { NewPage } from '../port';
import { useRoom } from '../room';
import { useBooks } from '../store';
import { CannotRead, readPdf } from './read';
import { ownCopy } from './words';

type Phase =
  | { at: 'empty' | 'reading' | 'cannot' }
  | { at: 'wrong'; problems: Problem[] }
  | {
      at: 'ready' | 'lost';
      file: File;
      pages: NewPage[];
      warnings: Problem[];
    }
  | { at: 'sending'; pages: NewPage[]; n: number };

export const isFileDrag = (e: DragEvent) =>
  e.dataTransfer.types.includes('Files');

export function Upload({
  open,
  file: first,
  onClose,
}: {
  open: boolean;
  file: File | null;
  onClose: () => void;
}) {
  const { locale } = useStudio();
  const { kind, use: choose, setView } = useRoom();
  const { addDesign } = useBooks();
  const w = ownCopy(locale);
  const [phase, setPhase] = useState<Phase>({ at: 'empty' });
  const [name, setName] = useState('');
  const [pictures, setPictures] = useState<string[]>([]);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const reading = useRef<AbortController | null>(null);
  const urls = useRef<string[]>([]);
  const drop = () => {
    urls.current.forEach((u) => URL.revokeObjectURL(u));
    urls.current = [];
  };
  const take = async (file: File) => {
    reading.current?.abort();
    const mine = (reading.current = new AbortController());
    drop();
    setPictures([]);
    setName(file.name);
    setPhase({ at: 'reading' });
    try {
      const got = await readPdf(
        file,
        (i, picture) => {
          if (mine.signal.aborted) return;
          urls.current[i] = URL.createObjectURL(picture);
          setPictures([...urls.current]);
        },
        mine.signal,
      );
      if (mine.signal.aborted) return;
      setPhase(
        got.ok
          ? { at: 'ready', file, pages: got.pages, warnings: got.warnings }
          : { at: 'wrong', problems: got.problems },
      );
    } catch (e) {
      if (mine.signal.aborted) return;
      if (!(e instanceof CannotRead)) console.error(e);
      setPhase({ at: 'cannot' });
    }
  };
  const begun = useRef(false);
  useEffect(() => {
    if (first && !begun.current) {
      begun.current = true;
      void take(first);
    }
  });
  useEffect(
    () => () => {
      reading.current?.abort();
      drop();
    },
    [],
  );
  const send = async () => {
    if (phase.at !== 'ready' && phase.at !== 'lost') return;
    const { file, pages, warnings } = phase;
    setPhase({ at: 'sending', pages, n: 1 });
    const got = await addDesign(file, pages, (arrived) =>
      setPhase({
        at: 'sending',
        pages,
        n: Math.min(arrived + 1, pages.length + 1),
      }),
    );
    if (got.ok) {
      choose('own', got.id);
      setView('open');
      onClose();
    } else if (got.problem) setPhase({ at: 'wrong', problems: [got.problem] });
    else setPhase({ at: 'lost', file, pages, warnings });
  };
  const busy = phase.at === 'sending';
  /* Leaving while it is sent would leave half a design behind. */
  const close = () => {
    if (!busy) onClose();
  };
  const pages = 'pages' in phase ? phase.pages : null;
  const roles =
    pages?.map((p) => p.role) ?? ROLES[Math.max(pictures.length, 4)]!;
  const said =
    phase.at === 'wrong'
      ? phase.problems.map((p) => w.problem[p.code](p))
      : phase.at === 'cannot'
        ? [w.cannot]
        : phase.at === 'lost'
          ? [w.lost]
          : [];
  return (
    <DeckDialog
      open={open}
      onClose={onClose}
      label={w.title}
      className="dk-sheet dc-up"
    >
      <div
        className="dc-up-body"
        onDragOver={(e) => {
          if (!isFileDrag(e)) return;
          e.preventDefault();
          setOver(!busy);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null))
            setOver(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const file = e.dataTransfer.files[0];
          if (file && !busy) void take(file);
        }}
      >
        <header>
          <h2>{w.title}</h2>
          <button
            type="button"
            className="dc-up-x"
            aria-label={w.close}
            disabled={busy}
            onClick={close}
          >
            <X size={20} aria-hidden />
          </button>
        </header>
        <p className="dc-up-lead">{w.lead}</p>
        <ol
          className="dc-up-pages"
          data-over={over || undefined}
          data-reading={phase.at === 'reading' || undefined}
        >
          {roles.map((role, i) => {
            const page = pages?.[i];
            return (
              <li key={role}>
                <span
                  className="dc-up-page"
                  data-role={role}
                  data-wrong={
                    (phase.at === 'wrong' &&
                      phase.problems.some((p) => p.page === i + 1)) ||
                    undefined
                  }
                >
                  {pictures[i] ? (
                    // eslint-disable-next-line @next/next/no-img-element -- drawn here from the chosen file
                    <img src={pictures[i]} alt="" />
                  ) : null}
                  {page ? (
                    <i
                      data-ink={page.ink}
                      style={css({
                        '--x': `${page.area[0] / 1.2}%`,
                        '--y': `${page.area[1] / 2}%`,
                        '--w': `${page.area[2] / 1.2}%`,
                        '--h': `${page.area[3] / 2}%`,
                      })}
                    />
                  ) : null}
                </span>
                <strong>{w.role[role]}</strong>
                {pages || pictures.length ? null : role === 'inside' ? (
                  <small>{w.again}</small>
                ) : role === 'cover' ? null : (
                  <small>{w.optional}</small>
                )}
              </li>
            );
          })}
        </ol>
        {phase.at === 'empty' ? (
          <ul className="dc-up-rules">
            {w.rules.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        ) : (
          <div className="dc-up-said">
            <strong dir="auto">{name}</strong>
            <div role="status">
              {phase.at === 'reading' ? (
                <p>{w.reading}</p>
              ) : phase.at === 'sending' ? (
                <p>{w.sending(phase.n, phase.pages.length + 1)}</p>
              ) : phase.at === 'ready' ? (
                <>
                  <p>{w.space}</p>
                  {phase.warnings.map((p) => (
                    <p key={p.code + p.page}>{w.problem[p.code](p)}</p>
                  ))}
                </>
              ) : null}
            </div>
            <div role="alert">
              {said.map((s) => (
                <p key={s} data-wrong="">
                  {s}
                </p>
              ))}
            </div>
          </div>
        )}
        <footer>
          <input
            ref={input}
            type="file"
            accept="application/pdf,.pdf"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void take(file);
            }}
          />
          <button
            type="button"
            className="st-btn"
            data-main={pages ? undefined : ''}
            disabled={busy}
            onClick={() => input.current?.click()}
          >
            <FileUp size={18} aria-hidden />
            {over ? w.drop : phase.at === 'empty' ? w.choose : w.other}
          </button>
          {pages ? (
            <button
              type="button"
              className="st-btn"
              data-main=""
              aria-busy={busy || undefined}
              onClick={() => void send()}
            >
              {busy ? (
                <LoaderCircle size={18} className="dc-up-turn" aria-hidden />
              ) : null}
              {w.use(w.kind[kind])}
            </button>
          ) : null}
        </footer>
      </div>
    </DeckDialog>
  );
}
