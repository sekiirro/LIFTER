'use client';

/* The question, written the way it would be said. The words that could come next stand under it; the same choices, drawn, are behind one button. */
import { useMemo, type KeyboardEvent, type RefObject } from 'react';
import { write } from '../../lib/plan-discovery/write';
import { discoveryCopy, num } from './copy';
import { Field, type FieldHandle } from './Field';
import { FoodGlyph, GoalGlyph } from './art';
import { css, Sort } from './kit';
import { Filter } from './Filter';
import type { RoomState } from './Room';

export function Ask({
  state,
  field,
  onKey,
}: {
  state: RoomState;
  field: RefObject<FieldHandle | null>;
  onKey: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
}) {
  const { d, examples, phone } = state;
  const next = d.answer?.words;
  const line = useMemo(() => {
    const kinds = ['goal', 'kcal', 'meals', 'food', 'without', 'kind'] as const;
    const list = (next ?? []).filter(
      (s) => !(s.condition.kind === 'goal' && s.condition.goal === null),
    );
    return [0, 1]
      .flatMap((round) =>
        kinds.flatMap((k) => list.filter((s) => s.kind === k)[round] ?? []),
      )
      .slice(0, phone ? 6 : 8);
  }, [next, phone]);
  const open = d.text.length > 0 && line.length > 0;
  return (
    <div className="nt-ask d3-ask">
      <div className="nt-ask-line">
        <Field
          ref={field}
          d={d}
          large
          marker
          examples={examples}
          onKey={onKey}
        />
        <Filter state={state} onDone={() => field.current?.focus()} />
        <Sort d={d} />
      </div>
      <div className="d3-next" data-open={open || undefined} inert={!open}>
        <div role="group" aria-label={discoveryCopy(d.locale).next}>
          {line.map((s, i) => (
            <button
              key={s.id}
              type="button"
              style={css({ '--i': i })}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => {
                d.add(s.condition);
                field.current?.focus();
              }}
            >
              {s.condition.kind === 'goal' && (
                <GoalGlyph goal={s.condition.goal} size={16} />
              )}
              {s.condition.kind === 'food' && (
                <FoodGlyph food={s.condition.food} size={16} />
              )}
              <span>{write(s.condition, d.locale)}</span>
              <small>{num(s.count)}</small>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
