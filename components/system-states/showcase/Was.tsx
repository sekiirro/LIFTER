'use client';

/** Today's states as they are, for the comparison. */
import { OwnerHomeEmpty } from '../../home/OwnerHomeEmpty';
import { RouteLoading } from '../../shell/wo/RouteLoading';
import {
  FetchError,
  GhostNotFound,
  PermissionDenied,
} from '../../shell/wo/states';
import { useShellCopy } from '../../shell/wo/hooks';
import { Button } from '../../ui/Button';
import type { Scene } from './SampleStates';

export function Was({ scene }: { scene: Scene }) {
  const { m, locale } = useShellCopy();
  if (scene === 'root') return <GhostNotFound fullScreen />;
  if (scene === 'lost') return <GhostNotFound />;
  if (scene === 'denied') return <PermissionDenied />;
  if (scene === 'failed') return <FetchError retry={() => {}} />;
  if (scene === 'waiting') return <RouteLoading />;
  if (scene === 'none') return <OwnerHomeEmpty />;
  if (scene === 'empty')
    return (
      <GhostNotFound
        empty={{
          title: locale === 'ar' ? 'مفيش متابعات لسه' : 'No check-ins yet',
          description:
            locale === 'ar'
              ? 'أول متابعة هتظهر هنا.'
              : 'The first check-in will show here.',
        }}
      />
    );
  return (
    <main className="mx-auto grid min-h-screen max-w-2xl content-center gap-4 px-6 py-12">
      <h1 className="m-0 text-title-1 font-bold text-label">
        {m['workspace.suspended.title']}
      </h1>
      <p className="m-0 text-body text-label-secondary">
        {m['workspace.suspended.body']}
      </p>
      <form>
        <Button type="button" variant="secondary">
          {m['auth.signOut']}
        </Button>
      </form>
    </main>
  );
}
