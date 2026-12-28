'use client';

/** The recipient's own card, being written. Same surface, type and place as in the runner; its foot holds the tools. */
import {
  ArrowRight,
  Copy,
  Crosshair,
  Ellipsis,
  Hand,
  Play,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import {
  forwardRef,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type TextareaHTMLAttributes,
} from 'react';
import type { Placement, TourStep } from '../../../lib/platform-owner/releases';
import { toursCopy } from './copy';
import { Btn, Icon, Pop, Tray, useWords } from './ui';

export type CardApi = { focus: (field?: 'title' | 'body') => void };

const Grow = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement>
>(function Grow(props, ref) {
  const own = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(ref, () => own.current!);
  useLayoutEffect(() => {
    const el = own.current;
    if (!el) return;
    const fit = () => {
      el.style.height = 'auto';
      el.style.height = `${el.scrollHeight}px`;
    };
    fit();
    const ro = new ResizeObserver(
      () => el.scrollHeight > el.clientHeight + 2 && fit(),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, [props.value]);
  return <textarea ref={own} rows={1} {...props} />;
});

export type Press = { allowed: true } | { allowed: false; why: string };

export const Card = forwardRef<
  CardApi,
  {
    step: TourStep;
    lang: 'en' | 'ar';
    onLang: (next: 'en' | 'ar') => void;
    onChange: (patch: Partial<TourStep>, merge?: string) => void;
    onNext: () => void;
    /** Try the tour beginning with this step. */
    onTry: (() => void) | null;
    press: Press | null;
    notice: ReactNode;
    onMove: () => void;
    onDuplicate: () => void;
    onDelete: () => void;
    docked?: boolean;
  }
>(function Card(
  {
    step,
    lang,
    onLang,
    onChange,
    onNext,
    onTry,
    press,
    notice,
    onMove,
    onDuplicate,
    onDelete,
    docked,
  },
  ref,
) {
  const { c, dir } = useWords();
  const own = toursCopy(lang);
  const towards = { lang, dir: lang === 'ar' ? 'rtl' : 'ltr' } as const;
  const id = useId();
  const title = useRef<HTMLTextAreaElement>(null);
  const body = useRef<HTMLTextAreaElement>(null);
  const [options, setOptions] = useState(false);
  const other = lang === 'ar' ? 'en' : 'ar';
  useImperativeHandle(ref, () => ({
    focus: (field = 'title') => {
      const el = field === 'body' ? body.current : title.current;
      el?.focus({ preventScroll: true });
      el?.setSelectionRange(el.value.length, el.value.length);
    },
  }));
  const says = step.title[lang].trim() ? '' : step.title[other].trim();
  const saysBody = step.body[lang].trim() ? '' : step.body[other].trim();
  const flip = (next: 'en' | 'ar') => {
    if (next === lang) return;
    const inBody = document.activeElement === body.current;
    onLang(next);
    // The same field, in the other language.
    requestAnimationFrame(() =>
      (inBody ? body.current : title.current)?.focus({ preventScroll: true }),
    );
  };
  const keys = (e: React.KeyboardEvent, field: 'title' | 'body') => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      onNext();
    } else if (e.key === 'Enter' && field === 'title') {
      e.preventDefault();
      body.current?.focus();
    }
  };
  return (
    <div
      className="tg-card"
      dir={dir}
      data-lang={lang}
      data-docked={docked || undefined}
    >
      {notice}
      <label className="tg-only" htmlFor={`${id}-t`}>
        {c.stepTitle}
      </label>
      <Grow
        ref={title}
        id={`${id}-t`}
        className="tg-card-title"
        value={step.title[lang]}
        maxLength={300}
        {...towards}
        placeholder={own.stepTitle}
        enterKeyHint="next"
        aria-describedby={says ? `${id}-says` : undefined}
        onChange={(e) =>
          onChange(
            {
              title: {
                ...step.title,
                [lang]: e.target.value.replace(/\n/g, ' '),
              },
            },
            `${step.id}-t-${lang}`,
          )
        }
        onKeyDown={(e) => keys(e, 'title')}
      />
      {says ? (
        <p id={`${id}-says`} className="tg-card-says">
          {c.otherSays[other]}: <bdi lang={other}>{says}</bdi>
        </p>
      ) : null}
      <label className="tg-only" htmlFor={`${id}-b`}>
        {c.stepBody}
      </label>
      <Grow
        ref={body}
        id={`${id}-b`}
        className="tg-card-body"
        value={step.body[lang]}
        maxLength={4000}
        {...towards}
        placeholder={own.stepBody}
        aria-describedby={saysBody ? `${id}-says-b` : undefined}
        onChange={(e) =>
          onChange(
            { body: { ...step.body, [lang]: e.target.value } },
            `${step.id}-b-${lang}`,
          )
        }
        onKeyDown={(e) => keys(e, 'body')}
      />
      {saysBody ? (
        <p id={`${id}-says-b`} className="tg-card-says">
          {c.otherSays[other]}: <bdi lang={other}>{saysBody}</bdi>
        </p>
      ) : null}
      {press?.allowed ? (
        <button
          type="button"
          role="switch"
          aria-checked={step.waitForClick}
          className="tg-press"
          onClick={() => onChange({ waitForClick: !step.waitForClick })}
        >
          <Hand size={17} aria-hidden />
          <span>
            {c.waitPress}
            {step.waitForClick ? <small>{c.waitPressOn}</small> : null}
          </span>
          <i aria-hidden />
        </button>
      ) : null}
      <footer>
        <Tray
          small
          label={c.language}
          value={lang}
          onChange={flip}
          options={(['en', 'ar'] as const).map((l) => ({
            value: l,
            name: `${l === 'en' ? c.english : c.arabic}${step.title[l].trim() ? '' : `, ${c.missingLang[l]}`}`,
            label: (
              <>
                {l === 'en' ? 'EN' : 'ع'}
                {step.title[l].trim() ? null : (
                  <b className="tg-dot" aria-hidden />
                )}
              </>
            ),
          }))}
        />
        <Pop
          open={options}
          onOpenChange={setOptions}
          title={c.options}
          width={384}
          side="top"
          align="center"
          trigger={
            <button
              type="button"
              className="tg-icon"
              data-small
              aria-label={c.options}
            >
              <Ellipsis size={18} aria-hidden />
            </button>
          }
        >
          <div className="tg-options">
            {step.anchor ? (
              <>
                <Option label={c.light}>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={step.spotlight}
                    aria-label={c.light}
                    className="tg-switch"
                    onClick={() => onChange({ spotlight: !step.spotlight })}
                  />
                </Option>
                <Option label={c.position} stacked>
                  <div
                    className="tg-choices"
                    role="group"
                    aria-label={c.position}
                  >
                    {(
                      ['auto', 'top', 'bottom', 'start', 'end'] as Placement[]
                    ).map((p) => (
                      <button
                        key={p}
                        type="button"
                        aria-pressed={step.placement === p}
                        onClick={() => onChange({ placement: p })}
                      >
                        {c[`place_${p}`]}
                      </button>
                    ))}
                  </div>
                </Option>
                <Option label={c.ifMissing} stacked>
                  <div
                    className="tg-choices"
                    role="group"
                    aria-label={c.ifMissing}
                  >
                    <button
                      type="button"
                      aria-pressed={step.optional}
                      onClick={() => onChange({ optional: true })}
                    >
                      {c.missSkip}
                    </button>
                    <button
                      type="button"
                      aria-pressed={!step.optional}
                      onClick={() => onChange({ optional: false })}
                    >
                      {c.missMiddle}
                    </button>
                  </div>
                </Option>
                {press && !press.allowed ? (
                  <p className="tg-why">
                    <Hand size={16} aria-hidden />
                    <span>
                      {c.noPress} {press.why}
                    </span>
                  </p>
                ) : null}
              </>
            ) : null}
            <div className="tg-options-acts">
              <button
                type="button"
                className="tg-item"
                onClick={() => {
                  setOptions(false);
                  onMove();
                }}
              >
                <Crosshair size={17} aria-hidden />
                {c.move}
              </button>
              <button
                type="button"
                className="tg-item"
                onClick={() => {
                  setOptions(false);
                  onDuplicate();
                }}
              >
                <Copy size={17} aria-hidden />
                {c.dupStep}
              </button>
              <button
                type="button"
                className="tg-item"
                data-tone="bad"
                onClick={() => {
                  setOptions(false);
                  onDelete();
                }}
              >
                <Trash2 size={17} aria-hidden />
                {c.delStep}
              </button>
            </div>
          </div>
        </Pop>
        {onTry ? (
          <Icon small label={c.playHere} data-play-here onClick={onTry}>
            <Play size={15} fill="currentColor" strokeWidth={0} aria-hidden />
          </Icon>
        ) : null}
        <Btn look="main" className="tg-card-next" onClick={onNext}>
          {c.nextStep}
        </Btn>
      </footer>
    </div>
  );
});

function Option({
  label,
  stacked,
  children,
}: {
  label: string;
  stacked?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="tg-option" data-stacked={stacked || undefined}>
      <span>{label}</span>
      {children}
    </div>
  );
}

/** What happened to a step's place, and the ways to put it right. Nothing is changed until one of them is pressed. */
export function Notice({
  text,
  maybe,
  acts,
}: {
  text: string;
  maybe?: { label: string; use: string; onUse: () => void } | null;
  acts: { label: string; onDo: () => void }[];
}) {
  return (
    <div className="tg-notice" role="group" aria-label={text}>
      <p>
        <TriangleAlert size={17} aria-hidden />
        <span>{text}</span>
      </p>
      {maybe ? (
        <div className="tg-notice-maybe">
          <span>{maybe.label}</span>
          <button type="button" onClick={maybe.onUse}>
            {maybe.use}
            <ArrowRight
              size={15}
              strokeWidth={2.3}
              className="tg-flip"
              aria-hidden
            />
          </button>
        </div>
      ) : null}
      {acts.length ? (
        <div className="tg-notice-acts">
          {acts.map((a) => (
            <button key={a.label} type="button" onClick={a.onDo}>
              {a.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
