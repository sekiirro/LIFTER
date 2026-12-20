'use client';

/*
 * Package studio (P9-1). Designed from scratch (W9) over the existing F09 engine: pick a group
 * (market × type), read every price as a tier × length matrix, open a cell to publish a new
 * immutable version, toggle availability, read version history and draft the AR/EN description
 * with a client preview (description saving waits PO-BG-11). Money is entered in major units and
 * converted to exact minor units; commission is entered in percent and stored in basis points.
 */
import { Package, Plus } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import {
  initializePackageCategories,
  publishPackageVersion,
  setPackageOfferAvailable,
} from '../../../app/(app)/packages/actions';
import { fill, poCopy, type PoCopy } from '../../../lib/platform-owner/copy';
import {
  CURRENCIES,
  MARKETS,
  TYPES,
  bpToPercentInput,
  buildMatrix,
  percentToBp,
  toMajorInput,
  validateVersion,
  type Cell,
  type Column,
  type Market,
  type PackageStudioData,
  type PackageType,
  type Tier,
  type VersionDraft,
} from '../../../lib/platform-owner/packages';
import { toMinor } from '../../../lib/platform-owner/team';
import { Button } from '../../ds/Button';
import { InfoTooltip } from '../../ds/InfoTooltip';
import { PageHeader } from '../../ds/PageHeader';
import { SegmentedControl } from '../../ds/SegmentedControl';
import { TextField } from '../../ds/TextField';
import { Toggle } from '../../ds/Toggle';
import { ThemeStyle } from '../../priorities/shared';
import { useShellCopy } from '../../shell/wo/hooks';
import { AlertNotification } from '../../ui/AlertNotification';
import { ResponsiveDialog } from '../../ui/ResponsiveDialog';
import { money } from '../overview/format';
import '../workspaces/workspace-directory.css';
import './packages.css';

type Target = { tier: Tier; column: Column; cell: Cell | null };

export function lengthLabel(
  t: PoCopy,
  column: { months: number | null; days: number },
) {
  return column.months === null
    ? fill(t.pkDaysN, { n: column.days })
    : column.months === 1
      ? t.pkMonths1
      : fill(t.pkMonthsN, { n: column.months });
}

export function PackagesStudio({
  data,
  preview = false,
}: {
  data: PackageStudioData;
  preview?: boolean;
}) {
  const { locale, dir } = useShellCopy();
  const t = poCopy(locale);
  const router = useRouter();
  const reducedMotion = useReducedMotion() === true;
  const [market, setMarket] = useState<Market>('Egypt');
  const [type, setType] = useState<PackageType>('Year-round');
  const [target, setTarget] = useState<Target | null>(null);
  const [pending, start] = useTransition();
  const [setupFailed, setSetupFailed] = useState(false);
  const category =
    data.categories.find((c) => c.market === market && c.type === type) ?? null;
  const matrix = useMemo(() => buildMatrix(data, category), [data, category]);
  const tierName = (tier: Tier) =>
    data.tierNames[tier][locale === 'ar' ? 'ar' : 'en'];

  const setup = () =>
    start(async () => {
      if (preview) return;
      const result = await initializePackageCategories({
        workspaceId: data.workspaceId,
      });
      setSetupFailed(result.status !== 'ok');
      if (result.status === 'ok') router.refresh();
    });

  const enterMotion = reducedMotion
    ? {}
    : {
        initial: { opacity: 0, y: 6 },
        animate: { opacity: 1, y: 0 },
        transition: { duration: 0.2, ease: [0.22, 1, 0.36, 1] as const },
      };

  return (
    <motion.main
      className="po-dir po-pk"
      dir={dir}
      data-packages-page=""
      {...enterMotion}
    >
      <ThemeStyle />
      <PageHeader
        icon={<Package />}
        title={t.packages}
        subtitle={
          <span className="inline-flex items-center gap-1.5">
            <bdi>{data.workspaceName}</bdi>
            <InfoTooltip
              label={t.packages}
              text={fill(t.pkLead, { name: data.workspaceName })}
            />
          </span>
        }
      />

      {data.categories.length === 0 ? (
        <section className="po-pk-setup">
          <h2 className="m-0 text-title-3 text-label">{t.pkSetupTitle}</h2>
          <p className="m-0 text-subheadline text-label-secondary">
            {t.pkSetupBody}
          </p>
          {setupFailed ? (
            <AlertNotification
              tone="error"
              title={t.pkSetupFailed}
              dismissLabel={t.csClose}
            />
          ) : null}
          <Button size="lg" onClick={setup} disabled={pending || preview}>
            {t.pkSetup}
          </Button>
        </section>
      ) : (
        <>
          <div className="po-pk-groups">
            <div className="grid gap-1.5">
              <span className="text-footnote text-label-secondary">
                {t.pkMarket}
              </span>
              <SegmentedControl<Market>
                aria-label={t.pkMarket}
                value={market}
                onValueChange={setMarket}
                segments={MARKETS.map((value) => ({
                  value,
                  label: value === 'Egypt' ? t.pkEgypt : t.pkInternational,
                }))}
              />
            </div>
            <div className="grid gap-1.5">
              <span className="text-footnote text-label-secondary">
                {t.pkType}
              </span>
              <SegmentedControl<PackageType>
                aria-label={t.pkType}
                value={type}
                onValueChange={setType}
                segments={TYPES.map((value) => ({
                  value,
                  label:
                    value === 'Year-round' ? t.pkYearRound : t.pkPromotional,
                }))}
              />
            </div>
            <p className="po-pk-count" role="status" aria-live="polite">
              {matrix.offerCount === 0
                ? t.pkNoOffers
                : fill(t.pkOffers, { n: matrix.offerCount })}
            </p>
          </div>

          <div className="po-pk-scroll">
            <table className="po-pk-matrix">
              <thead>
                <tr>
                  <th scope="col">{t.pkTier}</th>
                  {matrix.columns.map((column) => (
                    <th key={column.key} scope="col">
                      {lengthLabel(t, column)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {([1, 2, 3] as Tier[]).map((tier) => (
                  <tr key={tier}>
                    <th scope="row">
                      <span className="po-pk-tier" data-tier={tier}>
                        <span className="po-pk-tier-dot" aria-hidden="true" />
                        {tierName(tier)}
                      </span>
                    </th>
                    {matrix.columns.map((column) => {
                      const cell =
                        matrix.cells.get(`${tier}:${column.key}`) ?? null;
                      const length = lengthLabel(t, column);
                      return (
                        <td key={column.key}>
                          {cell?.current ? (
                            <button
                              type="button"
                              className="po-pk-cell"
                              data-hidden={!cell.offer.available || undefined}
                              onClick={() => setTarget({ tier, column, cell })}
                            >
                              <span className="sr-only">
                                {fill(t.pkCell, {
                                  tier: tierName(tier),
                                  length,
                                })}
                              </span>
                              <span className="po-pk-cell-top">
                                <bdi dir="ltr" className="po-pk-price">
                                  {money(
                                    cell.current.priceMinor,
                                    cell.current.currency,
                                    locale,
                                  )}
                                </bdi>
                                <span className="po-pk-name" dir="auto">
                                  {locale === 'ar'
                                    ? cell.current.nameAr || cell.current.nameEn
                                    : cell.current.nameEn}
                                </span>
                              </span>
                              <span className="po-pk-meta">
                                {cell.current.commissionBp !== null ? (
                                  <span>
                                    {fill(t.pkCommission, {
                                      p: bpToPercentInput(
                                        cell.current.commissionBp,
                                      ),
                                    })}
                                  </span>
                                ) : null}
                                {!cell.offer.available ? (
                                  <span className="po-pk-hidden">
                                    {t.pkHidden}
                                  </span>
                                ) : null}
                              </span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="po-pk-empty"
                              onClick={() =>
                                setTarget({ tier, column, cell: null })
                              }
                            >
                              <Plus size={13} aria-hidden />
                              <span>{t.pkAddPrice}</span>
                              <span className="sr-only">
                                {' '}
                                {fill(t.pkCell, {
                                  tier: tierName(tier),
                                  length,
                                })}
                              </span>
                            </button>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {target && category ? (
        <OfferPanel
          key={`${target.tier}:${target.column.key}`}
          t={t}
          locale={locale}
          data={data}
          market={market}
          packageId={category.id}
          target={target}
          tierLabel={tierName(target.tier)}
          preview={preview}
          onClose={() => setTarget(null)}
          onDone={() => router.refresh()}
        />
      ) : null}
    </motion.main>
  );
}

type PanelTab = 'terms' | 'description' | 'history';

function OfferPanel({
  t,
  locale,
  data,
  market,
  packageId,
  target,
  tierLabel,
  preview,
  onClose,
  onDone,
}: {
  t: PoCopy;
  locale: 'en' | 'ar';
  data: PackageStudioData;
  market: Market;
  packageId: string;
  target: Target;
  tierLabel: string;
  preview: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const current = target.cell?.current ?? null;
  const [tab, setTab] = useState<PanelTab>('terms');
  const [draft, setDraft] = useState<VersionDraft>({
    nameAr: current?.nameAr ?? '',
    nameEn: current?.nameEn ?? '',
    descriptionAr: current?.descriptionAr ?? '',
    descriptionEn: current?.descriptionEn ?? '',
    price: current ? toMajorInput(current.priceMinor) : '',
    currency: current?.currency ?? CURRENCIES[market][0]!,
    commission: current ? bpToPercentInput(current.commissionBp) : '',
    tier: target.tier,
    months: target.column.months,
    days: String(target.column.days),
  });
  const [errors, setErrors] = useState<ReturnType<typeof validateVersion>>({});
  const [result, setResult] = useState<
    'published' | 'failed' | 'preview' | null
  >(null);
  const [available, setAvailable] = useState(
    target.cell?.offer.available ?? true,
  );
  const [availabilityFailed, setAvailabilityFailed] = useState(false);
  const [pending, start] = useTransition();
  const [toggling, startToggle] = useTransition();
  const length = lengthLabel(t, target.column);
  const isNew = !current;
  const dateFormat = new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US',
    {
      dateStyle: 'medium',
    },
  );

  const publish = () => {
    const found = validateVersion(draft, market);
    setErrors(found);
    if (Object.keys(found).length) return;
    start(async () => {
      if (preview) {
        setResult('preview');
        return;
      }
      const days =
        draft.months === null ? Number(draft.days) : draft.months * 30;
      try {
        const outcome = await publishPackageVersion({
          workspaceId: data.workspaceId,
          packageId,
          tierRank: draft.tier,
          durationMonths: draft.months,
          durationDays: days,
          nameAr: draft.nameAr.trim(),
          nameEn: draft.nameEn.trim(),
          descriptionAr: draft.descriptionAr,
          descriptionEn: draft.descriptionEn,
          priceMinor: toMinor(draft.price),
          currency: draft.currency,
          commissionRateBp: percentToBp(draft.commission),
        });
        setResult(outcome.status === 'ok' ? 'published' : 'failed');
        if (outcome.status === 'ok') onDone();
      } catch {
        setResult('failed');
      }
    });
  };

  const toggle = (next: boolean) => {
    if (!target.cell) return;
    const offerId = target.cell.offer.id;
    setAvailable(next);
    startToggle(async () => {
      if (preview) return;
      try {
        const outcome = await setPackageOfferAvailable({
          workspaceId: data.workspaceId,
          offerId,
          available: next,
        });
        if (outcome.status !== 'ok') {
          setAvailable(!next);
          setAvailabilityFailed(true);
        } else onDone();
      } catch {
        setAvailable(!next);
        setAvailabilityFailed(true);
      }
    });
  };

  const field =
    (key: keyof VersionDraft) => (e: { target: { value: string } }) =>
      setDraft({ ...draft, [key]: e.target.value });

  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
      title={`${tierLabel} · ${length}`}
      description={
        isNew ? fill(t.pkNew, { tier: tierLabel, length }) : undefined
      }
      closeLabel={t.csClose}
    >
      <div className="po-pk-panel">
        {!isNew ? (
          <div className="po-pk-tabs" role="tablist" aria-label={tierLabel}>
            {(['terms', 'description', 'history'] as PanelTab[]).map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                className="po-pk-tab"
                onClick={() => setTab(key)}
              >
                {key === 'terms'
                  ? t.pkTabTerms
                  : key === 'description'
                    ? t.pkTabDescription
                    : t.pkTabHistory}
              </button>
            ))}
          </div>
        ) : null}

        {tab === 'terms' ? (
          <form
            className="grid gap-4"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              publish();
            }}
          >
            {current ? (
              <div className="po-pk-current">
                <span className="text-footnote text-label-secondary">
                  {t.pkCurrent} · {fill(t.pkVersion, { n: current.version })} ·{' '}
                  {fill(t.pkPublishedOn, {
                    date: dateFormat.format(new Date(current.publishedAt)),
                  })}
                </span>
                <span className="text-title-2 font-semibold text-label tabular-nums">
                  {money(current.priceMinor, current.currency, locale)}
                </span>
                <Toggle
                  label={t.pkAvailable}
                  description={t.pkAvailableHint}
                  checked={available}
                  disabled={pending || toggling}
                  onCheckedChange={toggle}
                />
                {availabilityFailed ? (
                  <p className="m-0 text-footnote po-cs-error" role="alert">
                    {t.pkAvailabilityFailed}
                  </p>
                ) : null}
              </div>
            ) : null}

            {isNew && target.column.months === null ? (
              <TextField
                label={t.pkCustomDays}
                inputMode="numeric"
                dir="ltr"
                value={draft.days}
                error={errors.days ? t.pkInvalidDays : undefined}
                onChange={field('days')}
              />
            ) : null}
            <div className="po-pk-row">
              <TextField
                label={t.pkPrice}
                hint={t.pkPriceHint}
                inputMode="decimal"
                dir="ltr"
                autoComplete="off"
                value={draft.price}
                error={errors.price ? t.pkInvalidPrice : undefined}
                start={
                  <span className="text-subheadline text-label-secondary">
                    {draft.currency}
                  </span>
                }
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    price: e.target.value.replace(/[^\d.]/g, ''),
                  })
                }
              />
              <TextField
                label={t.pkCommissionLabel}
                hint={t.pkCommissionHint}
                inputMode="decimal"
                dir="ltr"
                autoComplete="off"
                value={draft.commission}
                error={errors.commission ? t.pkInvalidPercent : undefined}
                end={
                  <span className="text-subheadline text-label-secondary">
                    %
                  </span>
                }
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    commission: e.target.value.replace(/[^\d.]/g, ''),
                  })
                }
              />
            </div>
            {CURRENCIES[market].length > 1 ? (
              <div className="grid gap-1.5">
                <span className="text-subheadline text-label-secondary">
                  {t.pkCurrency}
                </span>
                <SegmentedControl<string>
                  aria-label={t.pkCurrency}
                  value={draft.currency}
                  onValueChange={(currency) => setDraft({ ...draft, currency })}
                  segments={CURRENCIES[market].map((c) => ({
                    value: c,
                    label: c,
                  }))}
                />
              </div>
            ) : null}
            <div className="po-pk-row">
              <TextField
                label={t.pkNameEn}
                dir="ltr"
                maxLength={80}
                value={draft.nameEn}
                error={errors.nameEn ? t.pkInvalidName : undefined}
                onChange={field('nameEn')}
              />
              <TextField
                label={t.pkNameAr}
                hint={t.pkNameHint}
                dir="ltr"
                maxLength={80}
                value={draft.nameAr}
                error={errors.nameAr ? t.pkInvalidName : undefined}
                onChange={field('nameAr')}
              />
            </div>
            <p className="m-0 text-footnote text-label-secondary">
              {t.pkPublishNote}
            </p>
            {result === 'published' || result === 'preview' ? (
              <AlertNotification
                tone="success"
                title={result === 'preview' ? t.pkPreviewSaved : t.pkPublished}
                dismissLabel={t.csClose}
              />
            ) : result === 'failed' ? (
              <AlertNotification
                tone="error"
                title={t.pkPublishFailed}
                dismissLabel={t.csClose}
              />
            ) : null}
            <div className="po-cs-actions">
              <Button
                type="button"
                variant="gray"
                size="lg"
                onClick={onClose}
                disabled={pending}
              >
                {t.csCancel}
              </Button>
              <Button type="submit" size="lg" disabled={pending}>
                {pending
                  ? t.pkPublishing
                  : isNew
                    ? t.pkPublishFirst
                    : t.pkPublish}
              </Button>
            </div>
          </form>
        ) : null}

        {tab === 'description' ? (
          <div className="grid gap-4">
            <p className="m-0 text-subheadline text-label-secondary">
              {t.pkDescriptionLead}
            </p>
            <label className="po-pk-area">
              <span>{t.pkDescEn}</span>
              <textarea
                dir="ltr"
                rows={3}
                maxLength={1000}
                value={draft.descriptionEn}
                aria-invalid={errors.descriptionEn || undefined}
                onChange={(e) =>
                  setDraft({ ...draft, descriptionEn: e.target.value })
                }
              />
              {errors.descriptionEn ? (
                <span className="po-cs-error" role="alert">
                  {t.pkInvalidDescription}
                </span>
              ) : null}
            </label>
            <label className="po-pk-area">
              <span>{t.pkDescAr}</span>
              <textarea
                dir="rtl"
                rows={3}
                maxLength={1000}
                value={draft.descriptionAr}
                aria-invalid={errors.descriptionAr || undefined}
                onChange={(e) =>
                  setDraft({ ...draft, descriptionAr: e.target.value })
                }
              />
              {errors.descriptionAr ? (
                <span className="po-cs-error" role="alert">
                  {t.pkInvalidDescription}
                </span>
              ) : null}
            </label>
            <div className="grid gap-1.5">
              <span className="text-footnote text-label-secondary">
                {t.pkPreview}
              </span>
              <div className="po-pk-previews">
                {(['en', 'ar'] as const).map((lang) => (
                  <article
                    key={lang}
                    className="po-pk-card"
                    dir={lang === 'ar' ? 'rtl' : 'ltr'}
                  >
                    <span className="po-pk-tier" data-tier={target.tier}>
                      {data.tierNames[target.tier][lang]}
                    </span>
                    <h3 dir="ltr" className="m-0 text-headline text-label">
                      {(lang === 'ar' ? draft.nameAr : draft.nameEn) || '—'}
                    </h3>
                    <p className="m-0 text-title-2 font-semibold text-label tabular-nums">
                      {current
                        ? money(current.priceMinor, current.currency, lang)
                        : '—'}
                    </p>
                    <p className="m-0 text-footnote text-label-secondary">
                      {fill(poCopy(lang).pkPreviewPer, {
                        length: lengthLabel(poCopy(lang), target.column),
                      })}
                    </p>
                    <p className="m-0 text-subheadline text-label">
                      {(lang === 'ar'
                        ? draft.descriptionAr
                        : draft.descriptionEn) || '…'}
                    </p>
                  </article>
                ))}
              </div>
            </div>
            <p className="m-0 text-footnote text-label-secondary">
              {t.pkDescriptionSaveHint}
            </p>
          </div>
        ) : null}

        {tab === 'history' && target.cell ? (
          <div className="grid gap-3">
            <p className="m-0 text-subheadline text-label-secondary">
              {t.pkHistoryLead}
            </p>
            <ol className="po-pk-history">
              {target.cell.history.map((version) => (
                <li
                  key={version.id}
                  data-current={version.id === current?.id || undefined}
                >
                  <div className="grid gap-0.5">
                    <span className="text-subheadline font-semibold text-label">
                      {fill(t.pkVersion, { n: version.version })}
                      {version.id === current?.id ? ` · ${t.pkCurrent}` : ''}
                    </span>
                    <span className="text-footnote text-label-secondary">
                      {fill(t.pkPublishedOn, {
                        date: dateFormat.format(new Date(version.publishedAt)),
                      })}{' '}
                      · <bdi dir="ltr">{version.nameEn}</bdi>
                    </span>
                    {version.descriptionEn || version.descriptionAr ? (
                      <span className="text-footnote text-label-secondary">
                        {locale === 'ar'
                          ? version.descriptionAr
                          : version.descriptionEn}
                      </span>
                    ) : null}
                  </div>
                  <span className="text-body font-semibold text-label tabular-nums">
                    {money(version.priceMinor, version.currency, locale)}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        ) : null}
      </div>
    </ResponsiveDialog>
  );
}
