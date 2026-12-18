'use client';

import {
  useActionState,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Bidi } from '../../../components/ui/Bidi';
import { CpAnchorButton, CpButton } from '../../../components/cp/core/CpButton';
import { PasswordRules } from '../../../components/cp/register/PasswordRules';
import { PHONE_NUMBER_GROUP_DIRECTION } from '../../../components/branding/registration-hero';
import { cpCopy } from '../../../lib/client-portal/copy';
import {
  runSignupActionSafely,
  signupResult,
  type SignupLocale,
  type SignupPublicResult,
} from '../../../lib/client-accounts/results';
import type { PhoneCountryOption } from '../../../lib/client-accounts/phone';
import { getMessages } from '../../../lib/i18n';
import { usernameFormatIssue } from '../../../lib/leaderboard/username';
import { parseSignupIdentity, type SignupIdentityField } from './schema';
import styles from '../../../components/cp/register/SignupForm.module.css';

type SignupAction = (
  previous: SignupPublicResult,
  formData: FormData,
) => Promise<SignupPublicResult>;

const subscribeToHydration = () => () => {};
const getHydratedSnapshot = () => true;
const getServerHydrationSnapshot = () => false;

function newRequestSecret(): string {
  const bytes = new Uint8Array(32);
  window.crypto.getRandomValues(bytes);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

/** S55-PO-9 Q14: the approved message for the specific format rule that failed. */
function usernameFormatMessage(
  value: string,
  messages: {
    usernameTooShort: string;
    usernameTooLong: string;
    usernameInvalidChars: string;
    fieldError: string;
  },
): string {
  switch (usernameFormatIssue(value)) {
    case 'too_short':
      return messages.usernameTooShort;
    case 'too_long':
      return messages.usernameTooLong;
    case 'invalid_chars':
      return messages.usernameInvalidChars;
    default:
      return messages.fieldError;
  }
}

export async function runValidatedSignupAction(
  action: SignupAction,
  previous: SignupPublicResult,
  formData: FormData,
  locale: SignupLocale,
): Promise<SignupPublicResult> {
  const validation = parseSignupIdentity(formData);
  if (!validation.value) return signupResult('invalid_input', locale);
  return runSignupActionSafely(action, previous, formData, locale);
}

export function SignupForm({
  action,
  locale,
  phoneCountries,
  packageProjection,
}: {
  action: SignupAction;
  locale: SignupLocale;
  phoneCountries: PhoneCountryOption[];
  packageProjection?: {
    name_ar: string;
    name_en: string;
    description_ar: string;
    description_en: string;
  };
}) {
  const submittingRef = useRef(false);
  const [submissionSequence, setSubmissionSequence] = useState(0);
  const [result, formAction, pending] = useActionState(
    async (previous: SignupPublicResult, formData: FormData) => {
      try {
        return await runValidatedSignupAction(
          action,
          previous,
          formData,
          locale,
        );
      } finally {
        submittingRef.current = false;
        setSubmissionSequence((sequence) => sequence + 1);
      }
    },
    signupResult('invalid_input', locale),
  );
  const hydrated = useSyncExternalStore(
    subscribeToHydration,
    getHydratedSnapshot,
    getServerHydrationSnapshot,
  );
  const [country, setCountry] = useState('EG');
  const [nationalNumber, setNationalNumber] = useState('');
  const [name, setName] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [username, setUsername] = useState('');
  const [telegramUsername, setTelegramUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const cp = cpCopy(locale);
  const [submitted, setSubmitted] = useState(false);
  const [usernameServerErrorDismissed, setUsernameServerErrorDismissed] =
    useState(false);
  const [touchedIdentityFields, setTouchedIdentityFields] = useState<
    SignupIdentityField[]
  >([]);
  const [identityInvalidFields, setIdentityInvalidFields] = useState<
    SignupIdentityField[]
  >([]);
  const [identityFocusRequest, setIdentityFocusRequest] = useState(0);
  const focusIdentityErrorAfterRenderRef = useRef(false);
  const focusPendingStatusRef = useRef(false);
  const submitButtonRef = useRef<HTMLButtonElement>(null);
  const previousResultFocusRef = useRef<{
    result: SignupPublicResult;
    sequence: number;
  } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const resultRef = useRef<HTMLParagraphElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const dateOfBirthRef = useRef<HTMLInputElement>(null);
  const usernameRef = useRef<HTMLInputElement>(null);
  const telegramUsernameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const allMessages = getMessages(locale);
  const messages = {
    name: allMessages['clientSignup.name'],
    dateOfBirth: allMessages['clientSignup.dateOfBirth'],
    username: allMessages['clientSignup.username'],
    usernameUnavailable: allMessages['clientSignup.usernameUnavailable'],
    usernameTooShort: allMessages['clientSignup.username.tooShort'],
    usernameTooLong: allMessages['clientSignup.username.tooLong'],
    usernameInvalidChars: allMessages['clientSignup.username.invalidChars'],
    telegramUsername: allMessages['clientSignup.telegramUsername'],
    optional: allMessages['clientSignup.optional'],
    email: allMessages['clientSignup.email'],
    country: allMessages['clientSignup.country'],
    phone: allMessages['clientSignup.phone'],
    password: allMessages['clientSignup.password'],
    submit: allMessages['clientSignup.submit'],
    pending: allMessages['clientSignup.pending'],
    fieldError: allMessages['clientSignup.fieldError'],
    signedIn: allMessages['clientSignup.signedIn'],
  };
  const selectedCountry =
    phoneCountries.find((option) => option.code === country) ??
    phoneCountries.find((option) => option.code === 'EG');
  const showUsernameServerError =
    !pending &&
    !usernameServerErrorDismissed &&
    result.invalidFields?.includes('username') === true;

  function validateTouchedField(field: SignupIdentityField) {
    if (!formRef.current) return;
    const validation = parseSignupIdentity(new FormData(formRef.current));
    setIdentityInvalidFields((current) =>
      validation.invalidFields.includes(field)
        ? [...new Set([...current, field])]
        : current.filter((candidate) => candidate !== field),
    );
  }

  function blurIdentityField(field: SignupIdentityField) {
    // A submitting form disables its inputs, which can emit blur/focusout while
    // the action is in flight. Reading FormData then sees disabled fields as
    // absent and would mark every identity field invalid during the pending
    // state, so blur validation is skipped until the inputs are re-enabled.
    if (pending) return;
    setTouchedIdentityFields((current) =>
      current.includes(field) ? current : [...current, field],
    );
    validateTouchedField(field);
  }

  function changeIdentityField(field: SignupIdentityField) {
    if (touchedIdentityFields.includes(field)) validateTouchedField(field);
  }

  useEffect(() => {
    if (!submitted) return;
    const firstIdentityError = (
      ['name', 'dateOfBirth', 'username', 'telegramUsername'] as const
    ).find((field) => identityInvalidFields.includes(field));
    if (firstIdentityError) {
      const identityRefs = {
        name: nameRef,
        dateOfBirth: dateOfBirthRef,
        username: usernameRef,
        telegramUsername: telegramUsernameRef,
      } as const;
      if (focusIdentityErrorAfterRenderRef.current) {
        focusIdentityErrorAfterRenderRef.current = false;
        identityRefs[firstIdentityError].current?.focus();
      }
      return;
    }
  }, [identityFocusRequest, identityInvalidFields, submitted]);

  useEffect(() => {
    if (!submitted || pending || submissionSequence === 0) return;
    const previous = previousResultFocusRef.current;
    if (previous?.result === result && previous.sequence === submissionSequence)
      return;
    previousResultFocusRef.current = {
      result,
      sequence: submissionSequence,
    };
    if (result.status === 'invalid_input' && result.invalidFields?.length) {
      const firstInvalid = (
        [
          'name',
          'dateOfBirth',
          'username',
          'telegramUsername',
          'email',
          'phone',
          'password',
        ] as const
      ).find((field) => result.invalidFields?.includes(field));
      const fieldRef = {
        name: nameRef,
        dateOfBirth: dateOfBirthRef,
        username: usernameRef,
        telegramUsername: telegramUsernameRef,
        email: emailRef,
        phone: phoneRef,
        password: passwordRef,
      } as const;
      if (firstInvalid) fieldRef[firstInvalid].current?.focus();
      return;
    }
    resultRef.current?.focus();
  }, [pending, result, submitted, submissionSequence]);

  useEffect(() => {
    if (!pending || !focusPendingStatusRef.current) return;
    focusPendingStatusRef.current = false;
    resultRef.current?.focus();
  }, [pending]);

  if (result.status === 'sign_out_required')
    return (
      <p role="status" className={styles.message}>
        {messages.signedIn}
      </p>
    );

  return (
    <>
      {packageProjection &&
      (packageProjection.description_ar || packageProjection.description_en) ? (
        <section
          className="grid gap-2 rounded-xl border border-black/10 p-4"
          aria-label={locale === 'ar' ? 'وصف الباقة' : 'Package description'}
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
        >
          <h2>
            {locale === 'ar'
              ? packageProjection.name_ar
              : packageProjection.name_en}
          </h2>
          <p>
            {locale === 'ar'
              ? packageProjection.description_ar
              : packageProjection.description_en}
          </p>
        </section>
      ) : null}
      <form
        ref={formRef}
        action={formAction}
        data-hydrated={hydrated ? 'true' : 'false'}
        className={styles.form}
        onSubmit={(event) => {
          if (submittingRef.current) {
            event.preventDefault();
            return;
          }
          const validation = parseSignupIdentity(
            new FormData(event.currentTarget),
          );
          if (!validation.value) {
            event.preventDefault();
            const firstIdentityError = (
              ['name', 'dateOfBirth', 'username', 'telegramUsername'] as const
            ).find((field) => validation.invalidFields.includes(field));
            if (firstIdentityError) {
              focusIdentityErrorAfterRenderRef.current = true;
              setIdentityFocusRequest((request) => request + 1);
            }
            setSubmitted(true);
            setTouchedIdentityFields([
              'name',
              'dateOfBirth',
              'username',
              'telegramUsername',
            ]);
            setIdentityInvalidFields(validation.invalidFields);
            return;
          }
          submittingRef.current = true;
          focusPendingStatusRef.current =
            document.activeElement === submitButtonRef.current;
          setSubmitted(true);
          setUsernameServerErrorDismissed(false);
          const secret =
            event.currentTarget.elements.namedItem('request_secret');
          if (secret instanceof HTMLInputElement)
            secret.value = newRequestSecret();
        }}
        noValidate
      >
        <input type="hidden" name="request_secret" defaultValue="" />
        <input
          type="hidden"
          name="phone"
          value={JSON.stringify({ country, nationalNumber })}
          readOnly
        />
        <fieldset className={styles.group}>
          <legend className={styles.legend}>{cp('register.aboutYou')}</legend>
          <label className={styles.field}>
            <span>{messages.name}</span>
            <span
              className={styles.control}
              data-error={
                (submitted || touchedIdentityFields.includes('name')) &&
                (identityInvalidFields.includes('name') ||
                  result.invalidFields?.includes('name'))
                  ? 'true'
                  : undefined
              }
            >
              <input
                ref={nameRef}
                name="name"
                aria-label={messages.name}
                aria-describedby={
                  (submitted || touchedIdentityFields.includes('name')) &&
                  (identityInvalidFields.includes('name') ||
                    result.invalidFields?.includes('name'))
                    ? 'signup-name-error'
                    : undefined
                }
                type="text"
                value={name}
                onChange={(event) => {
                  setName(event.currentTarget.value);
                  changeIdentityField('name');
                }}
                autoComplete="name"
                required
                disabled={pending}
                onBlur={() => blurIdentityField('name')}
                aria-invalid={
                  (submitted || touchedIdentityFields.includes('name')) &&
                  (identityInvalidFields.includes('name') ||
                    result.invalidFields?.includes('name'))
                }
              />
            </span>
            {(submitted || touchedIdentityFields.includes('name')) &&
              (identityInvalidFields.includes('name') ||
                result.invalidFields?.includes('name')) && (
                <span id="signup-name-error" className={styles.fieldError}>
                  {messages.fieldError}
                </span>
              )}
          </label>
          <label className={styles.field}>
            <span>{messages.dateOfBirth}</span>
            <span
              className={styles.control}
              data-error={
                identityInvalidFields.includes('dateOfBirth') ||
                result.invalidFields?.includes('dateOfBirth')
                  ? 'true'
                  : undefined
              }
            >
              <input
                ref={dateOfBirthRef}
                name="dateOfBirth"
                aria-label={messages.dateOfBirth}
                aria-describedby={
                  (submitted ||
                    touchedIdentityFields.includes('dateOfBirth')) &&
                  (identityInvalidFields.includes('dateOfBirth') ||
                    result.invalidFields?.includes('dateOfBirth'))
                    ? 'signup-date-of-birth-error'
                    : undefined
                }
                type="date"
                autoComplete="bday"
                value={dateOfBirth}
                onChange={(event) => {
                  setDateOfBirth(event.currentTarget.value);
                  changeIdentityField('dateOfBirth');
                }}
                onBlur={() => blurIdentityField('dateOfBirth')}
                required
                disabled={pending}
                aria-invalid={
                  (submitted ||
                    touchedIdentityFields.includes('dateOfBirth')) &&
                  (identityInvalidFields.includes('dateOfBirth') ||
                    result.invalidFields?.includes('dateOfBirth'))
                }
              />
            </span>
            {(submitted || touchedIdentityFields.includes('dateOfBirth')) &&
              (identityInvalidFields.includes('dateOfBirth') ||
                result.invalidFields?.includes('dateOfBirth')) && (
                <span
                  id="signup-date-of-birth-error"
                  className={styles.fieldError}
                >
                  {messages.fieldError}
                </span>
              )}
          </label>
          <label className={styles.field}>
            <span>{messages.username}</span>
            <span
              className={styles.control}
              data-error={
                identityInvalidFields.includes('username') ||
                showUsernameServerError
                  ? 'true'
                  : undefined
              }
            >
              <input
                ref={usernameRef}
                name="username"
                aria-label={messages.username}
                aria-describedby={
                  (submitted || touchedIdentityFields.includes('username')) &&
                  (identityInvalidFields.includes('username') ||
                    showUsernameServerError)
                    ? 'signup-username-error'
                    : undefined
                }
                type="text"
                autoComplete="username"
                value={username}
                onChange={(event) => {
                  setUsername(event.currentTarget.value);
                  if (result.invalidFields?.includes('username')) {
                    setUsernameServerErrorDismissed(true);
                    setTouchedIdentityFields((current) =>
                      current.includes('username')
                        ? current
                        : [...current, 'username'],
                    );
                    validateTouchedField('username');
                  }
                  changeIdentityField('username');
                }}
                onBlur={() => blurIdentityField('username')}
                required
                disabled={pending}
                aria-invalid={
                  (submitted || touchedIdentityFields.includes('username')) &&
                  (identityInvalidFields.includes('username') ||
                    showUsernameServerError)
                }
              />
            </span>
            {(submitted || touchedIdentityFields.includes('username')) &&
              (identityInvalidFields.includes('username') ||
                showUsernameServerError) && (
                <span id="signup-username-error" className={styles.fieldError}>
                  <Bidi>
                    {showUsernameServerError
                      ? messages.usernameUnavailable
                      : identityInvalidFields.includes('username')
                        ? usernameFormatMessage(username, messages)
                        : messages.fieldError}
                  </Bidi>
                </span>
              )}
          </label>
          <label className={styles.field}>
            <span>
              {messages.telegramUsername} ({messages.optional})
            </span>
            <span
              className={styles.control}
              data-error={
                identityInvalidFields.includes('telegramUsername') ||
                result.invalidFields?.includes('telegramUsername')
                  ? 'true'
                  : undefined
              }
            >
              <input
                ref={telegramUsernameRef}
                name="telegramUsername"
                aria-label={`${messages.telegramUsername} (${messages.optional})`}
                aria-describedby={
                  (submitted ||
                    touchedIdentityFields.includes('telegramUsername')) &&
                  (identityInvalidFields.includes('telegramUsername') ||
                    result.invalidFields?.includes('telegramUsername'))
                    ? 'signup-telegram-error'
                    : undefined
                }
                type="text"
                autoComplete="off"
                value={telegramUsername}
                onChange={(event) => {
                  setTelegramUsername(event.currentTarget.value);
                  changeIdentityField('telegramUsername');
                }}
                onBlur={() => blurIdentityField('telegramUsername')}
                disabled={pending}
                aria-invalid={
                  (submitted ||
                    touchedIdentityFields.includes('telegramUsername')) &&
                  (identityInvalidFields.includes('telegramUsername') ||
                    result.invalidFields?.includes('telegramUsername'))
                }
              />
            </span>
            {(submitted ||
              touchedIdentityFields.includes('telegramUsername')) &&
              (identityInvalidFields.includes('telegramUsername') ||
                result.invalidFields?.includes('telegramUsername')) && (
                <span id="signup-telegram-error" className={styles.fieldError}>
                  {messages.fieldError}
                </span>
              )}
          </label>
        </fieldset>
        <fieldset className={styles.group}>
          <legend className={styles.legend}>{cp('register.account')}</legend>
          <label className={styles.field}>
            <span>{messages.email}</span>
            <span
              className={styles.control}
              data-error={
                submitted && result.invalidFields?.includes('email')
                  ? 'true'
                  : undefined
              }
            >
              <input
                ref={emailRef}
                name="email"
                aria-label={messages.email}
                aria-describedby={
                  submitted && result.invalidFields?.includes('email')
                    ? 'signup-email-error'
                    : undefined
                }
                type="email"
                value={email}
                onChange={(event) => setEmail(event.currentTarget.value)}
                autoComplete="email"
                required
                disabled={pending}
                aria-invalid={
                  submitted && result.invalidFields?.includes('email')
                }
              />
            </span>
            {submitted && result.invalidFields?.includes('email') && (
              <span id="signup-email-error" className={styles.fieldError}>
                {messages.fieldError}
              </span>
            )}
          </label>
          <div className={styles.phoneFields}>
            <label className={styles.field}>
              <span>{messages.country}</span>
              <span className={`${styles.control} ${styles.select}`}>
                <select
                  aria-label={messages.country}
                  value={country}
                  disabled={pending}
                  onChange={(event) => setCountry(event.currentTarget.value)}
                >
                  {phoneCountries.map((option) => (
                    <option key={option.code} value={option.code}>
                      {option.name} (+{option.callingCode})
                    </option>
                  ))}
                </select>
              </span>
            </label>
            <label className={styles.field}>
              <span>{messages.phone}</span>
              <span
                className={`${styles.control} ${styles.phoneNumber}`}
                data-testid="phone-number-group"
                dir={PHONE_NUMBER_GROUP_DIRECTION}
                data-error={
                  submitted && result.invalidFields?.includes('phone')
                    ? 'true'
                    : undefined
                }
              >
                <span aria-hidden="true" data-testid="country-calling-code">
                  <Bidi dir="ltr">+{selectedCountry?.callingCode ?? '20'}</Bidi>
                </span>
                <input
                  ref={phoneRef}
                  aria-label={messages.phone}
                  aria-describedby={
                    submitted && result.invalidFields?.includes('phone')
                      ? 'signup-phone-error'
                      : undefined
                  }
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel-national"
                  required
                  disabled={pending}
                  value={nationalNumber}
                  onChange={(event) =>
                    setNationalNumber(event.currentTarget.value)
                  }
                  aria-invalid={
                    submitted && result.invalidFields?.includes('phone')
                  }
                />
              </span>
              {submitted && result.invalidFields?.includes('phone') && (
                <span id="signup-phone-error" className={styles.fieldError}>
                  {messages.fieldError}
                </span>
              )}
            </label>
          </div>
          <label className={styles.field}>
            <span>{messages.password}</span>
            <span
              className={styles.control}
              data-error={
                submitted && result.invalidFields?.includes('password')
                  ? 'true'
                  : undefined
              }
            >
              <input
                ref={passwordRef}
                name="password"
                aria-label={messages.password}
                aria-describedby={
                  submitted && result.invalidFields?.includes('password')
                    ? 'signup-password-rules signup-password-error'
                    : 'signup-password-rules'
                }
                type={passwordVisible ? 'text' : 'password'}
                dir="ltr"
                value={password}
                onChange={(event) => setPassword(event.currentTarget.value)}
                autoComplete="new-password"
                required
                disabled={pending}
                aria-invalid={
                  submitted && result.invalidFields?.includes('password')
                }
              />
              <button
                type="button"
                className={styles.reveal}
                aria-label={
                  passwordVisible
                    ? cp('register.hidePassword')
                    : cp('register.showPassword')
                }
                aria-pressed={passwordVisible}
                disabled={pending}
                onClick={() => setPasswordVisible((visible) => !visible)}
              >
                {passwordVisible ? (
                  <EyeOff size={18} aria-hidden />
                ) : (
                  <Eye size={18} aria-hidden />
                )}
              </button>
            </span>
            {submitted && result.invalidFields?.includes('password') && (
              <span id="signup-password-error" className={styles.fieldError}>
                {messages.fieldError}
              </span>
            )}
          </label>
          <PasswordRules value={password} locale={locale} />
        </fieldset>
        <CpButton
          ref={submitButtonRef}
          type="submit"
          size="lg"
          block
          disabled={pending}
          aria-busy={pending || undefined}
        >
          {pending ? messages.pending : messages.submit}
        </CpButton>
        {submitted &&
          (pending || submissionSequence > 0) &&
          !(
            result.status === 'invalid_input' &&
            usernameServerErrorDismissed &&
            result.invalidFields?.length === 1 &&
            result.invalidFields.includes('username')
          ) && (
            <p
              ref={resultRef}
              tabIndex={-1}
              role={
                pending
                  ? 'status'
                  : result.status === 'invalid_input'
                    ? 'alert'
                    : 'status'
              }
              className={styles.message}
              data-result-status={result.status}
              data-pending={pending ? '' : undefined}
              aria-live="polite"
            >
              {pending
                ? messages.pending
                : result.status === 'invalid_input' &&
                    result.invalidFields?.includes('username') &&
                    !usernameServerErrorDismissed
                  ? messages.usernameUnavailable
                  : result.message}
            </p>
          )}
        {!pending && submissionSequence > 0 && result.status === 'complete' && (
          <CpAnchorButton href="/login" tone="secondary" size="lg" block>
            {cp('register.completeNext')}
          </CpAnchorButton>
        )}
      </form>
    </>
  );
}
