'use client';

/*
 * Direct staff account creation (P7-1). No invitations, no self-registration: the Platform Owner
 * creates the account and the person sets their own password from a secure one-time link
 * (password never typed, shown, stored or logged here). Steps: person → workspaces → pay
 * (trainer/sales only) → review. One role per identity. The real submit waits for PO-BG-07
 * (server-side provisioning, idempotent, audited); the showcase simulates success and says so.
 */
import { Check, Plus, Search, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, useTransition } from 'react';
import {
  provisionStaffAction,
  searchWorkspacesAction,
} from '../../../app/(app)/(gated)/team/po-actions';
import type { Locale } from '../../../lib/design/preferences';
import { fill, poCopy } from '../../../lib/platform-owner/copy';
import {
  MARKET_CURRENCIES,
  stepsFor,
  toMinor,
  staffProvisionErrorCopyKey,
  validateStep,
  type CreateStaffDraft,
  type CreateStaffStep,
  type DraftErrors,
  type PayrollMarket,
  type TeamRole,
} from '../../../lib/platform-owner/team';
import { Button } from '../../ds/Button';
import { SegmentedControl } from '../../ds/SegmentedControl';
import { TextField } from '../../ds/TextField';
import { ResponsiveDialog } from '../../ui/ResponsiveDialog';
import { money } from '../overview/format';

const EMPTY: CreateStaffDraft = {
  name: '',
  email: '',
  role: null,
  workspaces: [],
  salary: { amount: '', market: 'Egypt', currency: 'EGP' },
};

type Hit = { id: string; name: string };

export function CreateStaff({
  locale,
  previewWorkspaces,
}: {
  locale: Locale;
  /** Showcase only: synthetic workspaces to pick from; enables simulated success. */
  previewWorkspaces?: Hit[];
}) {
  const preview = Boolean(previewWorkspaces);
  const t = poCopy(locale);
  // `?new=1` (from search) opens the dialog once; the flag is dropped so a reload doesn't reopen it.
  const [open, setOpen] = useState(
    () =>
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('new') === '1',
  );
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get('new') !== '1') return;
    url.searchParams.delete('new');
    window.history.replaceState(window.history.state, '', url.toString());
  }, []);
  const [draft, setDraft] = useState<CreateStaffDraft>(EMPTY);
  const [step, setStep] = useState<CreateStaffStep>('person');
  const [errors, setErrors] = useState<DraftErrors>({});
  const [done, setDone] = useState(false);
  const [pending, startTransition] = useTransition();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const idempotencyKey = useRef('');
  const headingRef = useRef<HTMLHeadingElement>(null);
  const steps = stepsFor(draft.role);
  const index = steps.indexOf(step);
  const roleLabel: Record<TeamRole, string> = {
    workspace_owner: t.stRoleWo,
    trainer: t.stRoleTrainer,
    sales: t.stRoleSales,
  };
  const stepLabel: Record<CreateStaffStep, string> = {
    person: t.csStepPerson,
    workspaces: t.csStepWorkspaces,
    pay: t.csStepPay,
    review: t.csStepReview,
  };

  useEffect(() => {
    headingRef.current?.focus();
  }, [step, done]);

  const reset = () => {
    setDraft(EMPTY);
    setStep('person');
    setErrors({});
    setDone(false);
    setSubmitError(null);
    idempotencyKey.current = '';
  };
  const next = () => {
    const found = validateStep(step, draft);
    setErrors(found);
    if (Object.keys(found).length) return;
    if (step === 'review') {
      if (preview) setDone(true);
      else if (!pending) {
        if (!idempotencyKey.current)
          idempotencyKey.current = globalThis.crypto.randomUUID();
        setSubmitError(null);
        startTransition(async () => {
          const effectiveMonth = `${new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Africa/Cairo',
            year: 'numeric',
            month: '2-digit',
          }).format(new Date())}-01`;
          const result = await provisionStaffAction({
            idempotencyKey: idempotencyKey.current,
            name: draft.name.trim(),
            email: draft.email.trim(),
            role: draft.role!,
            workspaceIds: draft.workspaces.map((workspace) => workspace.id),
            ...(draft.role !== 'workspace_owner'
              ? {
                  salary: {
                    amountMinor: toMinor(draft.salary.amount),
                    currency: draft.salary.currency,
                    market: draft.salary.market,
                    effectiveMonth,
                  },
                }
              : {}),
          });
          if (result.ok) setDone(true);
          else setSubmitError(t[staffProvisionErrorCopyKey(result.code)]);
        });
      }
      return;
    }
    setStep(steps[index + 1]!);
  };
  const back = () => {
    setErrors({});
    if (index > 0) setStep(steps[index - 1]!);
  };
  const message = (
    key: keyof DraftErrors,
    invalid: string,
  ): string | undefined =>
    errors[key] === 'required'
      ? t.csRequired
      : errors[key] === 'invalid'
        ? invalid
        : undefined;

  const month = new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US',
    { month: 'long', year: 'numeric', timeZone: 'Africa/Cairo' },
  ).format(new Date());
  const list = new Intl.ListFormat(locale === 'ar' ? 'ar' : 'en', {
    type: 'conjunction',
  });

  return (
    <>
      <Button
        size="lg"
        className="max-lg:min-h-11"
        onClick={() => {
          reset();
          setOpen(true);
        }}
      >
        <Plus className="size-4" aria-hidden="true" />
        {t.tmCreate}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={(value) => {
          setOpen(value);
          if (!value) reset();
        }}
        title={t.csTitle}
        description={t.csLead}
        closeLabel={t.csClose}
      >
        {done ? (
          <div className="po-cs-done" role="status">
            <span className="po-cs-done-icon" aria-hidden>
              <Check size={22} />
            </span>
            <h3 ref={headingRef} tabIndex={-1} className="po-cs-heading">
              {fill(preview ? t.csPreviewDone : t.csCreated, {
                name: draft.name.trim(),
              })}
            </h3>
            <Button size="lg" onClick={() => setOpen(false)}>
              {t.csDone}
            </Button>
          </div>
        ) : (
          <form
            className="po-cs"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              next();
            }}
          >
            <div className="po-cs-progress">
              <p className="m-0 text-footnote text-label-secondary">
                {fill(t.csStep, { n: index + 1, total: steps.length })}
              </p>
              <ol className="po-cs-steps" aria-hidden>
                {steps.map((s, i) => (
                  <li
                    key={s}
                    data-state={
                      i < index ? 'done' : i === index ? 'active' : 'todo'
                    }
                  />
                ))}
              </ol>
            </div>
            <h3 ref={headingRef} tabIndex={-1} className="po-cs-heading">
              {stepLabel[step]}
            </h3>

            {step === 'person' ? (
              <div className="grid gap-4">
                <TextField
                  label={t.csName}
                  hint={t.csNameHint}
                  value={draft.name}
                  autoComplete="off"
                  maxLength={80}
                  error={message('name', t.csInvalidName)}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
                <TextField
                  label={t.csEmail}
                  hint={t.csEmailHint}
                  type="email"
                  dir="ltr"
                  inputMode="email"
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={254}
                  value={draft.email}
                  error={message('email', t.csInvalidEmail)}
                  onChange={(e) =>
                    setDraft({ ...draft, email: e.target.value })
                  }
                />
                <fieldset
                  className="po-cs-roles"
                  aria-describedby="po-cs-role-hint"
                >
                  <legend className="text-subheadline text-label-secondary">
                    {t.csRole}
                  </legend>
                  {(['workspace_owner', 'trainer', 'sales'] as TeamRole[]).map(
                    (role) => (
                      <label
                        key={role}
                        className="po-cs-role"
                        data-checked={draft.role === role || undefined}
                      >
                        <input
                          type="radio"
                          name="role"
                          value={role}
                          checked={draft.role === role}
                          onChange={() => setDraft({ ...draft, role })}
                        />
                        <span className="grid gap-0.5">
                          <span className="text-body font-semibold text-label">
                            {roleLabel[role]}
                          </span>
                          <span className="text-footnote text-label-secondary">
                            {role === 'workspace_owner'
                              ? t.csRoleWoBody
                              : role === 'trainer'
                                ? t.csRoleTrainerBody
                                : t.csRoleSalesBody}
                          </span>
                        </span>
                      </label>
                    ),
                  )}
                  <p
                    id="po-cs-role-hint"
                    className="m-0 text-footnote text-label-secondary"
                  >
                    {errors.role ? (
                      <span className="po-cs-error">{t.csPickRole} </span>
                    ) : null}
                    {t.csRoleHint}
                  </p>
                </fieldset>
              </div>
            ) : null}

            {step === 'workspaces' ? (
              <WorkspacePicker
                locale={locale}
                previewWorkspaces={previewWorkspaces}
                selected={draft.workspaces}
                lead={fill(t.csWorkspacesLead, { name: draft.name.trim() })}
                error={errors.workspaces ? t.csPickWorkspace : undefined}
                onChange={(workspaces) => setDraft({ ...draft, workspaces })}
              />
            ) : null}

            {step === 'pay' ? (
              <div className="grid gap-4">
                <p className="m-0 text-subheadline text-label-secondary">
                  {t.csSalaryLead}
                </p>
                <div className="grid gap-1.5">
                  <span className="text-subheadline text-label-secondary">
                    {t.csMarket}
                  </span>
                  <SegmentedControl<PayrollMarket>
                    aria-label={t.csMarket}
                    value={draft.salary.market}
                    onValueChange={(market) =>
                      setDraft({
                        ...draft,
                        salary: {
                          ...draft.salary,
                          market,
                          currency: MARKET_CURRENCIES[market].includes(
                            draft.salary.currency,
                          )
                            ? draft.salary.currency
                            : 'EGP',
                        },
                      })
                    }
                    segments={[
                      { value: 'Egypt', label: t.csEgypt },
                      { value: 'International', label: t.csInternational },
                    ]}
                  />
                </div>
                {MARKET_CURRENCIES[draft.salary.market].length > 1 ? (
                  <div className="grid gap-1.5">
                    <span className="text-subheadline text-label-secondary">
                      {t.csCurrency}
                    </span>
                    <SegmentedControl<string>
                      aria-label={t.csCurrency}
                      value={draft.salary.currency}
                      onValueChange={(currency) =>
                        setDraft({
                          ...draft,
                          salary: { ...draft.salary, currency },
                        })
                      }
                      segments={MARKET_CURRENCIES[draft.salary.market].map(
                        (c) => ({
                          value: c,
                          label: c,
                        }),
                      )}
                    />
                  </div>
                ) : null}
                <TextField
                  label={t.csAmount}
                  inputMode="decimal"
                  dir="ltr"
                  autoComplete="off"
                  value={draft.salary.amount}
                  error={message('amount', t.csInvalidAmount)}
                  start={
                    <span className="text-subheadline text-label-secondary">
                      {draft.salary.currency}
                    </span>
                  }
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      salary: {
                        ...draft.salary,
                        amount: e.target.value.replace(/[^\d.]/g, ''),
                      },
                    })
                  }
                />
              </div>
            ) : null}

            {step === 'review' && draft.role ? (
              <div className="grid gap-3">
                <p className="m-0 text-subheadline text-label-secondary">
                  {t.csReviewLead}
                </p>
                <div className="po-cs-review">
                  <p className="m-0 text-body text-label">
                    {fill(t.csReviewSentence, {
                      name: draft.name.trim(),
                      role: roleLabel[draft.role],
                      workspaces: list.format(
                        draft.workspaces.map((w) => w.name),
                      ),
                    })}
                  </p>
                  {draft.role !== 'workspace_owner' ? (
                    <p className="m-0 text-body text-label">
                      {fill(t.csReviewPay, {
                        amount: money(
                          toMinor(draft.salary.amount),
                          draft.salary.currency,
                          locale,
                        ),
                        month,
                      })}
                    </p>
                  ) : null}
                  <p className="m-0 text-footnote text-label-secondary">
                    {fill(t.csReviewSetup, { email: draft.email.trim() })}
                  </p>
                </div>
                {submitError ? (
                  <p
                    className="m-0 text-footnote text-label-secondary"
                    role="alert"
                  >
                    {submitError}
                  </p>
                ) : null}
              </div>
            ) : null}

            <div className="po-cs-actions">
              {index > 0 ? (
                <Button type="button" variant="gray" size="lg" onClick={back}>
                  {t.csBack}
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="gray"
                  size="lg"
                  onClick={() => setOpen(false)}
                >
                  {t.csCancel}
                </Button>
              )}
              <Button type="submit" size="lg" disabled={pending}>
                {pending
                  ? t.csCreating
                  : step === 'review'
                    ? t.csSubmit
                    : t.csNext}
              </Button>
            </div>
          </form>
        )}
      </ResponsiveDialog>
    </>
  );
}

function WorkspacePicker({
  locale,
  previewWorkspaces,
  selected,
  lead,
  error,
  onChange,
}: {
  locale: Locale;
  previewWorkspaces?: Hit[];
  selected: Hit[];
  lead: string;
  error?: string;
  onChange: (next: Hit[]) => void;
}) {
  const t = poCopy(locale);
  const [text, setText] = useState('');
  const [hits, setHits] = useState<Hit[]>([]);
  const listId = useId();
  useEffect(() => {
    let live = true;
    const timer = window.setTimeout(
      async () => {
        if (previewWorkspaces) {
          const term = text.trim().toLocaleLowerCase();
          setHits(
            previewWorkspaces.filter((w) =>
              w.name.toLocaleLowerCase().includes(term),
            ),
          );
          return;
        }
        const result = await searchWorkspacesAction(text);
        if (live && result.status === 'ok') setHits(result.hits);
      },
      previewWorkspaces ? 0 : 200,
    );
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [text, previewWorkspaces]);
  const isSelected = (id: string) => selected.some((w) => w.id === id);
  const toggle = (hit: Hit) =>
    onChange(
      isSelected(hit.id)
        ? selected.filter((w) => w.id !== hit.id)
        : [...selected, hit],
    );

  return (
    <div className="grid gap-3">
      <p className="m-0 text-subheadline text-label-secondary">{lead}</p>
      {selected.length ? (
        <div className="grid gap-1.5">
          <span className="text-footnote text-label-secondary">
            {t.csSelected}
          </span>
          <ul className="po-cs-chips">
            {selected.map((w) => (
              <li key={w.id}>
                <bdi>{w.name}</bdi>
                <button
                  type="button"
                  aria-label={fill(t.csRemove, { name: w.name })}
                  onClick={() => toggle(w)}
                >
                  <X size={14} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <TextField
        label={t.csFind}
        type="search"
        value={text}
        autoComplete="off"
        maxLength={80}
        aria-controls={listId}
        error={error}
        start={<Search size={16} aria-hidden className="text-label-tertiary" />}
        onChange={(e) => setText(e.target.value)}
      />
      <ul id={listId} className="po-cs-hits" aria-label={t.csWorkspaces}>
        {hits.length === 0 && text.trim() ? (
          <li className="po-cs-nohit">
            {fill(t.csNoHits, { q: text.trim() })}
          </li>
        ) : (
          hits.map((hit) => (
            <li key={hit.id}>
              <label
                className="po-cs-hit"
                data-checked={isSelected(hit.id) || undefined}
              >
                <input
                  type="checkbox"
                  checked={isSelected(hit.id)}
                  onChange={() => toggle(hit)}
                />
                <bdi className="min-w-0 truncate">{hit.name}</bdi>
              </label>
            </li>
          ))
        )}
      </ul>
    </div>
  );
}
