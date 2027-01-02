'use client';

/* The Nutrition Lab: the day, the plan, the client and the calculators. One store, one keyboard, one save loop. */
import { MotionConfig } from 'motion/react';
import { useRouter } from 'next/navigation';
import { Direction, Tooltip } from 'radix-ui';
import { createPortal } from 'react-dom';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { looksLikeList } from '../../../../lib/nutrition-lab/search';
import { Request } from './request/Request';
import { ToastProvider } from '../../../ui/Toast';
import { useWhereabouts } from '../../../workout-lab/whereabouts';
import type { Submission } from './client-words';
import { internalCopy, onKey, pasteFoods } from './commands';
import { DayPanel, MealsRail } from './Day';
import { Dialogs } from './dialogs';
import { Columns, RailShell } from './Panels';
import { Phone } from './phone/Phone';
import { EditorRail, Sheet } from './Sheet';
import {
  createLab,
  LabContext,
  useLab,
  useLabStore,
  useT,
  type Lab,
  type LabInit,
  type NewPlan,
} from './store';
import { PlanColumn, PlanRail } from './Tools';
import './nx.css';
import './css/kit.css';
import './css/frame.css';
import './css/day.css';
import './css/calc.css';
import './css/equal.css';
import './css/client.css';
import './css/answers.css';
import './css/sheet.css';
import './css/window.css';
import './css/template.css';

export type { Submission };

const PHONE = '(max-width: 767px)';
const watchPhone = (run: () => void) => {
  const query = window.matchMedia(PHONE);
  query.addEventListener('change', run);
  return () => query.removeEventListener('change', run);
};

export function NutritionLabNext({
  init,
  submissions,
  newPlanAction,
}: {
  init: LabInit;
  submissions: Submission[];
  newPlanAction?: NewPlan;
}) {
  const [lab] = useState(() =>
    createLab({ ...init, submissions, newPlanAction }),
  );
  useEffect(() => lab.start(), [lab]);
  const phone = useSyncExternalStore<boolean | null>(
    watchPhone,
    () => window.matchMedia(PHONE).matches,
    () => null,
  );
  const dir = init.locale === 'ar' ? 'rtl' : 'ltr';
  return (
    <LabContext.Provider value={lab}>
      <MotionConfig reducedMotion="user">
        <Direction.Provider dir={dir}>
          <Tooltip.Provider delayDuration={450} skipDelayDuration={400}>
            <ToastProvider
              placement="middle"
              dismissLabel={
                init.locale === 'ar' ? 'إغلاق الإشعار' : 'Dismiss notification'
              }
            >
              {phone ? <Phone /> : <Desk waiting={phone === null} />}
              <Dialogs sheet={phone ?? false} />
              <Notice />
            </ToastProvider>
          </Tooltip.Provider>
        </Direction.Provider>
      </MotionConfig>
    </LabContext.Provider>
  );
}

const noChange = () => () => {};
/** What just happened, with the way back. Announced politely, never in the way of the plan. */
function Notice() {
  const lab = useLabStore();
  const t = useT();
  const router = useRouter();
  const notice = useLab((s) => s.notice);
  /* Drawn at the end of the page, where windows and sheets are, so it is never behind one of them. */
  const layer = useSyncExternalStore(
    noChange,
    () => document.body,
    () => null,
  );
  if (!layer) return null;
  return createPortal(
    <div className="nx nx-notice-area" role="status" aria-live="polite">
      {notice && (
        <div key={notice.id} className="nx-notice" data-tone={notice.tone}>
          <span dir="auto">{notice.text}</span>
          {notice.undo && (
            <button
              type="button"
              onClick={() => {
                lab.undo();
                lab.set({ notice: null });
              }}
            >
              {t('رجّع', 'Undo')}
            </button>
          )}
          {notice.restore && (
            <button
              type="button"
              onClick={async () => {
                const { row, open } = notice.restore!;
                lab.set({ notice: null });
                if ((await lab.restore(row)) && open)
                  router.push(`${lab.get().init.base}&plan=${row.id}`, {
                    scroll: false,
                  });
              }}
            >
              {t('رجّعها', 'Bring it back')}
            </button>
          )}
        </div>
      )}
    </div>,
    layer,
  );
}

function Desk({ waiting }: { waiting: boolean }) {
  const lab = useLabStore();
  const t = useT();
  const { locale } = lab.get().init;
  const focus = useLab((s) => s.focus);
  const leaving = useLab((s) => s.leaving);
  const root = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1184);

  useLayoutEffect(() => {
    const node = root.current;
    if (!node) return;
    const place = () => {
      setWidth(node.clientWidth);
      if (lab.get().focus) return;
      const top = node.getBoundingClientRect().top + window.scrollY;
      node.style.setProperty('--nx-top', `${Math.round(top)}px`);
    };
    place();
    const watch = new ResizeObserver(place);
    watch.observe(node);
    if (node.parentElement) watch.observe(node.parentElement);
    /* What stands above it. A shell's bar can change its height by itself, and then only the lab's place changes. */
    for (let at: Element | null = node; at; at = at.parentElement)
      for (
        let over = at.previousElementSibling;
        over;
        over = over.previousElementSibling
      )
        watch.observe(over);
    window.addEventListener('resize', place);
    return () => {
      watch.disconnect();
      window.removeEventListener('resize', place);
    };
  }, [lab, focus]);

  useKeyboard(lab);
  useWhereabouts(focus);
  useAskBeforeLinks(lab);
  useLayoutEffect(() => {
    document.documentElement.toggleAttribute('data-nx-focus', focus);
    return () => document.documentElement.removeAttribute('data-nx-focus');
  }, [focus]);

  return (
    <div
      ref={root}
      className="nx nx-root"
      data-leaving={leaving || undefined}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      lang={locale}
      data-testid="nutrition-lab"
      data-focus={focus || undefined}
      data-waiting={waiting || undefined}
    >
      {waiting && (
        <div className="nx-first" aria-hidden>
          <i style={{ blockSize: 32, inlineSize: 180 }} />
          <i style={{ blockSize: 62, marginBlockStart: 12 }} />
          <i style={{ blockSize: 38, marginBlockStart: 16 }} />
          <i style={{ blockSize: 34, marginBlockStart: 18, inlineSize: 250 }} />
          <i style={{ blockSize: 386, marginBlockStart: 14 }} />
          <i style={{ blockSize: 386, marginBlockStart: 10 }} />
        </div>
      )}
      <Request />
      <Columns
        width={width}
        plan={<PlanColumn />}
        meals={<DayPanel />}
        editor={<Sheet />}
        rails={{
          plan: (
            <RailShell
              id="plan"
              label={t('العميل والحاسبة', 'the client and calculator')}
            >
              <PlanRail />
            </RailShell>
          ),
          meals: (
            <RailShell id="meals" label={t('اليوم', 'the day')}>
              <MealsRail />
            </RailShell>
          ),
          editor: (
            <RailShell id="editor" label={t('المحرر', 'the editor')}>
              <EditorRail />
            </RailShell>
          ),
        }}
      />
    </div>
  );
}

/** A template is saved by hand, and a link inside the app does not make the browser ask. So the lab asks. */
function useAskBeforeLinks(lab: Lab) {
  useEffect(() => {
    if (!lab.get().init.template) return;
    const click = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
        return;
      const link = (event.target as Element | null)?.closest?.('a[href]');
      if (!(link instanceof HTMLAnchorElement)) return;
      if ((link.target && link.target !== '_self') || link.download) return;
      const to = new URL(link.href);
      const here = window.location;
      if (to.origin !== here.origin) return;
      if (to.pathname + to.search === here.pathname + here.search) return;
      if (!lab.isDirty()) return;
      event.preventDefault();
      event.stopPropagation();
      lab.set({ dialog: { kind: 'leave', href: to.pathname + to.search } });
    };
    /* From the window, so it is asked here before the owner's shell asks: only the lab can save on the way out. */
    window.addEventListener('click', click, true);
    return () => window.removeEventListener('click', click, true);
  }, [lab]);
}

function useKeyboard(lab: Lab) {
  useEffect(() => {
    const key = (event: KeyboardEvent) => onKey(event, lab);
    /* Heard before the shell around the lab. */
    const help = (event: KeyboardEvent) => {
      const node = event.target as Element | null;
      const { dialog } = lab.get();
      if (
        dialog ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        node?.closest(
          'input, textarea, select, [contenteditable], dialog, [role="dialog"], [role="menu"]',
        )
      )
        return;
      /* [ and ] go to the next workspace. A stray one must not take the coach out of an open plan. */
      if (event.code === 'BracketLeft' || event.code === 'BracketRight')
        event.preventDefault();
      /* The app has its own sheet of keys. Inside the lab the lab's keys are the useful answer. */
      if (event.key === '?' || event.key === '؟') {
        event.preventDefault();
        lab.set({ dialog: { kind: 'shortcuts' } });
      }
    };
    const paste = (event: ClipboardEvent) => {
      const node = event.target as Element | null;
      if (
        lab.get().dialog ||
        node?.closest(
          'input, textarea, select, [contenteditable], [role="dialog"]',
        )
      )
        return;
      const text = event.clipboardData?.getData('text') ?? '';
      if (!lab.free()) return event.preventDefault();
      const own = internalCopy(text);
      if (own) {
        event.preventDefault();
        pasteFoods(lab, own.ids);
      } else if (looksLikeList(text) || text.trim().length > 2) {
        event.preventDefault();
        lab.set({ dialog: { kind: 'paste', text, mealId: lab.get().mealId } });
      }
    };
    /* One step before the app's own keys: inside the lab H is the lab's list, whoever opened the page. */
    document.addEventListener('keydown', key);
    window.addEventListener('keydown', help, true);
    window.addEventListener('paste', paste);
    return () => {
      document.removeEventListener('keydown', key);
      window.removeEventListener('keydown', help, true);
      window.removeEventListener('paste', paste);
    };
  }, [lab]);
}
