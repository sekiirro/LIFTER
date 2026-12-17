'use client';

import { Check, Pencil, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

export function InlineEdit({
  value,
  onSave,
  label,
  editLabel = 'Edit',
  saveLabel = 'Save',
  cancelLabel = 'Cancel',
  placeholder,
  className = '',
  onSaveError,
}: {
  value: string;
  onSave: (value: string) => void | Promise<void>;
  label: string;
  editLabel?: string;
  saveLabel?: string;
  cancelLabel?: string;
  placeholder?: string;
  className?: string;
  onSaveError?: (error: unknown) => void;
}) {
  const id = useId();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (editing) {
      input.current?.focus();
      input.current?.select();
    }
  }, [editing]);
  const cancel = () => {
    setDraft(value);
    setEditing(false);
    requestAnimationFrame(() => editButton.current?.focus());
  };
  const save = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await onSave(draft);
      setEditing(false);
      requestAnimationFrame(() => editButton.current?.focus());
    } catch (error) {
      onSaveError?.(error);
    } finally {
      setSaving(false);
    }
  };
  return (
    <div
      className={`flex min-h-12 min-w-0 items-center gap-2 rounded-full border border-border bg-card px-3 shadow-sm focus-within:ring-2 focus-within:ring-ring ${className}`}
      dir="auto"
      data-inline-edit
    >
      <label
        className="sr-only"
        htmlFor={`inline-edit-${label.replace(/\s+/g, '-')}`}
      >
        {label}
      </label>
      <input
        id={id}
        ref={input}
        className="min-w-0 flex-1 border-0 bg-transparent px-1 text-sm text-foreground outline-none read-only:text-muted-foreground"
        value={editing ? draft : value}
        readOnly={!editing}
        placeholder={placeholder}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && editing) {
            event.preventDefault();
            cancel();
          }
          if (event.key === 'Enter' && editing) {
            event.preventDefault();
            void save();
          }
        }}
        aria-label={label}
        aria-readonly={!editing}
      />
      {editing ? (
        <>
          <button
            type="button"
            className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            aria-label={saveLabel}
            onClick={() => void save()}
            disabled={saving}
          >
            <Check size={17} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            aria-label={cancelLabel}
            onClick={cancel}
            disabled={saving}
          >
            <X size={17} aria-hidden="true" />
          </button>
        </>
      ) : (
        <button
          ref={editButton}
          type="button"
          className="grid size-9 shrink-0 place-items-center rounded-full border border-border bg-card text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          aria-label={editLabel}
          onClick={() => {
            setDraft(value);
            setEditing(true);
          }}
        >
          <Pencil size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
