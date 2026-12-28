'use client';

/*
 * The plan picker inside Nutrition Lab. It draws content only: the host owns the window, undo, saving and shortcuts.
 * What it gives back is a clean, valid copy. Nothing is written to anyone's draft from here.
 */
import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { recordNutritionTemplateUse } from '../../app/(app)/nutrition-template-actions';
import type {
  PickedPlan,
  PlanPickerProps,
} from '../../lib/plan-discovery/contract';
import type { Match } from '../../lib/plan-discovery/types';
import { GOAL_WORD } from '../../lib/plan-discovery/write';
import { Editor } from './Editor';
import { firstName } from './kit';
import { Notices } from './LiveTemplates';
import { Room } from './Room';
import { say } from './say';
import { useActions, useNotices } from './use-actions';
import { readFirst, useLibrary } from './use-library';
import { useUnified } from './use-unified';
import { Window } from './Window';
import './styles';

const nobody = () => undefined;
export function PlanPicker({
  workspaceId,
  client = null,
  targets,
  draftIsEmpty,
  initialSource = 'templates',
  locale,
  phone,
  pending = false,
  onApply,
  onClose,
}: PlanPickerProps) {
  const [now] = useState(() => Date.now());
  const [first] = useState(() => readFirst(workspaceId, locale));
  const library = useLibrary(workspaceId, locale, first);
  // Already answered when it opens: the client's goal and target are the first words, and they can be changed like any others.
  const [opening] = useState(() =>
    [
      client?.goal ? GOAL_WORD[locale][client.goal] : '',
      targets
        ? locale === 'ar' && client
          ? `هدف ${firstName(client.name)}`
          : locale === 'ar'
            ? 'هدف العميل'
            : 'client target'
        : '',
    ]
      .filter(Boolean)
      .join(' '),
  );
  const d = useUnified({
    ports: library.ports,
    source: initialSource,
    locale,
    initialText: opening,
    target: targets,
    clientName: client?.name ?? null,
  });
  /*
   * The picker asked this question itself, so it only stands when a plan really answers it. Otherwise it lets go of the
   * calories first, because the nearest to the target comes first anyway, then of the goal. Until that is known the
   * window shows that it is looking, not a row of zeros. Once a word is changed by hand the question is the coach's.
   */
  const own = useRef<string | null>(opening);
  const easier = useRef([
    ...(client?.goal && targets ? [GOAL_WORD[locale][client.goal]] : []),
    '',
  ]);
  const [looking, setLooking] = useState(true);
  const { text, setText, waiting, by } = d;
  const sides = Object.values(by);
  const answered = sides.every((side) => side.status !== 'loading');
  const real = sides.some(({ answer }) =>
    answer
      ? answer.counts.matches + answer.counts.wider + answer.counts.someDays > 0
      : false,
  );
  useLayoutEffect(() => {
    if (own.current === null) return;
    const settle = () => {
      own.current = null;
      setLooking(false);
    };
    if (text !== own.current) return settle();
    if (waiting || !answered) return;
    const next = text && !real ? easier.current.shift() : undefined;
    if (next === undefined) return settle();
    own.current = next;
    setText(next);
  }, [text, real, waiting, answered, setText]);
  const seen = useMemo(
    () =>
      looking
        ? {
            ...d,
            status: 'loading' as const,
            answer: null,
            // Words it may still let go of are not shown.
            text: '',
            conditions: [],
            query: { ...d.query, parts: [] },
            by: {
              templates: { ...d.by.templates, status: 'loading' as const },
              clients: { ...d.by.clients, status: 'loading' as const },
            },
          }
        : d,
    [looking, d],
  );
  const { notice, tell, hush } = useNotices();
  const [saving, setSaving] = useState<{
    m: Match;
    from: DOMRect | null;
  } | null>(null);
  const actions = useActions({
    workspaceId,
    locale,
    library,
    tell,
    again: d.retry,
    onAssign: nobody,
  });
  const onDetails = useCallback(
    (m: Match, from: DOMRect | null) => setSaving({ m, from }),
    [],
  );
  const apply = useCallback(
    async (picked: PickedPlan) => {
      if ((await onApply(picked)) === false) return;
      for (const source of picked.sources)
        if (source.kind === 'templates')
          void recordNutritionTemplateUse({
            workspaceId,
            templateId: source.id,
            operationKey: crypto.randomUUID(),
          }).catch(nobody);
    },
    [workspaceId, onApply],
  );
  return (
    <>
      <Room
        d={seen}
        pending={pending}
        mode="lab"
        phone={phone}
        now={now}
        target={targets}
        client={client}
        draftIsEmpty={draftIsEmpty}
        examples={library.examples}
        onApply={apply}
        onClose={onClose}
        onDetails={onDetails}
      />
      {saving && (
        <Editor
          m={saving.m}
          from={saving.from}
          port={d.port}
          tags={library.ports.templates.tags}
          locale={locale}
          onClose={() => setSaving(null)}
          onSave={actions.save}
        />
      )}
      <Notices notice={notice} hush={hush} />
    </>
  );
}

/** The window the picker was approved in: it grows out of what was pressed. A host may use its own instead. */
export const PlanPickerWindow = ({
  from,
  label,
  locale,
  onClose,
  children,
}: {
  from: DOMRect | null;
  label: string;
  locale: 'ar' | 'en';
  onClose: () => void;
  children: (close: () => void) => ReactNode;
}) => (
  <Window
    from={from}
    label={label}
    close={say(locale).close}
    onClose={onClose}
    className="d3-picker"
  >
    {children}
  </Window>
);
