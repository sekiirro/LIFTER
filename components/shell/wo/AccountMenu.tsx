'use client';

/*
 * Account footer: C42 profile dropdown (kokonutd) structure adapted: trigger row (avatar, name,
 * email, chevron) opens an account popover (identity, Settings, Sign out). Real sign-out via the
 * existing server action. Glass/blur removed; Apple tokens; icon rail shows the avatar only.
 */
import { ChevronsUpDown, LogOut, Settings2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import { signOut } from '../../../app/(app)/actions';
import { clearPendingClientNotes } from '../../auth/SignOutForm';
import { useSignOutQuestion } from '../../auth/useSignOutQuestion';
import { Popover, PopoverContent, PopoverTrigger } from '../../ds/Overlays';
import { useSidebar } from '../../animate-ui/sidebar';
import { ownerHref } from '../owner-navigation';
import { NewsCount, NewsEntry } from '../../releases/whats-new/Entry';
import { useShellCopy } from './hooks';
import { clearAllPaletteRecents } from './palette-recents';
import { initialsOf, type ShellProfile } from './types';

export function AccountMenu({
  profile,
  workspaceId,
  settingsHref,
}: {
  profile: ShellProfile;
  workspaceId?: string;
  /** Role-aware settings destination (Trainer Portal); defaults to the owner settings route. */
  /** null hides Settings (roles without a settings page, e.g. Trainer). */
  settingsHref?: string | null;
}) {
  const { m, s, locale } = useShellCopy();
  const { isMobile } = useSidebar();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);
  const { ask, question } = useSignOutQuestion();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);

  const signOutNow = () => {
    if (pending) return;
    setFailed(false);
    ask(go);
  };
  const go = () =>
    startTransition(async () => {
      try {
        if (!(await signOut())) {
          setFailed(true);
          return;
        }
        clearPendingClientNotes();
        clearAllPaletteRecents();
        router.replace('/login');
      } catch {
        setFailed(true);
      }
    });

  return (
    <>
      {question}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            ref={trigger}
            data-profile-trigger
            className="flex min-h-11 w-full min-w-0 items-center gap-2 rounded-lg px-2 text-start text-label transition-colors hover:bg-sidebar-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-tint data-[state=open]:bg-sidebar-accent group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0 md:min-h-12"
          >
            <span className="relative shrink-0">
              <span
                aria-hidden
                className="grid size-8 place-items-center rounded-full bg-fill-secondary text-footnote font-semibold text-label"
              >
                <bdi>{initialsOf(profile.name) || '•'}</bdi>
              </span>
              <NewsCount className="wn-on-corner" />
            </span>
            <span
              data-profile-copy
              className="grid min-w-0 flex-1 text-start leading-tight group-data-[collapsible=icon]:hidden"
            >
              <bdi className="truncate text-subheadline font-medium">
                {profile.name}
              </bdi>
              {profile.email ? (
                <bdi
                  title={profile.email}
                  className="truncate text-caption-1 text-label-secondary"
                >
                  {profile.email}
                </bdi>
              ) : null}
            </span>
            <span className="sr-only">
              <span className="hidden group-data-[collapsible=icon]:inline">
                {profile.name}
                {profile.email ? ` ${profile.email}` : ''}{' '}
              </span>
              — {s.accountMenu}
            </span>
            <ChevronsUpDown
              className="size-4 shrink-0 text-label-secondary group-data-[collapsible=icon]:hidden"
              aria-hidden
            />
          </button>
        </PopoverTrigger>
        <PopoverContent
          aria-label={s.accountMenu}
          side={isMobile ? 'top' : locale === 'ar' ? 'left' : 'right'}
          align="end"
          className="w-64 p-1"
        >
          <div className="min-w-0 px-2.5 py-2">
            <bdi className="block truncate text-subheadline font-semibold">
              {profile.name}
            </bdi>
            {profile.email ? (
              <bdi
                title={profile.email}
                className="block truncate text-footnote text-label-secondary"
              >
                {profile.email}
              </bdi>
            ) : null}
          </div>
          <div className="mt-1 pt-1">
            <NewsEntry
              size={16}
              from={() => trigger.current}
              onOpen={() => setOpen(false)}
              className="flex min-h-[var(--control-xl)] w-full items-center gap-2 rounded-md px-2.5 text-start text-subheadline hover:bg-fill-tertiary"
            />
            {settingsHref === null ? null : (
              <Link
                href={settingsHref ?? ownerHref('settings', workspaceId)}
                onClick={() => setOpen(false)}
                className="flex min-h-[var(--control-xl)] items-center gap-2 rounded-md px-2.5 text-subheadline hover:bg-fill-tertiary"
              >
                <Settings2 className="size-4" aria-hidden />
                {m['settings.title']}
              </Link>
            )}
            <button
              type="button"
              onClick={signOutNow}
              disabled={pending}
              className="flex min-h-[var(--control-xl)] w-full items-center gap-2 rounded-md px-2.5 text-start text-subheadline text-red-text hover:bg-fill-tertiary disabled:opacity-40"
            >
              <LogOut className="size-4" aria-hidden />
              {pending ? m['button.loading'] : m['auth.signOut']}
            </button>
            {failed ? (
              <p
                role="alert"
                className="m-0 px-2.5 py-1 text-footnote text-red-text"
              >
                {m['states.error.description']}
              </p>
            ) : null}
          </div>
        </PopoverContent>
      </Popover>
    </>
  );
}
