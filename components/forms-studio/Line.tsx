'use client';

/** One question. Closed it is a sentence with its answer beside it; open, the same sentence stands in its own light with the tool that shapes the answer. */
import {
  ChevronDown,
  Copy,
  CornerDownLeft,
  GitBranch,
  MoreHorizontal,
  Plus,
  Star,
  Trash2,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  createContext,
  memo,
  useContext,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { detect } from '../../lib/forms/engine/detect';
import {
  fromAccount,
  KINDS,
  kindOf,
  takenKinds,
  withKind,
  type KindId,
} from '../../lib/forms/engine/kinds';
import {
  canHaveFollowUp,
  defaultTrigger,
  type Placed,
  type Trigger,
} from '../../lib/forms/engine/tree';
import type { StaffFormQuestion } from '../../lib/forms/staff-contracts';
import type { Issue } from '../../lib/forms-studio/check';
import { issueText } from './shared/Publish';
import { useWords } from './shared/studio';
import type { Editor, Hint } from './shared/useEditor';
import { FAMILY, Glyph } from './glyphs';
import { LitInput, LitText } from './Lit';
import { settle, travel } from './move';
import { Picker } from './Picker';
import { Rule } from './Rule';
import { answerLine, whenLine } from './saying';
import { wordsOf } from './Strand';
import { shapes, Tool, type Child } from './Tools';
import { usePhone } from './shared/kit';
import { asksPhoto } from './reason';
import { Btn, Choice, Icon, Pop, Sheet, Unfold } from './ui';
import { useLate } from './shared/late';

/** Only the open line listens to this, so writing in one question leaves the others still. */
export const EdCtx = createContext<Editor | null>(null);
export type LineApi = {
  ed: Editor;
  grip: (
    id: string,
    mode?: 'grip' | 'hold',
  ) => { onPointerDown: (e: ReactPointerEvent) => void };
  mark: (e: React.MouseEvent, id: string) => void;
  open: (id: string, caret?: number, pick?: boolean) => void;
  close: (id: string) => void;
  key: (e: KeyboardEvent<HTMLTextAreaElement>, id: string) => void;
  ask: (id: string, t: Trigger) => void;
  look: (id: string | null) => void;
  after: (id: string) => void;
  inward: (id: string) => void;
  shift: (id: string, dir: -1 | 1) => void;
  rule: (id: string) => void;
  preview: (id: string, kind: KindId | null) => void;
};
type Props = {
  item: Placed;
  formId: string;
  parent?: StaffFormQuestion;
  kids: readonly Child[];
  rails: string;
  open: boolean;
  pickNow: boolean;
  picked: boolean;
  hint?: Hint;
  issue?: Issue['code'];
  ruleNow: boolean;
  lifted: boolean;
  woken: boolean;
  pulse: number;
  order: string;
  api: React.RefObject<LineApi | null>;
  phone: boolean;
};

export const Line = memo(function Line({
  item,
  formId,
  parent,
  kids,
  rails,
  open,
  pickNow,
  picked,
  hint,
  issue,
  ruleNow,
  lifted,
  woken,
  pulse,
  order,
  api,
  phone,
}: Props) {
  const { ar, lang } = useWords();
  const { question: q, depth, trigger } = item;
  const kind = kindOf(q).id;
  const family = FAMILY[kind];
  const text = q.label[lang] || q.label.ar || q.label.en;
  const words = useRef<HTMLParagraphElement>(null);
  const call = () => api.current!;
  const caretAt = (x: number, y: number) => {
    const spot = document.caretPositionFromPoint?.(x, y) ?? null;
    const node = spot?.offsetNode ?? null;
    if (!node || !words.current?.contains(node)) return undefined;
    const r = document.createRange();
    r.setStart(words.current, 0);
    r.setEnd(node, spot!.offset);
    return r.toString().length;
  };
  const parentFamily = parent ? FAMILY[kindOf(parent).id] : undefined;
  return (
    <motion.li
      layout="position"
      layoutDependency={order}
      transition={travel}
      className="fr-ln"
      id={`q-${q.id}`}
      data-stop
      data-lift-id={q.id}
      data-section={q.sectionId}
      data-open={open || undefined}
      data-picked={picked || undefined}
      data-lifted={lifted || undefined}
      data-woken={woken || undefined}
      data-f={family}
      style={{ '--d': depth } as React.CSSProperties}
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') call().look(q.id);
      }}
    >
      {depth > 0 ? (
        <span
          className="fr-ln-rails"
          data-calm="420"
          aria-hidden
          data-f={parentFamily}
        >
          {[...rails].map((r, i) =>
            i < depth - 1 ? (
              r === '1' ? (
                <i key={i} style={{ '--l': i } as React.CSSProperties} />
              ) : null
            ) : (
              <i
                key={i}
                className="fr-ln-turn"
                data-more={r === '1' || undefined}
                style={{ '--l': i } as React.CSSProperties}
              />
            ),
          )}
        </span>
      ) : null}
      <div className="fr-ln-in">
        {pulse ? <i key={pulse} className="fr-ln-pulse" aria-hidden /> : null}
        <div
          className="fr-ln-row"
          onPointerDown={(e) => {
            if (phone && !open && !(e.target as HTMLElement).closest('button'))
              call().grip(q.id, 'hold').onPointerDown(e);
          }}
          onClick={(e) => {
            if (open || (e.target as HTMLElement).closest('button')) return;
            if (e.shiftKey || e.ctrlKey || e.metaKey) {
              call().mark(e, q.id);
              return;
            }
            call().open(q.id, caretAt(e.clientX, e.clientY));
          }}
        >
          <button
            type="button"
            className="fr-ln-g fr-gl-live"
            aria-label={
              open
                ? ar
                  ? 'غيّر طريقة الإجابة'
                  : 'Change how it is answered'
                : ar
                  ? `حدّد «${wordsOf(q, lang)}» أو اسحبه`
                  : `Select or drag “${wordsOf(q, lang)}”`
            }
            aria-pressed={open ? undefined : picked}
            data-g={`${formId}:${q.id}`}
            onPointerDown={(e) =>
              call()
                .grip(q.id, e.pointerType === 'mouse' ? 'grip' : 'hold')
                .onPointerDown(e)
            }
            onKeyDown={(e) => {
              if (
                picked &&
                !e.altKey &&
                (e.key === 'ArrowUp' || e.key === 'ArrowDown')
              ) {
                e.preventDefault();
                e.stopPropagation();
                call().shift(q.id, e.key === 'ArrowUp' ? -1 : 1);
              }
            }}
            onClick={(e) => {
              if (open) call().open(q.id, undefined, true);
              else call().mark(e, q.id);
            }}
          >
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={kind}
                initial={{ scale: 0.4, opacity: 0, rotate: -20 }}
                animate={{ scale: 1, opacity: 1, rotate: 0 }}
                exit={{
                  scale: 0.5,
                  opacity: 0,
                  transition: { duration: 0.09 },
                }}
                transition={settle}
                data-f={family}
              >
                <Glyph kind={kind} size={32} />
              </motion.span>
            </AnimatePresence>
          </button>
          <div className="fr-ln-words">
            {open ? (
              <OpenWords q={q} text={text} api={api} />
            ) : (
              <p className="fr-ln-q" ref={words} dir="auto">
                {text ? (
                  <LitText text={text} kind={kind} />
                ) : (
                  <span className="fr-ln-empty">
                    {ar ? 'سؤال فاضي' : 'Empty question'}
                  </span>
                )}
                {q.required ? (
                  <sup aria-label={ar ? 'لازم يجاوب عليه' : 'Required'}>*</sup>
                ) : null}
              </p>
            )}
            {trigger && parent && !item.custom ? (
              <button
                type="button"
                className="fr-ln-if"
                data-f={parentFamily}
                title={ar ? 'غيّر الشرط' : 'Change the condition'}
                onClick={() => call().rule(q.id)}
              >
                {whenLine(parent, trigger, lang)}
              </button>
            ) : item.custom || (q.when && !parent) ? (
              <button
                type="button"
                className="fr-ln-if"
                data-f="words"
                title={ar ? 'غيّر الشرط' : 'Change the condition'}
                onClick={() => call().rule(q.id)}
              >
                {ar ? 'بشروط' : 'With conditions'}
              </button>
            ) : null}
            {!open && !issue ? (
              <span className="fr-ln-how" dir="auto">
                {answerLine(q, lang)}
                {hint?.others[0] ? (
                  <button
                    type="button"
                    className="fr-ln-hint"
                    data-f={FAMILY[hint.others[0]]}
                    onClick={() => call().open(q.id, undefined, true)}
                  >
                    {ar ? 'ولا' : 'or'}{' '}
                    <b>{KINDS[hint.others[0]].label[lang]}</b>
                    {ar ? '؟' : '?'}
                  </button>
                ) : null}
              </span>
            ) : null}
            {!open && issue ? (
              <span className="fr-ln-bad">{issueText(issue, ar)}</span>
            ) : null}
          </div>
          {!open ? (
            <span className="fr-ln-end" data-calm="420">
              <span className="fr-ln-acts">
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={ar ? 'سؤال جديد بعده' : 'New question after this'}
                  title={ar ? 'سؤال جديد بعده' : 'New question after this'}
                  onClick={() => call().after(q.id)}
                >
                  <Plus size={18} />
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={ar ? 'كرّره' : 'Duplicate'}
                  title={ar ? 'كرّره' : 'Duplicate'}
                  onClick={() => call().ed.duplicate([q.id])}
                >
                  <Copy size={16} />
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={ar ? 'امسحه' : 'Delete'}
                  title={ar ? 'امسحه' : 'Delete'}
                  onClick={() => call().ed.remove([q.id])}
                >
                  <Trash2 size={16} />
                </button>
              </span>
            </span>
          ) : null}
        </div>
        <Unfold open={open} className="fr-ln-body">
          <Body
            item={item}
            kids={kids}
            hint={hint}
            pickNow={pickNow}
            ruleNow={ruleNow}
            api={api}
            issue={issue}
          />
        </Unfold>
      </div>
    </motion.li>
  );
});

function OpenWords({
  q,
  text,
  api,
}: {
  q: StaffFormQuestion;
  text: string;
  api: Props['api'];
}) {
  const { ar, lang } = useWords();
  // Words that exist only in the other language are edited in place, not copied into this one.
  const l = q.label[lang] || !text ? lang : lang === 'ar' ? 'en' : 'ar';
  const put = (t: string) =>
    api.current!.ed.patch(
      {
        ...q,
        label: { ...q.label, [l]: t },
        ...(q.type === 'displayOnly'
          ? { displayText: { ...q.label, [l]: t } }
          : {}),
      },
      `t-${q.id}-${l}`,
    );
  return (
    <LitInput
      id={`w-${q.id}`}
      className="fr-ln-q"
      value={text}
      kind={kindOf(q).id}
      aria-label={ar ? 'السؤال' : 'Question'}
      placeholder={ar ? 'اكتب السؤال' : 'Write the question'}
      onChange={(e) => put(e.target.value.replace(/\n/g, ' '))}
      onKeyDown={(e) => api.current!.key(e, q.id)}
    />
  );
}

/** Where the answer comes from, and the id the question keeps through every version, copy and move. */
function Linked({ q }: { q: StaffFormQuestion }) {
  const { ar } = useWords();
  const age = kindOf(q).id === 'age';
  return (
    <p className="fr-ln-tell fr-ln-link">
      <span>
        {age
          ? ar
            ? `بيتحسب من تاريخ ميلاده في بيانات تسجيله.${q.when ? '' : ' لو ناقص، بنسأله عليه مرة واحدة'}`
            : `Worked out from the birth date in their registration.${q.when ? '' : ' If it is missing, they are asked for it once'}`
          : ar
            ? 'بيتملي من بيانات تسجيله، والعميل مش بيكتبه'
            : 'Filled in from their registration. Clients do not type it'}
      </span>
      <small>
        {ar ? 'المعرّف الداخلي: ' : 'Internal ID: '}
        <bdi dir="ltr">{q.id}</bdi>
      </small>
    </p>
  );
}

function Body({
  item,
  kids,
  hint,
  pickNow,
  ruleNow,
  api,
  issue,
}: {
  item: Placed;
  kids: readonly Child[];
  hint?: Hint;
  pickNow: boolean;
  ruleNow: boolean;
  api: Props['api'];
  issue?: Issue['code'];
}) {
  const { ar, lang } = useWords();
  const q = item.question;
  const kind = kindOf(q).id;
  const ed = useContext(EdCtx)!;
  const [picking, setPicking] = useState(pickNow);
  const phone = usePhone();
  const [rule, setRule] = useState(ruleNow);
  const [ruled, setRuled] = useState(ruleNow);
  if (ruled !== ruleNow) {
    setRuled(ruleNow);
    if (ruleNow) setRule(true);
  }
  const [more, setMore] = useState(false);
  const [asked, setAsked] = useState(pickNow);
  if (asked !== pickNow) {
    setAsked(pickNow);
    if (pickNow) setPicking(true);
  }
  // Words changed enough that another answer would fit better: offered, never applied.
  const words = q.label[lang] || q.label.ar || q.label.en;
  const [came] = useState(words);
  const late = useLate(words);
  const taken = useMemo(
    () => takenKinds(ed.draft.questions, q.id),
    [ed.draft.questions, q.id],
  );
  const guess = useMemo(() => detect(late, undefined, taken), [late, taken]);
  const fits: KindId[] = [
    ...new Set([
      ...(guess.kind !== kind ? [guess.kind] : []),
      ...guess.others,
      ...(hint?.others ?? []),
    ]),
  ].filter((k) => k !== kind && !taken.has(k));
  const offer = hint
    ? hint.others.filter((k) => k !== kind && !taken.has(k)).slice(0, 3)
    : late !== came && guess.confidence === 'sure' && guess.kind !== kind
      ? [guess.kind]
      : [];
  const linked = fromAccount(kind);
  // Yes and no are already the first two options of a list.
  const set = (k: KindId) => {
    if (kind === 'yesNo' && (k === 'one' || k === 'many'))
      ed.patch(
        withKind(q, k, {
          choices: ['option-1', 'option-2'],
          optionLabels: [
            { ar: 'نعم', en: 'Yes' },
            { ar: 'لأ', en: 'No' },
          ],
        }),
      );
    else ed.setKind(q.id, k);
    setPicking(false);
    api.current!.preview(q.id, null);
  };
  const turn = (o: boolean) => {
    setPicking(o);
    if (o) setRule(false);
    if (!o) api.current!.preview(q.id, null);
  };
  const picker = (
    <Picker
      now={kind}
      fits={fits}
      taken={taken}
      onPick={set}
      onLook={(k) => api.current!.preview(q.id, k)}
    />
  );
  const act = (f: () => void) => () => {
    setMore(false);
    f();
  };
  return (
    <>
      {offer.length && !picking ? (
        <div className="fr-ln-offer">
          <span>
            {hint
              ? ar
                ? 'مش متأكد. يمكن قصدك'
                : 'Not sure. Maybe you meant'
              : ar
                ? 'الكلام بقى أقرب لـ'
                : 'The words now sound like'}
          </span>
          {offer.map((k) => (
            <button
              key={k}
              type="button"
              className="fr-gl-live"
              data-f={FAMILY[k]}
              onClick={() => set(k)}
            >
              <Glyph kind={k} size={22} />
              {KINDS[k].label[lang]}
            </button>
          ))}
          {hint ? (
            <button
              type="button"
              className="fr-ln-offer-ok"
              onClick={() => ed.settle(q.id)}
            >
              {ar ? 'لأ، كده تمام' : 'No, this is right'}
            </button>
          ) : null}
        </div>
      ) : null}
      {/* The question's own place turns into the choice, and back into the tool. Nothing covers the words. */}
      {picking && !phone ? (
        <motion.div
          key="pick"
          className="fr-ln-pick"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={settle}
        >
          {picker}
        </motion.div>
      ) : null}
      {shapes(kind) && !rule && (!picking || phone) ? (
        <motion.div
          key={kind}
          className="fr-ln-tool"
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={settle}
        >
          <Tool
            q={q}
            lang={lang}
            kids={kids}
            onChange={ed.patch}
            onKind={set}
            onOpen={(id) => api.current!.open(id)}
            onAsk={(t) => api.current!.ask(q.id, t)}
          />
        </motion.div>
      ) : null}
      {/* The condition opens where the question is, like the answer does. */}
      <Unfold open={rule}>
        <div className="fr-ln-rule">
          {issue === 'loose' ? (
            <div className="fr-ln-loose">
              <p>
                {ar
                  ? 'الإجابة اللي كان مرتبط بيها اتغيرت. اختار يظهر إمتى دلوقتي'
                  : 'The answer it depended on changed. Choose when it shows now'}
              </p>
              <Btn
                onClick={() => {
                  ed.setRule(q.id, q.when);
                  setRule(false);
                }}
              >
                {ar ? 'كده تمام' : 'This is right'}
              </Btn>
            </div>
          ) : null}
          <Rule form={ed.draft} q={q} onChange={(r) => ed.setRule(q.id, r)} />
        </div>
      </Unfold>
      {linked ? <Linked q={q} /> : null}
      {asksPhoto(words) ? (
        <p className="fr-ln-tell">
          {ar
            ? 'العميل بيرد هنا بكلام أو باختيار. الصور لسه مش بتتبعت من الاستمارة'
            : 'Clients answer here in words or choices. Photos cannot be sent through a form yet'}
        </p>
      ) : null}
      {issue === 'options' ||
      issue === 'option-empty' ||
      issue === 'setup' ||
      issue === 'order' ? (
        <p className="fr-ln-bad">{issueText(issue, ar)}</p>
      ) : null}
      <div className="fr-ln-foot">
        <button
          type="button"
          className="fr-ln-kind fr-gl-live"
          data-f={FAMILY[kind]}
          aria-expanded={picking}
          onClick={() => turn(!picking)}
        >
          <Glyph kind={kind} size={22} />
          {KINDS[kind].label[lang]}
          <ChevronDown size={15} />
        </button>
        {phone ? (
          <Sheet
            open={picking}
            onOpenChange={turn}
            title={ar ? 'العميل هيجاوب إزاي؟' : 'How should clients answer?'}
          >
            {picker}
          </Sheet>
        ) : null}
        {kind === 'short' || kind === 'long' ? (
          <Choice
            id={`len-${q.id}`}
            label={ar ? 'طول الإجابة' : 'Answer length'}
            value={kind}
            options={
              [
                ['short', ar ? 'كلمتين' : 'A few words'],
                ['long', ar ? 'براحته' : 'As long as they like'],
              ] as const
            }
            onChange={set}
          />
        ) : null}
        {kind !== 'note' && !linked ? (
          <button
            type="button"
            className="fr-ln-star"
            aria-pressed={q.required}
            onClick={() => ed.setRequired([q.id])}
          >
            <Star size={16} aria-hidden />
            {q.required
              ? ar
                ? 'لازم يجاوب'
                : 'Must answer'
              : ar
                ? 'اختياري'
                : 'Optional'}
          </button>
        ) : null}
        {canHaveFollowUp(q) &&
        !['yesNo', 'scale', 'one', 'many', 'days'].includes(kind) ? (
          <button
            type="button"
            className="fr-ln-star"
            onClick={() => api.current!.ask(q.id, defaultTrigger(q))}
          >
            <CornerDownLeft size={16} className="fr-flip" aria-hidden />
            {ar ? 'اسأل بعده…' : 'Ask next…'}
          </button>
        ) : null}
        <span className="fr-ln-foot-end">
          <button
            type="button"
            className="fr-ln-star"
            data-on={q.when ? '' : undefined}
            aria-expanded={rule}
            onClick={() => {
              setRule((r) => !r);
              setPicking(false);
            }}
          >
            <GitBranch size={16} aria-hidden />
            {q.when
              ? ar
                ? 'بيظهر بشرط'
                : 'Has a condition'
              : ar
                ? 'بيظهر دايمًا'
                : 'Always shows'}
          </button>
          <Icon
            label={ar ? 'كرّره' : 'Duplicate'}
            onClick={() => {
              const [id] = ed.duplicate([q.id]);
              if (id) api.current!.open(id);
            }}
          >
            <Copy size={17} />
          </Icon>
          <Icon
            label={ar ? 'امسحه' : 'Delete'}
            onClick={() => ed.remove([q.id])}
          >
            <Trash2 size={17} />
          </Icon>
          <Pop
            open={more}
            onOpenChange={setMore}
            align="end"
            width={250}
            title={ar ? 'السؤال' : 'Question'}
            trigger={
              <Icon label={ar ? 'المزيد' : 'More'}>
                <MoreHorizontal size={18} />
              </Icon>
            }
          >
            <div className="fr-menu" role="menu">
              <button
                type="button"
                role="menuitem"
                onClick={act(() => ed.step([q.id], -1))}
              >
                <ArrowUp size={17} />
                {ar ? 'طلّعه فوق' : 'Move up'}
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={act(() => ed.step([q.id], 1))}
              >
                <ArrowDown size={17} />
                {ar ? 'نزّله تحت' : 'Move down'}
              </button>
              {item.depth === 0 ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={act(() => api.current!.inward(q.id))}
                >
                  <CornerDownLeft size={17} className="fr-flip" />
                  {ar ? 'خليه تابع للي فوقه' : 'Make it a follow-up'}
                </button>
              ) : (
                <button
                  type="button"
                  role="menuitem"
                  onClick={act(() => ed.outward(q.id))}
                >
                  <CornerDownLeft size={17} />
                  {ar ? 'خليه سؤال مستقل' : 'Make it stand alone'}
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                onClick={act(() => ed.copy([q.id]))}
              >
                <Copy size={17} />
                {ar ? 'انسخه لاستمارة تانية' : 'Copy to another form'}
              </button>
            </div>
          </Pop>
        </span>
      </div>
    </>
  );
}
