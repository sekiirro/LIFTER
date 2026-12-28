'use client';

/* The library's own window for giving a template to a client, opened from the lab. It draws the day from the library's facts. */
import { useEffect, useState } from 'react';
import type { PlanEntry } from '../../../../lib/plan-discovery/types';
import { AssignWindow } from '../../../plan-discovery/AssignWindow';
import { readTemplateEntry } from '../../../plan-discovery/use-library';
import '../../../plan-discovery/styles';
import { days } from '../../../../lib/nutrition-lab/ops';
import { toMacros } from '../../../../lib/nutrition-lab/totals';
import { nameOf, useLab, useLabStore, type Lab } from './store';

/** Without the library's answer the window still opens: the name, the version and the calories are here already. */
function plainEntry(lab: Lab, id: string): PlanEntry {
  const { init, doc, totals, template } = lab.get();
  const list = days(doc);
  const all = (index: number) => totals.days[index]?.all ?? toMacros(undefined);
  return {
    id,
    source: 'templates',
    name: nameOf(doc.title, init.locale),
    goal: template?.goal ?? null,
    tags: template?.tags ?? [],
    favourite: template?.favourite ?? false,
    archived: false,
    uses: template?.uses ?? 0,
    usedAt: template?.usedAt ?? null,
    versions: [
      {
        version: lab.draftVersion(),
        at: new Date().toISOString(),
        days: list.map((day) => ({
          index: day.index,
          name: null,
          all: all(day.index),
          meals: day.meals.length,
          rest: null,
        })),
        average: all(0),
        foods: [],
        alternatives: false,
        unreadable: 0,
      },
    ],
  };
}

export function GiveWindow({ from }: { from: DOMRect }) {
  const lab = useLabStore();
  const { workspaceId, locale } = lab.get().init;
  const id = useLab((s) => s.planId);
  const [entry, setEntry] = useState<PlanEntry | null>(null);
  useEffect(() => {
    if (!id) return;
    let live = true;
    void readTemplateEntry(workspaceId, locale, id)
      .catch(() => null)
      .then((found) => {
        if (live) setEntry(found ?? plainEntry(lab, id));
      });
    return () => {
      live = false;
    };
  }, [id, workspaceId, locale, lab]);
  if (!entry) return null;
  return (
    <AssignWindow
      workspaceId={workspaceId}
      entry={entry}
      from={from}
      locale={locale}
      onUsed={() => {
        const { template } = lab.get();
        if (template)
          lab.set({
            template: {
              ...template,
              uses: template.uses + 1,
              usedAt: new Date().toISOString(),
            },
          });
      }}
      onClose={() => lab.set({ dialog: null })}
    />
  );
}
