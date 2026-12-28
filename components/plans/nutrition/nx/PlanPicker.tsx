'use client';

/*
 * The shared plan picker in this lab: templates and other clients' plans in one window, exactly as it was approved. The
 * picker cleans what it hands over before it leaves its own code, and the server never sends it a note, a target or a
 * title written for somebody else. Where it goes from here is decided by `takeIn`.
 */
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { PickedPlan } from '../../../../lib/plan-discovery/contract';
import type { Goal as PlanGoal } from '../../../../lib/plan-discovery/types';
import { bringIn, days, setTargets } from '../../../../lib/nutrition-lab/ops';
import { blankNutritionDocument } from '../../../../lib/plans/nutrition/blank';
import { usePhone } from '../../../plan-discovery/bits';
import {
  PlanPicker,
  PlanPickerWindow,
} from '../../../plan-discovery/PlanPicker';
import { suggestedGoal, type Goal } from './calc';
import { showComing, takeIn } from './commands';
import { newId, useLab, useLabStore, useT } from './store';

/** What the client is after, in the words plans are saved with. */
const GOAL: Record<Goal, PlanGoal> = {
  'cut-hard': 'cut',
  cut: 'cut',
  recomp: 'recomp',
  maintain: 'maintain',
  bulk: 'bulk',
};
/** The window grows out of what was pressed, and it goes back there. */
const pressed = () => {
  const at = document.activeElement;
  return at?.matches('button, [role="menuitem"]')
    ? at.getBoundingClientRect()
    : null;
};
/** Something was taken: the window settles into the plan instead, where the meals are arriving. */
function landInPlan(from: DOMRect) {
  const plan = document
    .querySelector('.nx-sheet, .nxp-scroll')
    ?.getBoundingClientRect();
  if (!plan) return;
  const top = Math.max(0, plan.top);
  from.x = plan.x;
  from.y = top;
  from.width = plan.width;
  from.height = Math.min(plan.bottom, window.innerHeight) - top;
}

export function PlanPickerDialog({ to }: { to: 'add' | 'new' }) {
  const lab = useLabStore();
  const t = useT();
  const router = useRouter();
  const phone = usePhone();
  const { locale, workspaceId, clientId, clientName, base, newPlanAction } =
    lab.get().init;
  const [from] = useState(pressed);
  const [pending, setPending] = useState(false);
  /* Only what its first question is made of: it is asked once, when the window opens. */
  const goal = useLab((s) => s.calc.goal ?? suggestedGoal(s.profile ?? null));
  const target = useLab((s) => days(s.doc)[s.day]?.targets ?? null);
  const numbers = target && {
    kcal: Number(target.kcal),
    protein: Number(target.protein),
    carbs: Number(target.carbs),
    fat: Number(target.fat),
  };

  async function start(picked: PickedPlan, close: () => void) {
    const failed = () => {
      setPending(false);
      lab.notify(
        t(
          'الخطة ما اتعملتش. جرّب تاني.',
          'The plan was not created. Try again.',
        ),
        { tone: 'bad' },
      );
      return false;
    };
    setPending(true);
    // The open plan must be safe on the server before the page moves on.
    if (!(await lab.flush())) return failed();
    /* Into an empty plan, by the same rule as anywhere: the food comes, and this client's own target stays theirs. */
    const own = blankNutritionDocument(newId());
    const made = await newPlanAction?.({
      document: bringIn(
        target ? setTargets(own, 0, target, newId) : own,
        picked.document,
        'plan',
        0,
        newId,
      ),
      operationKey: newId(),
    }).catch(() => null);
    if (made?.status !== 'ok') return failed();
    /* The open plan steps back at once, and cannot be touched on the way to the new one. */
    if (from) landInPlan(from);
    lab.leave();
    close();
    router.push(`${base}&plan=${made.plan}`, { scroll: false });
    return true;
  }
  return (
    <PlanPickerWindow
      from={from}
      label={t('القوالب وخطط العملاء', 'Templates and clients’ plans')}
      locale={locale}
      onClose={() => {
        lab.set({ dialog: null });
        /* The question that waits now is answered by Enter and Esc, so no button may take them first. */
        if (!lab.get().proposal) return;
        requestAnimationFrame(() =>
          (document.activeElement as HTMLElement | null)?.blur(),
        );
        showComing(lab);
      }}
    >
      {(close) => (
        <PlanPicker
          workspaceId={workspaceId}
          clientId={clientId || null}
          client={
            clientName
              ? { name: clientName, goal: goal ? GOAL[goal] : null }
              : null
          }
          targets={numbers && numbers.kcal > 0 ? numbers : null}
          /* A whole plan is always welcome here: over a plan with food in it, it is shown first and waits for an answer. */
          draftIsEmpty
          locale={locale}
          phone={phone}
          pending={pending}
          onApply={(picked) => {
            if (to === 'new') return start(picked, close);
            if (from) landInPlan(from);
            const taken = takeIn(lab, picked);
            if (taken !== false) close();
            return taken;
          }}
          onClose={close}
        />
      )}
    </PlanPickerWindow>
  );
}
