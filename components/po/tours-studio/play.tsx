'use client';

/*
 * Trying a tour: the runner people get, over the page people get, at the size they have.
 * Nothing it does is recorded. The stage owns the page, so it can never leave this window.
 */
import {
  ArrowLeft,
  Monitor,
  Moon,
  PenLine,
  RotateCcw,
  Smartphone,
  Sun,
} from 'lucide-react';
import { motion } from 'motion/react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import type { Tour } from '../../../lib/platform-owner/releases';
import { screensFor } from '../../../lib/platform-owner/releases';
import type { Device } from '../../../lib/tours/health';
import { MessageWindow, ToursAs } from '../../releases/message/Message';
import { TourRunner, type TourEnd } from '../../tours/TourRunner';
import { toursCopy } from './copy';
import type { Look } from './known';
import type { StageApi } from './Stage';
import { useStore } from './store';
import { Btn, Icon, Tray, usePhone, useWords, WALK } from './ui';

type Act =
  | { kind: 'tour'; run: number; at: number; back: boolean }
  | { kind: 'ended'; how: TourEnd; at: number }
  | { kind: 'release'; run: number; note: string | null }
  | { kind: 'closed' };

/** The colours of the gym the page belongs to. In the app the tour stands inside them; here it stands beside the page. */
function brandOf(doc: Document | null): React.CSSProperties | undefined {
  const inside = doc?.querySelector('[data-tour]');
  const style = inside && doc?.defaultView?.getComputedStyle(inside);
  if (!style?.getPropertyValue('--brand-fill')) return undefined;
  return Object.fromEntries(
    [
      '--brand-fill',
      '--brand-fill-hover',
      '--brand-on-fill',
      '--brand-text',
      '--brand-ring',
    ].map((name) => [name, style.getPropertyValue(name)]),
  ) as React.CSSProperties;
}

export function usePlay({
  active,
  tour,
  from,
  stage,
  look,
  device,
  onLook,
  onDevice,
  onEdit,
  onBack,
  backLabel,
}: {
  active: boolean;
  tour: Tour;
  /** 'all', 'release', or the step to begin on. */
  from: string | null;
  stage: RefObject<StageApi | null>;
  look: Look;
  device: Device;
  onLook: (look: Look) => void;
  onDevice: (device: Device) => void;
  onEdit: (step: string | null) => void;
  onBack: () => void;
  /** Where going back goes. */
  backLabel: string;
}) {
  const { c, locale } = useWords();
  const phone = usePhone();
  const store = useStore();
  const [act, setAct] = useState<Act | null>(null);
  const [now, setNow] = useState(0);
  const total = tour.steps.length;
  const release = store.heldBy(tour.id).release;

  useEffect(() => {
    if (!active) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- leaving ends whatever was playing
      setAct(null);
      return;
    }
    if (from === 'release' && release) {
      setAct({ kind: 'release', run: 1, note: null });
      return;
    }
    const at = Math.max(
      0,
      tour.steps.findIndex((s) => s.id === from),
    );
    setNow(at);
    setAct({ kind: 'tour', run: Date.now(), at, back: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new visit starts it, editing the tour does not
  }, [active, from]);

  const again = useCallback((at = 0, back = false) => {
    setNow(at);
    setAct({ kind: 'tour', run: Date.now(), at, back });
  }, []);

  // The tour answers to Escape while it runs. Once it is over, Escape goes back to editing.
  const isOver = active && (act?.kind === 'ended' || act?.kind === 'closed');
  const back = useRef(onBack);
  useEffect(() => {
    back.current = onBack;
  });
  useEffect(() => {
    if (!isOver) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      back.current();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [isOver]);

  if (!active || !act) return { bar: null, over: null, end: null };
  const rt = toursCopy(look.locale).rt;
  const host = stage.current?.host;
  const step = tour.steps[act.kind === 'ended' ? act.at : now];

  const brand = brandOf(host?.document() ?? null);
  const over =
    act.kind === 'tour' && host ? (
      <div className="tg-run" data-scope-theme={look.theme} style={brand}>
        <TourRunner
          key={act.run}
          tour={tour}
          startAt={act.at}
          locale={look.locale}
          host={host}
          labels={rt}
          layer="contained"
          onStep={setNow}
          onEnd={(how, at) =>
            setAct(
              act.back
                ? {
                    kind: 'release',
                    run: Date.now(),
                    note: how === 'finished' ? c.toDone : null,
                  }
                : { kind: 'ended', how, at },
            )
          }
        />
      </div>
    ) : act.kind === 'release' && release ? (
      <div
        className="tg-run"
        data-release=""
        data-scope-theme={look.theme}
        style={brand}
        dir={look.locale === 'ar' ? 'rtl' : 'ltr'}
        lang={look.locale}
      >
        <ToursAs.Provider value={[tour]}>
          <MessageWindow
            key={act.run}
            inside
            screens={screensFor(release, tour.portal)}
            lang={look.locale}
            presentation={release.presentation}
            must={release.dismissal === 'until_finished'}
            onEnd={() => setAct({ kind: 'closed' })}
            onAction={(a) =>
              a.kind === 'tour' ? again(0, true) : setAct({ kind: 'closed' })
            }
          />
        </ToursAs.Provider>
      </div>
    ) : null;

  const end =
    act.kind === 'ended' || act.kind === 'closed' ? (
      <motion.div
        className="tg-end"
        role="group"
        aria-label={
          act.kind === 'ended' && act.how === 'finished' ? c.doneAll : c.tryNote
        }
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={WALK}
      >
        <h2>
          {act.kind === 'closed'
            ? c.relClosed
            : act.how === 'finished'
              ? c.doneAll
              : c.left(act.at + 1)}
        </h2>
        <p>{c.tryNote}</p>
        <div>
          <Btn
            look={
              act.kind === 'ended' && act.how === 'skipped' ? 'soft' : 'main'
            }
            autoFocus
            icon={<RotateCcw size={16} strokeWidth={2.2} aria-hidden />}
            onClick={() =>
              act.kind === 'closed'
                ? setAct({ kind: 'release', run: Date.now(), note: null })
                : again()
            }
          >
            {act.kind === 'closed' ? c.openAgain : c.again}
          </Btn>
          {act.kind === 'ended' && act.how === 'skipped' ? (
            <Btn
              look="main"
              onClick={() => onEdit(tour.steps[act.at]?.id ?? null)}
            >
              {c.editStep}
            </Btn>
          ) : null}
          <Btn onClick={onBack}>{backLabel}</Btn>
        </div>
      </motion.div>
    ) : null;

  const bar = (
    <header className="tg-bar-play">
      <Icon label={backLabel} side="bottom" onClick={onBack}>
        <ArrowLeft size={20} strokeWidth={2} className="tg-flip" aria-hidden />
      </Icon>
      <p>
        <b>
          <bdi>{tour.name}</bdi>
        </b>
        <span role="status">
          {act.kind === 'release'
            ? (act.note ?? c.tryNote)
            : act.kind === 'tour'
              ? c.stepN(now + 1, total)
              : c.tryNote}
        </span>
      </p>
      <div>
        {act.kind === 'tour' && step ? (
          phone ? (
            <Icon
              label={c.editStep}
              side="bottom"
              onClick={() => onEdit(step.id)}
            >
              <PenLine size={18} aria-hidden />
            </Icon>
          ) : (
            <Btn
              icon={<PenLine size={16} aria-hidden />}
              onClick={() => onEdit(step.id)}
            >
              {c.editStep}
            </Btn>
          )
        ) : null}
        {phone ? null : (
          <Tray
            small
            label={c.device}
            value={device}
            onChange={(d) => {
              onDevice(d);
              if (act.kind === 'tour') again(now, act.back);
            }}
            options={[
              {
                value: 'desktop' as const,
                name: c.desktop,
                label: <Monitor size={17} aria-hidden />,
              },
              {
                value: 'phone' as const,
                name: c.phone,
                label: <Smartphone size={17} aria-hidden />,
              },
            ]}
          />
        )}
        <Tray
          small
          label={c.language}
          value={look.locale}
          onChange={(l) => onLook({ ...look, locale: l })}
          options={[
            { value: 'en' as const, name: c.english, label: 'EN' },
            { value: 'ar' as const, name: c.arabic, label: 'ع' },
          ]}
        />
        <Icon
          label={look.theme === 'dark' ? c.lightTheme : c.darkTheme}
          side="bottom"
          onClick={() =>
            onLook({ ...look, theme: look.theme === 'dark' ? 'light' : 'dark' })
          }
        >
          {look.theme === 'dark' ? (
            <Sun size={18} aria-hidden />
          ) : (
            <Moon size={18} aria-hidden />
          )}
        </Icon>
      </div>
    </header>
  );
  void locale;
  return { bar, over, end };
}
