'use client';

/*
 * P18W workspace switcher for /branding (C42 select). Behaviour kept from the F14 switcher (FR-015): the target
 * workspace's draft is read first, late responses are discarded, a failed read keeps the current workspace and offers a retry.
 */
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { hasWorkspaceDraftResponse } from '../../lib/branding/workspace-response';
import type { Locale } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import { Button } from '../ds/Button';
import { Bidi } from '../ui/Bidi';
import { Select } from '../ui/Select';

export function BrandingWorkspaceSwitcher({
  locale,
  selected,
  workspaces,
}: {
  locale: Locale;
  selected: string;
  workspaces: { id: string; name: string }[];
}) {
  const router = useRouter();
  const m = getMessages(locale);
  const requestId = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const lastRequested = useRef(selected);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [requested, setRequested] = useState(selected);

  async function switchWorkspace(workspaceId: string) {
    lastRequested.current = workspaceId;
    controller.current?.abort();
    const current = ++requestId.current;
    const next = new AbortController();
    controller.current = next;
    setPending(true);
    setFailed(false);
    try {
      const response = await fetch(
        `/api/branding/draft?workspace=${encodeURIComponent(workspaceId)}`,
        { signal: next.signal, cache: 'no-store' },
      );
      const draft: unknown = await response.json();
      if (current !== requestId.current || next.signal.aborted) return;
      if (!response.ok || !hasWorkspaceDraftResponse(draft, workspaceId)) {
        setFailed(true);
        setPending(false);
        setRequested(selected);
        return;
      }
      setRequested(workspaceId);
      setPending(false);
      router.replace(`/branding?workspace=${encodeURIComponent(workspaceId)}`);
      router.refresh();
    } catch {
      if (next.signal.aborted || current !== requestId.current) return;
      setFailed(true);
      setPending(false);
      setRequested(selected);
    }
  }

  return (
    <div className="grid max-w-sm gap-1.5" data-workspace-switcher="">
      <Select
        id="branding-workspace"
        label={m['s93.set.switchLabel']}
        closeLabel={m['auth.close']}
        dir={locale === 'ar' ? 'rtl' : 'ltr'}
        value={requested}
        describedBy={failed ? 'branding-workspace-error' : undefined}
        invalid={failed}
        onChange={(next) => {
          setRequested(next);
          void switchWorkspace(next);
        }}
        data={workspaces.map((workspace) => ({
          value: workspace.id,
          label: workspace.name,
          labelNode: <Bidi>{workspace.name}</Bidi>,
        }))}
      />
      {pending ? (
        <p role="status" className="m-0 text-footnote text-label-secondary">
          {m['s93.set.switching']}
        </p>
      ) : null}
      {failed ? (
        <div className="flex flex-wrap items-center gap-2">
          <p
            id="branding-workspace-error"
            role="alert"
            className="m-0 text-footnote text-[var(--sys-red-text)]"
          >
            {m['s93.set.unavailable']}
          </p>
          <Button
            variant="gray"
            size="md"
            disabled={pending}
            onClick={() => void switchWorkspace(lastRequested.current)}
          >
            {m['s93.set.retry']}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
