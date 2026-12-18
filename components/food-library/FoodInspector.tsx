'use client';

import NumberFlow from '@number-flow/react';
import {
  BookOpen,
  Ellipsis,
  LockKeyhole,
  Minus,
  Pencil,
  Plus,
  TriangleAlert,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { DropdownMenu } from 'radix-ui';
import { removeSharedFood } from '../../app/(app)/food-library/actions';
import { AlertDialog } from '../ui/AlertDialog';
import { Fragment, useState } from 'react';
import type { Locale } from '../../lib/design/preferences';
import {
  estimatedFoodEnergy,
  foodKcalWarning,
} from '../../lib/catalog/schemas';
import {
  foodDecimal,
  fmtNumber,
  scaleFoodValue,
  type FoodRowView,
} from '../../lib/food-library/model';
import { buttonVariants } from '../ds/Button';
import { SegmentedControl } from '../ds/SegmentedControl';
import { EnergyBar, macroKeys, macroShares } from './LibraryPanels';
import { nutritionCopy } from './nutrition-copy';

const fmt = (value: number | null, locale: Locale) =>
  value === null ? '—' : fmtNumber(value, locale);
export function warningForFood(row: FoodRowView) {
  if (
    row.kcal == null ||
    row.protein == null ||
    row.carbs == null ||
    row.fat == null
  )
    return null;
  return foodKcalWarning(
    row.kcal,
    estimatedFoodEnergy(row.protein, row.carbs, row.fat),
  );
}

export function FoodInspector({
  row,
  locale,
  workspaceId,
}: {
  row?: FoodRowView;
  locale: Locale;
  workspaceId: string | null;
}) {
  const c = nutritionCopy(locale);
  const router = useRouter();
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [removalKey, setRemovalKey] = useState<string>();
  const [removing, setRemoving] = useState(false);
  const [removalFailed, setRemovalFailed] = useState(false);
  const [quantity, setQuantity] = useState('100');
  const [servingKey, setServingKey] = useState<string>();
  const [mode, setMode] = useState<'energy' | 'weight'>('energy');
  const parsed = Number(quantity);
  const amount =
    quantity && Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  if (!row)
    return (
      <div className="fl-empty">
        <BookOpen size={22} />
        <strong>{c.pickFood}</strong>
        <span>{c.pickFoodBody}</span>
      </div>
    );

  const unit = locale === 'ar' ? (row.basis === 'g' ? 'جم' : 'مل') : row.basis;
  const gram = locale === 'ar' ? 'جم' : 'g';
  const kcalUnit = locale === 'ar' ? 'سعرة' : 'kcal';
  const kcal = amount === null ? null : scaleFoodValue(row.kcal, amount);
  const fiber = amount === null ? null : scaleFoodValue(row.fiber, amount);
  const shares = !amount ? null : macroShares(row, mode === 'weight');
  const servings = row.servings ?? [];
  const servingsLabel = (serving: (typeof servings)[number]) =>
    locale === 'ar'
      ? serving.labelAr || serving.labelEn
      : serving.labelEn || serving.labelAr;
  const basis = locale === 'ar' ? `لكل 100 ${unit}` : `per 100 ${unit}`;
  const warning = warningForFood(row);
  const energy =
    amount !== null &&
    row.protein != null &&
    row.carbs != null &&
    row.fat != null
      ? scaleFoodValue(
          estimatedFoodEnergy(row.protein, row.carbs, row.fat),
          amount,
        )
      : null;
  const editQuery = new URLSearchParams(
    workspaceId ? { workspace: workspaceId } : {},
  );

  const duplicateQuery = new URLSearchParams(editQuery);
  duplicateQuery.set('from', row.id);

  async function remove() {
    if (!row || row.removableRevision === undefined || !removalKey || removing)
      return;
    setRemoving(true);
    setRemovalFailed(false);
    const success = await removeSharedFood({
      id: row.id,
      expectedRevision: row.removableRevision,
      operationKey: removalKey,
    }).catch(() => false);
    setRemoving(false);
    setRemovalFailed(!success);
    if (success) {
      setConfirmRemove(false);
      router.refresh();
    }
  }

  function update(value: string, key?: string) {
    const normalized = value
      .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
      .replace(/[٫,]/g, '.');
    if (/^\d{0,9}(?:\.\d{0,6})?$/.test(normalized)) {
      setQuantity(normalized);
      setServingKey(key);
    }
  }

  return (
    <>
      <div className="fl-inspector-scroll">
        <div className="fl-section">
          <h2 dir="auto">{row.name}</h2>
          {row.otherName && (
            <p dir="auto" className="fl-caption">
              {row.otherName}
            </p>
          )}
          <div className="fl-chips">
            {row.product && (
              <span className="fl-tag">
                <small>{c.product}</small>
                <bdi>{row.product}</bdi>
              </span>
            )}
            {row.preparation && (
              <span className="fl-tag">
                <small>{c.preparation}</small>
                <bdi>{row.preparation}</bdi>
              </span>
            )}
            {row.weighing && <span className="fl-tag">{c[row.weighing]}</span>}
            <span className="fl-tag">{basis}</span>
            {row.version && <span className="fl-tag">v{row.version}</span>}
          </div>
        </div>
        <section className="fl-calculator">
          <div className="fl-section-head">
            <h3>{c.calculator}</h3>
            <SegmentedControl
              aria-label={c.split}
              value={mode}
              onValueChange={setMode}
              segments={[
                { value: 'energy', label: c.energy },
                { value: 'weight', label: c.weight },
              ]}
            />
          </div>
          <div className="fl-calc-controls">
            <div className="fl-quantity">
              <button
                type="button"
                className="fl-icon"
                aria-label={c.decrease}
                onClick={() => update(String(Math.max(0, (amount ?? 0) - 1)))}
              >
                <Minus size={14} />
              </button>
              <input
                aria-label={`${c.quantity} (${unit})`}
                inputMode="decimal"
                value={quantity}
                onChange={(event) => update(event.currentTarget.value)}
              />
              <small>{unit}</small>
              <button
                type="button"
                className="fl-icon"
                aria-label={c.increase}
                onClick={() => update(String((amount ?? 0) + 1))}
              >
                <Plus size={14} />
              </button>
            </div>
            <div className="fl-chips" role="group" aria-label={c.servingUnits}>
              <button
                className="fl-chip"
                type="button"
                aria-pressed={amount === 100 && !servingKey}
                onClick={() => update('100')}
              >
                100 {unit}
              </button>
              {servings.map((serving) => (
                <button
                  className="fl-chip"
                  key={serving.key}
                  type="button"
                  aria-pressed={
                    amount === serving.quantity && servingKey === serving.key
                  }
                  onClick={() =>
                    update(foodDecimal(serving.quantity), serving.key)
                  }
                >
                  <bdi>{servingsLabel(serving)}</bdi>
                  <small>
                    {fmt(serving.quantity, locale)} {unit}
                  </small>
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="fl-kcal">
              <bdi>
                {kcal === null ? (
                  '—'
                ) : (
                  <NumberFlow
                    value={kcal}
                    format={{ maximumFractionDigits: 0 }}
                    locales={locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US'}
                  />
                )}
              </bdi>{' '}
              <small>{kcalUnit}</small>
            </div>
            <p className="fl-caption">
              {c.forQuantity} {fmt(amount, locale)} {unit}
            </p>
          </div>
          <div className="fl-macros">
            {macroKeys.map((key, index) => (
              <span key={key}>
                <span className="fl-caption fl-macro-caption">
                  <i data-macro={key} />
                  {c[key]}
                </span>
                <b>
                  <bdi>
                    {fmt(
                      amount === null ? null : scaleFoodValue(row[key], amount),
                      locale,
                    )}{' '}
                    {gram}
                  </bdi>
                </b>
                <small className="fl-caption">
                  {shares ? `${Math.round((shares[index] ?? 0) * 100)}%` : '—'}
                </small>
              </span>
            ))}
          </div>
          <EnergyBar
            values={amount ? row : { protein: null, carbs: null, fat: null }}
            weight={mode === 'weight'}
            large
          />
          <p className="fl-caption">
            {mode === 'energy' ? c.energyCaption : c.weightCaption}{' '}
            {fiber !== null && (
              <b>
                {c.fiber}{' '}
                <bdi>
                  {fmt(fiber, locale)} {gram}
                </bdi>
              </b>
            )}
          </p>
          {energy !== null && kcal !== null && (
            <p className="fl-caption">
              {locale === 'ar'
                ? 'الطاقة التقديرية من الماكروز'
                : 'Estimated macro energy'}{' '}
              <bdi>
                {fmt(energy, locale)} {kcalUnit}
              </bdi>
            </p>
          )}
          {warning && (
            <p className="fl-warning" role="status">
              <TriangleAlert size={14} className="inline" /> {c.mismatch}
            </p>
          )}
        </section>
        <section>
          <h3>{c.servingUnits}</h3>
          {servings.length ? (
            <table className="fl-serving-table" aria-label={c.servingUnits}>
              <tbody>
                {servings.map((serving) => (
                  <tr key={serving.key}>
                    <td>
                      <bdi>{servingsLabel(serving)}</bdi>
                    </td>
                    <td>
                      <bdi>
                        {fmt(serving.quantity, locale)} {unit}
                      </bdi>
                    </td>
                    <td>
                      <bdi>
                        {fmt(
                          scaleFoodValue(row.kcal, serving.quantity),
                          locale,
                        )}{' '}
                        {kcalUnit}
                      </bdi>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="fl-caption">{c.noServings}</p>
          )}
        </section>
        <section className="fl-section">
          <h3>{c.record}</h3>
          <dl className="fl-facts">
            {[
              [c.product, row.product],
              [c.preparation, row.preparation],
              [c.weighing, row.weighing && c[row.weighing]],
              [c.basis, basis],
              [
                c.fiber,
                row.fiber == null ? null : `${fmt(row.fiber, locale)} ${gram}`,
              ],
              [c.version, row.version],
            ].map(([label, value]) => (
              <Fragment key={label}>
                <dt>{label}</dt>
                <dd>
                  <bdi>{value ?? '—'}</bdi>
                </dd>
              </Fragment>
            ))}
          </dl>
        </section>
      </div>
      {removalFailed && (
        <p className="fl-warning px-4" role="alert">
          {locale === 'ar'
            ? 'مقدرناش نشيل الأكلة'
            : 'Could not remove this food.'}
        </p>
      )}
      <div className="fl-inspector-foot">
        {row.canEdit ? (
          <Link
            className={buttonVariants({ variant: 'filled', size: 'md' })}
            href={`/food-library/${row.id}/edit${editQuery.size ? `?${editQuery}` : ''}`}
          >
            <Pencil size={15} />
            {c.edit}
          </Link>
        ) : (
          <p className="fl-caption flex items-center gap-2">
            <LockKeyhole size={14} />
            {c.restricted}
          </p>
        )}
        {row.canEdit && (
          <DropdownMenu.Root dir={locale === 'ar' ? 'rtl' : 'ltr'}>
            <DropdownMenu.Trigger className="fl-icon" aria-label={c.more}>
              <Ellipsis size={16} />
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                className="nutrition-library fl-menu"
                align="end"
                sideOffset={5}
              >
                <DropdownMenu.Item asChild>
                  <Link
                    href={`/food-library/${row.id}/edit${editQuery.size ? `?${editQuery}` : ''}`}
                  >
                    {c.edit}
                  </Link>
                </DropdownMenu.Item>
                <DropdownMenu.Item asChild>
                  <Link href={`/food-library/new?${duplicateQuery}`}>
                    {locale === 'ar'
                      ? 'ابدأ من السجل ده'
                      : 'Start from this food'}
                  </Link>
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  disabled={row.removableRevision === undefined}
                  onSelect={() => {
                    setRemovalKey(crypto.randomUUID());
                    setConfirmRemove(true);
                  }}
                >
                  {locale === 'ar'
                    ? 'شيل الأكلة من الكتالوج'
                    : 'Remove from catalog'}
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        )}
      </div>
      <AlertDialog
        open={confirmRemove}
        busy={removing}
        onOpenChange={setConfirmRemove}
        title={
          locale === 'ar'
            ? 'تشيل الأكلة من الكتالوج؟'
            : 'Remove this food from the catalog?'
        }
        description={
          locale === 'ar'
            ? 'الأكلة هتختفي من البحث. الإصدارات الموجودة في الخطط هتفضل محفوظة.'
            : 'The food will disappear from search. Existing plans keep their recorded version.'
        }
        confirmLabel={locale === 'ar' ? 'شيل الأكلة' : 'Remove food'}
        cancelLabel={c.close}
        onConfirm={() => void remove()}
      />
    </>
  );
}
