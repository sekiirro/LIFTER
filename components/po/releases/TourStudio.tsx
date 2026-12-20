'use client';

/*
 * Product tour builder (P10-5). Pick a portal and a page, click the parts of the page to explain,
 * write each step in English and Arabic, then play the tour exactly as people will see it.
 * Pages load from the synthetic showcase in a same-origin frame (never real client data); only
 * elements that carry a `data-tour` name can be pointed at, so tours survive redesigns.
 * Modes as in the Changelog Studio: `preview` (synthetic) and `local` (this browser, PO-BG-14).
 */
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  Crosshair,
  Map,
  Play,
  Plus,
  Route,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  PORTALS,
  move,
  newTourStep,
  validateTour,
  type Placement,
  type Portal,
  type Release,
  type Tour,
  type TourStep,
} from '../../../lib/platform-owner/releases';
import {
  fillR,
  portalOneKey,
  releasesCopy,
} from '../../../lib/platform-owner/releases-copy';
import {
  loadLocalReleases,
  loadLocalTours,
  saveLocalTours,
  serverReleaseStore,
} from '../../../lib/platform-owner/release-store';
import {
  pageFor,
  pagesFor,
  realPathFor,
} from '../../../lib/platform-owner/tour-pages';
import { Button } from '../../ds/Button';
import { PageHeader } from '../../ds/PageHeader';
import { SegmentedControl } from '../../ds/SegmentedControl';
import { TextField } from '../../ds/TextField';
import { Toggle } from '../../ds/Toggle';
import { useShellCopy } from '../../shell/wo/hooks';
import { TourRunner, type TourHost } from '../../tours/TourRunner';
import { AlertNotification } from '../../ui/AlertNotification';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { WaitingNote } from '../workspaces/WaitingNote';
import { DEVICE_WIDTH, tourLabels, type Device } from './PreviewStage';
import { BilingualField, IconButton } from './studio-kit';
import '../workspaces/workspaces.css';
import './release-studio.css';

const PLACEMENTS: readonly Placement[] = [
  'auto',
  'top',
  'bottom',
  'start',
  'end',
];
const PICK_STYLE = `[data-tour]{outline:2px dashed rgb(0 122 255 / .75)!important;outline-offset:2px!important;cursor:crosshair!important}
[data-tour][data-tour-hover]{outline:3px solid rgb(0 122 255)!important;background-color:rgb(0 122 255 / .1)!important}
*{cursor:crosshair!important}`;

function firstPreviewPortal(): Portal {
  return PORTALS.find((p) => pagesFor(p).some((pg) => pg.preview)) ?? 'client';
}

function blankTour(portal: Portal): Tour {
  return {
    id: crypto.randomUUID(),
    name: '',
    portal,
    steps: [],
    updatedAt: new Date().toISOString(),
  };
}

export function TourStudio({
  mode,
  initialTours = [],
  initialReleases = [],
  initialError = null,
}: {
  mode: 'preview' | 'local' | 'server';
  initialTours?: Tour[];
  initialReleases?: Release[];
  initialError?: string | null;
}) {
  const { locale, dir } = useShellCopy();
  const c = releasesCopy(locale);
  const [tours, setTours] = useState<Tour[]>(initialTours);
  const [releases, setReleases] = useState<Release[]>(initialReleases);
  const [loaded, setLoaded] = useState(mode !== 'local');
  const [openId, setOpenId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Tour | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [saveFailed, setSaveFailed] = useState(initialError !== null);
  const [serverError, setServerError] = useState<string | null>(initialError);
  const prevServerTours = useRef(initialTours);

  useEffect(() => {
    if (mode !== 'local') return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read browser-only drafts after hydration (PO-BG-14)
    setTours(loadLocalTours());
    setReleases(loadLocalReleases());
    setLoaded(true);
  }, [mode]);
  useEffect(() => {
    if (mode !== 'server' || !loaded) return;
    if (prevServerTours.current === tours) return;
    const prev = prevServerTours.current;
    prevServerTours.current = tours;
    const changed = tours.filter((tour) => !prev.includes(tour));
    if (changed.length === 0) return;
    const timer = window.setTimeout(() => {
      void Promise.all(
        changed.map((tour) => serverReleaseStore.saveTour(tour)),
      ).then((results) => {
        setSaveFailed(results.some((result) => !result.ok));
        const failed = results.find((result) => !result.ok);
        setServerError(failed && !failed.ok ? failed.code : null);
      });
    }, 450);
    return () => window.clearTimeout(timer);
  }, [mode, loaded, tours]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reflects the browser storage write result
    if (mode === 'local' && loaded) setSaveFailed(!saveLocalTours(tours));
  }, [mode, loaded, tours]);
  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(id);
  }, [toast]);

  const open = tours.find((t) => t.id === openId) ?? null;
  const update = (next: Tour) =>
    setTours((list) =>
      list.map((t) =>
        t.id === next.id ? { ...next, updatedAt: new Date().toISOString() } : t,
      ),
    );
  const usedIn = (t: Tour) =>
    releases.filter((r) => r.tourIds.includes(t.id)).length;

  const create = () => {
    const t = blankTour(firstPreviewPortal());
    setTours((list) => [t, ...list]);
    setOpenId(t.id);
  };

  return (
    <main className="po-wd rs" dir={dir} data-tour-studio="">
      {open ? (
        <TourEditor
          key={open.id}
          tour={open}
          onChange={update}
          onBack={() => setOpenId(null)}
          onDelete={() => setDeleting(open)}
        />
      ) : (
        <>
          <PageHeader
            icon={<Route />}
            title={c.tours}
            subtitle={c.toursLead}
            actions={
              <Button size="lg" shape="capsule" onClick={create}>
                <Plus size={18} aria-hidden /> {c.newTour}
              </Button>
            }
          />

          {mode === 'local' ? (
            <WaitingNote title={c.localNote} body={c.localNoteBody} />
          ) : null}
          {saveFailed ? (
            <AlertNotification
              tone="error"
              title={
                mode === 'server'
                  ? locale === 'ar'
                    ? 'ماقدرناش نحفظ الجولة دي. جرّب تاني.'
                    : 'Couldn’t save this tour. Try again.'
                  : c.saveFailed
              }
              dismissible={false}
            />
          ) : null}
          {serverError ? (
            <p className="m-0 text-footnote text-red-text" role="alert">
              {serverError}
            </p>
          ) : null}

          {!loaded ? null : tours.length === 0 ? (
            <div className="po-wd-empty rs-empty">
              <Map size={28} aria-hidden className="text-label-tertiary" />
              <p className="m-0 text-title-3 font-semibold text-label">
                {c.tourEmptyTitle}
              </p>
              <p className="m-0 text-subheadline text-label-secondary">
                {c.tourEmptyBody}
              </p>
              <Button size="lg" shape="capsule" onClick={create}>
                {c.newTour}
              </Button>
            </div>
          ) : (
            <ul className="rs-library">
              {[...tours]
                .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
                .map((t) => {
                  const name = t.name || c.untitledTour;
                  const n = usedIn(t);
                  return (
                    <li key={t.id} className="rs-card">
                      <button
                        type="button"
                        className="rs-card-open"
                        onClick={() => setOpenId(t.id)}
                      >
                        <span className="rs-card-top">
                          <span className="rs-card-icon" aria-hidden>
                            <Map size={18} />
                          </span>
                          <span className="rs-version">
                            {c[portalOneKey(t.portal)]}
                          </span>
                        </span>
                        <span className="min-w-0 truncate text-headline text-label">
                          {name}
                        </span>
                        <span className="rs-card-meta">
                          {fillR(c.stepCount, { n: t.steps.length })}
                          {n > 0 ? ` · ${fillR(c.usedIn, { n })}` : ''}
                        </span>
                      </button>
                      <span className="rs-card-tools">
                        <button
                          type="button"
                          className="rs-chip"
                          onClick={() => setDeleting(t)}
                        >
                          <Trash2 size={13} aria-hidden /> {c.deleteTour}
                        </button>
                      </span>
                    </li>
                  );
                })}
            </ul>
          )}
        </>
      )}

      <ConfirmDialog
        open={deleting !== null}
        title={c.deleteTourTitle}
        description={c.deleteTourBody}
        confirmLabel={c.deleteTour}
        cancelLabel={c.cancel}
        tone="destructive"
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          const gone = deleting;
          setDeleting(null);
          if (!gone) return;
          void (async () => {
            const result =
              mode === 'server'
                ? await serverReleaseStore.deleteTour(gone.id)
                : { ok: true as const };
            if (!result.ok) {
              setSaveFailed(true);
              setServerError(result.code);
              return;
            }
            setSaveFailed(false);
            setServerError(null);
            setTours((list) => list.filter((t) => t.id !== gone.id));
            if (openId === gone.id) setOpenId(null);
            setToast(c.tourDeleted);
          })();
        }}
      />

      {toast ? (
        <div className="rs-toast" role="status">
          {toast}
        </div>
      ) : null}
    </main>
  );
}

/* Editor -------------------------------------------------------------------------------------- */

function TourEditor({
  tour,
  onChange,
  onBack,
  onDelete,
}: {
  tour: Tour;
  onChange: (next: Tour) => void;
  onBack: () => void;
  onDelete: () => void;
}) {
  const { locale } = useShellCopy();
  const c = releasesCopy(locale);
  const pages = pagesFor(tour.portal);
  const firstPreview = pages.find((p) => p.preview) ?? null;
  const [pagePath, setPagePath] = useState<string>(
    tour.steps[0]?.path ?? firstPreview?.path ?? pages[0]?.path ?? '/',
  );
  const page = pageFor(tour.portal, pagePath);
  const [frameSrc, setFrameSrc] = useState<string | null>(
    page?.preview ?? null,
  );
  const [frameDoc, setFrameDoc] = useState<Document | null>(null);
  const [anchors, setAnchors] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const [selected, setSelected] = useState<string | null>(
    tour.steps[0]?.id ?? null,
  );
  const [device, setDevice] = useState<Device>('desktop');
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [playing, setPlaying] = useState<number | null>(null);
  const [ended, setEnded] = useState<string | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);

  const step = tour.steps.find((s) => s.id === selected) ?? null;
  const issues = validateTour(tour);
  const setSteps = (steps: TourStep[]) => onChange({ ...tour, steps });
  const patchStep = (id: string, patch: Partial<TourStep>) =>
    setSteps(tour.steps.map((s) => (s.id === id ? { ...s, ...patch } : s)));

  const showPage = useCallback(
    (path: string) => {
      setPagePath(path);
      setAnchors([]);
      setFrameDoc(null);
      setFrameSrc(pageFor(tour.portal, path)?.preview ?? null);
    },
    [tour.portal],
  );

  // Anchor census for the page in the frame (re-read as the sample page hydrates and changes).
  useEffect(() => {
    if (!frameDoc) return;
    const read = () => {
      const names = new Set<string>();
      frameDoc.querySelectorAll<HTMLElement>('[data-tour]').forEach((el) => {
        const name = el.getAttribute('data-tour');
        if (name) names.add(name);
      });
      setAnchors((prev) => {
        const next = [...names].sort();
        return prev.length === next.length &&
          prev.every((a, i) => a === next[i])
          ? prev
          : next;
      });
    };
    read();
    const id = window.setInterval(read, 1200);
    return () => window.clearInterval(id);
  }, [frameDoc]);

  // Theme inside the frame follows the studio's theme switch.
  useEffect(() => {
    frameDoc?.documentElement.setAttribute('data-scope-theme', theme);
  }, [frameDoc, theme]);

  // Picker: outline every named element, follow the pointer, take the click (never the page's own action).
  useEffect(() => {
    if (!picking || !frameDoc) return;
    const doc = frameDoc;
    const style = doc.createElement('style');
    style.setAttribute('data-tour-picker', '');
    style.textContent = PICK_STYLE;
    doc.head.appendChild(style);
    const clearHover = () =>
      doc
        .querySelectorAll('[data-tour-hover]')
        .forEach((n) => n.removeAttribute('data-tour-hover'));
    const named = (target: EventTarget | null) =>
      (target as Element | null)?.closest?.('[data-tour]') as
        HTMLElement | null | undefined;
    const over = (e: Event) => {
      clearHover();
      named(e.target)?.setAttribute('data-tour-hover', '');
    };
    const swallow = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
    };
    const click = (e: Event) => {
      swallow(e);
      const name = named(e.target)?.getAttribute('data-tour');
      if (!name) return;
      const s = newTourStep(pagePath, name);
      onChange({ ...tour, steps: [...tour.steps, s] });
      setSelected(s.id);
      setPicking(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPicking(false);
    };
    doc.addEventListener('mouseover', over, true);
    doc.addEventListener('pointerdown', swallow, true);
    doc.addEventListener('mousedown', swallow, true);
    doc.addEventListener('submit', swallow, true);
    doc.addEventListener('click', click, true);
    doc.addEventListener('keydown', key, true);
    return () => {
      style.remove();
      clearHover();
      doc.removeEventListener('mouseover', over, true);
      doc.removeEventListener('pointerdown', swallow, true);
      doc.removeEventListener('mousedown', swallow, true);
      doc.removeEventListener('submit', swallow, true);
      doc.removeEventListener('click', click, true);
      doc.removeEventListener('keydown', key, true);
    };
  }, [picking, frameDoc, pagePath, tour, onChange]);

  useEffect(() => {
    if (!picking) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPicking(false);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [picking]);

  const host = useMemo<TourHost>(
    () => ({
      document: () => {
        try {
          return frame.current?.contentDocument ?? null;
        } catch {
          return null;
        }
      },
      viewport: () => ({
        width: frame.current?.clientWidth ?? 0,
        height: frame.current?.clientHeight ?? 0,
      }),
      path: () => {
        try {
          return (
            realPathFor(
              tour.portal,
              frame.current?.contentWindow?.location.pathname ?? '',
            ) ?? ''
          );
        } catch {
          return '';
        }
      },
      navigate: (path) => showPage(path),
    }),
    [tour.portal, showPage],
  );

  const play = () => {
    const first = tour.steps[0];
    if (!first) return;
    setPicking(false);
    setEnded(null);
    if (first.path !== pagePath) showPage(first.path);
    setPlaying(Date.now());
  };

  const selectStep = (s: TourStep) => {
    setSelected(s.id);
    if (s.path !== pagePath) showPage(s.path);
  };

  const addCentred = () => {
    const s = newTourStep(pagePath, null);
    setSteps([...tour.steps, s]);
    setSelected(s.id);
  };

  const anchorOptions = step
    ? [
        ...new Set([
          ...(step.path === pagePath ? anchors : []),
          ...(step.anchor ? [step.anchor] : []),
        ]),
      ].sort()
    : [];
  const noPreview = !page?.preview;

  return (
    <section className="rs-editor" aria-labelledby="tb-title">
      <header className="rs-editor-head">
        <button type="button" className="rs-back" onClick={onBack}>
          <ChevronLeft size={20} aria-hidden className="rtl:rotate-180" />{' '}
          {c.tours}
        </button>
        <h1
          id="tb-title"
          className="m-0 truncate text-title-2 font-bold text-label"
        >
          {tour.name || c.untitledTour}
        </h1>
        <div className="rs-head-actions">
          <Button variant="gray" shape="capsule" onClick={onDelete}>
            <Trash2 size={16} aria-hidden /> {c.deleteTour}
          </Button>
          <Button
            shape="capsule"
            onClick={play}
            disabled={tour.steps.length === 0 || playing !== null}
          >
            <Play size={16} aria-hidden /> {c.playTour}
          </Button>
        </div>
      </header>

      <div className="tb-grid">
        <div className="tb-page">
          <div className="rs-matrix">
            <label className="sr-only" htmlFor="tb-page">
              {c.page}
            </label>
            <select
              id="tb-page"
              className="rs-select"
              value={pagePath}
              onChange={(e) => {
                setPicking(false);
                showPage(e.target.value);
              }}
            >
              {pages.map((p) => (
                <option key={p.path} value={p.path}>
                  {locale === 'ar' ? p.name.ar : p.name.en}
                </option>
              ))}
            </select>
            <SegmentedControl<Device>
              aria-label={c.deviceLabel}
              size="sm"
              value={device}
              onValueChange={setDevice}
              segments={[
                { value: 'desktop', label: c.device_desktop },
                { value: 'tablet', label: c.device_tablet },
                { value: 'phone', label: c.device_phone },
              ]}
            />
            <SegmentedControl<'light' | 'dark'>
              aria-label={c.themeLabel}
              size="sm"
              value={theme}
              onValueChange={setTheme}
              segments={[
                { value: 'light', label: c.light },
                { value: 'dark', label: c.dark },
              ]}
            />
            <span className="ms-auto">
              {picking ? null : (
                <Button
                  variant="tinted"
                  size="sm"
                  shape="capsule"
                  onClick={() => {
                    setEnded(null);
                    setPicking(true);
                  }}
                  disabled={noPreview || !frameDoc || playing !== null}
                >
                  <Crosshair size={15} aria-hidden /> {c.pickElement}
                </Button>
              )}
            </span>
          </div>

          {picking ? (
            <div className="tb-picking-bar" role="status">
              <span>{anchors.length === 0 ? c.noAnchors : c.picking}</span>
              <Button
                variant="plain"
                size="sm"
                onClick={() => setPicking(false)}
              >
                <X size={15} aria-hidden /> {c.stopPicking}
              </Button>
            </div>
          ) : !noPreview && frameDoc ? (
            <p className="m-0 text-footnote text-label-secondary">
              {anchors.length === 0
                ? c.noAnchors
                : fillR(c.anchorsHere, { n: anchors.length })}
            </p>
          ) : null}

          <div
            className="tb-frame-wrap"
            style={{
              inlineSize: `min(100%, ${DEVICE_WIDTH[device]}px)`,
              marginInline: 'auto',
            }}
          >
            {noPreview ? (
              <div className="pv-ended">
                <p className="m-0 text-subheadline text-label">
                  {c.noSamplePage}
                </p>
              </div>
            ) : frameSrc ? (
              <iframe
                key={frameSrc}
                ref={frame}
                src={frameSrc}
                title={c.previewSample}
                onLoad={() => {
                  try {
                    const doc = frame.current?.contentDocument ?? null;
                    setFrameDoc(doc);
                    const real = realPathFor(
                      tour.portal,
                      frame.current?.contentWindow?.location.pathname ?? '',
                    );
                    if (real && real !== pagePath) setPagePath(real);
                  } catch {
                    setFrameDoc(null);
                  }
                }}
              />
            ) : null}

            {playing !== null ? (
              <TourRunner
                key={playing}
                tour={tour}
                locale={locale}
                host={host}
                labels={tourLabels(c)}
                layer="contained"
                waitMs={10000}
                onEnd={(how) => {
                  setPlaying(null);
                  setEnded(
                    fillR(c.tourEnded, {
                      how: how === 'finished' ? c.tourFinished : c.tourSkipped,
                    }),
                  );
                }}
              />
            ) : null}
          </div>
          {ended ? (
            <p className="m-0 text-footnote text-label-secondary" role="status">
              {ended}
            </p>
          ) : null}
        </div>

        <aside className="rs-inspector" aria-label={c.tourSteps}>
          <TextField
            label={c.tourName}
            value={tour.name}
            onChange={(e) => onChange({ ...tour, name: e.target.value })}
          />
          <label className="grid gap-1">
            <span className="text-subheadline text-label-secondary">
              {c.tourPortal}
            </span>
            <select
              className="rs-select"
              value={tour.portal}
              disabled={tour.steps.length > 0}
              onChange={(e) => {
                const portal = e.target.value as Portal;
                onChange({ ...tour, portal });
                const first =
                  pagesFor(portal).find((p) => p.preview) ??
                  pagesFor(portal)[0];
                setPicking(false);
                setPagePath(first?.path ?? '/');
                setFrameDoc(null);
                setAnchors([]);
                setFrameSrc(first?.preview ?? null);
              }}
            >
              {PORTALS.map((p) => (
                <option key={p} value={p}>
                  {c[portalOneKey(p)]}
                </option>
              ))}
            </select>
          </label>

          {issues.length > 0 ? (
            <div className="rs-issues">
              <p className="m-0 text-subheadline font-semibold text-label">
                {c.tourIssues}
              </p>
              <ul>
                {issues.map((i) => (
                  <li key={i}>{c[`tissue_${i}`]}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <h2 className="m-0 text-headline text-label">{c.tourSteps}</h2>
          {tour.steps.length === 0 ? (
            <p className="m-0 text-subheadline text-label-secondary">
              {c.stepsEmpty}
            </p>
          ) : (
            <ol className="tb-steps">
              {tour.steps.map((s, i) => (
                <li key={s.id} className="grid gap-1">
                  <button
                    type="button"
                    className="tb-step"
                    aria-current={s.id === selected ? 'step' : undefined}
                    onClick={() => selectStep(s)}
                  >
                    <span className="rs-screen-n">{i + 1}</span>
                    <span className="grid min-w-0 gap-0.5">
                      <span className="truncate text-subheadline font-semibold text-label">
                        {(locale === 'ar' ? s.title.ar : s.title.en) ||
                          fillR(c.stepN, { n: i + 1 })}
                      </span>
                      <span className="tb-anchor">{s.anchor ?? '—'}</span>
                    </span>
                  </button>
                  {s.id === selected ? (
                    <span className="rs-block-tools">
                      <IconButton
                        label={c.moveUp}
                        disabled={i === 0}
                        onClick={() => setSteps(move(tour.steps, i, i - 1))}
                      >
                        <ArrowUp size={15} aria-hidden />
                      </IconButton>
                      <IconButton
                        label={c.moveDown}
                        disabled={i === tour.steps.length - 1}
                        onClick={() => setSteps(move(tour.steps, i, i + 1))}
                      >
                        <ArrowDown size={15} aria-hidden />
                      </IconButton>
                      <IconButton
                        label={c.remove}
                        tone="danger"
                        onClick={() => {
                          setSteps(tour.steps.filter((x) => x.id !== s.id));
                          setSelected(null);
                        }}
                      >
                        <Trash2 size={15} aria-hidden />
                      </IconButton>
                    </span>
                  ) : null}
                </li>
              ))}
            </ol>
          )}
          <button type="button" className="rs-add" onClick={addCentred}>
            <Plus size={15} aria-hidden /> {c.addStep}
          </button>

          {step ? (
            <div className="rs-block">
              <label className="grid gap-1">
                <span className="text-subheadline text-label-secondary">
                  {c.page}
                </span>
                <select
                  className="rs-select"
                  value={step.path}
                  onChange={(e) => {
                    patchStep(step.id, {
                      path: e.target.value,
                      anchor: null,
                      spotlight: false,
                    });
                    showPage(e.target.value);
                  }}
                >
                  {pages.map((p) => (
                    <option key={p.path} value={p.path}>
                      {locale === 'ar' ? p.name.ar : p.name.en}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1">
                <span className="text-subheadline text-label-secondary">
                  {c.element}
                </span>
                <select
                  className="rs-select"
                  value={step.anchor ?? ''}
                  onChange={(e) => {
                    const anchor = e.target.value || null;
                    patchStep(step.id, {
                      anchor,
                      spotlight: anchor !== null,
                      waitForClick: anchor ? step.waitForClick : false,
                    });
                  }}
                >
                  <option value="">{c.noElement}</option>
                  {anchorOptions.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </label>
              <BilingualField
                value={step.title}
                onChange={(title) => patchStep(step.id, { title })}
                labels={[c.stepTitleEn, c.stepTitleAr]}
              />
              <BilingualField
                value={step.body}
                onChange={(body) => patchStep(step.id, { body })}
                labels={[c.stepBodyEn, c.stepBodyAr]}
                multiline
              />
              <label className="grid gap-1">
                <span className="text-subheadline text-label-secondary">
                  {c.placement}
                </span>
                <select
                  className="rs-select"
                  value={step.placement}
                  disabled={!step.anchor}
                  onChange={(e) =>
                    patchStep(step.id, {
                      placement: e.target.value as Placement,
                    })
                  }
                >
                  {PLACEMENTS.map((p) => (
                    <option key={p} value={p}>
                      {c[`place_${p}`]}
                    </option>
                  ))}
                </select>
              </label>
              {step.anchor ? (
                <>
                  <Toggle
                    label={c.spotlightToggle}
                    checked={step.spotlight}
                    onCheckedChange={(spotlight) =>
                      patchStep(step.id, { spotlight })
                    }
                  />
                  <Toggle
                    label={c.waitForClick}
                    description={c.waitForClickHint}
                    checked={step.waitForClick}
                    onCheckedChange={(waitForClick) =>
                      patchStep(step.id, { waitForClick })
                    }
                  />
                </>
              ) : null}
              <Toggle
                label={c.optionalToggle}
                description={c.optionalHint}
                checked={step.optional}
                onCheckedChange={(optional) => patchStep(step.id, { optional })}
              />
            </div>
          ) : null}
        </aside>
      </div>
    </section>
  );
}
