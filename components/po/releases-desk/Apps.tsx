'use client';

/* The four apps with one update in them. The open one is live: its buttons, parts and pictures answer as they will for
   people. Who gets it is only ever said here, never changed by looking. */
import { Eye } from 'lucide-react';
import {
  startTransition,
  useCallback,
  useEffect,
  useState,
  type ReactNode,
  type Ref,
} from 'react';
import {
  PORTALS,
  screensFor,
  type ButtonAction,
  type Portal,
  type Tour,
} from '../../../lib/platform-owner/releases';
import { pageFor } from '../../../lib/platform-owner/tour-pages';
import type { Lang, Row } from '../../../lib/releases/model';
import { ToursAs } from '../../releases/message/Message';
import { AppPage, pageOf, StageWindow, type Look } from './AppWindow';
import { gets, theirName } from './Clauses';
import { APP, deskCopy, fill } from './copy';
import { Glyph } from './marks';
import { Stage, type StageHandle } from './Stage';
import { Btn } from './ui';

/** Leaves room for the page's head and for the first line of what follows. */
export function useStageHeight(most: number, spare = 452) {
  const [h, setH] = useState(most);
  useEffect(() => {
    const read = () =>
      setH(
        Math.round(Math.min(most, Math.max(320, window.innerHeight - spare))),
      );
    read();
    window.addEventListener('resize', read);
    return () => window.removeEventListener('resize', read);
  }, [most, spare]);
  return h;
}

/** The part of a turned app that is shown: the update in it, or else what makes it that app. */
export function partOf(p: Portal, row: Row | null): number {
  if (p === 'client') return 0;
  if (row)
    return row.delivery === 'history'
      ? 0.585
      : row.presentation === 'spotlight'
        ? 0.7
        : row.presentation === 'sheet'
          ? 0.5
          : 0.14;
  return { trainer: 0.17, workspace_owner: 0.165, sales: 0 }[p];
}

const reaches = (row: Row, p: Portal) =>
  row.portals.includes(p) && screensFor(row, p).length > 0;
/** The app that is alive. It changes once the movement is over, so nothing heavy shares a frame with it. */
export function useAwake(view: Portal) {
  const [awake, setAwake] = useState(view);
  useEffect(() => {
    const t = window.setTimeout(
      () => startTransition(() => setAwake(view)),
      460,
    );
    return () => window.clearTimeout(t);
  }, [view]);
  return awake;
}

/** Another update comes into the app that is looked at first, and then into the others, one after the other. */
function useCascade(row: Row | null, view: Portal): Record<Portal, Row | null> {
  const all = (r: Row | null) =>
    Object.fromEntries(PORTALS.map((p) => [p, r])) as Record<
      Portal,
      Row | null
    >;
  const [shown, setShown] = useState(() => all(row));
  const [was, setWas] = useState(row);
  if (row !== was) {
    setWas(row);
    // The same one with other words, or the first one: everywhere at once.
    setShown(
      row && was && row.id !== was.id ? { ...shown, [view]: row } : all(row),
    );
  }
  useEffect(() => {
    const late = PORTALS.filter((p) => shown[p] !== row);
    if (!late.length) return;
    const t = window.setTimeout(
      () => startTransition(() => setShown((s) => ({ ...s, [late[0]!]: row }))),
      70,
    );
    return () => window.clearTimeout(t);
  }, [shown, row]);
  return shown;
}

export function Apps({
  row,
  tours,
  lang,
  theme,
  view,
  onView,
  height,
  seeIn,
  phone,
  onAudience,
  children,
  handle,
}: {
  row: Row | null;
  tours: readonly Tour[];
  lang: Lang;
  theme: 'light' | 'dark';
  view: Portal;
  onView: (p: Portal) => void;
  height: number;
  seeIn: Lang;
  phone: boolean;
  onAudience?: () => void;
  children?: ReactNode;
  handle?: Ref<StageHandle>;
}) {
  const c = deskCopy(lang);
  const [note, setNote] = useState('');
  /** The app comes to life once it has arrived, so nothing heavy shares a frame with the movement. */
  const awake = useAwake(view);
  useEffect(() => {
    if (!note) return;
    const t = window.setTimeout(() => setNote(''), 4200);
    return () => window.clearTimeout(t);
  }, [note]);
  const isPhone = (p: Portal) => phone || p === 'client';
  // The pages in the other language are fetched before somebody asks for them, so the change never shows an empty app.
  useEffect(() => {
    const t = window.setTimeout(() => {
      for (const p of PORTALS) {
        const src = pageOf(p, {
          lang: seeIn === 'ar' ? 'en' : 'ar',
          theme,
          device: phone || p === 'client' ? 'phone' : 'desktop',
        });
        if (src)
          void Object.assign(new Image(), { src })
            .decode()
            .catch(() => undefined);
      }
    }, 900);
    return () => window.clearTimeout(t);
  }, [seeIn, theme, phone]);
  const has = (p: Portal) => Boolean(row && reaches(row, p));
  const rows = useCascade(row, view);
  const onPress = useCallback(
    (p: Portal, a: ButtonAction) => {
      if (a.kind === 'open')
        setNote(
          fill(c.opensPage, { page: pageFor(p, a.path)?.name[lang] ?? a.path }),
        );
      if (a.kind === 'tour')
        setNote(
          fill(c.startsTour, {
            tour: tours.find((t) => t.id === a.tourId)?.name ?? '',
          }),
        );
    },
    [c, lang, tours],
  );
  const part = (p: Portal) => partOf(p, row && has(p) ? row : null);
  return (
    <ToursAs.Provider value={tours}>
      <section className="rd-apps" aria-label={c.viewAs}>
        <Stage
          view={view}
          onView={onView}
          name={c.viewAs}
          part={part}
          gets={has}
          lang={lang}
          theme={theme}
          height={height}
          phones={isPhone}
          handle={handle}
          app={(p, open, size) => {
            const look: Look = {
              lang: seeIn,
              theme,
              device: isPhone(p) ? 'phone' : 'desktop',
            };
            const scale = size.w / (isPhone(p) ? 390 : 1280);
            const own = rows[p];
            return row && own ? (
              <>
                <StageWindow
                  key={`${own.id}|${seeIn}|${theme}`}
                  release={own}
                  portal={p}
                  lang={seeIn}
                  theme={theme}
                  device={look.device}
                  scale={scale}
                  message={reaches(own, p)}
                  live={awake === p}
                  onPress={onPress}
                />
                {open && !has(p) ? (
                  <Out
                    portal={p}
                    lang={lang}
                    small={size.w < 460}
                    onAudience={
                      onAudience &&
                      row.status === 'draft' &&
                      row.attempt?.result !== 'unknown'
                        ? onAudience
                        : undefined
                    }
                  />
                ) : null}
              </>
            ) : (
              <div
                className="rd-window"
                data-scope-theme={theme}
                data-device={look.device}
              >
                <div
                  className="rd-world"
                  style={{
                    inlineSize: `${100 / scale}%`,
                    blockSize: `${100 / scale}%`,
                    scale: String(scale),
                  }}
                  dir={seeIn === 'ar' ? 'rtl' : 'ltr'}
                >
                  <AppPage portal={p} look={look} />
                </div>
              </div>
            );
          }}
          label={(p) => (
            <>
              <Glyph portal={p} off={Boolean(row) && !has(p)} />
              <span>
                <b>{theirName(p, lang)}</b>
                {row ? <small>{gets(row, p, lang)}</small> : null}
              </span>
            </>
          )}
        >
          {children}
        </Stage>
        {note ? (
          <p className="rd-note" role="status">
            {note}
          </p>
        ) : null}
      </section>
    </ToursAs.Provider>
  );
}

/** Said on the app itself: it is only being looked at. */
export function Out({
  portal,
  lang,
  small,
  onAudience,
  children,
}: {
  portal: Portal;
  lang: Lang;
  small?: boolean;
  onAudience?: () => void;
  children?: ReactNode;
}) {
  const c = deskCopy(lang);
  return (
    <div
      className="rd-out"
      data-small={small || undefined}
      lang={lang}
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      data-hold=""
    >
      <i aria-hidden>
        <Eye size={18} />
      </i>
      <p>
        <b>
          {fill(c.notFor, {
            who: lang === 'ar' ? APP[portal].ar : theirName(portal, lang),
          })}
        </b>
        <span>{c.notForMore}</span>
      </p>
      {children ??
        (onAudience ? (
          <Btn look="soft" onClick={onAudience}>
            {c.changeWho}
          </Btn>
        ) : null)}
    </div>
  );
}
