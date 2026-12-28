'use client';

/** The next question. Write it, and the answer it needs appears beside it; press Enter and it joins the form. */
import { BookOpen, CornerDownLeft, Heading } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { forwardRef, useEffect, useMemo, useState } from 'react';
import { detect } from '../../lib/forms/engine/detect';
import { KINDS, type KindId } from '../../lib/forms/engine/kinds';
import {
  READY,
  TOPIC_ORDER,
  TOPICS,
  type ReadyQuestion,
  type Topic,
} from '../../lib/forms/engine/ready';
import type { StaffFormQuestion } from '../../lib/forms/staff-contracts';
import { useWords } from './shared/studio';
import { FAMILY, Glyph } from './glyphs';
import { LitInput, LitText } from './Lit';
import { settle } from './move';
import { Picker } from './Picker';
import { asksPhoto } from './reason';
import { Pop } from './ui';
import { useLate } from './shared/late';

export const Composer = forwardRef<
  HTMLTextAreaElement,
  {
    first: boolean;
    after?: StaffFormQuestion;
    used: ReadonlySet<string>;
    taken: ReadonlySet<KindId>;
    onWrite: (text: string, kind?: KindId) => void;
    onPaste: (text: string) => void;
    onReady: (r: ReadyQuestion) => void;
    onSection: (title: string) => void;
    onLeave: (dir: 'up' | 'out') => void;
    onDraft: (d: { text: string; kind: KindId } | null) => void;
  }
>(function Composer(
  {
    first,
    after,
    used,
    taken,
    onWrite,
    onPaste,
    onReady,
    onSection,
    onLeave,
    onDraft,
  },
  ref,
) {
  const { ar, lang } = useWords();
  const [text, setText] = useState('');
  const [own, setOwn] = useState<KindId | null>(null);
  const [picking, setPicking] = useState(false);
  const [shelf, setShelf] = useState(false);
  const late = useLate(text);
  const d = useMemo(
    () => (late.trim() ? detect(late, after?.label, taken) : null),
    [late, after, taken],
  );
  // The drawing follows every letter; other ideas wait for a pause, so nothing flickers beside someone typing.
  const [rest, setRest] = useState('');
  useEffect(() => {
    const t = window.setTimeout(() => setRest(text), text ? 280 : 0);
    return () => window.clearTimeout(t);
  }, [text]);
  const calm = useMemo(
    () => (rest.trim() ? detect(rest, after?.label, taken) : null),
    [rest, after, taken],
  );
  const kind = own ?? d?.kind ?? null;
  const change = (t: string, k = own) => {
    setText(t);
    const g = t.trim() ? detect(t, after?.label, taken) : null;
    onDraft(g ? { text: g.text || t, kind: k ?? g.kind } : null);
  };
  const reset = () => {
    setText('');
    setOwn(null);
    onDraft(null);
  };
  const send = () => {
    const t = text.trim();
    if (!t) return;
    if (/^#\s*\S/.test(t)) onSection(t.replace(/^#+\s*/, ''));
    else onWrite(t, own ?? undefined);
    reset();
  };
  const ready = (calm?.ready ?? []).filter((r) => !used.has(r.id)).slice(0, 1);
  return (
    <div
      className="fr-cm"
      data-f={kind ? FAMILY[kind] : undefined}
      data-has={text ? '' : undefined}
      data-composer
      data-fresh={first || undefined}
    >
      <div className="fr-cm-row">
        <Pop
          open={picking}
          onOpenChange={setPicking}
          width={540}
          title={ar ? 'العميل هيجاوب إزاي؟' : 'How should clients answer?'}
          trigger={
            <button
              type="button"
              className="fr-ln-g fr-gl-live"
              disabled={!kind}
              aria-label={
                ar ? 'غيّر طريقة الإجابة' : 'Change how it is answered'
              }
            >
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.span
                  key={kind ?? 'none'}
                  initial={{ scale: 0.4, opacity: 0, rotate: -20 }}
                  animate={{ scale: 1, opacity: 1, rotate: 0 }}
                  exit={{
                    scale: 0.5,
                    opacity: 0,
                    transition: { duration: 0.09 },
                  }}
                  transition={settle}
                >
                  {kind ? (
                    <Glyph kind={kind} size={32} />
                  ) : (
                    <i className="fr-cm-blank" aria-hidden />
                  )}
                </motion.span>
              </AnimatePresence>
            </button>
          }
        >
          <Picker
            now={kind ?? undefined}
            fits={d?.others ?? []}
            taken={taken}
            onPick={(k) => {
              setOwn(k);
              change(text, k);
              setPicking(false);
            }}
          />
        </Pop>
        <LitInput
          ref={ref}
          className="fr-ln-q"
          value={text}
          kind={kind}
          aria-label={ar ? 'سؤال جديد' : 'New question'}
          placeholder={
            first
              ? ar
                ? 'اكتب أول سؤال'
                : 'Write the first question'
              : ar
                ? 'اكتب سؤال'
                : 'Write a question'
          }
          onChange={(e) => change(e.target.value)}
          onEnter={send}
          onPaste={(e) => {
            const t = e.clipboardData.getData('text');
            if (/\n\s*\S/.test(t.trim())) {
              e.preventDefault();
              onPaste(t);
              reset();
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              if (text) reset();
              else onLeave('out');
            } else if (
              (e.key === 'ArrowUp' || e.key === 'Backspace') &&
              !text
            ) {
              e.preventDefault();
              onLeave('up');
            }
          }}
        />
        {text ? (
          <motion.button
            key="add"
            type="button"
            className="fr-cm-go"
            initial={{ scale: 0.7, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={settle}
            onMouseDown={(e) => e.preventDefault()}
            onClick={send}
          >
            {ar ? 'ضيفه' : 'Add'}
            <CornerDownLeft size={15} aria-hidden />
          </motion.button>
        ) : null}
      </div>
      {kind && text && calm ? (
        <motion.div
          className="fr-cm-more"
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={settle}
        >
          <span>
            {asksPhoto(rest)
              ? ar
                ? 'هيرد بكلام أو باختيار. الصور لسه مش بتتبعت من الاستمارة'
                : 'Answered in words or choices. Photos cannot be sent through a form yet'
              : KINDS[kind].hint[lang]}
          </span>
          {calm.others
            .filter((k) => k !== kind)
            .slice(0, 2)
            .map((k) => (
              <button
                key={k}
                type="button"
                className="fr-gl-live"
                data-f={FAMILY[k]}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setOwn(k);
                  change(text, k);
                }}
              >
                <Glyph kind={k} size={20} />
                {KINDS[k].label[lang]}
              </button>
            ))}
          {ready.map((r) => (
            <button
              key={r.id}
              type="button"
              className="fr-cm-ready fr-gl-live"
              data-f={FAMILY[r.kind]}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onReady(r);
                reset();
              }}
            >
              <Glyph kind={r.kind} size={20} />
              <span>
                {ar ? 'جاهز: ' : 'Ready: '}
                {r.label[lang]}
              </span>
            </button>
          ))}
        </motion.div>
      ) : text ? null : (
        <div className="fr-cm-side">
          <Pop
            open={shelf}
            onOpenChange={setShelf}
            width={560}
            title={ar ? 'أسئلة جاهزة' : 'Ready questions'}
            trigger={
              <button type="button">
                <BookOpen size={16} aria-hidden />
                {ar ? 'أسئلة جاهزة' : 'Ready questions'}
              </button>
            }
          >
            <Shelf used={used} onAdd={onReady} />
          </Pop>
          <button type="button" onClick={() => onSection('')}>
            <Heading size={16} aria-hidden />
            {ar ? 'قسم جديد' : 'New section'}
          </button>
        </div>
      )}
    </div>
  );
});

/** Things coaches ask every week. Adding one keeps the shelf open, because nobody adds only one. */
function Shelf({
  used,
  onAdd,
}: {
  used: ReadonlySet<string>;
  onAdd: (r: ReadyQuestion) => void;
}) {
  const { ar, lang } = useWords();
  const [topic, setTopic] = useState<Topic>('training');
  return (
    <div className="fr-sh">
      <nav role="tablist" aria-label={ar ? 'المواضيع' : 'Topics'}>
        {TOPIC_ORDER.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={t === topic}
            onClick={() => setTopic(t)}
          >
            {t === topic ? (
              <motion.i
                layoutId="shelf-on"
                className="fr-sh-on"
                transition={settle}
                aria-hidden
              />
            ) : null}
            <span>{TOPICS[t][lang]}</span>
          </button>
        ))}
      </nav>
      <ul>
        {READY.filter((r) => r.topic === topic).map((r) => {
          const on = used.has(r.id);
          return (
            <li key={r.id}>
              <button
                type="button"
                className="fr-gl-live"
                data-f={FAMILY[r.kind]}
                disabled={on}
                onClick={() => onAdd(r)}
              >
                <Glyph kind={r.kind} size={26} />
                <span>
                  <LitText text={r.label[lang]} kind={r.kind} />
                </span>
                {on ? <small>{ar ? 'موجود' : 'Added'}</small> : null}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
