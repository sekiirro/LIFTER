'use client';

/* Changing one understood word without retyping it. Every choice rewrites the words in the field. */
import { Minus, Plus, Trash2, Type } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { nearBand, TRAIT_RULE, wideBand } from '../../lib/plan-discovery/match';
import type {
  Condition,
  Goal,
  NumberCondition,
  NumberField,
  NumberOp,
  Part,
} from '../../lib/plan-discovery/types';
import { GOAL_WORD } from '../../lib/plan-discovery/write';
import { discoveryCopy, num } from './copy';
import { layerNode } from './kit';
import type { Discovery } from './use-unified';

const GOALS: Goal[] = ['cut', 'maintain', 'bulk', 'recomp'];
const OPS: NumberOp[] = ['about', 'lt', 'gt', 'exact'];

export function WordEditor({
  d,
  part,
  rect,
  onClose,
}: {
  d: Discovery;
  part: Part;
  rect: DOMRect;
  onClose: () => void;
}) {
  const c = discoveryCopy(d.locale);
  const box = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{
    left: number;
    top: number;
    origin: string;
  } | null>(null);
  const condition = part.condition;

  useLayoutEffect(() => {
    const node = box.current!;
    const { offsetWidth: w, offsetHeight: h } = node;
    const rtl = getComputedStyle(document.documentElement).direction === 'rtl';
    const left = Math.min(
      window.innerWidth - w - 8,
      Math.max(8, rtl ? rect.right - w : rect.left),
    );
    const below = rect.bottom + 10 + h < window.innerHeight;
    setPlace({
      left,
      top: below ? rect.bottom + 10 : rect.top - h - 10,
      origin: `${rtl ? 'right' : 'left'} ${below ? 'top' : 'bottom'}`,
    });
  }, [rect]);
  useEffect(() => {
    const away = (e: PointerEvent) =>
      !box.current?.contains(e.target as Node) && onClose();
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('keydown', key, true);
    };
  }, [onClose]);

  const set = (next: Condition) => d.replace(part, next);
  return createPortal(
    <div
      ref={box}
      role="dialog"
      aria-label={d.text.slice(part.start, part.end)}
      className="pd-edit"
      style={
        place
          ? { left: place.left, top: place.top, transformOrigin: place.origin }
          : { visibility: 'hidden' }
      }
    >
      {part.read && <p className="pd-edit-note">{c.corrected(part.read)}</p>}
      {condition.kind === 'goal' && (
        <div className="pd-edit-row" role="group" aria-label={c.kinds.goal}>
          {GOALS.map((goal) => (
            <button
              key={goal}
              type="button"
              className="pd-word"
              aria-pressed={condition.goal === goal}
              onClick={() => {
                set({ kind: 'goal', goal });
                onClose();
              }}
            >
              {GOAL_WORD[d.locale][goal]}
            </button>
          ))}
        </div>
      )}
      {condition.kind === 'number' && (
        <NumberEditor
          c={c}
          condition={condition}
          assumed={part.assumed}
          set={set}
        />
      )}
      {condition.kind === 'food' && (
        <>
          <div className="pd-edit-row">
            {[false, true].map((exclude) => (
              <button
                key={String(exclude)}
                type="button"
                className="pd-word"
                aria-pressed={condition.exclude === exclude}
                onClick={() => {
                  set({ ...condition, exclude });
                  onClose();
                }}
              >
                {exclude ? c.kinds.without : c.kinds.food} {condition.food}
              </button>
            ))}
          </div>
          <p className="pd-edit-note">{c.foodRule}</p>
        </>
      )}
      {condition.kind === 'trait' && c.rule[condition.trait] && (
        <p className="pd-edit-note">
          {c.rule[condition.trait]!(
            condition.trait === 'high-protein'
              ? TRAIT_RULE.highProtein
              : TRAIT_RULE.lowCarb,
          )}
        </p>
      )}
      {condition.kind === 'tag' && <p className="pd-edit-note">{c.tagRule}</p>}
      {condition.kind === 'target' && d.target && (
        <p className="pd-edit-note">
          <bdi>{num(d.target.kcal)}</bdi> {c.kcal}
          {d.target.protein !== undefined && (
            <>
              ، <bdi>{num(d.target.protein)}</bdi> {c.g} {c.protein}
            </>
          )}
        </p>
      )}
      <div className="pd-edit-foot">
        <button
          type="button"
          onClick={() => {
            d.asPlainText(part);
            onClose();
          }}
        >
          <Type size={14} aria-hidden />
          {c.asText}
        </button>
        <button
          type="button"
          onClick={() => {
            d.remove(part);
            onClose();
          }}
        >
          <Trash2 size={14} aria-hidden />
          {c.removeWord}
        </button>
      </div>
    </div>,
    layerNode(),
  );
}

function NumberEditor({
  c,
  condition,
  assumed,
  set,
}: {
  c: ReturnType<typeof discoveryCopy>;
  condition: NumberCondition;
  assumed?: true;
  set: (next: Condition) => void;
}) {
  const counted = condition.field === 'meals' || condition.field === 'days';
  const step = condition.field === 'kcal' ? 50 : counted ? 1 : 5;
  const labels: Partial<Record<NumberOp, string>> = {
    about: c.about,
    lt: c.under,
    gt: c.over,
    exact: c.exact,
  };
  const band =
    condition.within ??
    (condition.loose
      ? wideBand(condition.field, condition.value)
      : nearBand(condition.field, condition.value));
  const fields: NumberField[] = ['protein', 'carbs', 'fat', 'kcal'];
  const bump = (by: number) =>
    set({
      ...condition,
      value: Math.max(1, condition.value + by),
      ...(condition.max ? { max: Math.max(1, condition.max + by) } : {}),
    });
  return (
    <>
      {assumed && !counted && (
        <div className="pd-edit-row" role="group" aria-label={c.assumed}>
          {fields.map((field) => (
            <button
              key={field}
              type="button"
              className="pd-word"
              aria-pressed={condition.field === field}
              onClick={() => set({ ...condition, field })}
            >
              {c.field[field]}
            </button>
          ))}
        </div>
      )}
      <div className="pd-step">
        <button
          type="button"
          className="pd-icon"
          aria-label={`−${step}`}
          onClick={() => bump(-step)}
        >
          <Minus size={16} aria-hidden />
        </button>
        <output>
          <b>
            {condition.op === 'between'
              ? `${num(condition.value)}–${num(condition.max ?? condition.value)}`
              : num(condition.value)}
          </b>{' '}
          {c.field[condition.field]}
        </output>
        <button
          type="button"
          className="pd-icon"
          aria-label={`+${step}`}
          onClick={() => bump(step)}
        >
          <Plus size={16} aria-hidden />
        </button>
      </div>
      {!counted && condition.op !== 'between' && (
        <div className="pd-edit-row">
          {OPS.map((op) => (
            <button
              key={op}
              type="button"
              className="pd-word"
              aria-pressed={
                condition.op === op ||
                (op === 'lt' && condition.op === 'lte') ||
                (op === 'gt' && condition.op === 'gte')
              }
              onClick={() =>
                set({
                  kind: 'number',
                  field: condition.field,
                  op,
                  value: condition.value,
                })
              }
            >
              {labels[op]}
            </button>
          ))}
        </div>
      )}
      {condition.op === 'about' && (
        <p className="pd-edit-note">
          {c.range(num(condition.value - band), num(condition.value + band))}
        </p>
      )}
    </>
  );
}
