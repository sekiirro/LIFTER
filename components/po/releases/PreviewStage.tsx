'use client';

/*
 * Live preview (P10-6): the real Announcement and TourRunner, contained in a device frame,
 * for any portal × language × device × theme. Tours run over the synthetic showcase page
 * for the step (same-origin frame), never over real data. Nothing here publishes, navigates
 * the studio, or records viewer state.
 */
import { RotateCcw } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import {
  screensFor,
  type ButtonAction,
  type Portal,
  type Release,
  type Tour,
} from '../../../lib/platform-owner/releases';
import {
  fillR,
  type ReleasesCopy,
} from '../../../lib/platform-owner/releases-copy';
import { pageFor, realPathFor } from '../../../lib/platform-owner/tour-pages';
import {
  Announcement,
  type AnnouncementLabels,
} from '../../releases/Announcement';
import {
  TourRunner,
  type TourHost,
  type TourLabels,
} from '../../tours/TourRunner';

export type Device = 'desktop' | 'tablet' | 'phone';
export const DEVICE_WIDTH: Record<Device, number> = {
  desktop: 1024,
  tablet: 768,
  phone: 390,
};
const DEVICE_HEIGHT: Record<Device, number> = {
  desktop: 620,
  tablet: 680,
  phone: 720,
};

export function announcementLabels(c: ReleasesCopy): AnnouncementLabels {
  return {
    close: c.close,
    back: c.rtBack,
    screenOf: c.rtScreenOf,
    compare: c.rtCompare,
    imageMissing: c.rtImageMissing,
    mediaPending: c.rtMediaPending,
  };
}

export function tourLabels(c: ReleasesCopy): TourLabels {
  return {
    next: c.rtNext,
    back: c.rtBack,
    skip: c.rtSkip,
    finish: c.rtFinish,
    stepOf: c.rtStepOf,
    clickHint: c.rtClickHint,
    close: c.close,
  };
}

/** A calm stand-in for the portal behind the announcement (no real data). */
function Backdrop({ portal, device }: { portal: Portal; device: Device }) {
  const rail = device === 'desktop';
  return (
    <div className="pv-backdrop" data-portal={portal} aria-hidden>
      {rail ? (
        <div className="pv-rail">
          {Array.from({ length: 7 }, (_, i) => (
            <span key={i} style={{ inlineSize: `${50 + ((i * 17) % 40)}%` }} />
          ))}
        </div>
      ) : null}
      <div className="pv-main">
        <span className="pv-title" />
        <div className="pv-cards">
          {Array.from({ length: device === 'phone' ? 2 : 4 }, (_, i) => (
            <span key={i} />
          ))}
        </div>
        <span className="pv-wide" />
        <span className="pv-wide" />
      </div>
      {!rail ? (
        <div className="pv-tabs">
          {Array.from({ length: 4 }, (_, i) => (
            <span key={i} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

type Stage =
  | { kind: 'announcement'; run: number }
  | { kind: 'tour'; tour: Tour; run: number }
  | { kind: 'ended'; note: string | null };

export function PreviewStage({
  release,
  portal,
  locale,
  device,
  theme,
  tours,
  c,
  screenIndex,
  journey,
  onScreenChange,
}: {
  release: Release;
  portal: Portal;
  locale: 'en' | 'ar';
  device: Device;
  theme: 'light' | 'dark';
  tours: Tour[];
  c: ReleasesCopy;
  /** Screen to open on (editing); journeys always start at the first screen. */
  screenIndex: number;
  journey: boolean;
  onScreenChange?: (index: number) => void;
}) {
  const screens = screensFor(release, portal);
  const [stage, setStage] = useState<Stage>({ kind: 'announcement', run: 0 });
  const frame = useRef<HTMLIFrameElement>(null);
  const [frameSrc, setFrameSrc] = useState<string | null>(null);
  const cr = c;

  const tourPortal = stage.kind === 'tour' ? stage.tour.portal : portal;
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
        width: frame.current?.clientWidth ?? DEVICE_WIDTH[device],
        height: frame.current?.clientHeight ?? DEVICE_HEIGHT[device],
      }),
      path: () => {
        try {
          const p = frame.current?.contentWindow?.location.pathname ?? '';
          return realPathFor(tourPortal, p) ?? '';
        } catch {
          return '';
        }
      },
      navigate: (path) => {
        const page = pageFor(tourPortal, path);
        if (page?.preview) setFrameSrc(page.preview);
      },
    }),
    [tourPortal, device],
  );

  const replay = () => {
    setFrameSrc(null);
    setStage((s) => ({
      kind: 'announcement',
      run: ('run' in s ? s.run : 0) + 1,
    }));
  };

  const onAction = (
    action: Extract<ButtonAction, { kind: 'open' | 'tour' }>,
  ) => {
    if (action.kind === 'open')
      return setStage({
        kind: 'ended',
        note: fillR(cr.openPage, { path: action.path }),
      });
    const tour = tours.find((t) => t.id === action.tourId);
    const first = tour?.steps[0];
    const page = tour && first ? pageFor(tour.portal, first.path) : null;
    if (!tour || !page?.preview)
      return setStage({ kind: 'ended', note: cr.noSamplePage });
    setFrameSrc(page.preview);
    setStage({ kind: 'tour', tour, run: Date.now() });
  };

  const width = DEVICE_WIDTH[device];
  const height = DEVICE_HEIGHT[device];

  return (
    <div className="pv-stage" data-device={device}>
      <div
        className="pv-frame"
        data-scope-theme={theme}
        style={{ inlineSize: `min(100%, ${width}px)`, blockSize: height }}
        dir={locale === 'ar' ? 'rtl' : 'ltr'}
        lang={locale}
      >
        {frameSrc ? (
          <iframe
            ref={frame}
            className="pv-iframe"
            src={frameSrc}
            title={c.previewSample}
            onLoad={() => {
              try {
                frame.current?.contentDocument?.documentElement.setAttribute(
                  'data-scope-theme',
                  theme,
                );
              } catch {
                /* cross-origin frames are never used */
              }
            }}
          />
        ) : (
          <Backdrop portal={portal} device={device} />
        )}

        {stage.kind === 'announcement' && screens.length > 0 ? (
          <Announcement
            key={`${stage.run}:${journey ? 'j' : screenIndex}:${locale}:${portal}:${release.presentation}`}
            screens={screens}
            locale={locale}
            presentation={release.presentation}
            labels={announcementLabels(c)}
            layer="contained"
            initialScreen={journey ? 0 : screenIndex}
            onScreenChange={onScreenChange}
            onEnd={() => setStage({ kind: 'ended', note: null })}
            onAction={onAction}
          />
        ) : null}

        {stage.kind === 'tour' ? (
          <TourRunner
            key={stage.run}
            tour={stage.tour}
            locale={locale}
            host={host}
            labels={tourLabels(c)}
            layer="contained"
            waitMs={10000}
            onEnd={(how) =>
              setStage({
                kind: 'ended',
                note: fillR(c.tourEnded, {
                  how: how === 'finished' ? c.tourFinished : c.tourSkipped,
                }),
              })
            }
          />
        ) : null}

        {stage.kind === 'ended' ? (
          <div className="pv-ended">
            {stage.note ? (
              <p className="m-0 text-subheadline text-label">{stage.note}</p>
            ) : null}
            <button type="button" className="pv-replay" onClick={replay}>
              <RotateCcw size={16} aria-hidden /> {c.replay}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
