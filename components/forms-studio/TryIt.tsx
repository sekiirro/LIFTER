'use client';

/** The live phone steps forward and becomes the real thing: a client's whole visit, from the first question to the last word, on the form as it is now. */
import { RotateCcw, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { StaffFormDraft } from '../../lib/forms/staff-contracts';
import { usePhone } from './shared/kit';
import { RUN_KEY, runMessage, type RunMessage } from './shared/run';
import { usePreview, useWords } from './shared/studio';
import { questionsCount } from '../../lib/forms-studio/dates';
import { about } from './effort';
import { StudioTile } from './glyphs';
import { trialOf } from '../../lib/forms-studio/check';
import { unfold } from './move';
import { Btn } from './ui';

const W = 390,
  H = 780;
export function TryIt({
  form,
  first = false,
  open,
  onClose,
}: {
  form: StaffFormDraft;
  /** The form a new client starts with ends in the welcome. */ first?: boolean;
  open: boolean;
  onClose: () => void;
}) {
  if (typeof document === 'undefined') return null;
  return createPortal(
    <AnimatePresence>
      {open ? (
        <Run key="run" form={form} first={first} onClose={onClose} />
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}
function Run({
  form,
  first: welcome,
  onClose,
}: {
  form: StaffFormDraft;
  first: boolean;
  onClose: () => void;
}) {
  const { ar, lang, dir } = useWords();
  const { preview } = usePreview();
  const phone = usePhone();
  const reduced = useReducedMotion() === true;
  const [ready, setReady] = useState(false);
  const [sent, setSent] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const shut = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [trial] = useState(() => trialOf(form));
  /** Every question is still being written: there is no page to open yet. */
  const nothing = trial.form.questions.length === 0;
  /** The client's page did not come up: how often it was asked for, and that it is taking too long. */
  const [asked, setAsked] = useState(0);
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (ready || nothing) return;
    const timer = setTimeout(() => setLate(true), 12_000);
    return () => clearTimeout(timer);
  }, [ready, asked, nothing]);
  // Written before the frame asks for it.
  const [first] = useState(() => {
    window.sessionStorage.setItem(
      RUN_KEY,
      JSON.stringify({ form: trial.form, lang, first: welcome }),
    );
    const r = document.querySelector('.fr-ph-body')?.getBoundingClientRect();
    return r && r.width && r.bottom > 0 && r.top < innerHeight
      ? {
          x: r.left + r.width / 2 - innerWidth / 2,
          y: r.top + r.height / 2 - innerHeight / 2,
          scale: r.width / W,
        }
      : null;
  });
  const [fit] = useState(() => Math.min(1, (window.innerHeight - 118) / H));
  useLayoutEffect(() => {
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.documentElement.style.overflow = '';
    };
  }, []);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    shut.current?.focus();
    // The page behind is out of reach for the keyboard and for a screen reader while the phone is open.
    const behind = [...document.body.children].filter(
      (x): x is HTMLElement =>
        x instanceof HTMLElement && x !== root.current && !x.inert,
    );
    for (const x of behind) x.inert = true;
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      for (const x of behind) x.inert = false;
      back?.focus({ preventScroll: true });
    };
  }, [onClose]);
  useEffect(() => {
    const hear = (e: MessageEvent) => {
      const say = runMessage(e, frame.current?.contentWindow)?.say;
      if (say === 'ready') setReady(true);
      else if (say === 'sent') setSent(true);
      else if (say === 'close') onClose();
    };
    window.addEventListener('message', hear);
    return () => window.removeEventListener('message', hear);
  }, [onClose]);
  const again = () => {
    setSent(false);
    frame.current?.contentWindow?.postMessage(
      { from: 'fs-run', say: 'again' } satisfies RunMessage,
      window.location.origin,
    );
    frame.current?.focus();
  };
  const from = reduced
    ? { opacity: 0 }
    : phone
      ? { y: '100%' }
      : (first ?? { y: 60, scale: 0.9, opacity: 0 });
  return (
    <div
      ref={root}
      className="fr-studio fr-try"
      dir={dir}
      role="dialog"
      aria-modal="true"
      aria-label={ar ? 'جرّبها زي العميل' : 'Try it as a client'}
    >
      <motion.div
        className="fr-try-dim"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.22 }}
        onClick={onClose}
      />
      <motion.div
        className="fr-try-phone"
        style={phone ? undefined : { inlineSize: W, blockSize: H }}
        initial={from}
        animate={{
          x: 0,
          y: phone ? 0 : -26,
          scale: phone ? 1 : fit,
          opacity: 1,
        }}
        exit={
          reduced
            ? { opacity: 0 }
            : phone
              ? { y: '100%' }
              : first
                ? {
                    ...first,
                    opacity: 0,
                    transition: {
                      ...unfold,
                      opacity: { delay: 0.2, duration: 0.08 },
                    },
                  }
                : { ...from, opacity: 0 }
        }
        transition={unfold}
      >
        {/* What the small phone was showing stays until the real one is ready. */}
        <div
          className="fr-try-wait"
          data-gone={ready || undefined}
          aria-hidden={(!late && !nothing) || ready || undefined}
        >
          <StudioTile />
          <b>{form.title[lang] || form.title.ar || form.title.en}</b>
          <span>
            {questionsCount(form.questions.length, lang)} · {about(form, lang)}
          </span>
          {nothing ? (
            <p className="fr-try-late">
              {ar
                ? 'كمّل سؤال واحد على الأقل، وبعدين جرّبها.'
                : 'Finish at least one question, then try it.'}
            </p>
          ) : null}
          {late && !ready ? (
            <div role="alert" className="fr-try-late">
              <p>
                {ar
                  ? 'صفحة العميل ما فتحتش. الاستمارة نفسها محفوظة.'
                  : 'The client’s page did not open. The form itself is safe.'}
              </p>
              <Btn
                look="main"
                onClick={() => {
                  setLate(false);
                  setAsked((n) => n + 1);
                }}
              >
                {ar ? 'جرّب تاني' : 'Try again'}
              </Btn>
            </div>
          ) : null}
        </div>
        {nothing ? null : (
          <iframe
            key={asked}
            ref={frame}
            title={
              ar ? 'شكل الاستمارة عند العميل' : 'The form as the client sees it'
            }
            src={preview}
            data-ready={ready || undefined}
          />
        )}
      </motion.div>
      <motion.div
        className="fr-try-bar"
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, transition: { duration: 0.1 } }}
        transition={{ ...unfold, delay: 0.08 }}
      >
        <p role="status">
          {sent
            ? ar
              ? 'وصلت للآخر، ومفيش حاجة اتبعتت'
              : 'That is the end. Nothing was sent'
            : trial.left
              ? ar
                ? trial.left === 1
                  ? 'السؤال اللي لسه ناقص مش باين هنا'
                  : `الأسئلة الناقصة مش باينة هنا: ${trial.left}`
                : `${questionsCount(trial.left, lang)} not finished yet, left out here`
              : ar
                ? phone
                  ? 'مفيش حاجة بتتحفظ'
                  : 'جاوب زي العميل، مفيش حاجة بتتحفظ'
                : phone
                  ? 'Nothing is saved'
                  : 'Answer as a client. Nothing is saved'}
        </p>
        <button type="button" data-on={sent || undefined} onClick={again}>
          <RotateCcw size={16} aria-hidden />
          {ar ? 'من الأول' : 'Start over'}
        </button>
        <button type="button" ref={shut} onClick={onClose}>
          <X size={17} aria-hidden />
          {ar ? 'اقفل' : 'Close'}
        </button>
      </motion.div>
    </div>
  );
}
