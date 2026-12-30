'use client';

/** The client's side of the question in hand, always true and always touchable. Answering here lights the branch it opens over there. */
import { AnimatePresence, motion } from 'motion/react';
import { ChevronLeft, ChevronRight, Play } from 'lucide-react';
import { useCallback, useMemo, useRef, useState } from 'react';
import { kindOf, withKind, type KindId } from '../../lib/forms/engine/kinds';
import { placeForm } from '../../lib/forms/engine/tree';
import {
  getGroupedCompanionQuestions,
  getStepGroupKey,
  resolveQuestionPresentation,
} from '../../lib/forms/presentation';
import type {
  StaffFormDraft,
  StaffFormQuestion,
} from '../../lib/forms/staff-contracts';
import type { FormAnswer, FormAnswerSet } from '../../lib/forms/types';
import { applicable } from '../../lib/forms-studio/review';
import { withSources } from '../../lib/forms-studio/preview';
import type { Lang } from '../../lib/forms-studio/dates';
import { RealControl } from './shared/RealControl';
import { usePreview, useWords } from './shared/studio';
import { FAMILY, Glyph, StudioTile } from './glyphs';
import { travel } from './move';
import { useLate } from './shared/late';

/** Questions the client answers on one screen (likes with dislikes, a budget with its foods) stay one screen here too. */
const together = (
  list: StaffFormQuestion[],
  all: readonly StaffFormQuestion[],
) => {
  const out: StaffFormQuestion[] = [];
  for (const q of list) {
    const k = getStepGroupKey(q);
    const lead = k ? (all.find((x) => getStepGroupKey(x) === k) ?? q) : q;
    if (!out.some((x) => x.id === lead.id)) out.push(lead);
  }
  return out;
};

export function LivePhone({
  form,
  at,
  look,
  draft,
  answers,
  onAnswer,
  onStep,
  onTry,
  lang: given,
}: {
  form: StaffFormDraft;
  lang?: Lang;
  at: string | null;
  look: { id: string; kind: KindId } | null;
  draft: { text: string; kind: KindId } | null;
  answers: FormAnswerSet;
  onAnswer: (id: string, v: FormAnswer | undefined) => void;
  onStep: (id: string) => void;
  onTry: () => void;
}) {
  const { ar, lang: page } = useWords();
  const { phoneStyle } = usePreview();
  const lang = given ?? page;
  // The phone may be a beat behind the keyboard; the words may not.
  const late = useLate(form);
  const asked = useMemo(() => placeForm(late).flatMap((s) => s.items), [late]);
  const shown = useMemo(() => {
    try {
      return applicable(late.questions, answers);
    } catch {
      return new Set(late.questions.map((q) => q.id));
    }
  }, [late, answers]);
  // Never an empty phone: with nothing in hand, it shows where the client begins.
  const found = asked.findIndex((x) => x.question.id === at);
  const i = found >= 0 ? found : asked.length ? 0 : -1;
  const me = i >= 0 ? asked[i]! : null;
  const typed: StaffFormQuestion | null = useMemo(
    () =>
      draft
        ? withKind(
            {
              id: 'draft',
              sectionId: 'x',
              label: { ar: draft.text, en: draft.text },
              required: false,
              type: 'shortText',
            },
            draft.kind,
          )
        : null,
    [draft],
  );
  const list: StaffFormQuestion[] = typed
    ? [typed]
    : me
      ? together(
          [
            look?.id === me.question.id
              ? withKind(me.question, look.kind)
              : me.question,
            ...asked
              .filter(
                (x) =>
                  me.descendants.includes(x.question.id) &&
                  shown.has(x.question.id),
              )
              .map((x) => x.question),
          ],
          late.questions,
        )
      : [];
  const next = typed
    ? []
    : asked
        .slice(i + 1 + (me?.descendants.length ?? 0))
        .filter((x) => x.depth === 0)
        .slice(0, 2);
  const [seen, setSeen] = useState({ i, dir: 1 });
  if (seen.i !== i) setSeen({ i, dir: i >= seen.i ? 1 : -1 });
  // The screen is as tall as what is on it. The newest page decides, even while the last one is leaving.
  const body = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLElement | null>(null);
  const fit = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    top.current = el;
    const watch = new ResizeObserver(() => {
      const b = body.current;
      if (!b || top.current !== el) return;
      const first = !b.style.getPropertyValue('--tall');
      b.style.setProperty('--tall', `${el.offsetHeight + 78}px`);
      if (first) requestAnimationFrame(() => b.setAttribute('data-ready', ''));
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const key = typed ? 'draft' : me ? me.question.id : 'cover';
  return (
    <aside
      className="fr-ph"
      data-calm="150"
      aria-label={ar ? 'شكلها عند العميل' : 'What the client sees'}
    >
      <div
        className="fr-ph-body"
        ref={body}
        style={phoneStyle}
        data-brand-scope={phoneStyle ? '' : undefined}
        lang={lang}
        dir={lang === 'ar' ? 'rtl' : 'ltr'}
      >
        <header>
          <button
            type="button"
            aria-label={ar ? 'السؤال اللي قبله' : 'Previous question'}
            disabled={i <= 0}
            onClick={() => onStep(asked[i - 1]!.question.id)}
          >
            <ChevronRight size={18} className="fr-flip" />
          </button>
          <b dir="auto">
            {late.title[lang] ||
              late.title.ar ||
              late.title.en ||
              (lang === 'ar' ? 'اسم الاستمارة' : 'Form name')}
          </b>
          <button
            type="button"
            aria-label={ar ? 'السؤال اللي بعده' : 'Next question'}
            disabled={i < 0 || i === asked.length - 1}
            onClick={() => onStep(asked[i + 1]!.question.id)}
          >
            <ChevronLeft size={18} className="fr-flip" />
          </button>
          <i
            style={
              {
                '--part': asked.length ? Math.max(0, i + 1) / asked.length : 0,
              } as React.CSSProperties
            }
            aria-hidden
          />
        </header>
        <div className="fr-ph-view">
          <AnimatePresence initial={false} custom={seen.dir} mode="popLayout">
            <motion.div
              key={key}
              className="fr-ph-page"
              custom={seen.dir}
              variants={{
                in: (d: number) => ({ opacity: 0, y: d * 46 }),
                on: { opacity: 1, y: 0 },
                out: (d: number) => ({
                  opacity: 0,
                  y: d * -34,
                  transition: { duration: 0.14 },
                }),
              }}
              initial="in"
              animate="on"
              exit="out"
              transition={{ ...travel, opacity: { duration: 0.16 } }}
            >
              <div className="fr-ph-fit" ref={fit}>
                {list.length ? (
                  <>
                    {list.map((q, n) => {
                      const mates = typed
                        ? []
                        : getGroupedCompanionQuestions(q, late.questions);
                      // Paired lists carry their own two titles, as they do for the client.
                      const bare =
                        mates.length > 0 &&
                        resolveQuestionPresentation(q).renderer === 'tagInput';
                      return (
                        <motion.div
                          key={q.id}
                          layout="position"
                          className="fr-ph-ask"
                          data-f={FAMILY[kindOf(q).id]}
                          data-next={n > 0 || undefined}
                          initial={n > 0 ? { opacity: 0, y: -14 } : false}
                          animate={{ opacity: 1, y: 0 }}
                          transition={travel}
                        >
                          {bare ? null : (
                            <h3 dir="auto" aria-level={2}>
                              {q.label[lang] ||
                                q.label.ar ||
                                q.label.en ||
                                (ar
                                  ? 'السؤال هيبان هنا'
                                  : 'The question shows here')}
                              {q.required ? <sup>*</sup> : null}
                            </h3>
                          )}
                          <RealControl
                            key={`${q.id}${kindOf(q).id}`}
                            q={q}
                            lang={lang}
                            value={answers[q.id]}
                            answers={withSources(q, late.questions, answers)}
                            companions={mates}
                            onCompanionChange={onAnswer}
                            onChange={(v) => onAnswer(q.id, v)}
                          />
                        </motion.div>
                      );
                    })}
                    {next.length ? (
                      <ul className="fr-ph-next" aria-hidden>
                        {next.map((x) => (
                          <li
                            key={x.question.id}
                            data-f={FAMILY[kindOf(x.question).id]}
                          >
                            <Glyph kind={kindOf(x.question).id} size={22} />
                            <span dir="auto">
                              {x.question.label[lang] ||
                                x.question.label.ar ||
                                x.question.label.en}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </>
                ) : (
                  <div className="fr-ph-cover">
                    <StudioTile />
                    <h3 aria-level={2}>
                      {late.title[lang] ||
                        late.title.ar ||
                        late.title.en ||
                        (lang === 'ar' ? 'اسم الاستمارة' : 'Form name')}
                    </h3>
                    <p>
                      {ar
                        ? 'أول ما تكتب سؤال، هتشوفه هنا زي ما العميل هيشوفه'
                        : 'Write a question and see it here the way a client will'}
                    </p>
                  </div>
                )}
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
      {asked.length ? (
        <div className="fr-ph-foot">
          <button type="button" className="fr-ph-try" onClick={onTry}>
            <Play size={14} aria-hidden />
            {ar ? 'جرّبها كلها' : 'Try all of it'}
          </button>
        </div>
      ) : null}
    </aside>
  );
}
