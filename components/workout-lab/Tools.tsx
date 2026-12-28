'use client';

/* eslint react-hooks/refs: off --
   Measured layout, drags and movement read and write the page itself, before it is painted. The rules are about code
   the React compiler may rewrite, and it leaves these components as they are. */

/* What the plan adds up to, who it is for, and how it is worked out. One is open at a time and has the whole height; the
   others say their one number on their tab, so a change is seen wherever the coach is looking. */
import {
  Calculator,
  ClipboardList,
  Dumbbell,
  Maximize2,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  PersonStanding,
  type LucideIcon,
} from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import { Calculators } from './Calculators';
import { Intake } from './Intake';
import { foldPage, showTab } from './keys';
import { MusclesBody } from './Muscles';
import { useLab, useLabStore, useShown, type Tab } from './store';
import { Needs, needsText, useNeeds } from './Template';
import { Icon, useKey } from './ui';
import { days as daysText, minutes, sets } from './words';

type One = { id: Tab; ar: string; en: string; icon: LucideIcon };
const TABS: One[] = [
  { id: 'muscles', ar: 'العضلات', en: 'Muscles', icon: PersonStanding },
  { id: 'intake', ar: 'الاستمارة', en: 'Intake form', icon: ClipboardList },
  { id: 'calc', ar: 'الحاسبات', en: 'Calculators', icon: Calculator },
];
/** A plan stands beside what its client said. A template has no client yet, so it says what it asks of one. */
const NEEDS: One = {
  id: 'intake',
  ar: 'محتاج إيه',
  en: 'Needs',
  icon: Dumbbell,
};
const FOR_TEMPLATE = TABS.map((x) => (x.id === 'intake' ? NEEDS : x));
const tabsOf = (template: boolean) => (template ? FOR_TEMPLATE : TABS);

function useSays(): Record<Tab, string> {
  const lab = useLabStore();
  const t = lab.t;
  const shown = useShown();
  const { client, locale, template } = lab.get();
  const needs = useNeeds();
  const dayId = useLab((s) => s.dayId);
  useLab((s) => s.settings);
  const a = lab.analysis(shown),
    day = shown.days.find((d) => d.id === dayId);
  const time = day ? minutes(lab.clock(day).total[1]) : 0;
  return {
    muscles: sets(Math.round(a.cycle ? (a.sets * 7) / a.cycle : 0), locale),
    intake: template
      ? needsText(lab, needs)
      : client.days && client.minutes
        ? t(
            `${client.days} × ${client.minutes} د`,
            `${client.days} × ${client.minutes} min`,
          )
        : client.days
          ? daysText(client.days, locale)
          : t('لسه مجتش', 'Not here yet'),
    calc: time ? t(`${time} دقيقة`, `${time} min`) : '–',
  };
}

function TabButton({
  tab,
  on,
  says,
  onPress,
}: {
  tab: One;
  on: boolean;
  says: string;
  onPress: () => void;
}) {
  const lab = useLabStore();
  const key = useKey(tab.id);
  const tabs = tabsOf(lab.get().template);
  return (
    <button
      type="button"
      role="tab"
      id={`ec-tab-${tab.id}`}
      aria-selected={on}
      aria-controls="ec-stage"
      tabIndex={on ? 0 : -1}
      data-key={key}
      data-tip={
        key
          ? lab.t(
              `${tab.ar}، وتاني مرة بالعرض`,
              `${tab.en}, and wide the second time`,
            )
          : undefined
      }
      data-tip-cmd={key ? tab.id : undefined}
      onClick={onPress}
      onKeyDown={(e) => {
        const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!by) return;
        e.preventDefault();
        e.stopPropagation();
        const next =
          tabs[
            (tabs.indexOf(tab) +
              by * (lab.get().locale === 'ar' ? -1 : 1) +
              tabs.length) %
              tabs.length
          ]!;
        lab.layout({ tab: next.id });
        requestAnimationFrame(() =>
          document.getElementById(`ec-tab-${next.id}`)?.focus(),
        );
      }}
    >
      <span>{tab[lab.get().locale]}</span>
      <small>{says}</small>
    </button>
  );
}

/** Where each tool was read to, so coming back finds the same place. */
const places = new Map<Tab, number>();

export function Tools({
  wide,
  onFold,
  overlay,
}: {
  wide: boolean;
  onFold: () => void;
  /** It lies over the page, or it is the whole phone. */ overlay?:
    'peek' | 'phone';
}) {
  const lab = useLabStore();
  const t = lab.t;
  const ar = lab.get().locale === 'ar';
  const tab = useLab((s) => s.tab);
  const says = useSays();
  const { template } = lab.get(),
    tabs = tabsOf(template);
  const at = tabs.findIndex((x) => x.id === tab);
  const stage = useRef<HTMLDivElement>(null),
    was = useRef(at);
  const from =
    at > was.current ? 'end' : at < was.current ? 'start' : undefined;
  useLayoutEffect(() => {
    was.current = at;
    const node = stage.current;
    if (!node) return;
    node.scrollTop = places.get(tab) ?? 0;
    const keep = () => {
      places.set(tab, node.scrollTop);
    };
    node.addEventListener('scroll', keep, { passive: true });
    return () => node.removeEventListener('scroll', keep);
  }, [tab, at]);
  const Fold = ar ? PanelLeftClose : PanelRightClose;
  const about = template
    ? t(
        'العضلات واللي القالب محتاجه والحاسبات',
        'Muscles, what the template needs, and calculators',
      )
    : t('العضلات والاستمارة والحاسبات', 'Muscles, intake form and calculators');
  return (
    <section
      className="ec-mus ec-tools"
      aria-label={about}
      data-wide={wide ? '' : undefined}
    >
      <header className="ec-pane-head">
        <div
          className="ec-tabs"
          role="tablist"
          aria-label={about}
          style={{ '--at': at } as React.CSSProperties}
        >
          <i aria-hidden />
          {tabs.map((x) => (
            <TabButton
              key={x.id}
              tab={x}
              on={x.id === tab}
              says={says[x.id]}
              onPress={() => lab.layout({ tab: x.id })}
            />
          ))}
        </div>
        {!overlay && (
          <Icon
            label={
              wide
                ? t('رجّعه جنب اليوم', 'Back beside the day')
                : t('افتحه بالعرض', 'Open wide')
            }
            onClick={() => foldPage(lab, !wide, 'muscles')}
          >
            {wide ? (
              <Minimize2 size={15} aria-hidden />
            ) : (
              <Maximize2 size={15} aria-hidden />
            )}
          </Icon>
        )}
        {overlay !== 'phone' && !wide && (
          <Icon
            label={t('اطويه على جنب', 'Fold it to the side')}
            cmd="foldTools"
            onClick={onFold}
          >
            <Fold size={16} aria-hidden />
          </Icon>
        )}
      </header>
      <div
        ref={stage}
        id="ec-stage"
        className="ec-mus-in"
        role="tabpanel"
        aria-labelledby={`ec-tab-${tab}`}
        data-scroll=""
      >
        <div key={tab} className="ec-tool" data-from={from}>
          {tab === 'muscles' ? (
            <MusclesBody wide={wide} />
          ) : tab === 'intake' ? (
            template ? (
              <Needs wide={wide} />
            ) : (
              <Intake wide={wide} />
            )
          ) : (
            <Calculators />
          )}
        </div>
      </div>
    </section>
  );
}

/** Folded, the same three stay one press away. */
export function ToolsRail({
  onOpen,
  onUnfold,
}: {
  onOpen: (tab: Tab) => void;
  onUnfold: () => void;
}) {
  const lab = useLabStore();
  const t = lab.t;
  const Open = lab.get().locale === 'ar' ? PanelLeftOpen : PanelRightOpen;
  const says = useSays();
  return (
    <div className="ec-rail" data-end="">
      <Icon
        label={t('افتح اللوحة', 'Open the panel')}
        cmd="foldTools"
        onClick={onUnfold}
      >
        <Open size={17} aria-hidden />
      </Icon>
      <ul>
        {tabsOf(lab.get().template).map((x) => (
          <li key={x.id}>
            <button type="button" onClick={() => onOpen(x.id)}>
              <x.icon size={19} strokeWidth={1.8} aria-hidden />
              <span>{x[lab.get().locale]}</span>
              <b className="sr-only">{says[x.id]}</b>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
export { showTab };
