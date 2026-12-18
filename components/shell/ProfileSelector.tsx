'use client';

// 21st @ravikatiyar162 Profile Selector, adapted to the authorized workspace list.
import { useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { Check, ChevronDown, Plus } from 'lucide-react';
import { cn } from '../../lib/utils';
import type { Messages } from '../../lib/i18n';
import MorphingPageDots from '../ui/MorphingPageDots';

const PROFILES_PER_PAGE = 4;

export type WorkspaceOption = { id: string; label: string };

function initials(label: string) {
  return label
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0])
    .join('');
}

export function ProfileSelector({
  title,
  emptyLabel,
  profiles,
  activeId,
  onProfileSelect,
  messages,
  create,
  triggerTitle,
}: {
  title: string;
  emptyLabel: string;
  profiles: readonly WorkspaceOption[];
  activeId?: string;
  onProfileSelect: (id: string) => void;
  messages: Messages;
  create?: { label: string; onSelect: () => void };
  triggerTitle?: string;
}) {
  const [open, setOpen] = useState(false);
  const [requestedPage, setPage] = useState(0);
  const selected = profiles.find(({ id }) => id === activeId);
  const pages = Math.ceil(profiles.length / PROFILES_PER_PAGE);
  const page = Math.max(0, Math.min(pages - 1, requestedPage));
  const first = page * PROFILES_PER_PAGE;
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (next)
          setPage(
            Math.max(
              0,
              Math.floor(
                profiles.findIndex(({ id }) => id === activeId) /
                  PROFILES_PER_PAGE,
              ),
            ),
          );
        setOpen(next);
      }}
    >
      <Popover.Trigger
        title={triggerTitle}
        aria-label={
          selected
            ? `${title} · ${initials(selected.label)} ${selected.label}`
            : `${title}, ${emptyLabel}`
        }
        className="flex min-h-11 min-w-11 max-w-full items-center gap-2 rounded-xl border-0 bg-transparent px-1 text-foreground hover:bg-muted"
      >
        <span
          className="grid size-8 shrink-0 place-items-center rounded-full bg-muted type-meta font-bold"
          aria-hidden
        >
          {selected ? initials(selected.label) : '—'}
        </span>{' '}
        <bdi className="hidden truncate text-sm font-semibold sm:block">
          {selected?.label ?? emptyLabel}
        </bdi>
        <ChevronDown
          size={15}
          className="hidden shrink-0 sm:block"
          aria-hidden
        />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          data-lifter-brand
          aria-label={title}
          align="start"
          sideOffset={10}
          collisionPadding={12}
          className="ui-glass ui-popover z-40 w-80 max-w-[var(--radix-popover-content-available-width)] rounded-2xl p-4 text-foreground"
        >
          <p className="mb-3 type-body font-semibold">{title}</p>
          {profiles.length === 0 && (
            <p className="type-body text-muted-foreground">{emptyLabel}</p>
          )}
          <div className="grid max-h-[min(50dvh,20rem)] grid-cols-2 gap-2 overflow-auto">
            {profiles.slice(first, first + PROFILES_PER_PAGE).map((profile) => (
              <button
                type="button"
                key={profile.id}
                aria-current={profile.id === activeId ? 'true' : undefined}
                onClick={() => {
                  onProfileSelect(profile.id);
                  setOpen(false);
                }}
                className="group flex min-h-11 min-w-0 flex-col items-center gap-1 rounded-xl border-0 bg-transparent p-2 text-center text-foreground"
              >
                <span
                  className={cn(
                    'relative grid size-14 place-items-center rounded-full border border-input bg-muted text-lg font-semibold transition-transform duration-200 motion-safe:group-hover:-translate-y-1',
                    profile.id === activeId &&
                      'bg-primary text-primary-foreground',
                  )}
                >
                  <span aria-hidden>{initials(profile.label)}</span>
                  {profile.id === activeId && (
                    <Check
                      size={14}
                      aria-hidden
                      className="absolute end-1 top-1"
                    />
                  )}
                </span>
                <bdi className="max-w-full break-words text-sm">
                  {profile.label}
                </bdi>
              </button>
            ))}
            {create && (
              <button
                type="button"
                onClick={create.onSelect}
                className="flex min-h-11 flex-col items-center gap-1 rounded-xl border-0 bg-transparent p-2 text-foreground"
              >
                <span className="grid size-14 place-items-center rounded-full border border-input bg-muted">
                  <Plus size={20} aria-hidden />
                </span>
                {create.label}
              </button>
            )}
          </div>
          <MorphingPageDots
            label={messages['wo.workspacePages']}
            page={page}
            total={pages}
            onPageChange={setPage}
            previousLabel={messages['staff.clientDirectory.previousPage']}
            nextLabel={messages['staff.clientDirectory.nextPage']}
            pageLabel={(number) => `${messages['wo.page']} ${number}`}
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
