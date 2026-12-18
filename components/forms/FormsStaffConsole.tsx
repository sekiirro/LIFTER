'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BrandScope } from '../ui/BrandScope';
import { Button } from '../ui/Button';
import { ErrorState, Skeleton } from '../ui/States';
import { TabPanel, Tabs } from '../ui/InteractiveControls';
import { Select } from '../ui/Select';
import type { Locale } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import { canManageWorkspaceForms } from '../../lib/forms/staff-policy';
import type {
  FormsStaffAdapter,
  FormsStaffRole,
  FormsStaffSnapshot,
  FormsWorkspaceBrandSource,
  StaffFormDraft,
} from '../../lib/forms/staff-contracts';
import { FormBuilder } from './FormBuilder';
import { FormsSendingRulesUnavailable } from './FormsSendingRulesUnavailable';
import { StaffIntake } from './StaffIntake';
import { StaffSlaAlerts } from './StaffSlaAlerts';
import styles from './StaffForms.module.css';

type StaffView = 'builder' | 'intake' | 'alerts';
type FormsTab = 'templates' | 'rules';

function blankDraft(id: string): StaffFormDraft {
  return {
    id,
    title: { en: '', ar: '' },
    sections: [],
    questions: [],
    deadlineDays: 3,
    status: 'draft',
    revision: 0,
  };
}

export function FormsStaffConsole({
  locale,
  adapter,
  brandSource,
  workspaceId = 'showcase-workspace',
  workspaces = [],
  actorRole,
  initialTab = 'templates',
  demo = true,
}: {
  locale: Locale;
  adapter: FormsStaffAdapter;
  brandSource: FormsWorkspaceBrandSource;
  workspaceId?: string;
  workspaces?: readonly { id: string; name: string }[];
  actorRole?: FormsStaffRole;
  initialTab?: FormsTab;
  demo?: boolean;
}) {
  const router = useRouter();
  const messages = getMessages(locale);
  const [snapshot, setSnapshot] = useState<FormsStaffSnapshot | null>(null);
  const [brandColor, setBrandColor] = useState<string | null>(null);
  const [view, setView] = useState<StaffView>('builder');
  const [activeTab, setActiveTab] = useState<FormsTab>(initialTab);
  const [role, setRole] = useState<FormsStaffRole>(actorRole ?? 'trainer');
  const [form, setForm] = useState<StaffFormDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloadCount, setReloadCount] = useState(0);
  const forms = snapshot?.forms ?? [];
  const activeForm = form ?? null;
  const canManage = canManageWorkspaceForms(role);
  const fallbackError = messages['states.error.description'];

  function actionError(status: string) {
    if (!demo && ['forbidden', 'missing', 'unavailable'].includes(status))
      return fallbackError;
    return (
      messages[`forms.staffResult.${status}` as keyof typeof messages] ??
      fallbackError
    );
  }

  function thrownActionError() {
    return demo ? messages['forms.staffResult.missing'] : fallbackError;
  }

  useEffect(() => {
    let active = true;
    Promise.all([
      adapter.load(),
      brandSource.resolvePublishedColor(workspaceId),
    ])
      .then(([loaded, color]) => {
        if (!active) return;
        setLoadFailed(false);
        setSnapshot(loaded);
        setForm(
          loaded.forms.find(
            (item) => item.id === loaded.defaultOnboardingFormId,
          ) ?? null,
        );
        setBrandColor(color);
      })
      .catch(() => {
        if (active) setLoadFailed(true);
      });
    return () => {
      active = false;
    };
  }, [adapter, brandSource, workspaceId, reloadCount]);

  function handleTabChange(next: string) {
    const nextTab: FormsTab = next === 'rules' ? 'rules' : 'templates';
    setActiveTab(nextTab);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', nextTab);
      window.history.replaceState(null, '', url.toString());
    }
  }

  const policies = useMemo(
    () => [
      {
        id: 'builder' as const,
        label: messages['forms.staffBuilder'],
      },
      {
        id: 'intake' as const,
        label: messages['forms.staffIntake'],
      },
      {
        id: 'alerts' as const,
        label: messages['forms.staffSlaAlerts'],
      },
    ],
    [messages],
  );

  function acceptResult(
    result: Awaited<ReturnType<FormsStaffAdapter['saveDraft']>>,
    success: string,
  ) {
    if (result.status !== 'ok') {
      setIssue(actionError(result.status));
      setStatusMessage('');
      return null;
    }
    setIssue('');
    setStatusMessage(success);
    setForm(result.form);
    setSnapshot((current) => ({
      forms: [
        ...(current?.forms.filter((item) => item.id !== result.form.id) ?? []),
        result.form,
      ],
      assignments: current?.assignments ?? [],
      defaultOnboardingFormId: current?.defaultOnboardingFormId ?? null,
      defaultConfigurationError: current?.defaultConfigurationError ?? false,
    }));
    return result.form;
  }

  async function saveDraft() {
    if (!form) return;
    setBusy(true);
    setIssue('');
    try {
      const result = await adapter.saveDraft(role, form);
      acceptResult(result, messages['forms.staffSaved']);
    } catch {
      setIssue(thrownActionError());
      setStatusMessage('');
    } finally {
      setBusy(false);
    }
  }

  async function publish() {
    if (!form) return;
    setBusy(true);
    setIssue('');
    try {
      const saved = await adapter.saveDraft(role, form);
      if (saved.status !== 'ok') {
        acceptResult(saved, '');
        return;
      }
      acceptResult(saved, '');
      const published = await adapter.publish(role, saved.form.id);
      acceptResult(published, messages['forms.staffPublished']);
    } catch {
      setIssue(thrownActionError());
      setStatusMessage('');
    } finally {
      setBusy(false);
    }
  }

  async function retire() {
    if (!form) return;
    setBusy(true);
    setIssue('');
    try {
      acceptResult(
        await adapter.retire(role, form.id),
        messages['forms.staffRetired'],
      );
    } catch {
      setIssue(thrownActionError());
      setStatusMessage('');
    } finally {
      setBusy(false);
    }
  }

  async function copy(formId: string) {
    setBusy(true);
    setIssue('');
    try {
      const result = await adapter.copy(role, formId);
      const copied = acceptResult(result, messages['forms.staffCopied']);
      if (copied) setView('builder');
    } catch {
      setIssue(thrownActionError());
      setStatusMessage('');
    } finally {
      setBusy(false);
    }
  }

  async function selectDefaultOnboardingForm(formId: string) {
    setBusy(true);
    setIssue('');
    try {
      const result = await adapter.selectDefaultOnboardingForm(role, formId);
      if (result.status !== 'ok') {
        const messageStatus =
          result.status === 'unavailable' ? 'missing' : result.status;
        setIssue(actionError(messageStatus));
        setStatusMessage('');
      } else {
        setSnapshot((current) =>
          current
            ? {
                ...current,
                defaultOnboardingFormId: formId,
                defaultConfigurationError: false,
              }
            : current,
        );
        setStatusMessage(messages['forms.staffSaved']);
      }
    } catch {
      setIssue(thrownActionError());
      setStatusMessage('');
    } finally {
      setBusy(false);
    }
  }

  async function create() {
    if (!canManage) {
      setIssue(messages['forms.staffSalesDenied']);
      return;
    }
    const next = blankDraft(
      demo ? `mock-form-${Date.now()}` : globalThis.crypto.randomUUID(),
    );
    setForm(next);
    setIssue('');
    setStatusMessage('');
  }

  if (snapshot === null && !loadFailed) {
    return (
      <main className={styles.main} aria-busy="true">
        <h1>{messages['forms.staffTitle']}</h1>
        <p role="status">
          {demo ? messages['forms.staffLoading'] : messages['forms.loading']}
        </p>
      </main>
    );
  }

  const content = (
    <main className={styles.main}>
      <header className={styles.pageHeader}>
        <div>
          <h1>{messages['forms.staffTitle']}</h1>
          {demo && <p>{messages['forms.staffDescription']}</p>}
        </div>
        {demo && (
          <label className={styles.roleField}>
            <span>{messages['forms.staffPreviewRole']}</span>
            <div className="min-w-[11rem]">
              <Select
                label={messages['forms.staffPreviewRole']}
                closeLabel={messages['auth.close']}
                dir={locale === 'ar' ? 'rtl' : 'ltr'}
                value={role}
                onChange={(next) => {
                  setRole(next as FormsStaffRole);
                  setIssue('');
                }}
                data={(['po', 'wo', 'trainer', 'sales'] as const).map(
                  (item) => ({
                    value: item,
                    label: messages[`forms.staffRole.${item}`],
                  }),
                )}
              />
            </div>
          </label>
        )}
      </header>

      {!demo && workspaces.length > 1 && (
        <div className="max-w-sm">
          <Select
            label={messages['packages.workspace']}
            closeLabel={messages['auth.close']}
            dir={locale === 'ar' ? 'rtl' : 'ltr'}
            value={workspaceId}
            onChange={(next) =>
              router.push(`/forms?workspace=${encodeURIComponent(next)}`)
            }
            data={workspaces.map((workspace) => ({
              value: workspace.id,
              label: workspace.name,
            }))}
          />
        </div>
      )}

      {demo && (
        <p className={styles.previewNotice} role="note">
          {messages['forms.staffMockPreview']}
        </p>
      )}

      {snapshot?.defaultConfigurationError && (
        <p className={styles.error} role="alert">
          {messages['forms.staffDefaultConfigurationError']}
        </p>
      )}

      {demo && (
        <div
          className={styles.viewPicker}
          role="group"
          aria-label={messages['forms.staffViews']}
        >
          {policies.map((item) => (
            <Button
              key={item.id}
              variant="secondary"
              className={view === item.id ? styles.activeView : undefined}
              aria-pressed={view === item.id}
              onClick={() => {
                setView(item.id);
                setIssue('');
                setStatusMessage('');
              }}
            >
              {item.label}
            </Button>
          ))}
        </div>
      )}

      {loadFailed ? (
        <ErrorState
          title={messages['states.error.title']}
          description={demo ? messages['forms.staffLoadFailed'] : fallbackError}
          onRetry={() => {
            setLoadFailed(false);
            setReloadCount((c) => c + 1);
          }}
          retryLabel={messages['states.retry']}
        />
      ) : !demo && snapshot === null ? (
        <div aria-busy="true" className="space-y-4">
          <Skeleton shape="card" />
          <Skeleton shape="text" lines={3} />
        </div>
      ) : !demo ? (
        <Tabs
          label={messages['forms.tabs.label']}
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          value={activeTab}
          onValueChange={handleTabChange}
          options={[
            { value: 'templates', label: messages['forms.tabs.templates'] },
            { value: 'rules', label: messages['forms.tabs.rules'] },
          ]}
        >
          <TabPanel value="templates" className="pt-4">
            <FormBuilder
              locale={locale}
              actorRole={role}
              form={activeForm}
              allForms={forms}
              defaultOnboardingFormId={
                snapshot?.defaultOnboardingFormId ?? null
              }
              busy={busy}
              issue={issue}
              statusMessage={statusMessage}
              onChange={setForm}
              onCreate={() => void create()}
              onSelectForm={setForm}
              onSetDefaultOnboardingForm={(formId) =>
                void selectDefaultOnboardingForm(formId)
              }
              onSave={() => void saveDraft()}
              onPublish={() => void publish()}
              onRetire={() => void retire()}
              onCopy={(formId) => void copy(formId)}
              onIssue={setIssue}
            />
          </TabPanel>
          <TabPanel value="rules" className="pt-4">
            <FormsSendingRulesUnavailable
              locale={locale}
              onOpenTemplates={() => handleTabChange('templates')}
            />
          </TabPanel>
        </Tabs>
      ) : (
        <>
          {view === 'builder' && (
            <FormBuilder
              locale={locale}
              actorRole={role}
              form={activeForm}
              allForms={forms}
              defaultOnboardingFormId={
                snapshot?.defaultOnboardingFormId ?? null
              }
              busy={busy}
              issue={issue}
              statusMessage={statusMessage}
              onChange={setForm}
              onCreate={() => void create()}
              onSelectForm={setForm}
              onSetDefaultOnboardingForm={(formId) =>
                void selectDefaultOnboardingForm(formId)
              }
              onSave={() => void saveDraft()}
              onPublish={() => void publish()}
              onRetire={() => void retire()}
              onCopy={(formId) => void copy(formId)}
              onIssue={setIssue}
            />
          )}
          {demo && view === 'intake' && (
            <StaffIntake
              locale={locale}
              assignments={snapshot?.assignments ?? []}
            />
          )}
          {demo && view === 'alerts' && (
            <StaffSlaAlerts
              locale={locale}
              assignments={snapshot?.assignments ?? []}
            />
          )}
        </>
      )}
    </main>
  );
  return brandColor ? (
    <BrandScope color={brandColor}>{content}</BrandScope>
  ) : (
    content
  );
}
