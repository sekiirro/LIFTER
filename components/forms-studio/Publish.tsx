'use client';

/** Publishing, told with the form itself: the string of questions as clients have it, and what is about to change in it. */
import { ArrowLeft, Check, Languages } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { kindOf } from '../../lib/forms/engine/kinds';
import { freshIdentities, placeForm } from '../../lib/forms/engine/tree';
import type { Change, Issue } from '../../lib/forms-studio/check';
import {
  clientsCount,
  count,
  dayMonth,
  dayName,
  friendly,
  midway,
} from '../../lib/forms-studio/dates';
import { upcoming } from '../../lib/forms-studio/delivery';
import type { StudioForm } from '../../lib/forms-studio/model';
import { issueText, type useFormHealth } from './shared/Publish';
import { useStudio } from './shared/studio';
import { FAMILY, Glyph } from './glyphs';
import { settle, unfold } from './move';
import { tell } from './saying';
import { wordsOf } from './Strand';
import { Btn, Pop } from './ui';

type Health = ReturnType<typeof useFormHealth>;
export function Publish({
  form,
  health,
  open,
  onOpenChange,
  onShow,
  onFill,
  onTitle,
  onSend,
  tried,
  waiting,
}: {
  form: StudioForm;
  health: Health;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onShow: (issue: Issue) => void;
  onFill: () => void;
  onTitle: () => void;
  onSend: () => void;
  /** Counting what is left waits for the first press. */ tried: boolean;
  /** A sending change is waiting for a yes. */ waiting: boolean;
}) {
  const { ar } = useStudio();
  const [done, setDone] = useState(false);
  const shut = useCallback(() => {
    onOpenChange(false);
    window.setTimeout(() => setDone(false), 340);
  }, [onOpenChange]);
  const { issues, missing, dirty } = health;
  const left = issues.length + (missing.length ? 1 : 0);
  if (!dirty && !done && waiting)
    return (
      <button type="button" className="fr-pb-live fr-pb-wait" onClick={onSend}>
        <i aria-hidden />
        {ar ? 'تعديل مستني' : 'A change is waiting'}
      </button>
    );
  if (!dirty && !done)
    return (
      <span className="fr-pb-live" role="status">
        <Check size={16} strokeWidth={2.6} aria-hidden />
        {ar ? 'منشورة' : 'Published'}
      </span>
    );
  return (
    <Pop
      open={open}
      gather={done}
      onOpenChange={(o) => {
        if (o) onOpenChange(true);
        else shut();
      }}
      align="end"
      width={472}
      title={ar ? 'النشر' : 'Publish'}
      className="pb"
      quietFocus
      trigger={
        <Btn look="main">
          {form.live
            ? ar
              ? 'انشر التعديل'
              : 'Publish changes'
            : ar
              ? 'انشر'
              : 'Publish'}
          {tried && left && !done ? (
            <em className="fr-pb-left">{left}</em>
          ) : null}
        </Btn>
      }
    >
      <AnimatePresence mode="popLayout" initial={false}>
        {done ? (
          <Done
            key="done"
            form={form}
            onClose={shut}
            onSend={() => {
              shut();
              onSend();
            }}
          />
        ) : (
          <motion.div
            key="look"
            exit={{ opacity: 0, transition: { duration: 0.1 } }}
          >
            <Look
              form={form}
              health={health}
              onPublished={() => setDone(true)}
              onGo={(f) => {
                onOpenChange(false);
                f();
              }}
              onShow={onShow}
              onFill={onFill}
              onTitle={onTitle}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </Pop>
  );
}

function Look({
  form,
  health,
  onPublished,
  onGo,
  onShow,
  onFill,
  onTitle,
}: {
  form: StudioForm;
  health: Health;
  onPublished: () => void;
  onGo: (f: () => void) => void;
  onShow: (issue: Issue) => void;
  onFill: () => void;
  onTitle: () => void;
}) {
  const { ar, lang, clients, today, publish, tally, entries, clearToast } =
    useStudio();
  const { issues, missing, changes } = health;
  const [busy, setBusy] = useState(false);
  // Clients get a version of this form already, so publishing has something to move. The first form always moves.
  const choice = Boolean(form.live && form.rule && form.role !== 'onboarding');
  const [move, setMove] = useState(form.follows !== false);
  const next = form.rule
    ? upcoming(form.rule, clients, today, 370)[0]
    : undefined;
  const answering =
    tally?.waiting ??
    entries.filter((e) => e.formId === form.draft.id && e.state === 'waiting')
      .length;
  const split = form.live
    ? freshIdentities(form.live, form.draft, form.role === 'checkin').renamed
        .size > 0
    : false;
  if (issues.length || missing.length) {
    const fault = issues.find((i) => i.questionId);
    return (
      <div className="fr-pb-in">
        <h3 aria-level={2}>
          {ar
            ? `باقي ${count(issues.length + (missing.length ? 1 : 0), lang, ['', ''], ['حاجة واحدة', 'حاجتين', 'حاجات', 'حاجة'])} قبل النشر`
            : `${issues.length + (missing.length ? 1 : 0)} left before publishing`}
        </h3>
        <ul className="fr-pb-todo">
          {issues.slice(0, 6).map((i, n) => {
            const q = form.draft.questions.find((x) => x.id === i.questionId);
            const kind = q ? kindOf(q).id : 'note';
            return (
              <li key={n}>
                <button
                  type="button"
                  data-f={FAMILY[kind]}
                  disabled={!q && i.code !== 'title'}
                  onClick={() => onGo(() => (q ? onShow(i) : onTitle()))}
                >
                  <Glyph kind={kind} size={28} />
                  <span>
                    <b>{issueText(i.code, ar)}</b>
                    {q ? <small>{wordsOf(q, lang)}</small> : null}
                  </span>
                  <ArrowLeft size={16} className="fr-flip" aria-hidden />
                </button>
              </li>
            );
          })}
          {missing.length ? (
            <li>
              <button type="button" data-f="words" onClick={() => onGo(onFill)}>
                <span className="fr-pb-lang" aria-hidden>
                  <Languages size={18} />
                </span>
                <span>
                  <b>
                    {ar
                      ? `${count(missing.length, lang, ['', ''], ['نص واحد بلغة واحدة', 'نصين بلغة واحدة', 'نصوص بلغة واحدة', 'نص بلغة واحدة'])}`
                      : `${missing.length} in one language only`}
                  </b>
                  <small>
                    {ar
                      ? 'كل عميل بيختار لغته، فلازم الاتنين'
                      : 'Each client chooses a language, so both are needed'}
                  </small>
                </span>
                <ArrowLeft size={16} className="fr-flip" aria-hidden />
              </button>
            </li>
          ) : null}
        </ul>
        <Btn
          look="main"
          onClick={() =>
            onGo(() => {
              if (fault) onShow(fault);
              else if (issues.some((i) => i.code === 'title')) onTitle();
              else if (missing.length) onFill();
            })
          }
        >
          {fault || issues.length
            ? ar
              ? 'ابدأ بأول واحدة'
              : 'Start with the first'
            : ar
              ? 'اكتب الترجمة'
              : 'Write the translation'}
        </Btn>
      </div>
    );
  }
  return (
    <div className="fr-pb-in">
      <h3 aria-level={2}>
        {form.live
          ? ar
            ? 'ده اللي هيتغير عند العميل'
            : 'What changes for clients'
          : ar
            ? 'أول مرة تتنشر'
            : 'Its first time out'}
      </h3>
      {form.shut && !changes.length ? null : (
        <Diff form={form} changes={changes} />
      )}
      {form.live ? (
        changes.length ? (
          <ul className="fr-pb-changes">
            {changes.slice(0, 5).map((c) => (
              <li
                key={`${c.type}${c.question.id}`}
                data-type={c.type}
                data-f={FAMILY[kindOf(c.question).id]}
              >
                <b>{verb(c.type, ar)}</b>
                <span>{wordsOf(c.question, lang)}</span>
              </li>
            ))}
            {changes.length > 5 ? (
              <li>
                <span>
                  {ar
                    ? `و${changes.length - 5} كمان`
                    : `and ${changes.length - 5} more`}
                </span>
              </li>
            ) : null}
          </ul>
        ) : (
          <p>
            {form.shut
              ? ar
                ? 'الأسئلة زي ما هي، والعملاء هيقدروا يفتحوها.'
                : 'The questions stay as they are, and clients can open it.'
              : ar
                ? 'الأسماء بس اللي اتغيرت'
                : 'Only names changed'}
          </p>
        )
      ) : null}
      {choice ? (
        <button
          type="button"
          role="switch"
          aria-checked={move}
          className="fr-pb-move"
          onClick={() => setMove((on) => !on)}
        >
          <i aria-hidden>
            <Check size={15} strokeWidth={3} />
          </i>
          <span>
            <b>
              {ar
                ? 'ابعت النسخة دي من هنا ورايح'
                : 'Send this version from now on'}
            </b>
            <small>
              {!move
                ? ar
                  ? 'عملاءك هيفضلوا يستلموا النسخة اللي قبلها'
                  : 'Your clients keep getting the version before it'
                : next
                  ? ar
                    ? `أول مرة ${friendly(next.day, today, lang)}، لـ ${clientsCount(next.clients.length, lang)}`
                    : `First sent ${midway(friendly(next.day, today, lang))}, to ${clientsCount(next.clients.length, lang)}`
                  : tell(form.rule, clients, today, lang)}
            </small>
          </span>
        </button>
      ) : (
        <p className="pb-to">
          {next ? (
            <>
              <b>{friendly(next.day, today, lang)}</b>{' '}
              {ar ? 'هتوصل لـ' : 'it reaches'}{' '}
              {clientsCount(next.clients.length, lang)}
            </>
          ) : (
            tell(form.rule, clients, today, lang)
          )}
        </p>
      )}
      {answering || split ? (
        <p className="fr-pb-soft">
          {answering
            ? ar
              ? `${clientsCount(answering, lang)} بيجاوبوا دلوقتي وهيكمّلوا على القديمة. `
              : `${clientsCount(answering, lang)} answering now will finish the old one. `
            : ''}
          {split
            ? ar
              ? 'السؤال اللي اتغيرت إجابته بيبدأ تاريخ جديد، والقديم محفوظ.'
              : 'A question answered differently starts a new history; the old one is kept.'
            : ''}
        </p>
      ) : null}
      <Btn
        look="main"
        disabled={busy}
        aria-busy={busy || undefined}
        onClick={() => {
          setBusy(true);
          clearToast();
          void publish(form.draft.id, choice ? move : undefined).then((ok) => {
            setBusy(false);
            if (ok) onPublished();
          });
        }}
      >
        {ar ? 'انشر دلوقتي' : 'Publish now'}
      </Btn>
    </div>
  );
}
const verb = (t: Change['type'], ar: boolean) =>
  (ar
    ? {
        added: 'جديد',
        removed: 'اتشال',
        reworded: 'اتغير كلامه',
        answer: 'اتغيرت إجابته',
        moved: 'اتنقل',
        condition: 'اتغير إمتى يظهر',
        required: 'اتغير لازم ولا لأ',
      }
    : {
        added: 'New',
        removed: 'Removed',
        reworded: 'Reworded',
        answer: 'New answer',
        moved: 'Moved',
        condition: 'New condition',
        required: 'Required changed',
      })[t];

/** One string, both versions: what leaves drops out of line, what is new grows into it. */
function Diff({
  form,
  changes,
}: {
  form: StudioForm;
  changes: readonly Change[];
}) {
  const { lang } = useStudio();
  const mark = useMemo(
    () => new Map(changes.map((c) => [c.question.id, c.type])),
    [changes],
  );
  const row = useMemo(() => {
    const now = placeForm(form.draft).flatMap((s) =>
      s.items.map((i) => ({ q: i.question, sub: i.depth > 0 })),
    );
    if (!form.live) return now;
    // A removed question is shown where it used to be.
    const old = form.live.questions;
    const out = [...now];
    old.forEach((q, i) => {
      if (mark.get(q.id) !== 'removed') return;
      const before = old
        .slice(0, i)
        .reverse()
        .find((x) => out.some((o) => o.q.id === x.id));
      out.splice(
        before ? out.findIndex((o) => o.q.id === before.id) + 1 : 0,
        0,
        { q, sub: false },
      );
    });
    return out;
  }, [form, mark]);
  const calm = form.live && changes.length > 0;
  return (
    <div className="fr-pb-strand">
      {row.slice(0, 40).map(({ q, sub }, i) => {
        const t = mark.get(q.id);
        return (
          <motion.i
            key={q.id}
            title={wordsOf(q, lang)}
            data-sub={sub || undefined}
            data-mark={t}
            data-quiet={(calm && !t) || undefined}
            initial={
              t === 'removed'
                ? { opacity: 1, y: 0 }
                : t === 'added' || !form.live
                  ? { opacity: 0, scale: 0.3 }
                  : false
            }
            animate={
              t === 'removed'
                ? { opacity: 0.55, y: 18, rotate: 14 }
                : { opacity: 1, scale: 1 }
            }
            transition={{ ...settle, delay: 0.12 + Math.min(i, 16) * 0.022 }}
          >
            <Glyph kind={kindOf(q).id} size={sub ? 22 : 28} />
          </motion.i>
        );
      })}
    </div>
  );
}

/** The questions gather into the day they go out. */
function Done({
  form,
  onClose,
  onSend,
}: {
  form: StudioForm;
  onClose: () => void;
  onSend: () => void;
}) {
  const { ar, lang, clients, today, catchUp } = useStudio();
  // Who gets this form already keeps getting the version before it until the coach says otherwise.
  const { behind } = form;
  const next =
    form.rule && !behind
      ? upcoming(form.rule, clients, today, 370)[0]
      : undefined;
  const list = form.draft.questions.slice(0, 9);
  const settled = Boolean(form.rule) && !behind;
  // Good news leaves by itself, into the word that stays: published.
  useEffect(() => {
    if (!settled) return;
    const t = window.setTimeout(onClose, 2300);
    return () => window.clearTimeout(t);
  }, [settled, onClose]);
  return (
    <motion.div
      className="fr-pb-in fr-pb-done"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.15 }}
    >
      <div className="fr-pb-scene" aria-hidden>
        {list.map((q, i) => {
          const a = (i / list.length) * Math.PI * 2;
          return (
            <motion.i
              key={q.id}
              initial={{
                x: Math.cos(a) * 128,
                y: Math.sin(a) * 46,
                scale: 1,
                opacity: 1,
              }}
              animate={{ x: 0, y: 0, scale: 0.2, opacity: 0 }}
              transition={{
                duration: 0.5,
                delay: 0.06 + i * 0.03,
                ease: [0.5, 0, 0.2, 1],
                opacity: { duration: 0.12, delay: 0.42 + i * 0.03 },
              }}
            >
              <Glyph kind={kindOf(q).id} size={28} />
            </motion.i>
          );
        })}
        <motion.div
          className="fr-leaf"
          initial={{ scale: 0.7, opacity: 0 }}
          animate={{ scale: [0.7, 0.9, 1.08, 1], opacity: 1 }}
          transition={{
            duration: 0.8,
            times: [0, 0.3, 0.82, 1],
            ease: 'easeOut',
          }}
        >
          {next ? (
            <>
              <small>{dayName(next.day, lang)}</small>
              <b>{Number(next.day.slice(8))}</b>
              <small>{dayMonth(next.day, lang).replace(/^\d+\s*/, '')}</small>
            </>
          ) : (
            <Check size={34} strokeWidth={2.4} />
          )}
        </motion.div>
      </div>
      <motion.div
        className="fr-pb-said"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ ...unfold, delay: 0.5 }}
      >
        <h3 aria-level={2}>{ar ? 'اتنشرت' : 'Published'}</h3>
        <p>
          {behind
            ? ar
              ? 'عملاءك لسه بتوصلهم النسخة اللي قبلها'
              : 'Your clients still get the version before it'
            : next
              ? ar
                ? `أول إرسال بيها ${friendly(next.day, today, lang)}، لـ ${clientsCount(next.clients.length, lang)}`
                : `First sent ${midway(friendly(next.day, today, lang))} to ${clientsCount(next.clients.length, lang)}`
              : form.rule
                ? tell(form.rule, clients, today, lang)
                : ar
                  ? 'لسه ناقص تختار مين يستلمها وإمتى'
                  : 'Now choose who gets it and when'}
        </p>
        {behind ? (
          <div>
            <Btn look="main" onClick={() => catchUp(form.draft.id)}>
              {ar
                ? 'ابعت الجديدة من هنا ورايح'
                : 'Send the new one from now on'}
            </Btn>
          </div>
        ) : form.rule ? null : (
          <div>
            <Btn look="main" onClick={onSend}>
              {ar ? 'اختار مين وإمتى' : 'Choose who and when'}
            </Btn>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}
