'use client';

// Number stepper, video disclosure and alternatives picker of the WO library.
// Stepper behaviour (hold to repeat with acceleration, rolling digits, shake at
// a limit) is adapted from 21st @arihantcodes Quantity Stepper (C67).
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ExternalLink,
  Minus,
  Play,
  Plus,
  Search,
  VideoOff,
  X,
} from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { MAX_EXERCISE_ALTERNATIVES } from '../../lib/catalog/schemas';
import { videoHost } from '../../lib/exercise-library/model';
import type { Copy } from './copy';
import {
  displayName,
  fold,
  optionValue,
  videoLink,
  type Indexed,
} from './model';
import styles from './board.module.css';

const EASE = [0.32, 0.72, 0, 1] as const;

export function Stepper({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  unit,
  decreaseLabel,
  increaseLabel,
  invalid,
  describedBy,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  decreaseLabel: string;
  increaseLabel: string;
  invalid?: boolean;
  describedBy?: string;
}) {
  const reduced = useReducedMotion();
  const id = useId();
  const [direction, setDirection] = useState(1);
  const [bumped, setBumped] = useState(0);
  const [editing, setEditing] = useState(false);
  const latest = useRef(value);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    latest.current = value;
  }, [value]);
  const stop = () => window.clearTimeout(timer.current);
  useEffect(() => stop, []);

  function by(delta: number) {
    const raw = latest.current.trim();
    const current = raw === '' || !/^\d+$/.test(raw) ? null : Number(raw);
    const next =
      current === null
        ? min
        : Math.min(max, Math.max(min, current + delta * step));
    if (next === current) {
      setBumped((n) => n + 1);
      return false;
    }
    setDirection(delta);
    latest.current = String(next);
    onChange(String(next));
    return true;
  }

  function hold(delta: number) {
    stop();
    if (!by(delta)) return;
    let count = 0;
    const repeat = () => {
      if (!by(delta)) return;
      count += 1;
      timer.current = window.setTimeout(repeat, count > 8 ? 45 : 90);
    };
    timer.current = window.setTimeout(repeat, 400);
  }

  const button = (delta: number, name: string) => (
    <button
      type="button"
      className={styles.stepButton}
      aria-label={name}
      aria-controls={id}
      disabled={value !== '' && Number(value) === (delta < 0 ? min : max)}
      onPointerDown={(event) => {
        if (event.button === 0) hold(delta);
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      // Keyboard activation arrives as a click with no pointer detail.
      onClick={(event) => {
        if (event.detail === 0) by(delta);
      }}
    >
      {delta < 0 ? (
        <Minus size={15} aria-hidden />
      ) : (
        <Plus size={15} aria-hidden />
      )}
    </button>
  );

  return (
    <div className={styles.stepperField}>
      <label htmlFor={id} className={styles.fieldLabel}>
        {label}
        {unit ? <span> · {unit}</span> : null}
      </label>
      <div
        className={styles.stepper}
        data-invalid={invalid || undefined}
        dir="ltr"
      >
        {button(-1, decreaseLabel)}
        <motion.span
          key={bumped}
          className={styles.stepValue}
          animate={bumped && !reduced ? { x: [0, -4, 4, -2, 0] } : undefined}
          transition={{ duration: 0.28 }}
        >
          <input
            id={id}
            className={styles.stepInput}
            data-hidden={!editing && !reduced ? '' : undefined}
            inputMode="numeric"
            value={value}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
            placeholder="—"
            onFocus={() => setEditing(true)}
            onBlur={() => setEditing(false)}
            onChange={(event) =>
              onChange(event.target.value.replace(/[^\d]/g, '').slice(0, 4))
            }
            onKeyDown={(event) => {
              if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
              event.preventDefault();
              by(event.key === 'ArrowUp' ? 1 : -1);
            }}
          />
          {!editing && !reduced && (
            <span className={styles.roll} aria-hidden="true">
              <AnimatePresence
                mode="popLayout"
                initial={false}
                custom={direction}
              >
                <motion.span
                  key={value}
                  custom={direction}
                  initial={{ y: direction * 12, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: direction * -12, opacity: 0 }}
                  transition={{ duration: 0.18, ease: EASE }}
                >
                  {value || '—'}
                </motion.span>
              </AnimatePresence>
            </span>
          )}
        </motion.span>
        {button(1, increaseLabel)}
      </div>
    </div>
  );
}

/**
 * Compact row that opens the player on request. Only the link's shape is checked
 * here; a private or removed file shows the host's own message in the frame.
 */
export function VideoDisclosure({
  url,
  title,
  caption,
  t,
}: {
  url: string;
  title: string;
  caption: string;
  t: Copy;
}) {
  const [open, setOpen] = useState(false);
  const [frame, setFrame] = useState<'loading' | 'ready' | 'slow'>('loading');
  const link = videoLink(url);

  useEffect(() => {
    if (!open || frame !== 'loading') return;
    const timeout = window.setTimeout(() => setFrame('slow'), 12000);
    return () => window.clearTimeout(timeout);
  }, [open, frame]);

  const external = (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={styles.iconButton}
      aria-label={t('openLink')}
      title={t('openLink')}
    >
      <ExternalLink size={15} aria-hidden />
    </a>
  );

  return (
    <div className={styles.video}>
      <div className={styles.videoRow}>
        {link.embed ? (
          <button
            type="button"
            className={styles.videoToggle}
            aria-expanded={open}
            onClick={() => {
              setFrame('loading');
              setOpen((v) => !v);
            }}
          >
            <span className={styles.playDot}>
              {open ? (
                <X size={14} aria-hidden />
              ) : (
                <Play size={14} aria-hidden />
              )}
            </span>
            <span>
              <strong>{open ? t('hideVideo') : t('playVideo')}</strong>
              <small>
                {caption} · <bdi dir="ltr">{videoHost(url)}</bdi>
              </small>
            </span>
          </button>
        ) : (
          <div className={styles.videoToggle}>
            <span className={styles.playDot} data-off="">
              <VideoOff size={14} aria-hidden />
            </span>
            <span>
              <strong>{t('unplayable')}</strong>
              <small>
                {caption} · <bdi dir="ltr">{videoHost(url)}</bdi>
              </small>
            </span>
          </div>
        )}
        {external}
      </div>
      <AnimatePresence initial={false}>
        {open && link.embed && (
          <motion.div
            className={styles.videoOpen}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.28, ease: EASE }}
          >
            <div
              className={styles.videoFrame}
              data-loading={frame === 'loading' || undefined}
            >
              <iframe
                src={link.embed}
                title={title}
                allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
                sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
                onLoad={() => setFrame('ready')}
              />
            </div>
            <p className={styles.hint} role="status">
              {frame === 'slow' ? t('videoSlow') : t('videoPrivacy')}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Search, add and remove up to three alternatives from the loaded library. */
export function AlternativesPicker({
  rows,
  value,
  onChange,
  currentId,
  globalOnly,
  locale,
  t,
}: {
  rows: Indexed[];
  value: string[];
  onChange: (value: string[]) => void;
  currentId: string | null;
  globalOnly?: boolean;
  locale: 'en' | 'ar';
  t: Copy;
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const list = useId();
  const byValue = useMemo(
    () => new Map(rows.map((row) => [optionValue(row), row])),
    [rows],
  );
  const options = useMemo(() => {
    const words = fold(query).split(' ').filter(Boolean);
    return rows
      .filter(
        (row) =>
          row.id !== currentId &&
          (!globalOnly || row.scope === 'global') &&
          !value.includes(optionValue(row)) &&
          words.every((word) => row.haystack.includes(word)),
      )
      .slice(0, 8);
  }, [rows, query, value, currentId, globalOnly]);
  const full = value.length >= MAX_EXERCISE_ALTERNATIVES;
  const showing = open && !full;

  function add(row: Indexed) {
    onChange([...value, optionValue(row)]);
    setQuery('');
    setActive(0);
  }

  return (
    <div className={styles.picker}>
      <ul className={styles.chosen}>
        <AnimatePresence initial={false} mode="popLayout">
          {value.map((key, index) => {
            const row = byValue.get(key);
            const name = row ? displayName(row, locale) : t('unavailableAlt');
            return (
              <motion.li
                key={key}
                layout
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={{ duration: 0.2, ease: EASE }}
              >
                <span className={styles.slot}>{index + 1}</span>
                <bdi>{name}</bdi>
                <button
                  type="button"
                  className={styles.iconButton}
                  aria-label={t('remove', { name })}
                  onClick={() => onChange(value.filter((v) => v !== key))}
                >
                  <X size={14} aria-hidden />
                </button>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>
      {full ? (
        <p className={styles.hint}>{t('altFull')}</p>
      ) : (
        <div
          className={styles.combo}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget))
              setOpen(false);
          }}
        >
          <span className={styles.comboInput}>
            <Search size={15} aria-hidden />
            <input
              role="combobox"
              aria-expanded={showing}
              aria-controls={list}
              aria-activedescendant={
                showing && options[active] ? `${list}-${active}` : undefined
              }
              aria-label={t('altSearch')}
              placeholder={t('altSearch')}
              value={query}
              onFocus={() => setOpen(true)}
              onClick={() => setOpen(true)}
              onChange={(event) => {
                setQuery(event.target.value);
                setOpen(true);
                setActive(0);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && showing) {
                  event.stopPropagation();
                  event.preventDefault();
                  setOpen(false);
                } else if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  setOpen(true);
                  setActive((i) => Math.min(i + 1, options.length - 1));
                } else if (event.key === 'ArrowUp') {
                  event.preventDefault();
                  setActive((i) => Math.max(i - 1, 0));
                } else if (event.key === 'Enter') {
                  event.preventDefault();
                  const row = options[active];
                  if (showing && row) add(row);
                }
              }}
            />
          </span>
          {showing && (
            <ul id={list} role="listbox" className={styles.options}>
              {options.map((row, index) => (
                <li
                  key={row.id}
                  id={`${list}-${index}`}
                  role="option"
                  aria-selected={index === active}
                  // Keeps focus in the field so the list stays open.
                  onPointerDown={(event) => event.preventDefault()}
                  onPointerEnter={() => setActive(index)}
                  onClick={() => add(row)}
                >
                  <bdi>{displayName(row, locale)}</bdi>
                  <Plus size={14} aria-hidden />
                </li>
              ))}
              {!options.length && (
                <li className={styles.hint}>{t('noResultsTitle')}</li>
              )}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
