'use client';

/*
 * The coach's three tools: the client, the calculator and the plan's versions. One is open at a time and has the whole
 * height to itself; the others say their one number on their tab. Folded, the same three are marks on a rail, and asking
 * for one opens the column beside the editor for as long as it is used.
 */
import {
  Calculator,
  FileStack,
  LayoutTemplate,
  Scaling,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import { memo, useEffect, useState, type ReactNode } from 'react';
import { showKcal } from '../../../../lib/nutrition-lab/totals';
import { CalculatorBody, useSolved } from './Calculator';
import { RoomContext, useRoom } from './cards';
import { ClientPanel } from './Client';
import { clientGoal, clientWeight, initials, isYes } from './client-words';
import { toggleCard } from './commands';
import { FoldButton } from './Panels';
import { useThumb } from './kit';
import { PlansPanel } from './Plans';
import { useIsTemplate, useLab, useLabStore, useT, type CardId } from './store';
import { GOALS, TemplatePanel } from './Template';
import { IconButton } from './ui';

export const TOOLS: {
  id: CardId;
  icon: LucideIcon;
  ar: string;
  en: string;
  combo: string;
}[] = [
  { id: 'client', icon: UserRound, ar: 'العميل', en: 'Client', combo: 'i' },
  { id: 'calc', icon: Calculator, ar: 'الحاسبة', en: 'Calculator', combo: 'c' },
  { id: 'plans', icon: FileStack, ar: 'النسخ', en: 'Versions', combo: 'p' },
];
/** On a template the same three places hold what a template has. */
const ON_TEMPLATE: typeof TOOLS = [
  { ...TOOLS[0]!, icon: LayoutTemplate, ar: 'القالب', en: 'Template' },
  { ...TOOLS[1]!, icon: Scaling, ar: 'المقاس', en: 'Size' },
  TOOLS[2]!,
];
const useTools = () => (useIsTemplate() ? ON_TEMPLATE : TOOLS);

/** The one thing worth knowing before opening a tool. */
function useSays(): Record<CardId, ReactNode> {
  const lab = useLabStore();
  const t = useT();
  const profile = useLab((s) => s.profile);
  const revisions = useLab((s) => s.revisions);
  const save = useLab((s) => s.save);
  const { result } = useSolved();
  const facts = useLab((s) => s.template);
  const kcal = useLab((s) => s.totals.days[s.day]?.all.kcal ?? 0);
  if (facts) {
    const goal = GOALS.find((entry) => entry.id === facts.goal);
    return {
      client: goal ? t(goal.ar, goal.en) : t('من غير هدف', 'No goal'),
      calc: kcal > 0 ? <bdi dir="ltr">{showKcal(kcal)}</bdi> : '—',
      plans: revisions[0]
        ? save === 'saved'
          ? t(`نسخة ${revisions[0].number}`, `Version ${revisions[0].number}`)
          : t('فيها تعديل', 'Edited')
        : t('جديد', 'New'),
    };
  }
  const weight = profile && clientWeight(profile);
  return {
    client: weight
      ? t(`${weight.kg} كجم`, `${weight.kg} kg`)
      : profile
        ? (clientGoal(profile, t) ?? '—')
        : '…',
    calc: result ? (
      <bdi dir="ltr">{showKcal(result.target)}</bdi>
    ) : (
      t('ناقصة', 'Needs data')
    ),
    plans: revisions[0]
      ? save === 'saved' && lab.isPublished()
        ? t('عند العميل', 'With client')
        : t('فيها تعديل', 'Edited')
      : t('مسودة', 'Draft'),
  };
}

/** The tool as a small live drawing: who, how much, how many versions. */
function Glyph({ id }: { id: CardId }) {
  const lab = useLabStore();
  const profile = useLab((s) => s.profile);
  const revisions = useLab((s) => s.revisions.length);
  const { result } = useSolved();
  /* A template's three say it in words: a goal, a size, a version. */
  if (useIsTemplate()) return null;
  if (id === 'client')
    return (
      <span className="nx-glyph" data-of="client" aria-hidden>
        <b>{initials(lab.get().init.clientName)}</b>
        {profile &&
          [profile.allergies, profile.chronic, profile.medication].some(
            (fact) => fact && isYes(fact.value),
          ) && <i />}
      </span>
    );
  if (id === 'calc') {
    const need = result?.need ?? 1;
    const top = Math.max(need, result?.target ?? 0) || 1;
    return (
      <span className="nx-glyph" data-of="calc" aria-hidden>
        <i
          style={{ inlineSize: `${((result?.resting ?? 0.6) / top) * 100}%` }}
        />
        <i
          style={{
            inlineSize: `${((need - (result?.resting ?? 0.6)) / top) * 100}%`,
          }}
        />
        {result && (
          <b style={{ insetInlineStart: `${(result.target / top) * 100}%` }} />
        )}
      </span>
    );
  }
  return (
    <span className="nx-glyph" data-of="plans" aria-hidden>
      <i data-on={revisions > 1 || undefined} />
      <i data-on={revisions > 0 || undefined} />
      <i />
    </span>
  );
}

const Tool = memo(function Tool({ id }: { id: CardId }) {
  const template = useIsTemplate();
  if (id === 'client') return template ? <TemplatePanel /> : <ClientPanel />;
  if (id === 'calc') return <CalculatorBody />;
  return <PlansPanel />;
});

/**
 * One tool taking the place of another: it comes from the side its tab is on. A tool that was open stays as it was
 * left, scroll, open lines and all. The others are drawn once while the lab is at rest and then put aside, so opening
 * one only shows what is already there.
 */
function Stage({ id }: { id: CardId }) {
  const [box, room] = useRoom<HTMLDivElement>();
  const [ready, setReady] = useState<CardId[]>([id]);
  if (!ready.includes(id)) setReady([...ready, id]);
  /* Tools that have been on screen. The others have only been drawn. */
  const [met, setMet] = useState<CardId[]>([id]);
  if (!met.includes(id)) setMet([...met, id]);
  useEffect(() => {
    const later =
      window.requestIdleCallback ??
      ((run: () => void) => window.setTimeout(run, 400));
    let next = 0;
    /* One at a time, so not even this is felt. */
    const warm = (at: number) => {
      const tool = TOOLS[at];
      if (!tool) return;
      later(() => {
        setReady((now) => (now.includes(tool.id) ? now : [...now, tool.id]));
        next = window.setTimeout(() => warm(at + 1), 350);
      });
    };
    next = window.setTimeout(() => warm(0), 1300);
    return () => window.clearTimeout(next);
  }, []);
  /* Put aside once it has gone, or once it has been drawn: then it costs nothing until it is asked for. */
  const [settled, setSettled] = useState<CardId | null>(id);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(id), 520);
    return () => window.clearTimeout(timer);
  }, [id]);
  /* In two steps: what it takes to unlock it is worked out now, at rest, and not when it is opened. */
  const [open, setOpen] = useState(1);
  const [drawn, setDrawn] = useState(1);
  useEffect(() => {
    const first = window.setTimeout(() => setOpen(ready.length), 380);
    const then = window.setTimeout(() => setDrawn(ready.length), 540);
    return () => {
      window.clearTimeout(first);
      window.clearTimeout(then);
    };
  }, [ready.length]);
  const aside = (tool: CardId) =>
    tool !== id &&
    (met.includes(tool) ? settled === id : drawn === ready.length);
  const order = TOOLS.findIndex((tool) => tool.id === id);
  return (
    <div ref={box} className="nx-stage" data-room={room}>
      <RoomContext.Provider value={room}>
        {TOOLS.map(
          (tool, i) =>
            ready.includes(tool.id) && (
              <div
                key={tool.id}
                className="nx-tool"
                data-tool={tool.id}
                data-here={tool.id === id || undefined}
                data-aside={aside(tool.id) || undefined}
                data-side={i < order ? 'before' : 'after'}
                /* While it is drawn for the first time, out of sight, nothing in it can be reached. */
                inert={
                  tool.id !== id &&
                  !met.includes(tool.id) &&
                  open !== ready.length
                }
                /* Not "inert" when it leaves: that is passed down to every element in it, and each of them would be
                   worked out again. Put aside, the browser itself keeps it from the keyboard and from screen readers. */
                aria-hidden={
                  (tool.id !== id &&
                    met.includes(tool.id) &&
                    !aside(tool.id)) ||
                  undefined
                }
              >
                <Tool id={tool.id} />
              </div>
            ),
        )}
      </RoomContext.Provider>
    </div>
  );
}

export function PlanColumn() {
  const lab = useLabStore();
  const t = useT();
  const tools = useTools();
  const tool = useLab((s) => s.tool);
  const says = useSays();
  const [box, thumb] = useThumb<HTMLDivElement>(tool);
  return (
    <div className="nx-tools">
      <div className="nx-tooltabs">
        <div
          ref={box}
          role="tablist"
          aria-label={t('العميل والحاسبة', 'Client and calculator')}
          onKeyDown={(event) => {
            const by =
              event.key === 'ArrowRight'
                ? 1
                : event.key === 'ArrowLeft'
                  ? -1
                  : 0;
            if (!by) return;
            event.preventDefault();
            event.stopPropagation();
            const rtl = lab.get().init.locale === 'ar';
            const at = TOOLS.findIndex((entry) => entry.id === tool);
            const next =
              TOOLS[(at + (rtl ? -by : by) + TOOLS.length) % TOOLS.length]!;
            toggleCard(lab, next.id);
            const node = event.currentTarget;
            requestAnimationFrame(() =>
              node.querySelector<HTMLElement>('[data-on]')?.focus(),
            );
          }}
        >
          <span ref={thumb} aria-hidden />
          {tools.map((entry) => (
            <button
              key={entry.id}
              type="button"
              role="tab"
              aria-selected={tool === entry.id}
              tabIndex={tool === entry.id ? 0 : -1}
              data-on={tool === entry.id || undefined}
              onClick={() => toggleCard(lab, entry.id)}
            >
              <span>
                <b>{t(entry.ar, entry.en)}</b>
                <small>{says[entry.id]}</small>
              </span>
              <Glyph id={entry.id} />
            </button>
          ))}
        </div>
        <FoldButton id="plan" />
      </div>
      <Stage id={tool} />
    </div>
  );
}

/** The three tools as marks on the rail. */
export function PlanRail() {
  const lab = useLabStore();
  const t = useT();
  const tools = useTools();
  const side = lab.get().init.locale === 'ar' ? 'right' : 'left';
  return (
    <>
      {tools.map((entry) => (
        <IconButton
          key={entry.id}
          className="nx-railtool"
          label={t(entry.ar, entry.en)}
          combo={entry.combo}
          side={side}
          onClick={() => toggleCard(lab, entry.id)}
        >
          <entry.icon size={20} aria-hidden />
          <span>{t(entry.ar, entry.id === 'calc' ? 'Calc' : entry.en)}</span>
        </IconButton>
      ))}
    </>
  );
}
