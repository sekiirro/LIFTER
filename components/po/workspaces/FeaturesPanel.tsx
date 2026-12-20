'use client';

/*
 * Feature controls (P5-5, prompt3 §14) over the typed registry in lib/platform-owner/features.ts.
 * Restrict-only; dependencies are applied and announced before saving; switching off deletes no
 * data (each row states what happens when off). Real route: read-only until PO-BG-02.
 */
import { useEffect, useState, useTransition } from 'react';
import { Button } from '../../ds/Button';
import { Toggle } from '../../ds/Toggle';
import { useShellCopy } from '../../shell/wo/hooks';
import { fill, poCopy, type PoCopy } from '../../../lib/platform-owner/copy';
import {
  defaultFeatureState,
  dependents,
  FEATURE_GROUPS,
  FEATURES,
  prerequisites,
  toggleFeature,
  type FeatureGroup,
  type FeatureId,
  type FeatureState,
} from '../../../lib/platform-owner/features';
import { InfoTooltip } from '../../ds/InfoTooltip';
import { StudioSectionHeader } from './StudioSectionHeader';
import { WaitingNote } from './WaitingNote';
import { setWorkspaceFeatureAction } from '../../../app/actions/platform-owner-workspace';
import { useParams } from 'next/navigation';

const GROUP_LABEL: Record<FeatureGroup, keyof PoCopy> = {
  sales: 'stGroupSales',
  money: 'stGroupMoney',
  coaching: 'stGroupCoaching',
  client: 'stGroupClient',
};

export function FeaturesPanel({
  features,
  preview,
  onDirtyChange,
}: {
  features:
    { status: 'waiting_backend' } | { status: 'ready'; state: FeatureState };
  preview: boolean;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const params = useParams<{ workspaceId: string }>();
  const workspaceId = params.workspaceId;
  const { locale } = useShellCopy();
  const t = poCopy(locale);
  const ready = features.status === 'ready';
  const initial = ready ? features.state : defaultFeatureState();
  const [state, setState] = useState<FeatureState>(initial);
  const [baseline, setBaseline] = useState<FeatureState>(initial);
  const [notice, setNotice] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const editable = ready;
  const dirty = FEATURES.some((f) => state[f.id] !== baseline[f.id]);
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
  const nameOf = (id: FeatureId) =>
    FEATURES.find((f) => f.id === id)!.copy[locale].name;

  return (
    <section className="po-st-panel" aria-labelledby="po-st-features">
      <StudioSectionHeader
        id="po-st-features"
        title={t.stFeatures}
        info={t.stFeaturesLead}
        status={
          saved
            ? preview
              ? t.stPreviewSaved
              : t.stSaved
            : dirty
              ? t.stUnsaved
              : undefined
        }
        actions={
          editable ? (
            <>
              <Button
                size="sm"
                variant="gray"
                disabled={!dirty || pending}
                onClick={() => {
                  setState(baseline);
                  setNotice(null);
                  setSaved(false);
                  setError(null);
                }}
              >
                {t.csCancel}
              </Button>
              <Button
                size="sm"
                disabled={!dirty || pending}
                onClick={() =>
                  startTransition(async () => {
                    if (preview) {
                      setBaseline(state);
                      setSaved(true);
                      return;
                    }
                    let persisted = baseline;
                    for (const feature of FEATURES) {
                      if (state[feature.id] === persisted[feature.id]) continue;
                      const result = await setWorkspaceFeatureAction({
                        workspaceId,
                        featureId: feature.id,
                        enabled: state[feature.id],
                      });
                      if (!result.ok) {
                        setBaseline(persisted);
                        setError(t.stSaveError);
                        return;
                      }
                      persisted = toggleFeature(
                        persisted,
                        feature.id,
                        state[feature.id],
                      );
                    }
                    setError(null);
                    setBaseline(persisted);
                    setSaved(true);
                  })
                }
              >
                {t.stSave}
              </Button>
            </>
          ) : undefined
        }
      />
      {!ready ? (
        <WaitingNote title={t.stWaitingTitle} body={t.stFeaturesWaiting} />
      ) : null}
      {error ? (
        <p className="po-st-notice" role="alert">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="po-st-notice" role="status">
          {notice}
        </p>
      ) : null}
      <div className="po-studio-feature-grid">
        {FEATURE_GROUPS.map((group) => (
          <div key={group} className="po-st-group">
            <h3 className="po-cc-eyebrow">{t[GROUP_LABEL[group]]}</h3>
            <ul className="po-st-features">
              {FEATURES.filter((f) => f.group === group).map((feature) => {
                const copy = feature.copy[locale];
                const needs = feature.requires.map(nameOf);
                const info = [
                  copy.body,
                  needs.length
                    ? fill(t.stRequires, {
                        list: needs.join(locale === 'ar' ? '، ' : ', '),
                      })
                    : null,
                  `${t.stWhenOff}: ${copy.whenOff}`,
                ]
                  .filter(Boolean)
                  .join('\n\n');
                return (
                  <li key={feature.id} className="po-st-feature">
                    {ready ? (
                      <Toggle
                        label={copy.name}
                        labelAccessory={
                          <InfoTooltip label={copy.name} text={info} />
                        }
                        checked={state[feature.id]}
                        disabled={!editable || pending}
                        onCheckedChange={(on) => {
                          const linked = on
                            ? prerequisites(feature.id).filter(
                                (id) => !state[id],
                              )
                            : dependents(feature.id).filter((id) => state[id]);
                          setState(toggleFeature(state, feature.id, on));
                          setSaved(false);
                          setError(null);
                          setNotice(
                            linked.length
                              ? fill(on ? t.stAlsoOn : t.stAlsoOff, {
                                  list: linked
                                    .map(nameOf)
                                    .join(locale === 'ar' ? '، ' : ', '),
                                })
                              : null,
                          );
                        }}
                      />
                    ) : (
                      <div className="po-studio-info-title">
                        <h4 className="m-0 text-sm font-semibold">
                          {copy.name}
                        </h4>
                        <InfoTooltip label={copy.name} text={info} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
