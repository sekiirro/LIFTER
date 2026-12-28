'use client';

/** The second language, side by side: what is written on one side, where to write it on the other, and nothing else in the way. */
import { ArrowLeftRight, Check } from 'lucide-react';
import { motion } from 'motion/react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { kindOf, SCALE_ENDS, type KindId } from '../../lib/forms/engine/kinds';
import { placeForm } from '../../lib/forms/engine/tree';
import type { StaffFormQuestion } from '../../lib/forms/staff-contracts';
import type { LocalizedFormText } from '../../lib/forms/types';
import { untranslated } from '../../lib/forms-studio/check';
import type { Lang } from '../../lib/forms-studio/dates';
import { useMedia } from './shared/kit';
import { useStudio } from './shared/studio';
import type { Editor } from './shared/useEditor';
import { FAMILY, Glyph } from './glyphs';
import { LitInput, LitText } from './Lit';
import { LivePhone } from './LivePhone';
import { settle } from './move';
import { Btn } from './ui';

type Row = {
  key: string;
  look: 'title' | 'section' | 'question' | 'option' | 'end';
  kind?: KindId;
  text: LocalizedFormText;
  put: (t: LocalizedFormText) => void;
  q?: string;
  sub?: boolean;
  tag?: string;
};
const other = (l: Lang): Lang => (l === 'ar' ? 'en' : 'ar');

export function Translate({
  ed,
  onDone,
  onTry,
}: {
  ed: Editor;
  onDone: () => void;
  onTry: () => void;
}) {
  const { ar, lang } = useStudio();
  const roomy = useMedia('(min-width: 1180px)');
  const { draft } = ed;
  // Write into whichever language is behind.
  const [to, setTo] = useState<Lang>(() => {
    const m = untranslated(draft);
    const en = m.filter((x) => x.missing === 'en').length;
    return en * 2 > m.length
      ? 'en'
      : m.length && en * 2 < m.length
        ? 'ar'
        : other(lang);
  });
  const from = other(to);
  const [at, setAt] = useState<string | null>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [
      {
        key: 'title',
        look: 'title',
        text: draft.title,
        put: (t) => ed.setTitle(t),
      },
    ];
    for (const s of placeForm(draft)) {
      const section = draft.sections.find((x) => x.id === s.id)!;
      if (!s.items.length) continue;
      out.push({
        key: `s-${s.id}`,
        look: 'section',
        text: section.title,
        put: (t) => ed.setSection(s.id, t),
      });
      for (const { question: q, depth } of s.items) {
        const kind = kindOf(q).id;
        const save = (next: StaffFormQuestion, field: string) =>
          ed.patch(next, `tr-${q.id}-${field}`);
        out.push({
          key: q.id,
          look: 'question',
          kind,
          q: q.id,
          sub: depth > 0,
          text: q.label,
          put: (label) =>
            save(
              {
                ...q,
                label,
                ...(q.type === 'displayOnly' ? { displayText: label } : {}),
              },
              'label',
            ),
        });
        if (kind === 'one' || kind === 'many')
          q.optionLabels?.forEach((l, i) =>
            out.push({
              key: `${q.id}-${i}`,
              look: 'option',
              kind,
              q: q.id,
              sub: depth > 0,
              text: l,
              put: (t) =>
                save(
                  {
                    ...q,
                    optionLabels: q.optionLabels!.map((x, k) =>
                      k === i ? t : x,
                    ),
                  },
                  `o${i}`,
                ),
            }),
          );
        if (kind === 'scale') {
          const ends = q.labels ?? SCALE_ENDS;
          for (const k of ['minimum', 'maximum'] as const) {
            const e = ends[k];
            const text = typeof e === 'string' ? { ar: e, en: e } : e;
            out.push({
              key: `${q.id}-${k}`,
              look: 'end',
              kind,
              q: q.id,
              sub: depth > 0,
              tag: String(
                k === 'minimum'
                  ? (q.validation?.min ?? 0)
                  : (q.validation?.max ?? 10),
              ),
              text,
              put: (t) => save({ ...q, labels: { ...ends, [k]: t } }, k),
            });
          }
        }
      }
    }
    return out.filter((r) => r.text.ar.trim() || r.text.en.trim());
  }, [draft, ed]);
  const empty = rows.filter((r) => !r.text[to].trim()).length;
  const fields = () => [
    ...(sheet.current?.querySelectorAll<HTMLTextAreaElement>('textarea') ?? []),
  ];
  useEffect(() => {
    const t = window.setTimeout(() => {
      const all = [
        ...(sheet.current?.querySelectorAll<HTMLTextAreaElement>('textarea') ??
          []),
      ];
      (all.find((x) => !x.value.trim()) ?? all[0])?.focus({
        preventScroll: true,
      });
    }, 60);
    return () => window.clearTimeout(t);
  }, [to]);
  const key = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    const all = fields(),
      i = all.indexOf(e.currentTarget);
    if (e.key === 'Enter') {
      e.preventDefault();
      const next =
        (e.shiftKey
          ? all.slice(0, i).reverse()
          : [...all.slice(i + 1), ...all.slice(0, i)]
        ).find((x) => !x.value.trim()) ?? all[i + (e.shiftKey ? -1 : 1)];
      next?.focus();
    } else if (
      e.key === 'ArrowDown' &&
      e.currentTarget.selectionStart === e.currentTarget.value.length
    ) {
      e.preventDefault();
      all[i + 1]?.focus();
    } else if (e.key === 'ArrowUp' && e.currentTarget.selectionStart === 0) {
      e.preventDefault();
      all[i - 1]?.focus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onDone();
    }
  };
  const name = (l: Lang) => (l === 'ar' ? 'عربي' : 'English');
  return (
    <div className="fr-qs">
      <div className="fr-tr fr-card" ref={sheet}>
        <header>
          <b lang={from}>{name(from)}</b>
          <button
            type="button"
            className="fr-icon"
            aria-label={
              ar
                ? `اكتب ${name(from)} بدل ${name(to)}`
                : `Write ${name(from)} instead`
            }
            onClick={() => setTo(from)}
          >
            <ArrowLeftRight size={17} />
          </button>
          <b lang={to}>{name(to)}</b>
          <span className="fr-tr-left" role="status">
            {empty ? (
              ar ? (
                `باقي ${empty} من ${rows.length}`
              ) : (
                `${empty} of ${rows.length} left`
              )
            ) : (
              <motion.span
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={settle}
              >
                <Check size={17} strokeWidth={2.6} aria-hidden />
                {ar ? 'كله بقى باللغتين' : 'All in both languages'}
              </motion.span>
            )}
            <i
              aria-hidden
              style={
                {
                  '--part': rows.length ? 1 - empty / rows.length : 1,
                } as React.CSSProperties
              }
            />
          </span>
          <Btn look={empty ? 'soft' : 'main'} onClick={onDone}>
            {ar ? 'ارجع للأسئلة' : 'Back to questions'}
          </Btn>
        </header>
        <ul>
          {rows.map((r) => (
            <li
              key={r.key}
              data-look={r.look}
              data-sub={r.sub || undefined}
              data-f={r.kind ? FAMILY[r.kind] : undefined}
              data-empty={!r.text[to].trim() || undefined}
              onFocus={() => setAt(r.q ?? null)}
            >
              {r.look === 'question' ? (
                <span className="fr-ln-g" aria-hidden>
                  <Glyph kind={r.kind!} size={32} />
                </span>
              ) : r.look === 'end' ? (
                <em dir="ltr">{r.tag}</em>
              ) : r.look === 'option' ? (
                <i aria-hidden />
              ) : (
                <span />
              )}
              <p dir={from === 'ar' ? 'rtl' : 'ltr'} lang={from}>
                {r.look === 'question' ? (
                  <LitText text={r.text[from] || '–'} kind={r.kind!} />
                ) : (
                  r.text[from] || '–'
                )}
              </p>
              <LitInput
                value={r.text[to]}
                kind={r.look === 'question' ? r.kind! : null}
                lang={to}
                onKeyDown={key}
                aria-label={`${name(to)}: ${r.text[from]}`}
                placeholder={
                  to === 'en' ? 'Write it in English' : 'اكتبه بالعربي'
                }
                onChange={(e) =>
                  r.put({ ...r.text, [to]: e.target.value.replace(/\n/g, ' ') })
                }
              />
            </li>
          ))}
        </ul>
      </div>
      {roomy ? (
        <LivePhone
          form={draft}
          lang={to}
          at={at}
          look={null}
          draft={null}
          answers={NOTHING}
          onAnswer={() => {}}
          onStep={(id) =>
            sheet.current
              ?.querySelector<HTMLTextAreaElement>(
                `li[data-look=question]:nth-child(${rows.findIndex((r) => r.key === id) + 1}) textarea`,
              )
              ?.focus()
          }
          onTry={onTry}
        />
      ) : null}
    </div>
  );
}
const NOTHING = {};
