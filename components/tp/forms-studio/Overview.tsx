'use client';

/* What the author needs to know about a form before changing it: versions, timing, sending, languages. */
import { Archive, CalendarClock, GitBranch, UserPlus } from 'lucide-react';
import type { FormsSendingRulesResult } from '../../../lib/forms/sending-rules-reader';
import { readPolicyTiming } from '../../../lib/forms/sending-rules-view';
import type { StaffFormDraft } from '../../../lib/forms/staff-contracts';
import { translationCounts } from './form-labels';
import { fillN, type StudioCopy } from './studio-copy';

export function Overview({
  form,
  c,
  liveVersion,
  isDefault,
  isWeekly,
  policies,
  onSending,
}: {
  form: StaffFormDraft;
  c: StudioCopy;
  liveVersion?: number;
  isDefault: boolean;
  isWeekly: boolean;
  policies?: FormsSendingRulesResult;
  onSending?: () => void;
}) {
  const counts = translationCounts(form);
  const rule =
    policies?.status === 'ok'
      ? policies.rules.policies.find((p) => p.formId === form.id)
      : undefined;
  const missing = [
    counts.ar ? fillN(c.missingAr, { n: counts.ar }) : '',
    counts.en ? fillN(c.missingEn, { n: counts.en }) : '',
  ].filter(Boolean);
  return (
    <section className="tfs-overview" aria-label={c.overview}>
      <dl>
        <div>
          <dt>{c.liveVersion}</dt>
          <dd>{liveVersion ? <bdi>v{liveVersion}</bdi> : '—'}</dd>
        </div>
        <div>
          <dt>{c.timeToAnswer}</dt>
          <dd>
            {isDefault
              ? c.fixedDefault
              : fillN(c.days, { n: form.deadlineDays })}
          </dd>
        </div>
        <div>
          <dt>{c.panel.sending}</dt>
          <dd>
            {rule
              ? fillN(c.ruleLine, {
                  v: rule.versionNumber,
                  n: readPolicyTiming(rule).deadlineDays,
                })
              : policies?.status === 'ok'
                ? c.noRule
                : c.ruleUnknown}
            {onSending ? (
              <button type="button" className="tfs-link" onClick={onSending}>
                {c.sendingRules}
              </button>
            ) : null}
          </dd>
        </div>
        <div>
          <dt>{c.translations}</dt>
          <dd data-missing={missing.length > 0 || undefined}>
            {missing.length ? missing.join(' · ') : c.complete}
            <progress
              aria-label={c.translations}
              max={counts.total * 2}
              value={counts.total * 2 - counts.ar - counts.en}
            />
          </dd>
        </div>
      </dl>
      {form.status === 'draft' && liveVersion ? (
        <p className="tfs-note" data-tone="warn">
          <GitBranch size={15} aria-hidden />
          {fillN(c.draftOverLive, { n: liveVersion })}
        </p>
      ) : null}
      {isDefault ? (
        <p className="tfs-note">
          <UserPlus size={15} aria-hidden />
          {c.noticeDefault}
        </p>
      ) : null}
      {isWeekly ? (
        <p className="tfs-note">
          <CalendarClock size={15} aria-hidden />
          {c.noticeWeekly}
        </p>
      ) : null}
      {form.status === 'retired' ? (
        <p className="tfs-note">
          <Archive size={15} aria-hidden />
          {c.noticeRetired}
        </p>
      ) : null}
    </section>
  );
}
