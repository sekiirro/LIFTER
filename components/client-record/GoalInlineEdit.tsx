'use client';

/*
 * C22 0xUrvish inline-edit + C41 ddoemonn loading-button (R1/S09), Commit B.
 * Upstream C22: components/vendor/0xUrvish__inline-edit/commit-a/upstream/uselayouts/inline-edit.tsx
 * Upstream C41: components/vendor/ddoemonn__loading-button/commit-a/upstream/src/components/ui/loading-button.tsx
 * Kept: capsule container (borderRadius 60) with layout animation, read-only display -> editable select,
 * pen <-> C41 commit control swapping with spring x:50 / bounce 0.1, focus ring while editing.
 * Fixed (R1/S09): C41 ActionButton as commit control/pending state, Escape to cancel + revert,
 * focus restoration to Edit button on Escape and save completion.
 */
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Check, Pencil } from 'lucide-react';
import { useActionState, useEffect, useId, useRef, useState } from 'react';
import { GOAL_TYPES, type GoalType } from '../../lib/leaderboard/goals';
import type { GoalTypeUpdateStatus } from '../../lib/leaderboard/client-goal-view';
import { ActionButton, type ActionStatus } from './ActionButton';
import styles from './goal-inline-edit.module.css';

type ActionState = { status: GoalTypeUpdateStatus | 'idle' };

export type GoalInlineMessages = {
  goalType: string;
  goalTypes: Record<GoalType, string>;
  notSet: string;
  edit: string;
  save: string;
  saving: string;
  saved: string;
  failed: string;
};

export function GoalInlineEdit({
  action,
  workspaceId,
  clientId,
  goalType,
  messages,
  rtl = false,
}: {
  rtl?: boolean;
  action: (previous: ActionState, formData: FormData) => Promise<ActionState>;
  workspaceId: string;
  clientId: string;
  goalType: GoalType | null;
  messages: GoalInlineMessages;
}) {
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState<string>(goalType ?? '');
  const shouldRestoreFocus = useRef(false);
  const editBtnRef = useRef<HTMLButtonElement>(null);
  const selectRef = useRef<HTMLSelectElement>(null);

  const [state, formAction, pending] = useActionState(
    async (previous: ActionState, formData: FormData) => {
      const next = await action(previous, formData);
      if (next.status === 'updated' || next.status === 'unchanged') {
        shouldRestoreFocus.current = true;
        setEditing(false);
      }
      return next;
    },
    { status: 'idle' } satisfies ActionState,
  );

  const reduced = useReducedMotion();
  const id = useId();
  const done = state.status === 'updated' || state.status === 'unchanged';
  const failed = state.status !== 'idle' && !done;

  useEffect(() => {
    if (editing) {
      selectRef.current?.focus();
    } else if (shouldRestoreFocus.current) {
      shouldRestoreFocus.current = false;
      requestAnimationFrame(() => editBtnRef.current?.focus());
    }
  }, [editing]);

  const cancelEdit = () => {
    if (pending) return;
    setSelected(goalType ?? '');
    shouldRestoreFocus.current = true;
    setEditing(false);
  };

  const spring = reduced
    ? { duration: 0 }
    : ({ type: 'spring', bounce: 0.1 } as const);
  const slide = rtl ? -50 : 50;
  const label = goalType ? messages.goalTypes[goalType] : messages.notSet;
  const buttonStatus: ActionStatus = pending
    ? 'pending'
    : failed
      ? 'error'
      : 'idle';

  return (
    <form
      action={formAction}
      className={styles.form}
      onKeyDown={(event) => {
        if (editing && event.key === 'Escape') {
          event.preventDefault();
          cancelEdit();
        }
      }}
    >
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <input type="hidden" name="clientId" value={clientId} />
      <motion.div
        layout
        className={styles.pill}
        data-editing={editing || undefined}
        style={{ borderRadius: 60 }}
      >
        {editing ? (
          <select
            ref={selectRef}
            id={id}
            name="goalType"
            aria-label={messages.goalType}
            className={styles.field}
            value={selected}
            disabled={pending}
            onChange={(event) => setSelected(event.target.value)}
          >
            {goalType === null && <option value="">{messages.notSet}</option>}
            {GOAL_TYPES.map((type) => (
              <option key={type} value={type}>
                {messages.goalTypes[type]}
              </option>
            ))}
          </select>
        ) : (
          <span
            className={styles.value}
            data-empty={goalType === null || undefined}
          >
            {label}
          </span>
        )}
        <AnimatePresence initial={false}>
          {!editing ? (
            <motion.button
              ref={editBtnRef}
              key="pen"
              type="button"
              layout="position"
              className={styles.round}
              aria-label={`${messages.edit}: ${messages.goalType}`}
              initial={{ x: slide }}
              animate={{ x: 0 }}
              exit={{ x: slide }}
              transition={spring}
              onClick={() => {
                setSelected(goalType ?? '');
                setEditing(true);
              }}
            >
              <Pencil size={16} aria-hidden />
            </motion.button>
          ) : (
            <motion.div
              key="check"
              layout="position"
              className={styles.commitWrap}
              initial={{ x: slide }}
              animate={{ x: 0 }}
              exit={{ x: slide }}
              transition={spring}
            >
              <ActionButton
                type="submit"
                tone="filled"
                status={buttonStatus}
                pendingLabel={messages.saving}
                successLabel={messages.saved}
                errorLabel={messages.failed}
                disabled={pending || !selected}
                aria-label={pending ? messages.saving : messages.save}
                className={styles.commitBtn}
                icon={<Check size={14} aria-hidden />}
              >
                {messages.save}
              </ActionButton>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
      <span
        role="status"
        aria-live="polite"
        className={state.status === 'idle' || done ? 'sr-only' : styles.error}
      >
        {done ? messages.saved : state.status === 'idle' ? '' : messages.failed}
      </span>
    </form>
  );
}
