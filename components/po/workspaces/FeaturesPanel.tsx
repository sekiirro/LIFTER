'use client';

/*
 * Feature controls (P5-5, prompt3 §14) over the typed registry in lib/platform-owner/features.ts.
 * Restrict-only; dependencies are applied and announced before saving; switching off deletes no
 * data (each row states what happens when off). Real route: read-only until PO-BG-02.
 */
import { useState, useTransition } from 'react';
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
}: {
  features:
    { status: 'waiting_backend' } | { status: 'ready'; state: FeatureState };
  preview: boolean;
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
  const nameOf = (id: FeatureId) =>
    FEATURES.find((f) => f.id === id)!.copy[locale].name;

  return (
    <section className="po-st-panel" aria-labelledby="po-st-features">
      <h2 id="po-st-features" className="m-0 text-title-3 text-label">
        {t.stFeatures}
      </h2>
      <p className="m-0 max-w-[68ch] text-subheadline text-label-secondary">
        {t.stFeaturesLead}
      </p>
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
      {FEATURE_GROUPS.map((group) => (
        <div key={group} className="po-st-group">
          <h3 className="po-cc-eyebrow">{t[GROUP_LABEL[group]]}</h3>
          <ul className="po-st-features">
            {FEATURES.filter((f) => f.group === group).map((feature) => {
              const copy = feature.copy[locale];
              const needs = feature.requires.map(nameOf);
              return (
                <li key={feature.id} className="po-st-feature">
                  <Toggle
                    label={copy.name}
                    description={
                      <>
                        {copy.body}
                        {needs.length ? (
                          <span className="block">
                            {fill(t.stRequires, {
                              list: needs.join(locale === 'ar' ? '، ' : ', '),
                            })}
                          </span>
                        ) : null}
                      </>
                    }
                    checked={state[feature.id]}
                    disabled={!editable}
                    onCheckedChange={(on) => {
                      const linked = on
                        ? prerequisites(feature.id).filter((id) => !state[id])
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
                  <p className="po-st-whenoff">
                    <span className="font-semibold">{t.stWhenOff}: </span>
                    {copy.whenOff}
                  </p>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {editable ? (
        <div className="po-st-actions">
          {saved ? (
            <p className="m-0 text-footnote text-label-secondary" role="status">
              {preview ? t.stPreviewSaved : t.stSaved}
            </p>
          ) : dirty ? (
            <p className="m-0 text-footnote text-label-secondary">
              {t.stUnsaved}
            </p>
          ) : null}
          <Button
            variant="gray"
            disabled={!dirty || pending}
            onClick={() => {
              setState(baseline);
              setNotice(null);
              setSaved(false);
              setError(null);
            }}
          >
            {t.stDiscard}
          </Button>
          <Button
            disabled={!dirty || pending}
            onClick={() =>
              preview
                ? setSaved(true)
                : startTransition(async () => {
                    for (const feature of FEATURES) {
                      if (state[feature.id] === baseline[feature.id]) continue;
                      const result = await setWorkspaceFeatureAction({
                        workspaceId,
                        featureId: feature.id,
                        enabled: state[feature.id],
                      });
                      if (!result.ok) {
                        setError(t.stSaveError);
                        return;
                      }
                    }
                    setError(null);
                    setBaseline(state);
                    setSaved(true);
                  })
            }
          >
            {t.stSave}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
