'use client';

import {
  ArrowUpRight,
  ChevronDown,
  Info,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { Popover } from 'radix-ui';
import { useEffect, useRef, useState } from 'react';
import type { LibraryFood } from '../../../lib/food-library/ask';
import type { FoodRecord } from '../../../lib/food-library/record';
import { loadRecord } from '../../../app/(app)/food-library/library-actions';
import { ORIGIN } from './kinds';
import { calm } from './grain';
import { basisWord, grams, kcal, nameOf, Num, plainNumber } from './parts';
import { useLocale, useT } from './store';

/** Kept for the visit, by version: opening it again does not ask the server again. */
const kept = new Map<string, Promise<FoodRecord | null>>();
export function recordOf(food: LibraryFood) {
  const key = `${food.id}@${food.version}:${food.trust}:${food.hidden ? 1 : 0}`;
  let found = kept.get(key);
  if (!found) {
    found = loadRecord(food.id).catch(() => null);
    kept.set(key, found);
    // A failed read is not remembered.
    void found.then((record) => record ?? kept.delete(key));
  }
  return found;
}

export const day = (iso: string, locale: 'ar' | 'en') =>
  new Date(iso).toLocaleDateString(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB',
    {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'Africa/Cairo',
    },
  );

/** One quiet line that says how sure the numbers are. Pressing it shows where they came from and what they were before. */
export function Proof({ food }: { food: LibraryFood }) {
  const t = useT();
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [record, setRecord] = useState<FoodRecord | null | 'reading'>(null);
  const [asked, setAsked] = useState('');
  const key = `${food.id}@${food.version}`;
  const read = () => {
    setAsked(key);
    setRecord('reading');
    void recordOf(food).then((found) => setRecord(found));
  };
  const shown = asked === key ? record : null;
  const estimated = food.trust === 'estimated';
  /* Beside the words when there is room for it there, so the numbers it explains stay in sight; else right here. */
  const line = useRef<HTMLButtonElement>(null);
  const [aside, setAside] = useState(false);
  const measure = () => {
    const words = line.current?.closest('.gm-words')?.getBoundingClientRect();
    if (!words) return;
    const room = locale === 'ar' ? words.left : window.innerWidth - words.right;
    // Enough for its text, and the edge of the window.
    setAside(room > 330);
  };
  /* Opened in place it is part of the page, and Escape still closes it. */
  useEffect(() => {
    if (!open || aside) return;
    const close = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      line.current?.focus();
    };
    window.addEventListener('keydown', close, true);
    return () => window.removeEventListener('keydown', close, true);
  }, [open, aside]);
  /* Opened in place, it comes into sight by itself. */
  const inPlace = useRef<HTMLDivElement>(null);
  const isRead = shown !== null && shown !== 'reading';
  useEffect(() => {
    if (open && !aside && isRead)
      inPlace.current?.scrollIntoView({
        block: 'nearest',
        behavior: calm() ? 'auto' : 'smooth',
      });
  }, [open, aside, isRead]);
  const Icon = food.team ? Users : estimated ? Info : ShieldCheck;
  const inside =
    shown === 'reading' ? (
      <p className="gm-quiet">{t('بنقرا السجل…', 'Reading the record…')}</p>
    ) : shown ? (
      <Record record={shown} food={food} />
    ) : (
      <p>
        {t('السجل ماتقراش.', 'The record could not be read.')}{' '}
        <button type="button" className="gm-link" onClick={read}>
          {t('جرّب تاني', 'Try again')}
        </button>
      </p>
    );
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (next) measure();
        setOpen(next);
        if (next && (asked !== key || record === null)) read();
      }}
    >
      <Popover.Trigger
        ref={line}
        className="gm-proof"
        data-soft={estimated || undefined}
        data-aside={(open && aside) || undefined}
      >
        <Icon size={16} strokeWidth={2} aria-hidden />
        <span>
          {food.team
            ? food.team.workspace
              ? t(
                  `من فريق ${food.team.workspace}، القيم لسه متراجعتش`,
                  `From the ${food.team.workspace} team, not checked yet`,
                )
              : t(
                  'ضافها فريقك، القيم لسه متراجعتش',
                  'Added by your team, not checked yet',
                )
            : estimated
              ? food.note
                ? nameOf(food.note, locale)
                : t('قيم تقديرية', 'Estimated values')
              : food.origin
                ? t(...ORIGIN[food.origin]!)
                : t('قيم متراجعة', 'Checked values')}
        </span>
        <ChevronDown size={15} aria-hidden />
      </Popover.Trigger>
      {open && !aside && (
        <div ref={inPlace} className="gm-proof-in">
          {inside}
        </div>
      )}
      {aside && (
        <Popover.Portal>
          <Popover.Content
            className="gm gm-pop gm-proof-pop"
            dir={locale === 'ar' ? 'rtl' : 'ltr'}
            lang={locale}
            align="end"
            side={locale === 'ar' ? 'left' : 'right'}
            sideOffset={8}
            collisionPadding={16}
            aria-label={t('القيم دي جاية منين', 'Where these values come from')}
          >
            {inside}
          </Popover.Content>
        </Popover.Portal>
      )}
    </Popover.Root>
  );
}

function Record({ record, food }: { record: FoodRecord; food: LibraryFood }) {
  const t = useT();
  const locale = useLocale();
  const { source, versions, usage } = record;
  const from = source?.corrected ? source.previous : source;
  const older = versions.slice(1);
  const original = from?.original;
  const used = [
    usage.plans > 0 &&
      t(
        `${usage.plans} خطة`,
        usage.plans === 1 ? '1 plan' : `${usage.plans} plans`,
      ),
    usage.templates > 0 &&
      t(
        `${usage.templates} قالب`,
        usage.templates === 1 ? '1 template' : `${usage.templates} templates`,
      ),
  ].filter(Boolean);
  return (
    <div className="gm-record">
      <h3>
        {source?.corrected || source?.added
          ? t('القيم دي كتبها فريق LIFTER', 'Written by the LIFTER team')
          : food.team
            ? t('القيم دي كتبها مدرب', 'Written by a coach')
            : t('القيم دي جاية منين', 'Where these values come from')}
      </h3>
      {food.team?.by && (
        <p>
          <bdi>{food.team.by}</bdi>
          {food.team.workspace && (
            <>
              {t('، ', ', ')}
              <bdi>{food.team.workspace}</bdi>
            </>
          )}
          {t('، ', ', ')}
          {day(food.team.at, locale)}
        </p>
      )}
      {from?.name && !from.added && (
        <p>
          {source?.corrected && (
            <span className="gm-quiet">
              {t('المصدر قبل التعديل: ', 'Source before the correction: ')}
            </span>
          )}
          <bdi dir="auto">{from.name}</bdi>
          {from.ref && (
            <span className="gm-quiet">
              {' '}
              <bdi dir="ltr">{from.ref}</bdi>
            </span>
          )}
        </p>
      )}
      {original && Number(original.kcal) >= 0 && (
        <p className="gm-quiet">
          {t('الأصل: ', 'On record: ')}
          <Num>{plainNumber(String(original.quantity ?? 100))}</Num>{' '}
          {original.unit === 'ml'
            ? t('مل', 'ml')
            : original.unit === 'g'
              ? t('جم', 'g')
              : original.unit}
          {t('، ', ', ')}
          <Num>{kcal(Number(original.kcal))}</Num> {t('سعر', 'kcal')}
          {t('، بروتين ', ', protein ')}
          <Num>{grams(Number(original.protein ?? 0))}</Num>
          {t('، كارب ', ', carbs ')}
          <Num>{grams(Number(original.carbs ?? 0))}</Num>
          {t('، دهون ', ', fat ')}
          <Num>{grams(Number(original.fat ?? 0))}</Num>
        </p>
      )}
      {from?.url && /^https:\/\//.test(from.url) && (
        <a
          className="gm-link"
          href={from.url}
          target="_blank"
          rel="noreferrer noopener"
        >
          {t('افتح المصدر', 'Open the source')}
          <ArrowUpRight size={15} aria-hidden />
        </a>
      )}
      {record.check?.date && !source?.corrected && (
        <p className="gm-quiet">
          {t('اتراجعت', 'Checked')} {day(record.check.date, locale)}
        </p>
      )}
      {older.length > 0 && (
        <>
          <h3>{t('كانت قبل كده', 'What it was before')}</h3>
          <ol className="gm-older">
            {older.slice(0, 6).map((one) => (
              <li key={one.version}>
                <span>
                  <Num>{kcal(Number(one.per100.kcal))}</Num> {t('سعر', 'kcal')}
                  {t('، ب ', ', P ')}
                  <Num>{grams(Number(one.per100.protein))}</Num>
                  {t(' ك ', ' C ')}
                  <Num>{grams(Number(one.per100.carbs))}</Num>
                  {t(' د ', ' F ')}
                  <Num>{grams(Number(one.per100.fat))}</Num>
                  <small>
                    {' '}
                    {t('لكل 100', 'per 100')} {basisWord(one, locale)}
                  </small>
                </span>
                <span className="gm-quiet">
                  {day(one.at, locale)}
                  {one.by && (
                    <>
                      {t('، ', ', ')}
                      <bdi>{one.by}</bdi>
                    </>
                  )}
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
      <p className="gm-quiet gm-used">
        {used.length
          ? t(
              `مستخدمة في ${used.join(' و')}. الخطط بتفضل على القيم اللي اتكتبت بيها.`,
              `Used in ${used.join(' and ')}. Plans keep the values they were written with.`,
            )
          : t('لسه مش مستخدمة في أي خطة.', 'Not used in any plan yet.')}
      </p>
    </div>
  );
}
