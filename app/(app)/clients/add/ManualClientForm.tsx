'use client';

/*
 * P19W manual add-client flow. Three steps (C32 multistep flow): Package, Client, Payments. Grouped inset sections with
 * labels and helper lines; phone = C32 phone input; selects = C42; password = C31; summary = C53 key-value list;
 * submit = C41 loading button; success = C42 toast-save. Validation is in our own language (never browser-native
 * bubbles). Submission contract is unchanged: createManualClientAction({workspaceId, packageVersionId, fields, installments}).
 */
import Link from 'next/link';
import { useMemo, useRef, useState } from 'react';
import { buttonVariants, Button } from '../../../../components/ds/Button';
import { SegmentedControl } from '../../../../components/ds/SegmentedControl';
import { TextField } from '../../../../components/ds/TextField';
import { AlertNotification } from '../../../../components/ui/AlertNotification';
import { KeyValueList } from '../../../../components/ui/KeyValueList';
import { LoadingButton } from '../../../../components/ui/LoadingButton';
import {
  FlowBack,
  FlowNextIcon,
  MultiStepFlow,
} from '../../../../components/ui/MultiStepFlow';
import {
  PasswordStrengthInput,
  type PasswordStrength,
} from '../../../../components/ui/PasswordStrengthInput';
import { PhoneInput } from '../../../../components/ui/PhoneInput';
import { Select, type SelectOption } from '../../../../components/ui/Select';
import { ToastSave } from '../../../../components/ui/ToastSave';
import { validatePassword } from '../../../../lib/auth/password-policy';
import { normalizedEmail } from '../../../../lib/client-accounts/validation';
import { dirFor, type Locale } from '../../../../lib/design/preferences';
import {
  isPastCalendarDate,
  isReservedSignupUsername,
  isValidSignupUsername,
  isValidTelegramUsername,
  validateSignupName,
} from '../../../../lib/forms/signup-policy';
import { getMessages } from '../../../../lib/i18n';
import { formatMinorUnits } from '../../../../lib/packages/money';
import { createManualClientAction } from '../actions';
import {
  InstallmentSchedule,
  defaultSplitRows,
  scheduleFromRows,
  type ScheduleRow,
} from './InstallmentSchedule';

type Offer = SelectOption & { price: string; currency: string };
type PhoneCountry = { code: string; name: string; callingCode: string };
type Failure = 'invalid_input' | 'duplicate' | 'unavailable' | 'not_permitted';
type FieldName =
  'name' | 'dob' | 'username' | 'password' | 'email' | 'phone' | 'telegram';

const flagOf = (code: string) =>
  String.fromCodePoint(
    ...[...code.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65),
  );

function passwordStrength(value: string): PasswordStrength {
  if (!value) return 0;
  if (!validatePassword(value).valid) return value.length >= 8 ? 2 : 1;
  return value.length >= 12 ? 4 : 3;
}

export function ManualClientForm({
  workspaceId,
  locale,
  countries,
  offers,
}: {
  workspaceId: string;
  locale: Locale;
  countries: PhoneCountry[];
  offers: Offer[];
}) {
  const m = getMessages(locale);
  const dir = dirFor(locale);
  const [step, setStep] = useState(0);
  const [offerId, setOfferId] = useState('');
  const [values, setValues] = useState({
    name: '',
    username: '',
    email: '',
    password: '',
    phone: '',
    telegram: '',
  });
  const [dob, setDob] = useState({ day: '', month: '', year: '' });
  const [country, setCountry] = useState('EG');
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [packageError, setPackageError] = useState(false);
  const [mode, setMode] = useState<'full' | 'split'>('full');
  const [rows, setRows] = useState<ScheduleRow[]>([
    { amount: '', offset: '0' },
    { amount: '', offset: '30' },
  ]);
  const [upfront, setUpfront] = useState('');
  const [scheduleChecked, setScheduleChecked] = useState(false);
  const [pending, setPending] = useState(false);
  const [clientId, setClientId] = useState<string | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const pendingRef = useRef(false);
  const offer = offers.find(({ value }) => value === offerId);
  const dobValue =
    dob.year && dob.month && dob.day
      ? `${dob.year}-${dob.month.padStart(2, '0')}-${dob.day.padStart(2, '0')}`
      : '';
  const schedule = scheduleFromRows(mode, rows, offer?.price ?? null);
  const scheduleValid = schedule !== undefined;

  const phoneCountries = useMemo(
    () =>
      countries.map((c) => ({
        code: c.code,
        name: c.name,
        dialCode: `+${c.callingCode}`,
        flag: flagOf(c.code),
      })),
    [countries],
  );
  const years = useMemo(() => {
    const now = new Date().getFullYear();
    return Array.from({ length: 111 }, (_, i) => {
      const y = String(now - i);
      return { value: y, label: y };
    });
  }, []);
  const months = useMemo(() => {
    const f = new Intl.DateTimeFormat(
      locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en',
      { month: 'long', timeZone: 'UTC' },
    );
    return Array.from({ length: 12 }, (_, i) => ({
      value: String(i + 1),
      label: f.format(new Date(Date.UTC(2024, i, 1))),
    }));
  }, [locale]);
  const days = useMemo(
    () =>
      Array.from({ length: 31 }, (_, i) => ({
        value: String(i + 1),
        label: String(i + 1),
      })),
    [],
  );

  const set = (key: keyof typeof values) => (value: string) => {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  };
  const focusFirst = (names: FieldName[]) => {
    const first = names[0];
    if (!first) return;
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLElement>(
          `[data-field="${first}"] input, [data-field="${first}"] button`,
        )
        ?.focus(),
    );
  };

  function validateClient(): boolean {
    const next: Partial<Record<FieldName, string>> = {};
    if (!validateSignupName(values.name)) next.name = m['s93.add.errName'];
    if (!isPastCalendarDate(dobValue, new Date()))
      next.dob = m['s93.add.errDob'];
    if (
      !isValidSignupUsername(values.username) ||
      isReservedSignupUsername(values.username)
    )
      next.username = m['s93.add.errUsername'];
    if (!validatePassword(values.password).valid)
      next.password = m['s93.add.errPassword'];
    if (!normalizedEmail(values.email)) next.email = m['s93.add.errEmail'];
    if (!/^[\d\s().-]{4,20}$/.test(values.phone) || !/\d{4}/.test(values.phone))
      next.phone = m['s93.add.errPhone'];
    if (!isValidTelegramUsername(values.telegram))
      next.telegram = m['s93.add.errTelegram'];
    setErrors(next);
    const order: FieldName[] = [
      'name',
      'dob',
      'username',
      'password',
      'email',
      'phone',
      'telegram',
    ];
    const invalid = order.filter((key) => next[key]);
    if (invalid.length) focusFirst(invalid);
    return invalid.length === 0;
  }

  function next() {
    if (step === 0) {
      if (!offer) {
        setPackageError(true);
        return;
      }
      setStep(1);
    } else if (step === 1) {
      if (validateClient()) setStep(2);
    }
  }

  const focusError = () =>
    requestAnimationFrame(() =>
      document.getElementById('manual-client-error')?.focus(),
    );

  async function submit() {
    if (pendingRef.current || clientId) return;
    if (!offer) {
      setStep(0);
      setPackageError(true);
      return;
    }
    if (!validateClient()) {
      setStep(1);
      return;
    }
    if (schedule === undefined) {
      setScheduleChecked(true);
      return;
    }
    pendingRef.current = true;
    setPending(true);
    setFailure(null);
    try {
      const result = await createManualClientAction({
        workspaceId,
        packageVersionId: offer.value,
        fields: {
          name: values.name,
          dateOfBirth: dobValue,
          username: values.username,
          telegramUsername: values.telegram,
          email: values.email,
          password: values.password,
          phone: { country, nationalNumber: values.phone },
        },
        installments: schedule,
      });
      if (result.status === 'ok') {
        setClientId(result.clientId);
        requestAnimationFrame(() =>
          document.getElementById('manual-client-review')?.focus(),
        );
      } else if (result.status === 'duplicate' && result.field) {
        const field = result.field;
        setErrors({
          [field]:
            m[
              field === 'phone'
                ? 's93.add.dupPhone'
                : field === 'email'
                  ? 's93.add.dupEmail'
                  : 's93.add.dupUsername'
            ],
        });
        setStep(1);
        focusFirst([field]);
      } else {
        setFailure(result.status);
        focusError();
      }
    } catch {
      setFailure('unavailable');
      focusError();
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  }

  if (clientId)
    return (
      <section className="grid gap-4" data-add-client-success="">
        <ToastSave
          state="success"
          successText={m['registrationApproval.pending']}
        />
        <p className="m-0 text-subheadline text-label-secondary">
          {m['staff.clientDirectory.manualHint']}
        </p>
        <Link
          id="manual-client-review"
          className={buttonVariants({
            variant: 'filled',
            size: 'lg',
            className: 'w-fit',
          })}
          href={`/registration-approvals/${clientId}?workspace=${workspaceId}`}
        >
          {m['registrationApproval.review']}
        </Link>
      </section>
    );

  const errorsByFailure: Record<Failure, string> = {
    invalid_input: m['clientSignup.invalidInput'],
    duplicate: m['s93.add.dupGeneric'],
    unavailable: m['registration.unavailable'],
    not_permitted: m['registration.not_permitted'],
  };
  const stepLabels = [
    { id: 'package', label: m['s93.add.step.package'] },
    { id: 'client', label: m['s93.add.step.client'] },
    { id: 'payments', label: m['s93.add.step.payments'] },
  ];
  const stepOf = m['s93.add.stepOf']
    .replace('{n}', String(step + 1))
    .replace('{total}', String(stepLabels.length));
  const price = offer
    ? formatMinorUnits(offer.price, offer.currency, locale)
    : null;
  const planSummary =
    mode === 'full'
      ? m['s93.add.payFull']
      : schedule
        ? `${m['s93.add.paySplit']} · ${schedule.length}`
        : m['s93.add.paySplit'];
  const invalidCount = Object.values(errors).filter(Boolean).length;

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (step < 2) {
          next();
          return;
        }
        void submit();
      }}
      className="grid gap-6"
      data-add-client-form=""
    >
      <MultiStepFlow
        steps={stepLabels}
        current={step}
        onStepChange={setStep}
        dir={dir}
        navLabel={m['s93.add.steps']}
        stepOfLabel={stepOf}
      >
        {step === 0 && (
          <fieldset className="m-0 grid gap-5 border-0 p-0">
            <legend className="sr-only">{m['s93.add.step.package']}</legend>
            <div className="grid gap-1.5" data-field="package">
              <Select
                label={m['registration.package']}
                placeholder={m['s93.add.selectPackage']}
                closeLabel={m['registration.close']}
                value={offerId}
                data={offers}
                onChange={(value) => {
                  setOfferId(value);
                  setPackageError(false);
                  setRows([
                    { amount: '', offset: '0' },
                    { amount: '', offset: '30' },
                  ]);
                  setUpfront('');
                }}
                dir={dir}
                invalid={packageError}
              />
              <p
                className={
                  packageError
                    ? 'm-0 text-footnote text-red-text'
                    : 'm-0 text-footnote text-label-secondary'
                }
                role={packageError ? 'alert' : undefined}
              >
                {packageError
                  ? m['s93.add.errPackage']
                  : m['s93.add.packageHint']}
              </p>
            </div>
            {price ? (
              <KeyValueList
                aria-label={m['s93.add.price']}
                items={[
                  {
                    label: m['s93.add.price'],
                    value: <bdi>{price}</bdi>,
                  },
                ]}
              />
            ) : null}
          </fieldset>
        )}

        {step === 1 && (
          <div className="grid gap-8">
            <fieldset className="m-0 grid gap-4 border-0 p-0">
              <legend className="mb-3 grid gap-0.5 p-0">
                <span className="text-headline text-label">
                  {m['s93.add.sectionAccount']}
                </span>
                <span className="text-footnote font-normal text-label-secondary">
                  {m['s93.add.sectionAccountHint']}
                </span>
              </legend>
              <div data-field="name">
                <TextField
                  label={m['clientSignup.name']}
                  autoComplete="off"
                  maxLength={100}
                  required
                  value={values.name}
                  error={errors.name}
                  onChange={(e) => set('name')(e.currentTarget.value)}
                />
              </div>
              <fieldset
                className="m-0 grid gap-1.5 border-0 p-0"
                data-field="dob"
              >
                <legend className="mb-1.5 p-0 text-subheadline text-label-secondary">
                  {m['clientSignup.dateOfBirth']}
                </legend>
                <div className="grid grid-cols-[1fr_1.6fr_1.2fr] gap-2">
                  <Select
                    label={m['s93.add.dobDay']}
                    closeLabel={m['registration.close']}
                    dir={dir}
                    value={dob.day}
                    data={days}
                    invalid={!!errors.dob}
                    triggerClassName="rounded-lg continuous border-0 bg-fill-quaternary text-label hover:bg-fill-tertiary aria-[invalid=true]:outline-2 aria-[invalid=true]:outline-[var(--sys-red)]"
                    onChange={(value) => {
                      setDob((c) => ({ ...c, day: value }));
                      setErrors((c) => ({ ...c, dob: undefined }));
                    }}
                  />
                  <Select
                    label={m['s93.add.dobMonth']}
                    closeLabel={m['registration.close']}
                    dir={dir}
                    value={dob.month}
                    data={months}
                    invalid={!!errors.dob}
                    triggerClassName="rounded-lg continuous border-0 bg-fill-quaternary text-label hover:bg-fill-tertiary aria-[invalid=true]:outline-2 aria-[invalid=true]:outline-[var(--sys-red)]"
                    onChange={(value) => {
                      setDob((c) => ({ ...c, month: value }));
                      setErrors((c) => ({ ...c, dob: undefined }));
                    }}
                  />
                  <Select
                    label={m['s93.add.dobYear']}
                    closeLabel={m['registration.close']}
                    dir={dir}
                    value={dob.year}
                    data={years}
                    searchable
                    invalid={!!errors.dob}
                    triggerClassName="rounded-lg continuous border-0 bg-fill-quaternary text-label hover:bg-fill-tertiary aria-[invalid=true]:outline-2 aria-[invalid=true]:outline-[var(--sys-red)]"
                    onChange={(value) => {
                      setDob((c) => ({ ...c, year: value }));
                      setErrors((c) => ({ ...c, dob: undefined }));
                    }}
                  />
                </div>
                {errors.dob ? (
                  <p className="m-0 text-footnote text-red-text" role="alert">
                    {errors.dob}
                  </p>
                ) : null}
              </fieldset>
              <div data-field="username">
                <TextField
                  label={m['clientSignup.username']}
                  hint={m['s93.add.usernameHint']}
                  autoComplete="off"
                  maxLength={20}
                  dir="ltr"
                  required
                  value={values.username}
                  error={errors.username}
                  onChange={(e) => set('username')(e.currentTarget.value)}
                />
              </div>
              <div data-field="password">
                <PasswordStrengthInput
                  label={m['clientSignup.password']}
                  strength={passwordStrength(values.password)}
                  strengthLabels={[
                    m['s93.add.strength0'],
                    m['s93.add.strength1'],
                    m['s93.add.strength2'],
                    m['s93.add.strength3'],
                    m['s93.add.strength4'],
                  ]}
                  showLabel={m['s93.add.showPassword']}
                  hideLabel={m['s93.add.hidePassword']}
                  hint={`${m['s93.add.passwordRules']} ${m['s93.add.passwordHint']}`}
                  error={errors.password}
                  value={values.password}
                  required
                  onChange={set('password')}
                />
              </div>
            </fieldset>

            <fieldset className="m-0 grid gap-4 border-0 p-0">
              <legend className="mb-3 grid gap-0.5 p-0">
                <span className="text-headline text-label">
                  {m['s93.add.sectionContact']}
                </span>
                <span className="text-footnote font-normal text-label-secondary">
                  {m['s93.add.sectionContactHint']}
                </span>
              </legend>
              <div data-field="email">
                <TextField
                  label={m['clientSignup.email']}
                  type="email"
                  autoComplete="off"
                  maxLength={255}
                  dir="ltr"
                  required
                  value={values.email}
                  error={errors.email}
                  onChange={(e) => set('email')(e.currentTarget.value)}
                />
              </div>
              <div className="grid gap-1.5" data-field="phone">
                <label
                  htmlFor="add-client-phone"
                  className="text-subheadline text-label-secondary"
                >
                  {m['clientSignup.phone']}
                </label>
                <PhoneInput
                  id="add-client-phone"
                  defaultCountry="EG"
                  countries={phoneCountries}
                  value={values.phone}
                  onValueChange={(phone, picked) => {
                    set('phone')(phone);
                    setCountry(picked.code);
                  }}
                  label={m['clientSignup.phone']}
                  placeholder={m['s93.add.phonePlaceholder']}
                  countryLabel={m['s93.add.selectCountry']}
                  searchLabel={m['s93.add.searchCountry']}
                  searchPlaceholder={m['s93.add.searchCountry']}
                  emptyMessage={m['s93.add.noCountry']}
                  clearLabel={m['s93.add.clearSearch']}
                  invalid={!!errors.phone}
                  maxLength={30}
                  autoComplete="off"
                  className="block w-full"
                  dir="ltr"
                  size="lg"
                />
                {errors.phone ? (
                  <p className="m-0 text-footnote text-red-text" role="alert">
                    {errors.phone}
                  </p>
                ) : null}
              </div>
              <div data-field="telegram">
                <TextField
                  label={m['clientSignup.telegramUsername']}
                  hint={`${m['clientSignup.optional']}. ${m['s93.add.telegramHint']}`}
                  autoComplete="off"
                  maxLength={33}
                  dir="ltr"
                  value={values.telegram}
                  error={errors.telegram}
                  onChange={(e) => set('telegram')(e.currentTarget.value)}
                />
              </div>
            </fieldset>
            {invalidCount > 0 ? (
              <p className="m-0 text-footnote text-red-text" role="alert">
                {m['s93.add.fixFields']}
              </p>
            ) : null}
          </div>
        )}

        {step === 2 && offer && (
          <div className="grid gap-8">
            <KeyValueList
              aria-label={m['s93.add.review']}
              items={[
                { label: m['s93.add.reviewName'], value: values.name },
                {
                  label: m['s93.add.reviewPackage'],
                  value: offer.label,
                  description: <bdi>{price}</bdi>,
                },
                { label: m['s93.add.reviewPlan'], value: planSummary },
              ]}
            />
            <fieldset className="m-0 grid gap-4 border-0 p-0">
              <legend className="mb-3 grid gap-0.5 p-0">
                <span className="text-headline text-label">
                  {m['s93.add.payTitle']}
                </span>
              </legend>
              <SegmentedControl
                aria-label={m['s93.add.mode']}
                value={mode}
                onValueChange={(next) => {
                  setMode(next);
                  setScheduleChecked(false);
                  if (next === 'split' && upfront) {
                    const preset = defaultSplitRows(offer.price, upfront);
                    if (preset) setRows(preset);
                  }
                }}
                segments={[
                  { value: 'full', label: m['s93.add.payFull'] },
                  { value: 'split', label: m['s93.add.paySplit'] },
                ]}
              />
              <p className="m-0 text-footnote text-label-secondary">
                {mode === 'full'
                  ? m['s93.add.payFullHint']
                  : m['s93.add.paySplitHint']}
              </p>
              {mode === 'split' ? (
                <InstallmentSchedule
                  price={offer.price}
                  currency={offer.currency}
                  locale={locale}
                  rows={rows}
                  onRowsChange={(next) => {
                    setRows(next);
                  }}
                  upfront={upfront}
                  onUpfrontChange={setUpfront}
                  valid={scheduleValid}
                  showErrors={scheduleChecked}
                />
              ) : null}
            </fieldset>
            {failure ? (
              <div
                id="manual-client-error"
                tabIndex={-1}
                className="outline-none"
              >
                <AlertNotification
                  tone="error"
                  title={errorsByFailure[failure]}
                  dismissible={false}
                />
              </div>
            ) : null}
            <p className="m-0 text-footnote text-label-secondary">
              {m['s93.add.submitHint']}
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-separator-opaque pt-5">
          {step > 0 ? (
            <FlowBack
              label={m['s93.add.back']}
              dir={dir}
              onClick={() => setStep(step - 1)}
            />
          ) : (
            <span />
          )}
          {step < 2 ? (
            <Button size="lg" onClick={next} className="min-w-36">
              {m['s93.add.continue']}
              <FlowNextIcon dir={dir} />
            </Button>
          ) : (
            <LoadingButton
              onAction={submit}
              externalStatus={pending ? 'pending' : 'idle'}
              pendingLabel={m['clientSignup.pending']}
              disabled={pending}
            >
              {m['clientSignup.submit']}
            </LoadingButton>
          )}
        </div>
      </MultiStepFlow>
    </form>
  );
}
