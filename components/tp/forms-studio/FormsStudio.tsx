'use client';

/*
 * Forms Studio (T8, D-FORMS): "one document, one side panel".
 * Library (forms + workspace-wide sending) → open a form → write it as a document. Same engine,
 * adapter and server actions as the previous console. Role-neutral: platform owner, workspace owner
 * and trainer hold the same form rights; workspace scope is enforced by the server actions.
 */
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { deriveBrand } from '../../../lib/design/color';
import { brandToCssVars } from '../../../lib/design/tokens-css';
import type { FormsSendingRulesResult } from '../../../lib/forms/sending-rules-reader';
import type {
  FormsStaffAdapter,
  FormsStaffRole,
  FormsWorkspaceBrandSource,
} from '../../../lib/forms/staff-contracts';
import type { StudioVersionReader } from '../../../lib/forms/studio-versions';
import type { CheckinConfigurationResult } from '../../../lib/progress-coaching/checkins/configuration-types';
import { StudioDelivery, type DeliveryActions } from './StudioDelivery';
import { StudioNewForm } from './StudioNewForm';
import './forms-studio.css';
import '../clients/clients.css';
import '../subscription/subscription.css';
import { Editor } from './Editor';
import './forms-studio-tp.css';
import { Library, type LibraryTab } from './Library';
import { MasterIntakePanel } from './MasterIntakePanel';
import { STUDIO_COPY } from './studio-copy';
import { useStudioSession } from './useStudioSession';

export type FormsStudioProps = {
  locale: 'en' | 'ar';
  role: Exclude<FormsStaffRole, 'sales'>;
  workspaceId: string;
  /** Workspaces the viewer may switch between; the selector shows when there is more than one. */
  workspaces?: readonly { id: string; name: string }[];
  initialTab?: LibraryTab;
  /** Where a workspace switch navigates: `${basePath}?workspace=…`. */
  basePath?: string;
  adapter: FormsStaffAdapter;
  brandSource?: FormsWorkspaceBrandSource;
  readSendingRules?: () => Promise<FormsSendingRulesResult>;
  readVersions?: StudioVersionReader;
} & DeliveryActions;

export function FormsStudio(props: FormsStudioProps) {
  return <Studio key={props.workspaceId} {...props} />;
}

function Studio({
  locale,
  role,
  workspaceId,
  workspaces = [],
  initialTab = 'templates',
  basePath = '/forms',
  adapter,
  brandSource,
  readSendingRules,
  readVersions,
  configureDelivery,
  removeDelivery,
  readWeekly,
  configureWeekly,
}: FormsStudioProps) {
  const c = STUDIO_COPY[locale];
  const router = useRouter();
  const s = useStudioSession(adapter, role);
  const [tab, setTab] = useState<LibraryTab>(initialTab);
  const [creating, setCreating] = useState(false);
  const [policies, setPolicies] = useState<FormsSendingRulesResult>();
  const [weekly, setWeekly] = useState<CheckinConfigurationResult>();
  const [brandColor, setBrandColor] = useState<string | null>(null);
  const [deliveryReload, setDeliveryReload] = useState(0);

  useEffect(() => {
    let live = true;
    readSendingRules?.()
      .then((r) => live && setPolicies(r))
      .catch(() => live && setPolicies({ status: 'unavailable' }));
    readWeekly?.()
      .then((r) => live && setWeekly(r))
      .catch(() => live && setWeekly({ status: 'unavailable' }));
    return () => {
      live = false;
    };
  }, [readSendingRules, readWeekly, deliveryReload]);

  useEffect(() => {
    let live = true;
    brandSource
      ?.resolvePublishedColor(workspaceId)
      .then((color) => live && setBrandColor(color))
      .catch(() => live && setBrandColor(null));
    return () => {
      live = false;
    };
  }, [brandSource, workspaceId]);

  const refreshDelivery = useCallback(async () => {
    setDeliveryReload((n) => n + 1);
  }, []);

  const changeTab = (next: LibraryTab) => {
    setTab(next);
    const url = new URL(window.location.href);
    url.searchParams.set('tab', next);
    window.history.replaceState(null, '', url.toString());
  };

  const weeklyId = weekly?.status === 'ok' ? weekly.current?.formId : undefined;
  const snapshot = typeof s.snapshot === 'string' ? null : s.snapshot;

  const content = s.form ? (
    <Editor
      locale={locale}
      workspaceId={workspaceId}
      readVersions={readVersions}
      configureDelivery={configureDelivery}
      removeDelivery={removeDelivery}
      readWeekly={readWeekly}
      configureWeekly={configureWeekly}
      c={c}
      session={s}
      weeklyId={weeklyId}
      policies={policies}
      weekly={weekly}
      refreshDelivery={refreshDelivery}
    />
  ) : (
    <Library
      locale={locale}
      c={c}
      session={s}
      tab={tab}
      onTab={changeTab}
      weeklyId={weeklyId}
      policies={policies}
      workspaces={workspaces}
      workspaceId={workspaceId}
      onWorkspace={(id) => {
        if (id !== workspaceId)
          router.push(`${basePath}?workspace=${encodeURIComponent(id)}`);
      }}
      onNew={() => setCreating(true)}
      master={role === 'po' ? <MasterIntakePanel locale={locale} /> : undefined}
      sending={
        s.snapshot === 'loading' ? (
          <div className="tfs-card tfs-skel" aria-busy="true" />
        ) : (
          <>
            {s.snapshot === 'error' ? (
              <div className="tfs-issue" role="alert">
                <span>{c.loadError}</span>
                <button
                  type="button"
                  className="tp-sub-btn"
                  data-variant="secondary"
                  onClick={s.refresh}
                >
                  {c.retry}
                </button>
              </div>
            ) : null}
            {configureDelivery ? (
              // The saved rules are read separately, so a failed form list never hides them.
              <StudioDelivery
                locale={locale}
                workspaceId={workspaceId}
                forms={snapshot?.forms ?? []}
                defaultId={snapshot?.defaultOnboardingFormId ?? null}
                policies={policies}
                weekly={weekly}
                actions={{
                  configureDelivery,
                  removeDelivery,
                  readWeekly,
                  configureWeekly,
                }}
                refresh={refreshDelivery}
              />
            ) : (
              <p className="tfs-panel-empty">{c.sendingUnavailable}</p>
            )}
          </>
        )
      }
    />
  );

  const body = (
    <>
      {content}
      <StudioNewForm
        locale={locale}
        forms={snapshot?.forms ?? []}
        open={creating && !s.form}
        busy={s.busy}
        close={() => setCreating(false)}
        create={async (title, sourceId) => {
          await s.create(
            title,
            {
              en: STUDIO_COPY.en.firstSection,
              ar: STUDIO_COPY.ar.firstSection,
            },
            sourceId,
          );
          setCreating(false);
        }}
      />
    </>
  );

  // What BrandScope renders, on a wrapper that is always there: the colour arrives after the first
  // paint and must not remount the editor.
  return (
    <div
      data-brand-scope={brandColor ? '' : undefined}
      style={
        brandColor
          ? (brandToCssVars(deriveBrand(brandColor)) as CSSProperties)
          : undefined
      }
    >
      {body}
    </div>
  );
}
