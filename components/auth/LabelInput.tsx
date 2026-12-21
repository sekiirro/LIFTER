'use client';

/*
 * C15 bencho label-input, Commit B adaptation.
 * Upstream: components/vendor/bencho__label-input/commit-a/upstream/LabelInput.tsx
 * Structure, outline geometry, notch, hop and reveal animations are upstream's.
 * Every change is a row in evidence/P02/delta-tables.md (C15).
 */
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type Ref,
} from 'react';
import { Eye, EyeOff } from 'lucide-react';
import styles from './label-input.module.css';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/* upstream: lifted label scale, stroke inset */
const S = 0.78;
const IN = 0.75;
const H = 56;
const ARABIC = /[\u0600-\u06FF]/;

export type LabelInputProps = {
  label: string;
  name: string;
  type?: 'email' | 'password' | 'text';
  autoComplete?: string;
  required?: boolean;
  /** radius, px: at half of the height it is a pill (upstream default 20). */
  corner?: number;
  invalid?: boolean;
  describedBy?: string;
  showLabel?: string;
  hideLabel?: string;
  value?: string;
  onValueChange?: (value: string) => void;
  /** LTR content (email) inside an RTL page. */
  ltrValue?: boolean;
  ariaLabel?: string;
  /** virtual keyboard hint (P10W delta): numeric for minor-unit amounts and day offsets. */
  inputMode?: 'text' | 'numeric' | 'decimal';
  /** P10W delta: show-once registration URL (select-all on focus, not editable). */
  readOnly?: boolean;
  /** P10W delta: blur callback for touched-state per-field validation. */
  onBlur?: () => void;
  /** P10W delta: ref to focus the read-only URL input on issuance success. */
  inputRef?: Ref<HTMLInputElement>;
  /** Optional disabled state for pending form actions. */
  disabled?: boolean;
};

export function LabelInput({
  label,
  name,
  type = 'text',
  autoComplete,
  required,
  corner = 20,
  invalid,
  describedBy,
  showLabel = 'Show password',
  hideLabel = 'Hide password',
  value: controlled,
  onValueChange,
  ltrValue,
  inputMode,
  readOnly,
  onBlur,
  inputRef,
  ariaLabel,
  disabled,
}: LabelInputProps) {
  const secret = type === 'password';
  const id = `lbi-${useId().replace(/:/g, '')}`;
  const r = clamp(corner, 0, H / 2);

  const [focus, setFocus] = useState(false);
  const [internal, setInternal] = useState('');
  const value = controlled ?? internal;
  const [show, setShow] = useState(false);
  const [flip, setFlip] = useState(0);

  /* upstream: fixed 280px box. LIFTER: the box fills its column, so it is measured. */
  const box = useRef<HTMLDivElement | null>(null);
  const [W, setW] = useState(360);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setW(Math.max(160, Math.round(el.clientWidth)));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /* the notch is the label's own width, so it is measured (upstream) */
  const lab = useRef<HTMLLabelElement | null>(null);
  const [lw, setLw] = useState(40);
  useLayoutEffect(() => {
    const el = lab.current;
    if (!el) return;
    const measure = () => setLw(el.offsetWidth);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [label]);

  const up = focus || value.length > 0;

  const lx = Math.max(14, r + 4);
  const x0 = Math.max(r * 0.6, lx - 5);
  const x1 = lx + lw * S + 5;
  const a = r - IN;
  const R = W - IN;
  const B = H - IN;
  const mid = W / 2;
  const nm = (x0 + x1) / 2;
  const gapL = `M${nm},${IN} L${x0},${IN}`;
  const gapR = `M${nm},${IN} L${x1},${IN}`;
  const right =
    r > 0
      ? `M${x1},${IN} L${W - r},${IN} A${a},${a} 0 0 1 ${R},${r} L${R},${H - r} A${a},${a} 0 0 1 ${W - r},${B} L${mid},${B}`
      : `M${x1},${IN} L${R},${IN} L${R},${B} L${mid},${B}`;
  const left =
    r > 0
      ? `M${x0},${IN} L${r},${IN} A${a},${a} 0 0 0 ${IN},${r} L${IN},${H - r} A${a},${a} 0 0 0 ${r},${B} L${mid},${B}`
      : `M${x0},${IN} L${IN},${IN} L${IN},${B} L${mid},${B}`;

  const reveal = () => {
    setShow((s) => !s);
    setFlip((f) => f + 1);
  };

  /* Arabic is cursive: per-letter spans would break the joins, so it hops as one word. */
  const parts = ARABIC.test(label) ? [label] : [...label];

  return (
    <div
      className={styles.lbi}
      data-up={up}
      data-focus={focus}
      data-filled={value.length > 0}
      data-invalid={invalid || undefined}
    >
      <div
        ref={box}
        className={styles.box}
        style={
          {
            height: H,
            borderRadius: r,
            '--lbi-x': `${lx}px`,
          } as CSSProperties
        }
      >
        <svg
          className={styles.ring}
          width={W}
          height={H}
          viewBox={`0 0 ${W} ${H}`}
          aria-hidden="true"
        >
          <path d={right} />
          <path d={left} />
          <path className={styles.gap} d={gapL} pathLength={1} />
          <path className={styles.gap} d={gapR} pathLength={1} />
        </svg>

        <label className={styles.label} htmlFor={id} ref={lab}>
          {parts.map((ch, i) => (
            <span key={i} style={{ '--i': i } as CSSProperties}>
              {ch}
            </span>
          ))}
        </label>

        <input
          ref={inputRef}
          id={id}
          name={name}
          className={styles.field}
          data-flip={flip % 2}
          data-ltr={ltrValue || undefined}
          dir={ltrValue ? 'ltr' : undefined}
          type={secret && show ? 'text' : type}
          autoComplete={autoComplete}
          inputMode={inputMode}
          readOnly={readOnly}
          disabled={disabled}
          required={required}
          aria-label={ariaLabel}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          value={value}
          onChange={(e) => {
            setInternal(e.target.value);
            onValueChange?.(e.target.value);
          }}
          onFocus={(e) => {
            setFocus(true);
            if (readOnly) e.currentTarget.select();
          }}
          onBlur={() => {
            setFocus(false);
            onBlur?.();
          }}
          style={
            {
              paddingInlineEnd: secret ? 52 : lx,
            } as CSSProperties
          }
        />

        {secret && (
          <button
            className={styles.eye}
            type="button"
            disabled={disabled}
            data-show={show}
            onPointerDown={(e) => e.preventDefault()}
            onClick={reveal}
            aria-label={show ? hideLabel : showLabel}
            aria-pressed={show}
          >
            <Eye size={18} strokeWidth={2} aria-hidden="true" />
            <EyeOff size={18} strokeWidth={2} aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
