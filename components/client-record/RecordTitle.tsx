'use client';

/*
 * S22: Script-isolated client name with local expand/collapse for long mixed-script names
 * so the distinguishing suffix is always readable without leaving the current section.
 */
import { useState } from 'react';

export function RecordTitle({
  firstName,
  lastName,
  fallback,
  showFullLabel,
  hideFullLabel,
}: {
  firstName?: string | null;
  lastName?: string | null;
  fallback: string;
  showFullLabel: string;
  hideFullLabel: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const first = firstName?.trim() || null;
  const last = lastName?.trim() || null;
  const fullText = [first, last].filter(Boolean).join(' ') || fallback;
  const isLong = fullText.length > 36;

  return (
    <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
      <h1
        className={`m-0 min-w-0 break-words text-title-1 font-bold text-label ${
          !expanded && isLong ? 'line-clamp-2' : ''
        }`}
      >
        {first && last ? (
          <>
            <bdi>{first}</bdi> <bdi>{last}</bdi>
          </>
        ) : (
          <bdi>{fullText}</bdi>
        )}
      </h1>
      {isLong && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="cursor-pointer border-0 bg-transparent p-0 text-footnote font-medium text-[var(--tint-text)] underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-ring"
        >
          {expanded ? hideFullLabel : showFullLabel}
        </button>
      )}
    </div>
  );
}
