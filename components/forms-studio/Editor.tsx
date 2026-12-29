'use client';

/** One form, three sides of it: what it asks, who gets it, what came back. The head and its string of drawings stay while the sides change. */
import {
  ArrowRight,
  Languages,
  MoreHorizontal,
  Play,
  Plus,
  Redo2,
  Undo2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { questionsCount } from '../../lib/forms-studio/dates';
import type { Issue } from '../../lib/forms-studio/check';
import { type Rule } from '../../lib/forms-studio/delivery';
import type { StudioForm } from '../../lib/forms-studio/model';
import { TryIt } from './TryIt';
import { issueText, useFormHealth } from './shared/Publish';
import { useStudio } from './shared/studio';
import { useMedia, usePhone } from './shared/kit';
import { useEditor } from './shared/useEditor';
import { Answers } from './Answers';
import { about } from './effort';
import { LitInput } from './Lit';
import { settle, travel } from './move';
import { Publish } from './Publish';
import { Questions, type QuestionsApi } from './Questions';
import { Send } from './Send';
import { tell } from './saying';
import { useGo } from './Room';
import { Translate } from './Translate';
import { Btn, Icon, Pop } from './ui';

type Side = 'edit' | 'send' | 'answers';

export function Editor({ form }: { form: StudioForm }) {
  const {
    ar,
    lang,
    page,
    go,
    clients,
    today,
    unread,
    canUndo,
    canRedo,
    save,
    retrySave,
  } = useStudio();
  const leave = useGo();
  const phone = usePhone();
  const ed = useEditor(form);
  const { draft } = ed;
  const found = useFormHealth(form);
  // A condition that lost its answer is something left to do, like an empty option.
  const health = useMemo(
    () =>
      ed.loose.length
        ? {
            ...found,
            issues: [
              ...found.issues,
              ...ed.loose.map((id): Issue => ({
                code: 'loose',
                questionId: id,
              })),
            ],
          }
        : found,
    [found, ed.loose],
  );
  const side: Side = page === 'send' || page === 'answers' ? page : 'edit';
  const wide = useMedia('(min-width: 1180px)');
  const [translating, setTranslating] = useState(false);
  const [tried, setTried] = useState(false);
  const [toured, setToured] = useState(false);
  const [guide, setGuide] = useState(false);
  /** Sending changes to a form clients already get, waiting to be applied. */
  const [pending, setPending] = useState<Rule | null | undefined>(undefined);
  const [staying, setStaying] = useState(false);
  const [trying, setTrying] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const titleBox = useRef<HTMLTextAreaElement>(null);
  const questions = useRef<QuestionsApi | null>(null);
  const fresh = unread(draft.id);
  const turn = useCallback(
    (to: Side) => {
      go({ view: to }, true);
    },
    [go],
  );
  const show = useCallback(
    (i: Issue) => {
      setTranslating(false);
      turn('edit');
      setGuide(true);
      window.setTimeout(() => {
        if (i.questionId) questions.current?.show(i.questionId, i.code);
        else titleBox.current?.focus();
      }, 50);
    },
    [turn],
  );
  const fill = useCallback(() => {
    turn('edit');
    setGuide(true);
    setTranslating(true);
  }, [turn]);
  const translate = useCallback(() => {
    turn('edit');
    setTranslating((t) => !t);
    setToured(true);
  }, [turn]);
  const two = lang === 'ar' ? 'en' : 'ar';
  const missing = health.missing.length;
  const setTitle = (l: 'ar' | 'en', t: string) =>
    ed.setTitle({ ...draft.title, [l]: t.replace(/\n/g, ' ') });
  const n = draft.questions.length;
  const facts = useMemo(
    () => (n ? `${questionsCount(n, lang)} · ${about(draft, lang)}` : null),
    [n, draft, lang],
  );

  const publish = (
    <Publish
      form={form}
      health={health}
      // Kept on purpose is not waiting.
      waiting={
        pending !== undefined ||
        (Boolean(form.behind) && form.follows !== false)
      }
      tried={tried}
      open={publishing}
      onOpenChange={(o) => {
        setPublishing(o);
        if (o) setTried(true);
      }}
      onShow={show}
      onFill={fill}
      onTitle={() => {
        titleBox.current?.focus();
      }}
      onSend={() => turn('send')}
    />
  );
  const named = draft.title[lang] || draft.title[two];
  /** Settled when the writing is over, so nothing moves under the finger that types. */
  const [long, setLong] = useState(() => isLong(named));
  const [more, setMore] = useState(false);
  const act = (f: () => void) => () => {
    setMore(false);
    f();
  };
  const tabs: [Side, string, number][] = [
    ['edit', ar ? 'الأسئلة' : 'Questions', 0],
    ['send', ar ? 'الإرسال' : 'Sending', 0],
    ['answers', ar ? 'الردود' : 'Replies', fresh],
  ];
  return (
    <>
      <header
        className="fr-head fr-ed-head"
        data-long={long || form.shut || undefined}
      >
        <Pop
          open={staying}
          onOpenChange={(o) => {
            if (o && save !== 'failed')
              leave({ view: 'library', form: null, client: null });
            else setStaying(o);
          }}
          width={360}
          title={ar ? 'قبل ما تخرج' : 'Before you leave'}
          trigger={
            <button
              type="button"
              className="fr-icon fr-ed-back"
              aria-label={ar ? 'كل الاستمارات' : 'All forms'}
            >
              <ArrowRight size={20} className="fr-flip" />
            </button>
          }
        >
          <div className="fr-sd-fact fr-ed-stay">
            <b>
              {ar
                ? 'آخر تعديل لسه ما اتحفظش'
                : 'Your last change is not saved yet'}
            </b>
            <small>
              {ar
                ? 'لو خرجت دلوقتي ممكن يضيع.'
                : 'It may be lost if you leave now.'}
            </small>
            <span>
              <Btn
                look="main"
                onClick={() => {
                  retrySave();
                  setStaying(false);
                }}
              >
                {ar ? 'احفظه تاني' : 'Try saving again'}
              </Btn>
              <Btn
                look="quiet"
                onClick={() =>
                  leave({ view: 'library', form: null, client: null })
                }
              >
                {ar ? 'اخرج برضه' : 'Leave anyway'}
              </Btn>
            </span>
          </div>
        </Pop>
        <div className="fr-head-words">
          <h1 className="sr-only" tabIndex={-1}>
            {draft.title[lang] ||
              draft.title[two] ||
              (ar ? 'استمارة جديدة' : 'New form')}
          </h1>
          <span className="fr-ed-title" data-t={draft.id}>
            <LitInput
              ref={titleBox}
              kind={null}
              value={draft.title[lang]}
              placeholder={
                draft.title[two] || (ar ? 'اسم الاستمارة' : 'Form name')
              }
              aria-label={ar ? 'اسم الاستمارة' : 'Form name'}
              onChange={(e) => setTitle(lang, e.target.value)}
              onBlur={() => setLong(isLong(named))}
              onEnter={() => questions.current?.write()}
            />
          </span>
          <p data-calm="300">
            {facts ? <span>{facts}</span> : null}
            {facts && side !== 'send' ? <i aria-hidden>·</i> : null}
            {side !== 'send' ? (
              <button type="button" onClick={() => turn('send')}>
                {tell(form.rule, clients, today, lang)}
              </button>
            ) : null}
          </p>
          {form.shut ? <Shut form={form} /> : null}
        </div>
        {phone ? (
          <div className="fr-ed-head-end">
            {save === 'failed' ? (
              <button
                type="button"
                className="fr-ed-save"
                data-bad
                onClick={retrySave}
              >
                {ar ? 'جرّب تحفظ' : 'Save again'}
              </button>
            ) : null}
            {publish}
          </div>
        ) : null}
      </header>

      <div className="fr-ed-bar" data-calm="210">
        <div
          className="fr-ed-tabs"
          role="tablist"
          aria-label={ar ? 'الاستمارة' : 'Form'}
        >
          {tabs.map(([id, name, count]) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`tab-${id}`}
              aria-selected={side === id}
              onClick={() => turn(id)}
            >
              {side === id ? (
                <motion.i
                  layoutId="ed-tab"
                  className="fr-ed-tab-on"
                  transition={travel}
                  aria-hidden
                />
              ) : null}
              <span>{name}</span>
              {count ? <em>{count}</em> : null}
            </button>
          ))}
        </div>
        {phone ? (
          // One quiet button holds what a thumb needs now and then; the questions get the room.
          <Pop
            open={more}
            onOpenChange={setMore}
            title={
              draft.title[lang] ||
              draft.title[two] ||
              (ar ? 'الاستمارة' : 'Form')
            }
            trigger={
              <button
                type="button"
                className="fr-icon fr-ed-more"
                aria-label={ar ? 'المزيد' : 'More'}
              >
                <MoreHorizontal size={20} />
                {(tried || toured) && missing ? <i aria-hidden /> : null}
              </button>
            }
          >
            <div className="fr-menu" role="menu">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMore(false);
                  turn('edit');
                  setTranslating(false);
                  window.setTimeout(() => questions.current?.write(), 260);
                }}
              >
                <Plus size={19} />
                {ar ? 'سؤال جديد' : 'New question'}
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={!n}
                onClick={act(() => setTrying(true))}
              >
                <Play size={18} />
                {ar ? 'جرّبها زي العميل' : 'Try it as a client'}
              </button>
              <button type="button" role="menuitem" onClick={act(translate)}>
                <Languages size={19} />
                {translating
                  ? ar
                    ? 'ارجع للأسئلة'
                    : 'Back to questions'
                  : ar
                    ? 'اكتبها باللغة التانية'
                    : 'Write the second language'}
                {missing ? <em>{missing}</em> : null}
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={!canUndo}
                onClick={act(ed.undo)}
              >
                <Undo2 size={19} />
                {ar ? 'ارجع خطوة' : 'Undo'}
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={!canRedo}
                onClick={act(ed.redo)}
              >
                <Redo2 size={19} />
                {ar ? 'قدّم خطوة' : 'Redo'}
              </button>
            </div>
          </Pop>
        ) : (
          <div className="fr-ed-do">
            {save === 'failed' ? (
              <button
                type="button"
                className="fr-ed-save"
                data-bad
                onClick={retrySave}
              >
                {ar ? 'ما اتحفظتش، جرّب تاني' : 'Not saved. Try again'}
              </button>
            ) : (
              <span
                className="fr-ed-save"
                data-busy={save === 'saving' || undefined}
                aria-live="polite"
              >
                {save === 'saving'
                  ? ar
                    ? 'بيحفظ'
                    : 'Saving'
                  : ar
                    ? 'محفوظة'
                    : 'Saved'}
              </span>
            )}
            {side === 'edit' ? (
              <>
                <Icon
                  label={ar ? 'ارجع خطوة' : 'Undo'}
                  keys="mod+z"
                  side="bottom"
                  disabled={!canUndo}
                  onClick={ed.undo}
                >
                  <Undo2 size={19} />
                </Icon>
                <Icon
                  label={ar ? 'قدّم خطوة' : 'Redo'}
                  keys="mod+shift+z"
                  side="bottom"
                  disabled={!canRedo}
                  onClick={ed.redo}
                >
                  <Redo2 size={19} />
                </Icon>
                <button
                  type="button"
                  className="fr-ed-lang"
                  aria-pressed={translating}
                  onClick={translate}
                >
                  <Languages size={18} aria-hidden />
                  <span>{two === 'en' ? 'English' : 'عربي'}</span>
                  {(tried || toured) && missing ? (
                    <em>{ar ? `باقي ${missing}` : `${missing} left`}</em>
                  ) : null}
                </button>
              </>
            ) : null}
            {side === 'edit' && wide ? null : (
              <button
                type="button"
                className="fr-btn fr-soft fr-ed-play"
                onClick={() => setTrying(true)}
                disabled={!n}
              >
                <Play size={15} aria-hidden />
                <span>{ar ? 'جرّبها' : 'Try it'}</span>
              </button>
            )}
            {publish}
          </div>
        )}
      </div>

      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={`${side}${translating}`}
          role="tabpanel"
          aria-labelledby={`tab-${side}`}
          className="fr-ed-side"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.08 } }}
          transition={{ duration: 0.18, delay: 0.03 }}
        >
          {side === 'edit' ? (
            translating ? (
              <Translate
                ed={ed}
                onDone={() => setTranslating(false)}
                onTry={() => setTrying(true)}
              />
            ) : (
              <Questions
                ed={ed}
                issues={health.issues}
                busy={trying || publishing}
                api={questions}
                onTry={() => setTrying(true)}
                onTranslate={translate}
                titleBox={titleBox}
              />
            )
          ) : side === 'send' ? (
            <Send form={form} pending={pending} onPending={setPending} />
          ) : (
            <Answers form={form} onPublish={() => setPublishing(true)} />
          )}
        </motion.div>
      </AnimatePresence>
      <TryIt
        form={draft}
        first={form.role === 'onboarding'}
        open={trying}
        onClose={() => setTrying(false)}
      />
      <AnimatePresence>
        {guide && !publishing ? (
          <Guide
            health={health}
            form={form}
            translating={translating && side === 'edit'}
            onShow={show}
            onFill={fill}
            onPublish={() => {
              setGuide(false);
              setTranslating(false);
              setPublishing(true);
            }}
            onClose={() => setGuide(false)}
          />
        ) : null}
      </AnimatePresence>
      <Autofocus
        n={n}
        title={draft.title.ar || draft.title.en}
        box={titleBox}
      />
    </>
  );
}

/** Walks through what is left before publishing, one thing at a time, and then steps aside. */
function Guide({
  health,
  form,
  translating,
  onShow,
  onFill,
  onPublish,
  onClose,
}: {
  health: ReturnType<typeof useFormHealth>;
  form: StudioForm;
  translating: boolean;
  onShow: (i: Issue) => void;
  onFill: () => void;
  onPublish: () => void;
  onClose: () => void;
}) {
  const { ar, lang } = useStudio();
  const { issues, missing } = health;
  const [turn, setTurn] = useState(0);
  const now = issues[turn % Math.max(1, issues.length)];
  const left = issues.length + (missing.length ? 1 : 0);
  const q = now
    ? form.draft.questions.find((x) => x.id === now.questionId)
    : undefined;
  return (
    <motion.div
      className="fr-bk fr-gd"
      role="status"
      initial={{ opacity: 0, y: 26, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 14, scale: 0.98, transition: { duration: 0.12 } }}
      transition={settle}
    >
      {left ? (
        <>
          <em>{left}</em>
          <b>
            {now
              ? issueText(now.code, ar)
              : ar
                ? 'فاضل اللغة التانية'
                : 'The second language is left'}
          </b>
          <span>
            {now
              ? q
                ? q.label[lang] || q.label.ar || q.label.en
                : ''
              : ar
                ? `${missing.length} نص`
                : `${missing.length} texts`}
          </span>
          {!now && translating ? null : (
            <button
              type="button"
              className="fr-gd-go"
              onClick={() => {
                if (now) {
                  const next =
                    issues.length > 1 ? (turn + 1) % issues.length : 0;
                  setTurn(next);
                  onShow(issues[next]!);
                } else onFill();
              }}
            >
              {now
                ? issues.length > 1
                  ? ar
                    ? 'اللي بعدها'
                    : 'Next'
                  : ar
                    ? 'وريني'
                    : 'Show me'
                : ar
                  ? 'اكتبها'
                  : 'Write it'}
            </button>
          )}
        </>
      ) : (
        <>
          <b>{ar ? 'كله جاهز' : 'All ready'}</b>
          <button type="button" className="fr-gd-go" onClick={onPublish}>
            {ar ? 'انشر' : 'Publish'}
          </button>
        </>
      )}
      <Icon label={ar ? 'اقفل' : 'Close'} onClick={onClose}>
        <X size={16} />
      </Icon>
    </motion.div>
  );
}

/** Clients meet a closed door: why, where the lost questions stand now, and what opens it again. */
function Shut({ form }: { form: StudioForm }) {
  const { ar, lang } = useStudio();
  const last = form.draft.sections.at(-1)?.title;
  const place = last?.[lang] || last?.ar || last?.en;
  const lost = form.lost ?? 0;
  return (
    <p className="fr-shut" role="status">
      {ar
        ? lost
          ? `العملاء مش قادرين يفتحوها: ${questionsCount(lost, lang)} من غير قسم. ${lost === 1 ? 'مكانه' : 'مكانهم'} دلوقتي آخر «${place}». انشرها تاني.`
          : 'العملاء مش قادرين يفتحوها. راجعها وانشرها تاني.'
        : lost
          ? `Clients cannot open it: ${questionsCount(lost, lang)} had no section. Now at the end of “${place}”. Publish it again.`
          : 'Clients cannot open it. Check it and publish it again.'}
    </p>
  );
}

/** A name that would fill a phone's first screen on its own takes a line of its own, and a smaller one. */
const isLong = (name: string) => name.length > 36;

/** A form nobody has named yet, with nothing on its way in, begins at its name. */
function Autofocus({
  n,
  title,
  box,
}: {
  n: number;
  title: string;
  box: React.RefObject<HTMLTextAreaElement | null>;
}) {
  const once = useRef(false);
  useEffect(() => {
    if (once.current) return;
    once.current = true;
    if (!title && n === 0)
      window.setTimeout(() => {
        const at = document.activeElement;
        if (at === document.body || at?.tagName === 'H1') box.current?.focus();
      }, 120);
  }, [n, title, box]);
  return null;
}
