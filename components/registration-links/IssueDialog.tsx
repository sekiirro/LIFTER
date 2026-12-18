'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronsUpDown,
  Copy,
  ExternalLink,
  Link2,
  LoaderCircle,
  LockKeyhole,
  Plus,
  Share2,
  X,
} from 'lucide-react';
import { issueRegistrationLinkAction } from '../../app/(app)/registration-links/actions';
import type { Locale } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import { currencyExponent } from '../../lib/packages/money';
import {
  decimalToMinor,
  type LinkOffer,
  type ListedLink,
} from '../../lib/registration-links/list-model';
import {
  deriveTerms,
  type CustomRow,
  type TermsMode,
} from '../../lib/registration-links/terms';
import {
  Amount,
  marketName,
  PackageIdentity,
  PaymentSchedule,
  rateText,
} from './parts';
import styles from './links.module.css';

const modes = {
  full: 'payFull',
  split: 'paySplit',
  custom: 'payCustom',
} as const;
const initialRows: CustomRow[] = [
  { amount: '', offset: '0' },
  { amount: '', offset: '' },
];
const digits = (value: string) =>
  value
    .replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 15))
    .replace('٫', '.');

export function IssueDialog({
  workspaceId,
  offers,
  canSchedule,
  locale,
  onClose,
  onIssued,
  onOutdated,
  onExpired,
  issuedRow,
  now,
  stamp,
}: {
  workspaceId: string;
  offers: LinkOffer[];
  canSchedule: boolean;
  locale: Locale;
  onClose: () => void;
  onIssued: (linkId: string) => void;
  onOutdated: () => void;
  onExpired?: () => void;
  issuedRow: ListedLink | undefined;
  now: number;
  stamp: (iso: string) => string;
}) {
  const m = getMessages(locale);
  const t = <K extends string>(key: K) => m[`s93.rl.${key}` as keyof typeof m];
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef(false);
  const generation = useRef(0);
  const requestKey = useRef<string | null>(null);
  const clipboard = useRef(false);
  const oldHeight = useRef(0);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const address = useRef<HTMLTextAreaElement>(null);
  const [offerId, setOfferId] = useState(offers[0]?.versionId);
  const offer = offers.find((item) => item.versionId === offerId) ?? offers[0];
  const [view, setView] = useState<'config' | 'picker' | 'receipt' | 'discard'>(
    'config',
  );
  const [mode, setMode] = useState<TermsMode>('full');
  const [upfront, setUpfront] = useState('');
  const [rows, setRows] = useState(initialRows);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const [validate, setValidate] = useState(false);
  const [receipt, setReceipt] = useState<{
    url: string;
    offer: LinkOffer;
    expiresAt?: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyPulse, setCopyPulse] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [ambiguous, setAmbiguous] = useState(false);
  const places = currencyExponent(offer?.currency ?? '') ?? 0;
  const toMinor = (input: string) =>
    decimalToMinor(digits(input), places) ?? '';
  const price = offer?.priceMinor ?? '0';
  const terms = deriveTerms({
    mode,
    priceMinor: price,
    upfront: toMinor(upfront),
    rows: rows.map((row) => ({
      amount: toMinor(row.amount),
      offset: digits(row.offset),
    })),
  });
  const ready =
    terms.valid &&
    !terms.sequenceError &&
    (mode !== 'split' || terms.paymentCount === 2);
  const problem =
    mode === 'split'
      ? t('errUpfront')
      : terms.sequenceError
        ? t('errOrder')
        : terms.sumMismatch
          ? t('errSum')
          : t('errRows');
  const close = () => dialog.current?.close();
  const dismiss = () => {
    if (pending.current) return;
    if (view === 'picker') setView('config');
    else if (view === 'discard') setView('receipt');
    else if (receipt && !copied) setView('discard');
    else close();
  };

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (!node.open) node.showModal();
    const invalidate = () => {
      generation.current++;
    };
    const hide = () => {
      invalidate();
      if (address.current) address.current.value = '';
      setReceipt(null);
      node.close();
    };
    window.addEventListener('pagehide', hide);
    return () => {
      invalidate();
      clearTimeout(copyTimer.current);
      window.removeEventListener('pagehide', hide);
    };
  }, []);

  useLayoutEffect(() => {
    const node = dialog.current;
    if (!node?.open) return;
    if (view === 'receipt' && oldHeight.current) {
      const from = oldHeight.current;
      oldHeight.current = 0;
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        node.animate(
          [
            { height: `${from}px`, overflow: 'hidden' },
            { height: `${node.offsetHeight}px`, overflow: 'hidden' },
          ],
          { duration: 280, easing: 'cubic-bezier(.22,1,.36,1)' },
        );
      }
    }
    node.scrollTop = 0;
    node
      .querySelector<HTMLElement>('[data-start]')
      ?.focus({ preventScroll: true });
  }, [view]);

  useEffect(() => {
    const node = dialog.current;
    if (node?.open)
      node
        .querySelector<HTMLElement>('[data-start]')
        ?.focus({ preventScroll: true });
  }, []);

  const cutoff = receipt?.expiresAt ?? issuedRow?.expires_at;
  const unavailable = Boolean(
    issuedRow?.consumed_at || (cutoff && Date.parse(cutoff) <= now),
  );
  useEffect(() => {
    if (receipt && unavailable && dialog.current?.open) {
      dialog.current.close();
      onExpired?.();
    }
  }, [receipt, unavailable, onExpired]);

  const resetDraft = (nextMode: TermsMode) => {
    setMode(nextMode);
    setRows(initialRows);
    setUpfront('');
    setValidate(false);
    setFailure('');
    requestKey.current = null;
  };
  const submit = async () => {
    if (!offer || pending.current || receipt) return;
    if (!ready) {
      setValidate(true);
      dialog.current
        ?.querySelector<HTMLInputElement>('input:not(:disabled)')
        ?.focus();
      return;
    }
    if (!navigator.onLine) {
      setFailure(t('offline'));
      return;
    }
    pending.current = true;
    setBusy(true);
    setFailure('');
    const turn = generation.current;
    requestKey.current ??= crypto.randomUUID();
    const base = {
      workspaceId,
      packageVersionId: offer.versionId,
      requestKey: requestKey.current,
    };
    try {
      const result = await issueRegistrationLinkAction(
        terms.flexible
          ? { ...base, paymentTerms: terms.flexible }
          : { ...base, installments: terms.schedule },
      );
      if (turn !== generation.current) return;
      if (result.status === 'ok') {
        oldHeight.current = dialog.current?.offsetHeight ?? 0;
        setReceipt({
          url: result.link,
          offer,
          expiresAt: result.expiresAt,
        });
        setView('receipt');
        onIssued(result.linkId);
      } else if (result.status === 'duplicate') {
        setFailure(t('duplicate'));
        onOutdated();
      } else if (result.status === 'stale_terms') {
        setFailure(m['registration.stale_terms']);
        onOutdated();
      } else if (result.status === 'unavailable') {
        setFailure(t('uncertain'));
        setAmbiguous(true);
      } else {
        setFailure(m[`registration.${result.status}`]);
      }
    } catch {
      if (turn === generation.current) {
        setFailure(t('uncertain'));
        setAmbiguous(true);
      }
    } finally {
      if (turn === generation.current) {
        pending.current = false;
        setBusy(false);
      }
    }
  };
  const copy = async () => {
    if (!receipt || clipboard.current || unavailable) return;
    clipboard.current = true;
    const turn = generation.current;
    try {
      await navigator.clipboard.writeText(receipt.url);
      if (turn !== generation.current) return;
      setCopied(true);
      setCopyPulse(true);
      setFeedback(m['registration.copied']);
      clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopyPulse(false), 1600);
    } catch {
      if (turn !== generation.current) return;
      setFeedback(t('copyFailed'));
      address.current?.focus();
      address.current?.select();
    } finally {
      clipboard.current = false;
    }
  };
  const share = async () => {
    if (!receipt || unavailable) return;
    if (!navigator.share) {
      setFeedback(t('shareUnavailable'));
      dialog.current?.querySelector<HTMLElement>('[data-start]')?.focus();
      return;
    }
    const turn = generation.current;
    try {
      await navigator.share({ url: receipt.url });
      if (turn === generation.current) setFeedback(t('shareOpened'));
    } catch (error) {
      if (turn === generation.current)
        setFeedback(
          t(
            error instanceof DOMException && error.name === 'AbortError'
              ? 'shareCancelled'
              : 'shareFailed',
          ),
        );
    }
  };
  const nameOf = (item: LinkOffer) =>
    locale === 'ar' ? item.nameAr || item.nameEn : item.nameEn || item.nameAr;
  const needle = search.trim().toLocaleLowerCase();
  const matchingOffers = offers.filter((item) =>
    [
      item.nameAr,
      item.nameEn,
      marketName(item.market, 'en'),
      marketName(item.market, 'ar'),
      item.currency,
    ].some((part) => part?.toLocaleLowerCase().includes(needle)),
  );
  const identity = (item: LinkOffer) => (
    <PackageIdentity
      name={nameOf(item)}
      rank={item.tierRank}
      meta={[
        marketName(item.market, locale),
        `${item.durationDays} ${m['registration.days']}`,
        item.tier[locale],
      ]
        .filter(Boolean)
        .join(' · ')}
    />
  );
  const amount = (minor: string, currency: string) => (
    <Amount minor={minor} currency={currency} locale={locale} />
  );
  const title = t(
    {
      config: 'createTitle',
      picker: 'choose',
      receipt: 'receiptTitle',
      discard: 'discardTitle',
    }[view],
  );
  const stale = failure === m['registration.stale_terms'];
  const duplicate = failure === t('duplicate');
  const blocked = busy || ambiguous || stale || duplicate;
  const field = (
    label: string,
    value: string,
    change: (next: string) => void,
    isOffset = false,
    locked = false,
  ) => (
    <label className={styles.field}>
      <small>{label}</small>
      <input
        dir="ltr"
        value={value}
        placeholder={isOffset ? undefined : '0.00'}
        inputMode={isOffset ? 'numeric' : 'decimal'}
        disabled={blocked || locked}
        onChange={(event) => {
          change(event.target.value);
          setValidate(false);
          setFailure('');
        }}
      />
    </label>
  );

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby="rl-issue-title"
      onClose={onClose}
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const box = event.currentTarget.getBoundingClientRect();
        if (
          event.clientX < box.left ||
          event.clientX > box.right ||
          event.clientY < box.top ||
          event.clientY > box.bottom
        )
          dismiss();
      }}
    >
      <div className={styles.stack}>
        <div className={styles.pair}>
          <h2 id="rl-issue-title">{title}</h2>
          <button
            type="button"
            className={styles.iconClose}
            disabled={busy}
            aria-label={m['registration.close']}
            onClick={dismiss}
          >
            <X size={19} />
          </button>
        </div>
        {view === 'config' &&
          (offer ? (
            <>
              <div className={styles.tight}>
                <small>{t('packageOffer')}</small>
                <button
                  type="button"
                  data-start
                  className={styles.choose}
                  disabled={blocked}
                  onClick={() => {
                    setSearch('');
                    setView('picker');
                  }}
                >
                  {identity(offer)}
                  <ChevronsUpDown size={19} />
                </button>
              </div>
              <div
                className={`${styles.panel} ${styles.stack}`}
                key={offer.versionId}
              >
                <div className={styles.pair}>
                  <span className={styles.big}>
                    {amount(price, offer.currency)}
                  </span>
                  {offer.commissionBp != null && (
                    <div>
                      <small>{m['registration.rate']}</small>
                      <bdi dir="ltr">{rateText(offer.commissionBp)}</bdi>
                    </div>
                  )}
                </div>
                {ready ? (
                  <PaymentSchedule
                    rows={terms.schedule}
                    price={price}
                    currency={offer.currency}
                    locale={locale}
                  />
                ) : (
                  <small>{t(mode === 'split' ? 'timing' : 'errSum')}</small>
                )}
                {mode === 'custom' && (
                  <div className={styles.pair}>
                    <small>{t('sum')}</small>
                    {amount(terms.total, offer.currency)}
                  </div>
                )}
              </div>
              {canSchedule && (
                <div className={styles.tight}>
                  <strong>{t('arrangement')}</strong>
                  <div
                    className={styles.modeTabs}
                    role="group"
                    aria-label={t('arrangement')}
                  >
                    {(Object.keys(modes) as TermsMode[]).map((value) => (
                      <button
                        type="button"
                        key={value}
                        aria-pressed={mode === value}
                        disabled={blocked}
                        onClick={() => mode !== value && resetDraft(value)}
                      >
                        {t(modes[value])}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {mode === 'split' &&
                field(
                  `${t('upfront')} · ${offer.currency}`,
                  upfront,
                  setUpfront,
                )}
              {mode === 'custom' && (
                <div className={styles.tight}>
                  {rows.map((row, index) => {
                    const update = (patch: Partial<CustomRow>) =>
                      setRows(
                        rows.map((r, i) =>
                          i === index ? { ...r, ...patch } : r,
                        ),
                      );
                    return (
                      <div key={index} className={styles.editRow}>
                        {field(
                          `${index ? `${t('amount')} ${index + 1}` : t('upfront')} · ${offer.currency}`,
                          row.amount,
                          (amount) => update({ amount }),
                        )}
                        {field(
                          t(index ? 'offsetDays' : 'onApproval'),
                          row.offset,
                          (offset) => update({ offset }),
                          true,
                          index === 0,
                        )}
                        {index > 0 && rows.length > 2 && (
                          <button
                            type="button"
                            className={styles.iconClose}
                            disabled={blocked}
                            aria-label={`${t('remove')} ${index + 1}`}
                            onClick={() =>
                              setRows(rows.filter((_, i) => i !== index))
                            }
                          >
                            <X size={16} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                  <button
                    type="button"
                    className={styles.tint}
                    disabled={blocked}
                    onClick={() => {
                      setRows([...rows, { amount: '', offset: '' }]);
                      requestAnimationFrame(() =>
                        dialog.current
                          ?.querySelectorAll<HTMLInputElement>(
                            'input[inputmode="decimal"]',
                          )
                          .item(rows.length)
                          ?.focus(),
                      );
                    }}
                  >
                    <Plus size={18} />
                    {t('add')}
                  </button>
                </div>
              )}
              {((validate && !ready) || failure) && (
                <p className={styles.error} role="alert">
                  {failure || problem}
                </p>
              )}
              <p className={styles.note}>
                <LockKeyhole size={17} />
                {t('locked')}
              </p>
              <button
                type="button"
                className={styles.primary}
                disabled={busy || failure === t('duplicate')}
                aria-busy={busy}
                onClick={
                  failure === m['registration.stale_terms']
                    ? () => {
                        setAmbiguous(false);
                        resetDraft('full');
                        setView('picker');
                      }
                    : submit
                }
              >
                {busy ? (
                  <LoaderCircle className={styles.spin} size={19} />
                ) : (
                  <Link2 size={19} />
                )}
                {busy
                  ? t('creating')
                  : failure === m['registration.stale_terms']
                    ? t('reviewPackage')
                    : t('confirm')}
              </button>
            </>
          ) : (
            <>
              <p className={styles.note}>
                <Link2 size={17} />
                {t('noPackages')}
              </p>
              <button
                type="button"
                data-start
                className={styles.tint}
                onClick={close}
              >
                {t('back')}
              </button>
            </>
          ))}
        {view === 'picker' && (
          <>
            <input
              data-start
              type="search"
              aria-label={t('choose')}
              placeholder={t('findPackage')}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <div className={styles.choices}>
              {matchingOffers.map((item) => (
                <button
                  type="button"
                  key={item.versionId}
                  aria-pressed={item.versionId === offer?.versionId}
                  onClick={() => {
                    if (item !== offer) resetDraft('full');
                    setOfferId(item.versionId);
                    setView('config');
                  }}
                >
                  {identity(item)}
                  {amount(item.priceMinor, item.currency)}
                </button>
              ))}
              {matchingOffers.length === 0 && (
                <p role="status">{t('noPackageMatch')}</p>
              )}
            </div>
            <button type="button" onClick={() => setView('config')}>
              {t('back')}
            </button>
          </>
        )}
        {view === 'receipt' && receipt && !unavailable && (
          <>
            <div className={styles.center} role="status">
              <div className={styles.successDisk}>
                <svg
                  width="36"
                  height="36"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m5 12 4 4L19 6" />
                </svg>
              </div>
              <h2>{t('receiptReady')}</h2>
              <p>{t('receiptHelp')}</p>
            </div>
            <div className={`${styles.receipt} ${styles.stack}`}>
              {identity(receipt.offer)}
              <textarea
                ref={address}
                dir="ltr"
                readOnly
                spellCheck={false}
                aria-label={t('urlField')}
                value={receipt.url}
                onClick={(event) => event.currentTarget.select()}
              />
              <button
                data-start
                type="button"
                className={styles.primary}
                data-copied={copyPulse}
                onClick={copy}
              >
                {copyPulse ? <Check size={19} /> : <Copy size={19} />}
                {copyPulse ? t('copied') : m['registration.copy']}
              </button>
              <div className={styles.actionPair}>
                <button
                  type="button"
                  className={styles.outline}
                  onClick={() =>
                    window.open(receipt.url, '_blank', 'noopener,noreferrer')
                  }
                >
                  <ExternalLink size={19} />
                  {t('open')}
                </button>
                <button
                  type="button"
                  className={styles.outline}
                  onClick={share}
                >
                  <Share2 size={19} />
                  {t('share')}
                </button>
              </div>
              {feedback && (
                <p className={styles.feedback} role="status">
                  {feedback}
                </p>
              )}
            </div>
            <div className={styles.pair}>
              <small>{t('receiptTotal')}</small>
              {amount(receipt.offer.priceMinor, receipt.offer.currency)}
            </div>
            <div className={styles.pair}>
              <small>{t('expiresCairo')}</small>
              <span>{cutoff ? stamp(cutoff) : t('missingMeta')}</span>
            </div>
            <button type="button" className={styles.tint} onClick={dismiss}>
              {t('done')}
            </button>
          </>
        )}
        {view === 'discard' && (
          <>
            <p>{t('discardHelp')}</p>
            <button
              data-start
              type="button"
              className={styles.primary}
              onClick={() => setView('receipt')}
            >
              {t('returnLink')}
            </button>
            <button type="button" className={styles.error} onClick={close}>
              {t('discard')}
            </button>
          </>
        )}
      </div>
    </dialog>
  );
}
