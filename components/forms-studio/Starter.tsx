'use client';

/** A form starts the way a coach thinks of it: with its first question. The line shows what it can do by doing it. */
import { ArrowLeft } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useRef, useState } from 'react';
import { detect, readPasted } from '../../lib/forms/engine/detect';
import { KINDS, type KindId } from '../../lib/forms/engine/kinds';
import { questionsCount } from '../../lib/forms-studio/dates';
import { about } from './effort';
import { draftOf, STARTS, type Start } from './shared/library';
import { useStudio } from './shared/studio';
import { FAMILY, Glyph } from './glyphs';
import { LitInput, LitText } from './Lit';
import { settle } from './move';
import { Strand } from './Strand';
import { Btn, Unfold } from './ui';
import { useLate } from './shared/late';

/** One question, already read: it shows what the line does without moving or explaining. */
const SAMPLE: { ar: string; en: string; kind: KindId } = {
  ar: 'مثلًا: نمت كام ساعة امبارح؟',
  en: 'For example: how many hours did you sleep?',
  kind: 'duration',
};
/** Clients cannot send photos through a form, so nothing here promises them. */
const READY_FORMS: Start[] = STARTS.map((s) =>
  s.id !== 'photos'
    ? s
    : {
        ...s,
        ar: ['مقاسات الجسم', 'الوزن والوسط والهانش والدراع، كل كام أسبوع'],
        en: [
          'Body measurements',
          'Weight, waist, hips and arm, every few weeks',
        ],
        make: () => ({
          ...s.make(),
          title: { ar: 'مقاسات الجسم', en: 'Body measurements' },
        }),
      },
);

export function Starter({
  onStart,
  onReady,
  roomy,
}: {
  onStart: (text: string) => void;
  onReady: (s: Start) => void;
  roomy: boolean;
}) {
  const { ar, lang } = useStudio();
  const [text, setText] = useState('');
  const [here, setHere] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const late = useLate(text);
  const lines = useMemo(() => readPasted(late), [late]);
  const many = lines.filter((l) => l.type === 'question').length > 1;
  const found = useMemo(
    () => (late.trim() && !many ? detect(late).kind : null),
    [late, many],
  );
  const kind = text ? found : here ? null : SAMPLE.kind;
  const go = () => {
    if (text.trim()) onStart(text);
  };
  return (
    <>
      <div
        className="fr-sr"
        data-calm="50"
        data-on={here || text ? '' : undefined}
        data-roomy={roomy || undefined}
        data-f={kind ? FAMILY[kind] : undefined}
        ref={box}
        onFocus={() => setHere(true)}
        onBlur={(e) => {
          if (!box.current?.contains(e.relatedTarget as Node | null))
            setHere(false);
        }}
      >
        <div className="fr-sr-line" onClick={() => input.current?.focus()}>
          <span className="fr-sr-pic" aria-hidden>
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={kind ?? 'none'}
                initial={{ scale: 0.4, opacity: 0, rotate: -18 }}
                animate={{ scale: 1, opacity: 1, rotate: 0 }}
                exit={{ scale: 0.6, opacity: 0, transition: { duration: 0.1 } }}
                transition={settle}
              >
                {kind ? (
                  <Glyph kind={kind} size={40} />
                ) : (
                  <i className="fr-sr-blank" />
                )}
              </motion.span>
            </AnimatePresence>
          </span>
          <div className="fr-sr-write">
            <LitInput
              ref={input}
              value={text}
              kind={found}
              onChange={(e) => setText(e.target.value)}
              onEnter={go}
              aria-label={
                ar
                  ? 'اكتب أول سؤال في استمارة جديدة'
                  : 'Write the first question of a new form'
              }
            />
            {!text ? (
              <span
                className="fr-sr-ghost"
                aria-hidden
                data-dim={here || undefined}
              >
                {here ? (
                  ar ? (
                    'اكتب أول سؤال، أو الصق أسئلتك كلها'
                  ) : (
                    'Write the first question, or paste them all'
                  )
                ) : (
                  <LitText text={SAMPLE[lang]} kind={SAMPLE.kind} />
                )}
              </span>
            ) : null}
          </div>
          <AnimatePresence mode="popLayout" initial={false}>
            {text.trim() ? (
              <motion.span
                key="go"
                initial={{ opacity: 0, x: ar ? -12 : 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, transition: { duration: 0.1 } }}
                transition={settle}
              >
                <Btn
                  look="main"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={go}
                >
                  {many
                    ? ar
                      ? `ابدأ بـ ${questionsCount(lines.filter((l) => l.type === 'question').length, lang)}`
                      : `Start with ${questionsCount(lines.filter((l) => l.type === 'question').length, lang)}`
                    : ar
                      ? 'ابدأ استمارة'
                      : 'Start a form'}
                </Btn>
              </motion.span>
            ) : (
              <motion.span
                key="new"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, transition: { duration: 0.08 } }}
              >
                <Btn look="main" onClick={() => input.current?.focus()}>
                  {ar ? 'استمارة جديدة' : 'New form'}
                </Btn>
              </motion.span>
            )}
          </AnimatePresence>
        </div>
        <Unfold open={roomy || (here && !text)}>
          <div className="fr-sr-ready">
            <p>
              {ar
                ? 'أو ابدأ من واحدة جاهزة وعدّل عليها'
                : 'Or start from a ready one and change it'}
            </p>
            <div>
              {READY_FORMS.map((s) => {
                const form = draftOf(s);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => onReady(s)}
                  >
                    <span>
                      <b>{s[lang][0]}</b>
                      <small>{s[lang][1]}</small>
                    </span>
                    <Strand form={form} size={roomy ? 33 : 26} fly={false} />
                    <em>
                      {questionsCount(form.questions.length, lang)}،{' '}
                      {about(form, lang)}
                    </em>
                  </button>
                );
              })}
            </div>
          </div>
        </Unfold>
        {found && text ? (
          <p className="fr-sr-note" role="status">
            <ArrowLeft size={14} className="fr-flip" aria-hidden />
            {ar ? 'العميل هيجاوب بـ' : 'Clients answer with'}{' '}
            <b>{KINDS[found].label[lang]}</b>
          </p>
        ) : null}
      </div>
    </>
  );
}
