'use client';

/** When a question appears, as a sentence whose answers can be pressed. Reads and writes the real rule. */
import { Plus, X } from 'lucide-react';
import { useState } from 'react';
import { kindOf } from '../../lib/forms/engine/kinds';
import {
  defaultTrigger,
  earlierSources,
  range,
  readClauses,
  ruleFor,
  ruleText,
  writeClauses,
  type Clause,
  type Trigger,
} from '../../lib/forms/engine/tree';
import type {
  StaffFormDraft,
  StaffFormQuestion,
} from '../../lib/forms/staff-contracts';
import type { ApplicabilityRule } from '../../lib/forms/types';
import { useWords } from './shared/studio';
import { FAMILY, Glyph } from './glyphs';
import { LitText } from './Lit';
import { wordsOf } from './Strand';
import { Btn, Choice } from './ui';

export function Rule({
  form,
  q,
  onChange,
}: {
  form: StaffFormDraft;
  q: StaffFormQuestion;
  onChange: (rule: ApplicabilityRule | undefined) => void;
}) {
  const { ar, lang } = useWords();
  const [adding, setAdding] = useState(false);
  const read = readClauses(q.when);
  if (!read)
    return (
      <div className="fr-rl">
        <p>{ruleText(form, q.when!, lang)}</p>
        <p className="fr-rl-soft">
          {ar
            ? 'الشرط ده مركّب أكتر من اللي يتعدّل هنا، وهيفضل شغال زي ما هو.'
            : 'This rule is nested deeper than can be edited here. It keeps working as it is.'}
        </p>
        <Btn onClick={() => onChange(undefined)}>
          {ar ? 'خليه يظهر دايمًا' : 'Always show it'}
        </Btn>
      </div>
    );
  const { mode, clauses } = read;
  const put = (m: 'all' | 'any', c: readonly Clause[]) =>
    onChange(writeClauses(form, m, c));
  const free = earlierSources(form, q.id).filter(
    (s) => !clauses.some((c) => c.sourceId === s.id),
  );
  return (
    <div className="fr-rl">
      <h4 aria-level={3}>
        {clauses.length
          ? ar
            ? 'يظهر لو'
            : 'Shows when'
          : ar
            ? 'يظهر إمتى؟'
            : 'When should it show?'}
      </h4>
      {clauses.length > 1 ? (
        <Choice
          id="rule"
          label={ar ? 'يظهر لو' : 'Shows when'}
          value={mode}
          options={
            [
              ['all', ar ? 'كلهم اتحققوا' : 'All are true'],
              ['any', ar ? 'أي واحد فيهم' : 'Any is true'],
            ] as const
          }
          onChange={(m) => put(m, clauses)}
        />
      ) : null}
      {clauses.map((c, i) => {
        const source = form.questions.find((x) => x.id === c.sourceId);
        if (!source) return null;
        const kind = kindOf(source).id;
        return (
          <div key={c.sourceId} className="fr-rl-one" data-f={FAMILY[kind]}>
            <Glyph kind={kind} size={24} />
            <p>
              <LitText text={wordsOf(source, lang)} kind={kind} />
            </p>
            <button
              type="button"
              className="fr-tl-x"
              aria-label={ar ? 'شيل الشرط' : 'Remove condition'}
              onClick={() =>
                put(
                  mode,
                  clauses.filter((_, k) => k !== i),
                )
              }
            >
              <X size={14} />
            </button>
            <When
              source={source}
              trigger={c.trigger}
              onChange={(t) => {
                const next = readClauses(ruleFor(source, t))?.clauses[0];
                if (next)
                  put(
                    mode,
                    clauses.map((x, k) => (k === i ? next : x)),
                  );
              }}
            />
          </div>
        );
      })}
      {adding ? (
        <ul className="fr-rl-from">
          {free.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                data-f={FAMILY[kindOf(s).id]}
                onClick={() => {
                  setAdding(false);
                  put(mode, [
                    ...clauses,
                    { sourceId: s.id, trigger: defaultTrigger(s) },
                  ]);
                }}
              >
                <Glyph kind={kindOf(s).id} size={24} />
                <span>{wordsOf(s, lang)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : free.length ? (
        <Btn
          look="quiet"
          icon={<Plus size={16} />}
          onClick={() => setAdding(true)}
        >
          {clauses.length
            ? ar
              ? 'شرط كمان'
              : 'Another condition'
            : ar
              ? 'اربطه بإجابة قبله'
              : 'Tie it to an earlier answer'}
        </Btn>
      ) : null}
    </div>
  );
}

function When({
  source,
  trigger,
  onChange,
}: {
  source: StaffFormQuestion;
  trigger: Trigger;
  onChange: (t: Trigger) => void;
}) {
  const { ar, lang } = useWords();
  const values = trigger.type === 'values' ? trigger.values : [];
  if (kindOf(source).id === 'scale') {
    const min = source.validation?.min ?? 0,
      max = source.validation?.max ?? 10;
    const nums = values.map(Number);
    const lo = nums.length ? Math.min(...nums) : min,
      hi = nums.length ? Math.max(...nums) : max;
    // Pressing a number moves the nearer end to it.
    return (
      <div className="fr-rl-nums" dir="ltr">
        {range(min, max).map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={v >= lo && v <= hi}
            onClick={() => {
              const [a, b] =
                v < lo
                  ? [v, hi]
                  : v > hi
                    ? [lo, v]
                    : v - lo <= hi - v
                      ? [v, hi]
                      : [lo, v];
              onChange({ type: 'values', values: range(a, b) });
            }}
          >
            {v}
          </button>
        ))}
      </div>
    );
  }
  const list: [string | boolean, string][] =
    source.type === 'boolean'
      ? [
          [true, ar ? 'نعم' : 'Yes'],
          [false, ar ? 'لأ' : 'No'],
        ]
      : (source.choices ?? []).map((c, i) => [
          c,
          source.optionLabels?.[i]?.[lang] ||
            source.optionLabels?.[i]?.ar ||
            source.optionLabels?.[i]?.en ||
            c,
        ]);
  if (!list.length)
    return (
      <p className="fr-rl-soft fr-rl-wide">
        {ar ? 'أول ما يجاوب عليه' : 'As soon as it is answered'}
      </p>
    );
  return (
    <div className="fr-rl-list">
      {list.map(([v, name]) => (
        <button
          key={String(v)}
          type="button"
          aria-pressed={values.includes(v)}
          onClick={() => {
            if (source.type === 'boolean') {
              onChange({ type: 'values', values: [v] });
              return;
            }
            const next = values.includes(v)
              ? values.filter((x) => x !== v)
              : list
                  .map(([id]) => id)
                  .filter((id) => values.includes(id) || id === v);
            onChange(
              next.length
                ? { type: 'values', values: next.slice(0, 16) }
                : { type: 'answered' },
            );
          }}
        >
          {name}
        </button>
      ))}
      {source.type !== 'boolean' ? (
        <button
          type="button"
          aria-pressed={trigger.type === 'answered'}
          onClick={() => onChange({ type: 'answered' })}
        >
          {ar ? 'أي إجابة' : 'Any answer'}
        </button>
      ) : null}
    </div>
  );
}
