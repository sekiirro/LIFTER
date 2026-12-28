'use client';

/*
 * The calculator is a sum that can be opened. Every line says what it adds to the day; opening a line shows the
 * controls behind it, and the bar on top answers at once. Nothing reaches the plan until the coach says so.
 */
import {
  Activity,
  Armchair,
  ChevronDown,
  CircleDashed,
  Dumbbell,
  FileText,
  Footprints,
  HardHat,
  MoreHorizontal,
  PersonStanding,
  Pin,
  RotateCcw,
  Scale,
  Target,
  TriangleAlert,
  UtensilsCrossed,
  type LucideIcon,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  bmi,
  equationStatus,
  ffmi,
  ffmiAdjusted,
  goalViews,
  leanMass,
  LIFE,
  MULTIPLIERS,
  navyFat,
  TRAINING_MET,
  waterReference,
  type DailyActivity,
  type GoalSetting,
  type Guard,
} from '../../../../lib/nutrition-lab/energy';
import { days, setTargets } from '../../../../lib/nutrition-lab/ops';
import { showKcal } from '../../../../lib/nutrition-lab/totals';
import type { RmrEquation } from '../../../../lib/nutrition-lab/types';
import {
  EnergyBar,
  FatScale,
  Levelled,
  Pace,
  ShareBar,
  ShareGlyph,
  Slope,
  tallOf,
  Week,
} from './CalcParts';
import { wholeShares } from './split';
import {
  GOAL_IDS,
  sameRules,
  settingFor,
  solve,
  standard,
  type Goal,
  type Known,
  type Line,
  type Missing,
  type Rules,
  type Solved,
} from './calc';
import { ago } from './client-words';
import { RoomContext } from './cards';
import { showCard, toArabic } from './commands';
import { EqualTool } from './Equal';
import { MACROS } from './foods-ui';
import { Count, Fold, Info, Restore, Roll, Scrub, useThumb } from './kit';
import { useDeficitWord } from './deficit';
import { nudge } from './motion';
import { handover, leave } from './move';
import { Scroll } from './Scroll';
import { useDay, useDays } from './Sheet';
import { SizeTool } from './Size';
import { newId, useIsTemplate, useLab, useLabStore, useT } from './store';
import { together } from './together';
import { Menu, Segmented, Tip, type MenuItem } from './ui';

type T = (ar: string, en: string) => string;

export function useSolved() {
  const calc = useLab((s) => s.calc);
  const profile = useLab((s) => s.profile);
  const base = useLab((s) => s.settings.preset);
  const presets = useLab((s) => s.presets);
  return useMemo(
    () => solve(calc, profile ?? null, base, presets),
    [calc, profile, base, presets],
  );
}

/* ---- Words ------------------------------------------------------------------------------------------- */

const EQUATIONS: { id: RmrEquation; name: string; ar: string; en: string }[] = [
  {
    id: 'mifflin',
    name: 'Mifflin-St Jeor',
    ar: 'الأنسب لمعظم الناس',
    en: 'Best fit for most people',
  },
  {
    id: 'ten-haaf',
    name: 'ten Haaf',
    ar: 'لاعيبة 18 لـ35 سنة بتتمرن كتير',
    en: 'Athletes 18 to 35 who train a lot',
  },
  {
    id: 'cunningham-1991',
    name: 'Cunningham 1991',
    ar: 'محتاجة دهون مقاسة',
    en: 'Needs measured body fat',
  },
  {
    id: 'cunningham-1980',
    name: 'Cunningham 1980',
    ar: 'للاعيبة، ومحتاجة دهون مقاسة',
    en: 'Athletes, needs measured body fat',
  },
  {
    id: 'harris',
    name: 'Harris-Benedict',
    ar: 'أقدم، وبتطلع أعلى شوية',
    en: 'Older, reads slightly high',
  },
];

/** The second pair is what fits on a button; the sentence is what the goal means, for whoever stops on it. */
export const GOALS: Record<
  Goal,
  { ar: string; en: string; short: [string, string]; says: [string, string] }
> = {
  'cut-hard': {
    ar: 'تنشيف عنيف',
    en: 'Aggressive cut',
    short: ['عنيف', 'Hard cut'],
    says: [
      'أسرع نزول في الوزن. لفترة قصيرة وبمتابعة قريبة، والعضل أصعب يتحافظ عليه.',
      'The fastest loss. For a short time and followed closely; muscle is harder to keep.',
    ],
  },
  cut: {
    ar: 'تنشيف',
    en: 'Cut',
    short: ['تنشيف', 'Cut'],
    says: [
      'نزول أهدى، والعضل يفضل مكانه مع التمرين.',
      'A calmer loss that keeps muscle, with training.',
    ],
  },
  recomp: {
    ar: 'إعادة تكوين',
    en: 'Recomp',
    short: ['تكوين', 'Recomp'],
    says: [
      'قريب من احتياجه: دهون أقل وعضل أكتر، على مهل.',
      'Close to the need: less fat and more muscle, slowly.',
    ],
  },
  maintain: {
    ar: 'ثبات',
    en: 'Maintain',
    short: ['ثبات', 'Keep'],
    says: ['نفس احتياجه، والوزن مكانه.', 'Exactly the need. Weight stays.'],
  },
  bulk: {
    ar: 'زيادة',
    en: 'Bulk',
    short: ['زيادة', 'Bulk'],
    says: [
      'فوق احتياجه بشوية، عشان العضل يكبر من غير دهون كتير.',
      'A little over the need, so muscle grows without much fat.',
    ],
  },
};

const LIVES: { id: DailyActivity; icon: LucideIcon; ar: string; en: string }[] =
  [
    { id: 'sedentary', icon: Armchair, ar: 'قاعد', en: 'Sitting' },
    { id: 'light', icon: PersonStanding, ar: 'خفيفة', en: 'Light' },
    { id: 'moderate', icon: Footprints, ar: 'متوسطة', en: 'Moderate' },
    { id: 'high', icon: HardHat, ar: 'شغل بدني', en: 'Physical' },
  ];

/* What the levels are, in the words of the table they come from: the 2024 Compendium of Physical Activities,
   02054 (3.5), 02052 (5) and 02050 (6). The numbers are multiples of what the body burns at rest. */
const EFFORTS: {
  met: (typeof TRAINING_MET)[keyof typeof TRAINING_MET];
  ar: string;
  en: string;
  says: [string, string];
}[] = [
  {
    met: TRAINING_MET.usual,
    ar: 'معتدل',
    en: 'Moderate',
    says: [
      '8 لـ15 عدة بأوزان متنوعة، وراحة كاملة بين المجموعات.',
      '8 to 15 reps at mixed weights, with full rests between sets.',
    ],
  },
  {
    met: TRAINING_MET.heavy,
    ar: 'تقيل',
    en: 'Heavy',
    says: [
      'سكوات وديدليفت بأوزان تقيلة، عدات قليلة وراحة طويلة.',
      'Heavy squats and deadlifts, few reps and long rests.',
    ],
  },
  {
    met: TRAINING_MET.vigorous,
    ar: 'مكثّف',
    en: 'Intense',
    says: [
      'مجموعات ورا بعضها براحات قصيرة، والنفَس عالي طول التمرين.',
      'Sets back to back with short rests, out of breath throughout.',
    ],
  },
];
const effortOf = (met: number) =>
  Math.max(
    0,
    EFFORTS.findIndex((entry) => entry.met === met),
  ) as 0 | 1 | 2;

const times = (n: number, t: T) =>
  t(
    n === 0
      ? 'من غير تمرين'
      : n === 1
        ? 'مرة'
        : n === 2
          ? 'مرتين'
          : n <= 10
            ? `${n} مرات`
            : `${n} مرة`,
    n === 0 ? 'No training' : `${n}×`,
  );

export function guardText(guard: Guard, t: T): string {
  switch (guard.code) {
    case 'under-18':
      return t(
        'أقل من 18 سنة: المعادلات دي للكبار بس. لازم متخصص يتابعه.',
        'Under 18: these equations are for adults. A specialist is needed.',
      );
    case 'pregnancy':
      return t(
        'حمل أو رضاعة: مينفعش نقلل سعرات من غير دكتور.',
        'Pregnancy or breastfeeding: no deficit without a doctor.',
      );
    case 'underweight-loss':
      return t(
        'الوزن أقل من الطبيعي، والسعرات دي بتنزله أكتر.',
        'Already underweight, and these calories lower it further.',
      );
    case 'below-800':
      return t(
        'أقل من 800 سعرة في اليوم: ده مايتعملش غير مع دكتور.',
        'Under 800 kcal a day needs medical supervision.',
      );
    case 'below-resting':
      return t(
        'أقل من اللي الجسم بيحرقه في الراحة.',
        'Below what the body burns at rest.',
      );
    case 'below-guideline':
      return t(
        'أقل من الحد المعتاد في الإرشادات (1,500 للرجال، 1,200 للستات).',
        'Below the usual guideline floor (1,500 men, 1,200 women).',
      );
    case 'faster-than-studied':
      return t(
        'النزول أسرع من 1% من الوزن في الأسبوع، وده بيزوّد خسارة العضل.',
        'Losing more than 1% of body weight a week. Muscle loss becomes likelier.',
      );
    case 'underweight':
      return t('الوزن أقل من الطبيعي.', 'Underweight.');
    case 'bmi-40':
      return t(
        'مؤشر الكتلة فوق 40: المتابعة الطبية أهم من المعادلة.',
        'BMI above 40: medical follow-up matters more than an equation.',
      );
    case 'over-65':
      return t(
        'فوق 65 سنة: خليك بطيء وخلي البروتين عالي.',
        'Over 65: go slow and keep protein high.',
      );
    case 'medical':
      return t(
        'مكتوب في الاستمارة مرض مزمن. راجعه قبل ما تقلل.',
        'A long-term condition is on the form. Check it before cutting.',
      );
    case 'low-availability':
      return t(
        'الطاقة المتاحة قليلة على كتلته العضلية.',
        'Energy availability is low for this lean mass.',
      );
    case 'muscle-gain-unlikely':
      return t(
        'بعجز أكبر من 500 سعرة، بناء العضل بيبقى صعب.',
        'With more than a 500 kcal deficit, gaining muscle is unlikely.',
      );
    case 'surplus-large':
      return t(
        'زيادة أكبر من 20%: جزء كبير منها هيروح دهون.',
        'More than a 20% surplus: much of it becomes fat.',
      );
  }
}

/* ---- Where a value is from ---------------------------------------------------------------------------- */

/**
 * One small mark beside a label. It says where the number is from when it is asked, and once the coach has written
 * another number it is the way back. It keeps the same place, so nothing moves.
 */
function Origin<V extends number | string>({
  known,
  back,
  show = String,
  what,
}: {
  known: Known<V>;
  back: () => void;
  show?: (value: V) => string;
  what: string;
}) {
  const lab = useLabStore();
  const t = useT();
  const { locale } = lab.get().init;
  const when = known.at ? ago(known.at, t, locale) : '';
  if (known.source === 'missing') return null;
  if (known.source === 'typed')
    return known.given !== null && known.given !== known.value ? (
      <Tip
        label={
          <>
            {t('رجّع', 'Back to')} <bdi dir="ltr">{show(known.given)}</bdi>{' '}
            {t('زي الاستمارة', 'from the form')}
          </>
        }
      >
        <button
          type="button"
          className="nx-origin"
          data-source="typed"
          aria-label={t(
            `رجّع ${what} لـ${show(known.given)}`,
            `${what}: back to ${show(known.given)}`,
          )}
          onClick={back}
        >
          <RotateCcw size={13} strokeWidth={2.4} aria-hidden />
        </button>
      </Tip>
    ) : null;
  const words =
    known.source === 'assumed'
      ? t('مش في الاستمارة، ده الافتراضي', 'Not on the form, this is assumed')
      : known.source === 'intake'
        ? t('من استمارة العميل', 'From the client’s form')
        : known.source === 'checkin'
          ? t('من آخر متابعة', 'From the latest check-in')
          : t('محسوب من تاريخ الميلاد', 'Worked out from the birth date');
  const Icon = known.source === 'assumed' ? CircleDashed : FileText;
  return (
    <Info
      className="nx-origin"
      label={`${what}: ${words} ${when}`}
      title={words}
      trigger={<Icon size={13} aria-hidden />}
    >
      {when}
    </Info>
  );
}

function Measure({
  label,
  unit,
  known,
  onValue,
  step,
  fine,
  digits = 0,
  min,
  max,
  pace,
  need,
}: {
  label: string;
  unit: string;
  known: Known<number>;
  onValue: (value: number | null) => void;
  step: number;
  fine?: number;
  digits?: number;
  min: number;
  max: number;
  pace?: number;
  need?: Missing;
}) {
  return (
    <div
      className="nx-measure"
      data-need={need}
      data-missing={known.value === null || undefined}
    >
      <span>
        {label}
        <Origin known={known} back={() => onValue(null)} what={label} />
      </span>
      <Scrub
        size="tile"
        label={label}
        unit={unit}
        value={known.value}
        step={step}
        fine={fine}
        digits={digits}
        min={min}
        max={max}
        pace={pace}
        allowEmpty
        onValue={onValue}
      />
    </div>
  );
}

/* ---- The lines of the sum ------------------------------------------------------------------------------ */

function BodyLine({ solved }: { solved: Solved }) {
  const lab = useLabStore();
  const t = useT();
  const calc = useLab((s) => s.calc);
  const { known: k, measuredFat } = solved;
  const set = lab.setCalc;
  const [tape, setTape] = useState(false);
  const sex = k.sex.value;
  const kg = k.kg.value;
  const cm = k.cm.value;
  const fat = k.fat.value;
  const lean = kg !== null && fat !== null ? leanMass(kg, fat) : null;
  const index = kg !== null && cm !== null ? bmi(kg, cm) : null;
  const water = sex ? waterReference(sex) : null;
  const measures = calc.tape;
  const ready =
    sex !== null &&
    cm !== null &&
    measures.neck !== null &&
    measures.waist !== null &&
    (sex === 'male' || measures.hip !== null);
  const navy = ready
    ? navyFat(sex, cm, {
        neck: measures.neck!,
        waist: measures.waist!,
        hip: measures.hip ?? undefined,
      })
    : null;
  return (
    <>
      <div className="nx-measures">
        <Measure
          need="kg"
          label={t('الوزن', 'Weight')}
          unit={t('كجم', 'kg')}
          known={k.kg}
          step={0.5}
          fine={0.1}
          digits={1}
          min={25}
          max={350}
          onValue={(value) => set({ kg: value })}
        />
        <Measure
          need="cm"
          label={t('الطول', 'Height')}
          unit={t('سم', 'cm')}
          known={k.cm}
          step={1}
          min={100}
          max={250}
          onValue={(value) => set({ cm: value })}
        />
        <Measure
          need="age"
          label={t('السن', 'Age')}
          unit={t('سنة', 'yr')}
          known={k.age}
          step={1}
          min={10}
          max={100}
          pace={6}
          onValue={(value) => set({ age: value })}
        />
      </div>
      <div className="nx-pair" data-need="sex" data-missing={!sex || undefined}>
        <span>{t('النوع', 'Sex')}</span>
        <Segmented
          size="sm"
          label={t('النوع', 'Sex')}
          value={sex ?? 'none'}
          onChange={(value) =>
            set({ sex: value === k.sex.given ? null : (value as 'male') })
          }
          options={[
            { value: 'male', label: t('راجل', 'Man') },
            { value: 'female', label: t('ست', 'Woman') },
          ]}
        />
      </div>
      {sex === 'female' && (
        <div className="nx-pair">
          <span>{t('حامل أو بترضع؟', 'Pregnant or breastfeeding?')}</span>
          <Segmented
            size="sm"
            label={t('حمل أو رضاعة', 'Pregnancy or breastfeeding')}
            value={calc.pregnancy}
            onChange={(pregnancy) => set({ pregnancy })}
            options={[
              { value: 'no', label: t('لأ', 'No') },
              { value: 'yes', label: t('أيوه', 'Yes') },
            ]}
          />
        </div>
      )}
      <div className="nx-fat">
        <header>
          <span>{t('نسبة الدهون', 'Body fat')}</span>
          <Info
            label={t('التقدير والقياس', 'Estimate and measurement')}
            title={
              k.fatKind === 'measured'
                ? t('قياس فعلي', 'A real measurement')
                : t('تقدير بالعين', 'A guess by eye')
            }
          >
            {t(
              'الصورة اللي العميل اختارها تقدير، فالمعادلة مبتعتمدش عليها. لو اتقاست فعلًا، اختار «قياس» وهتدخل في الحساب.',
              'The picture the client chose is an estimate, so no equation relies on it. If it was measured, choose “Measured” and it counts.',
            )}
          </Info>
          <Scrub
            size="cell"
            label={t('نسبة الدهون', 'Body fat')}
            value={fat}
            unit="%"
            step={1}
            fine={0.1}
            digits={1}
            min={3}
            max={60}
            pace={6}
            allowEmpty
            onValue={(value) =>
              set({ fat: value, ...(value === null ? { fatKind: null } : {}) })
            }
          />
        </header>
        <FatScale
          value={fat}
          kind={k.fatKind}
          onValue={(value) => set({ fat: value })}
        />
        <footer>
          <Segmented
            size="sm"
            label={t('مصدر النسبة', 'Kind of number')}
            value={k.fatKind ?? 'none'}
            onChange={(value) =>
              set({ fatKind: value as 'measured', fat: fat ?? calc.fat })
            }
            options={[
              {
                value: 'estimate',
                label: t('تقدير', 'Estimate'),
                disabled: fat === null,
              },
              {
                value: 'measured',
                label: t('قياس', 'Measured'),
                disabled: fat === null,
              },
            ]}
          />
          <Restore
            show={calc.fat !== null && k.fat.given !== null}
            label={t(
              `رجّع ${k.fat.given}% من الاستمارة`,
              `Back to ${k.fat.given}% from the form`,
            )}
            onClick={() => set({ fat: null, fatKind: null })}
          />
          <button
            type="button"
            className="nx-link"
            aria-expanded={tape}
            onClick={() => setTape(!tape)}
          >
            {t('بالمازورة', 'With a tape')}
          </button>
        </footer>
        <Fold open={tape}>
          <div className="nx-measures nx-tape">
            {(
              [
                ['neck', 'الرقبة', 'Neck', 20, 70],
                ['waist', 'الوسط', 'Waist', 40, 200],
                ['hip', 'الأرداف', 'Hips', 50, 200],
              ] as const
            )
              .filter(([key]) => key !== 'hip' || sex === 'female')
              .map(([key, ar, en, low, high]) => (
                <div key={key} className="nx-measure">
                  <span>{t(ar, en)}</span>
                  <Scrub
                    size="tile"
                    label={t(ar, en)}
                    unit={t('سم', 'cm')}
                    value={measures[key]}
                    step={0.5}
                    digits={1}
                    min={low}
                    max={high}
                    allowEmpty
                    onValue={(value) =>
                      set({ tape: { ...measures, [key]: value } })
                    }
                  />
                </div>
              ))}
          </div>
          {ready && (
            <p className="nx-tape-says" data-bad={navy === null || undefined}>
              {navy === null ? (
                t(
                  'الأرقام مش راكبة على بعض. راجع القياس.',
                  'These numbers do not fit together. Check the tape.',
                )
              ) : (
                <>
                  <strong>
                    <bdi dir="ltr">{navy.toFixed(1)}%</bdi>
                  </strong>
                  <small>{t('ممكن تفرق 3 لـ4%', 'Can be 3 to 4% off')}</small>
                  <button
                    type="button"
                    className="nx-btn"
                    onClick={() =>
                      set({
                        fat: Number(navy.toFixed(1)),
                        fatKind: 'measured',
                      })
                    }
                  >
                    {t('استخدمها', 'Use it')}
                  </button>
                </>
              )}
            </p>
          )}
        </Fold>
      </div>
      <dl className="nx-reads">
        <div>
          <dt>
            <Info
              label="BMI"
              trigger="BMI"
              title={t('مؤشر كتلة الجسم', 'Body mass index')}
            >
              {t(
                'مابيفرقش بين العضل والدهون.',
                'It cannot tell muscle from fat.',
              )}
            </Info>
          </dt>
          <dd>
            <bdi dir="ltr">{index === null ? '—' : index.toFixed(1)}</bdi>
          </dd>
        </div>
        <div>
          <dt>
            <Info
              label={t('من غير دهون', 'Lean mass')}
              trigger={t('من غير دهون', 'Lean')}
              title={t('الكتلة من غير دهون', 'Lean mass')}
            >
              {measuredFat === null
                ? t(
                    'تقريبي، لأن نسبة الدهون تقدير.',
                    'Approximate, because the body fat is an estimate.',
                  )
                : t('محسوبة من القياس.', 'Worked out from the measurement.')}
            </Info>
          </dt>
          <dd>
            <bdi dir="ltr">
              {lean === null
                ? '—'
                : `${measuredFat === null ? '≈' : ''}${lean.toFixed(measuredFat === null ? 0 : 1)}`}
            </bdi>
          </dd>
        </div>
        <div>
          <dt>
            <Info
              label="FFMI"
              trigger="FFMI"
              title={t('العضل بالنسبة للطول', 'Muscle for the height')}
            >
              {measuredFat === null
                ? t('محتاج دهون مقاسة.', 'Needs measured body fat.')
                : lean !== null && cm !== null && sex === 'male'
                  ? t(
                      `المعدّل للطول ${ffmiAdjusted(lean, cm).toFixed(1)}`,
                      `Height-adjusted ${ffmiAdjusted(lean, cm).toFixed(1)}`,
                    )
                  : null}
            </Info>
          </dt>
          <dd>
            <bdi dir="ltr">
              {measuredFat === null || lean === null || cm === null
                ? '—'
                : ffmi(lean, cm).toFixed(1)}
            </bdi>
          </dd>
        </div>
        <div>
          <dt>
            <Info
              label={t('المية', 'Water')}
              trigger={t('المية', 'Water')}
              title={t('لتر مشروبات في اليوم', 'Litres of drinks a day')}
            >
              {t(
                'مرجع أوروبي عام لجو معتدل. في الحر والتمرين بتزيد.',
                'A general European reference for mild weather. Heat and training need more.',
              )}
            </Info>
          </dt>
          <dd>
            <bdi dir="ltr">{water ? water.drinks.toFixed(1) : '—'}</bdi>
          </dd>
        </div>
      </dl>
    </>
  );
}

function LifeLine({ solved }: { solved: Solved }) {
  const lab = useLabStore();
  const t = useT();
  const { known: k, method, result } = solved;
  const factor = useLab((s) => s.calc.factor);
  if (method === 'multiplier')
    return (
      <div
        className="nx-factors"
        role="radiogroup"
        aria-label={t('معامل النشاط', 'Activity multiplier')}
      >
        {MULTIPLIERS.map((value, i) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={factor === value}
            onClick={() => lab.setCalc({ factor: value })}
          >
            <i style={{ blockSize: `${24 + i * 16}%` }} aria-hidden />
            <bdi dir="ltr">{value}</bdi>
          </button>
        ))}
      </div>
    );
  return (
    <>
      <div
        className="nx-lives"
        role="radiogroup"
        aria-label={t('اليوم من غير التمرين', 'The day without training')}
        data-need="life"
        data-missing={k.life.value === null || undefined}
      >
        {LIVES.map((entry) => (
          <button
            key={entry.id}
            type="button"
            role="radio"
            aria-checked={k.life.value === entry.id}
            onClick={() => {
              together();
              lab.setCalc({
                life: entry.id === k.life.given ? null : entry.id,
              });
            }}
          >
            <entry.icon size={26} strokeWidth={1.7} aria-hidden />
            <span>{t(entry.ar, entry.en)}</span>
            {entry.id === k.life.given && (
              <FileText
                size={13}
                className="nx-said"
                aria-label={t('ده اللي في الاستمارة', 'This is on the form')}
              />
            )}
            <small>
              {result && (
                <bdi dir="ltr">
                  +{showKcal(result.resting * (LIFE[entry.id] - 1))}
                </bdi>
              )}
            </small>
          </button>
        ))}
      </div>
    </>
  );
}

function TrainingLine({ solved }: { solved: Solved }) {
  const lab = useLabStore();
  const t = useT();
  const met = useLab((s) => s.calc.met);
  const other = useLab((s) => s.profile?.otherSport?.value ?? '');
  const { known: k, result } = solved;
  const set = (patch: Parameters<typeof lab.setCalc>[0]) => {
    together();
    lab.setCalc(patch);
  };
  const n = k.sessions.value ?? 0;
  const minutes = k.minutes.value!;
  const go = (next: number | null) =>
    set({ sessions: next === k.sessions.given ? null : next });
  const each = (level: number) =>
    result
      ? Math.round((result.resting * (level - 1) * minutes) / 60 / 24 / 10) * 10
      : 0;
  const effort = effortOf(met);
  const often = Math.min(7, n);
  return (
    <>
      {/* A drawing with its measures on it: across is how often, up is how long. The numbers are the handles too. */}
      <div
        className="nx-train"
        style={
          {
            '--n': often,
            '--tall': `${tallOf(minutes)}%`,
          } as React.CSSProperties
        }
      >
        <Week sessions={n} minutes={minutes} effort={effort} onSessions={go} />
        <div className="nx-train-long">
          <i aria-hidden />
          <span>
            <Scrub
              size="tile"
              label={t('دقايق التمرين', 'Minutes a session')}
              value={minutes}
              step={5}
              fine={1}
              min={5}
              max={300}
              onValue={(value) =>
                lab.setCalc({
                  minutes: value === k.minutes.given ? null : value,
                })
              }
            />
            <small>
              {t('دقيقة', 'min')}
              <Origin
                known={k.minutes}
                back={() => set({ minutes: null })}
                what={t('مدة التمرين', 'Session length')}
              />
            </small>
          </span>
        </div>
        <div className="nx-train-often">
          <i aria-hidden />
          <span>
            <Scrub
              size="tile"
              label={t('مرات التمرين في الأسبوع', 'Sessions a week')}
              value={n}
              step={1}
              min={0}
              max={14}
              pace={18}
              onValue={go}
            />
            <small>
              {t(
                n > 2 && n <= 10 ? 'مرات في الأسبوع' : 'مرة في الأسبوع',
                n === 1 ? 'time a week' : 'times a week',
              )}
              <Origin
                known={k.sessions}
                back={() => set({ sessions: null })}
                what={t('مرات التمرين', 'Sessions')}
              />
            </small>
          </span>
        </div>
      </div>
      <div
        className="nx-efforts"
        role="radiogroup"
        aria-label={t('شدة التمرين', 'Training intensity')}
      >
        {EFFORTS.map((entry, i) => (
          <Tip
            key={entry.met}
            side="top"
            title={t(entry.ar, entry.en)}
            label={
              <>
                {t(...entry.says)}
                <br />
                {t(
                  `بيتحسب ${entry.met} أضعاف حرق الراحة، من جداول Compendium 2024.`,
                  `Counted as ${entry.met} times rest, from the 2024 Compendium.`,
                )}
              </>
            }
          >
            <button
              type="button"
              role="radio"
              aria-checked={met === entry.met}
              onClick={() => set({ met: entry.met })}
            >
              <Pace effort={i as 0 | 1 | 2} />
              <b>{t(entry.ar, entry.en)}</b>
            </button>
          </Tip>
        ))}
        <p>
          {/* All three keep their room, so choosing one never moves what is under them. */}
          {EFFORTS.map((entry) => (
            <span
              key={entry.met}
              data-on={met === entry.met || undefined}
              aria-hidden={met !== entry.met || undefined}
            >
              {t(...entry.says)}
            </span>
          ))}
        </p>
      </div>
      <Fold open={n > 0 && result !== null}>
        <div className="nx-spread">
          <span>
            <b>
              <bdi dir="ltr">
                ≈<Roll>{showKcal(each(met))}</Roll>
              </bdi>
            </b>
            <small>{t('في كل تمرين', 'a session')}</small>
          </span>
          <Levelled sessions={n} />
          <span>
            <b>
              <bdi dir="ltr">
                +<Roll>{showKcal(result?.training ?? 0)}</Roll>
              </bdi>
            </b>
            <small>{t('كل يوم', 'a day')}</small>
          </span>
          <Info
            label={t('التمرين بيتحسب إزاي', 'How training is counted')}
            title={t(
              'نفس الطاقة، موزّعة على الأسبوع',
              'The same energy, spread over the week',
            )}
          >
            {t(
              'ده تقدير للي التمرين بيزوّده فوق حرق الراحة. بيتوزّع على السبع أيام، فهدف يوم التمرين زي هدف يوم الراحة.',
              'An estimate of what training adds to rest. It is spread over seven days, so training and rest days share one target.',
            )}
          </Info>
        </div>
      </Fold>
      {other && !/^(no|لا|لأ)$/i.test(other) && (
        <p className="nx-aside">
          <Activity size={14} aria-hidden />
          <bdi>{other}</bdi>
          <small>{t('مش محسوبة', 'not counted')}</small>
        </p>
      )}
    </>
  );
}

function GoalLine({ solved }: { solved: Solved }) {
  const lab = useLabStore();
  const t = useT();
  const tweaks = useLab((s) => s.calc.tweaks);
  const presets = useLab((s) => s.presets);
  const base = useLab((s) => s.settings.preset);
  const { goal, rules, tweaked, result } = solved;
  const [box, thumb] = useThumb<HTMLDivElement>(goal);
  const choose = (id: Goal) => {
    together();
    lab.setCalc({ goal: id });
  };
  const tweak = (patch: Partial<Rules>) =>
    lab.setCalc({
      goal,
      tweaks: { ...tweaks, [goal]: { ...tweaks[goal], ...patch } },
    });
  const setBy = (mode: GoalSetting['mode'], value: number | null) =>
    tweak({ setting: { mode, value: value ?? 0 } });
  const own = !sameRules(solved.start, standard(goal));
  const name = t(GOALS[goal].ar, GOALS[goal].en);
  const forget = () => {
    together();
    lab.setCalc({ tweaks: { ...tweaks, [goal]: undefined } });
  };
  /* What is pinned reads exactly as it was asked for; the rest read from the rounded target, like every line above. */
  const real = result ? result.target - result.need : 0;
  const views = result
    ? goalViews(Math.abs(real) < 6 ? 0 : real, result.need, result.body.kg)
    : null;
  /* The pace is kept as a share of body weight, and read and written in kilos a week. */
  const perKilo = (result?.body.kg ?? 100) / 100;
  const readings: {
    mode: GoalSetting['mode'];
    value: number;
    per?: number;
    step: number;
    fine: number;
    digits: number;
    limit: number;
    unit: string;
    label: string;
  }[] = views
    ? [
        {
          mode: 'kcal',
          value: views.kcal,
          step: 10,
          fine: 10,
          digits: 0,
          limit: 3000,
          unit: t('سعرة', 'kcal'),
          label: t('الفرق بالسعرات', 'Change in calories'),
        },
        {
          mode: 'percent',
          value: views.percent,
          step: 1,
          fine: 0.1,
          digits: 1,
          limit: 70,
          unit: '%',
          label: t('الفرق بالنسبة', 'Change in percent'),
        },
        {
          mode: 'pace',
          value: views.pace,
          per: perKilo,
          step: 0.05,
          fine: 0.01,
          digits: 2,
          limit: 3,
          unit: t('كجم/أسبوع', 'kg/week'),
          label: t('الكيلوهات في الأسبوع', 'Kilos a week'),
        },
      ]
    : [];
  return (
    <>
      <div
        ref={box}
        className="nx-goalcards"
        role="radiogroup"
        aria-label={t('الهدف', 'Goal')}
        onKeyDown={(event) => {
          const by =
            event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
          if (!by) return;
          event.preventDefault();
          event.stopPropagation();
          const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
          const at = GOAL_IDS.indexOf(goal) + (rtl ? -by : by);
          const next = GOAL_IDS[(at + GOAL_IDS.length) % GOAL_IDS.length]!;
          choose(next);
          const node = event.currentTarget;
          requestAnimationFrame(() =>
            node.querySelector<HTMLElement>('[data-on]')?.focus(),
          );
        }}
      >
        <span ref={thumb} className="nx-goalthumb" aria-hidden />
        {GOAL_IDS.map((id) => {
          const by = result?.each[id] ?? 0;
          return (
            <Tip
              key={id}
              side="top"
              title={t(GOALS[id].ar, GOALS[id].en)}
              label={
                <>
                  {t(...GOALS[id].says)}
                  {presets[id] && ` ${t('دي بدايتك إنت.', 'Your own start.')}`}
                </>
              }
            >
              <button
                type="button"
                role="radio"
                aria-checked={goal === id}
                tabIndex={goal === id ? 0 : -1}
                data-on={goal === id || undefined}
                aria-label={t(GOALS[id].ar, GOALS[id].en)}
                onClick={() => choose(id)}
              >
                <Slope goal={id} />
                <span>{t(...GOALS[id].short)}</span>
                <small>
                  <bdi dir="ltr">
                    {by === 0
                      ? '±0'
                      : `${by < 0 ? '−' : '+'}${showKcal(Math.abs(by))}`}
                  </bdi>
                </small>
                {presets[id] && <i aria-hidden />}
              </button>
            </Tip>
          );
        })}
      </div>
      <div className="nx-readings">
        {readings.map((entry) => {
          const holds = rules.setting.mode === entry.mode;
          const per = entry.per ?? 1;
          return (
            <div key={entry.mode} data-holds={holds || undefined}>
              <Scrub
                size="tile"
                signed
                leans={goal === 'cut' || goal === 'cut-hard' ? -1 : 1}
                grouped
                label={entry.label}
                value={Number(
                  ((holds ? rules.setting.value : entry.value) * per).toFixed(
                    entry.digits,
                  ),
                )}
                step={entry.step}
                fine={entry.fine}
                digits={entry.digits}
                min={-entry.limit}
                max={entry.limit}
                pace={entry.mode === 'kcal' ? 3 : 7}
                onValue={(value) => setBy(entry.mode, (value ?? 0) / per)}
              />
              <Tip
                label={
                  holds
                    ? t(
                        'ده الثابت لو الوزن أو الحركة اتغيروا',
                        'This one holds when weight or movement changes',
                      )
                    : t('ثبّت ده', 'Hold this one')
                }
              >
                <button
                  type="button"
                  aria-pressed={holds}
                  onClick={() => !holds && setBy(entry.mode, entry.value)}
                >
                  <Pin size={12} strokeWidth={2.4} aria-hidden />
                  {entry.unit}
                </button>
              </Tip>
            </div>
          );
        })}
      </div>
      <Presets
        name={name}
        tweaked={tweaked}
        own={own}
        onSave={() => {
          lab.setPreset(goal, rules);
          forget();
          lab.notify(
            t(
              `دي بقت بدايتك لـ«${name}». الخطط الموجودة ما اتغيرتش.`,
              `This is now where you start for “${name}”. No existing plan changed.`,
            ),
          );
        }}
        onStandard={() => {
          /* With a general default saved earlier, LIFTER's own numbers have to be named to win over it. */
          lab.setPreset(goal, base ? standard(goal) : null);
          forget();
        }}
      />
    </>
  );
}

/** Only when these numbers are somebody's own: whose they are. LIFTER's start says nothing. */
function Presets({
  name,
  tweaked,
  own,
  onSave,
  onStandard,
}: {
  name: string;
  tweaked: boolean;
  own: boolean;
  onSave: () => void;
  onStandard: () => void;
}) {
  const t = useT();
  const now = tweaked ? 'client' : own ? 'coach' : null;
  /* What it said stays readable while it closes. */
  const [said, setSaid] = useState(now ?? 'client');
  if (now && now !== said) setSaid(now);
  return (
    <Fold open={now !== null}>
      <div className="nx-preset">
        {said === 'client' ? (
          <>
            <span>{t('للعميل ده بس', 'For this client only')}</span>
            <button
              type="button"
              className="nx-btn"
              title={t(
                `كل «${name}» هيبدأ من هنا بدل بداية LIFTER. الخطط الموجودة مش هتتغير.`,
                `Every “${name}” will start here instead of LIFTER’s own. Existing plans stay as they are.`,
              )}
              onClick={onSave}
            >
              {t('ابدأ بيها مع كل العملاء', 'Start every client here')}
            </button>
          </>
        ) : (
          <>
            <span>{t('بدايتك إنت', 'Your own start')}</span>
            <button type="button" className="nx-link" onClick={onStandard}>
              {t('رجّع الأصلي', 'Back to the original')}
            </button>
          </>
        )}
      </div>
    </Fold>
  );
}

function MacrosLine({ solved }: { solved: Solved }) {
  const lab = useLabStore();
  const t = useT();
  const tweaks = useLab((s) => s.calc.tweaks);
  const { goal, rules, result, measuredFat, shared } = solved;
  if (!result)
    return (
      <p className="nx-quiet">
        {t('كمّل اللي فوق الأول.', 'Finish the lines above first.')}
      </p>
    );
  const { target, macros, gramsKg, body } = result;
  const lean = rules.protein.basis === 'lean' && measuredFat !== null;
  const base = lean ? leanMass(body.kg, measuredFat!) : gramsKg;
  const tweak = (patch: Partial<Rules>) =>
    lab.setCalc({
      goal,
      tweaks: { ...tweaks, [goal]: { ...tweaks[goal], ...patch } },
    });
  const protein = (perKg: number) =>
    tweak({ protein: { ...rules.protein, perKg } });
  const fat = (value: number, by: 'weight' | 'percent' = 'weight') =>
    tweak({ fat: { basis: by, value } });
  const capped = body.kg > gramsKg + 0.5;
  const whole = wholeShares([
    macros.protein * 4,
    Math.max(0, macros.carbs * 4),
    macros.fat * 9,
  ]);
  const rows = [
    {
      key: 'protein' as const,
      grams: macros.protein,
      per: macros.protein / base,
      share: whole[0]!,
      holds: 'per',
      setGrams: (g: number) => protein(g / base),
      setPer: (n: number) => protein(n),
      setShare: (n: number) => protein((n / 100) * (target / 4 / base)),
    },
    {
      key: 'carbs' as const,
      grams: Math.max(0, macros.carbs),
      per: Math.max(0, macros.carbs) / gramsKg,
      share: whole[1]!,
      holds: 'rest',
    },
    {
      key: 'fat' as const,
      grams: macros.fat,
      per: macros.fat / gramsKg,
      share: whole[2]!,
      holds: rules.fat.basis === 'percent' ? 'share' : 'per',
      setGrams: (g: number) => fat(g / gramsKg),
      setPer: (n: number) => fat(n),
      setShare: (n: number) => fat(n, 'percent'),
    },
  ];
  return (
    <>
      <ShareBar
        kcal={target}
        grams={{ ...macros, carbs: Math.max(0, macros.carbs) }}
        onProtein={(g) => protein(g / base)}
        onFat={(g) =>
          rules.fat.basis === 'percent'
            ? fat(((g * 9) / target) * 100, 'percent')
            : fat(g / gramsKg)
        }
      />
      <table className="nx-macrotable">
        <thead>
          <tr>
            <th scope="col">
              <span className="sr-only">{t('المغذي', 'Macro')}</span>
              <Info
                label={t('الجرامات محسوبة إزاي', 'How grams are counted')}
                title={t('الكارب هو الباقي', 'Carbs are what is left')}
              >
                {t(
                  'اسحب الحد بين اتنين، أو غيّر أي رقم. ',
                  'Pull the edge between two, or change any number. ',
                )}
                {capped &&
                  t(
                    `الجرام لكل كيلو على ${gramsKg.toFixed(0)} كجم، عشان الوزن الزيادة مايرفعوش.`,
                    `Grams per kilo use ${gramsKg.toFixed(0)} kg, so extra weight does not raise them.`,
                  )}
              </Info>
              <Restore
                show={shared}
                label={t('رجّع توزيع الهدف', 'Back to the goal’s own share')}
                onClick={() => {
                  together();
                  const { setting } = tweaks[goal] ?? {};
                  lab.setCalc({
                    goal,
                    tweaks: {
                      ...tweaks,
                      [goal]: setting ? { setting } : undefined,
                    },
                  });
                }}
              />
            </th>
            <th scope="col">{t('جم', 'g')}</th>
            <th scope="col">{t('جم/كجم', 'g/kg')}</th>
            <th scope="col">{t('% سعرات', '% kcal')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const macro = MACROS.find((entry) => entry.key === row.key)!;
            const name = t(macro.ar, macro.en);
            const cell = (
              kind: 'grams' | 'per' | 'share',
              value: number,
              digits: number,
              step: number,
              fine: number,
              max: number,
              set?: (n: number) => void,
            ) => (
              <td
                data-holds={row.holds === kind || undefined}
                data-main={kind === 'grams' || undefined}
              >
                {row.holds === kind && (
                  <Pin size={10} strokeWidth={2.6} aria-hidden />
                )}
                {set ? (
                  <Scrub
                    size="cell"
                    label={`${name} ${
                      kind === 'grams'
                        ? t('بالجرام', 'in grams')
                        : kind === 'per'
                          ? t('جم لكل كيلو', 'grams per kilo')
                          : t('من السعرات', 'share of calories')
                    }`}
                    value={Number(value.toFixed(digits))}
                    step={step}
                    fine={fine}
                    digits={digits}
                    min={0}
                    max={max}
                    onValue={(n) => set(n ?? 0)}
                  />
                ) : (
                  <bdi dir="ltr">
                    <Roll>{value.toFixed(digits)}</Roll>
                  </bdi>
                )}
              </td>
            );
            return (
              <tr key={row.key} data-macro={row.key}>
                <th scope="row">
                  {name}
                  {row.holds === 'rest' && (
                    <small>{t('الباقي', 'what is left')}</small>
                  )}
                </th>
                {cell('grams', row.grams, 0, 5, 1, 1200, row.setGrams)}
                {cell('per', row.per, 1, 0.1, 0.1, 8, row.setPer)}
                {cell('share', row.share, 0, 1, 1, 95, row.setShare)}
              </tr>
            );
          })}
        </tbody>
      </table>
      {measuredFat !== null && (
        <div className="nx-line-foot">
          <Segmented
            size="sm"
            label={t('البروتين محسوب على', 'Protein counted on')}
            value={rules.protein.basis}
            onChange={(value) =>
              tweak({
                protein: {
                  basis: value,
                  perKg:
                    macros.protein /
                    (value === 'lean'
                      ? leanMass(body.kg, measuredFat)
                      : gramsKg),
                },
              })
            }
            options={[
              { value: 'weight', label: t('على الوزن', 'Body weight') },
              { value: 'lean', label: t('من غير دهون', 'Lean mass') },
            ]}
          />
        </div>
      )}
    </>
  );
}

/* ---- The sum itself -------------------------------------------------------------------------------------- */

function SumLine({
  id,
  icon: Icon,
  title,
  says,
  figure,
  glyph,
  open,
  wide,
  onOpen,
  children,
}: {
  id: Line;
  icon: LucideIcon;
  title: string;
  says: ReactNode;
  figure?: ReactNode;
  glyph?: ReactNode;
  open: boolean;
  /** With room for all of them every line stays open, and there is nothing to press. */
  wide: boolean;
  onOpen: () => void;
  children: ReactNode;
}) {
  const node = useRef<HTMLElement>(null);
  const was = useRef(open);
  /* The controls stay ready while the line is open, and are put away once it has closed. */
  const [drawn, setDrawn] = useState(open);
  if (open && !drawn) setDrawn(true);
  useEffect(() => {
    if (open || !drawn) return;
    const timer = window.setTimeout(() => setDrawn(false), 420);
    return () => window.clearTimeout(timer);
  }, [open, drawn]);
  useEffect(() => {
    const opened = open && !was.current;
    was.current = open;
    if (!opened || wide) return;
    /* The sum stays in view. Only a line that would end below the edge moves it, and only by what is missing. */
    const timer = window.setTimeout(() => {
      const box = node.current?.closest<HTMLElement>('.nx-scrollbox-in');
      if (!box || !node.current) return;
      const line = node.current.getBoundingClientRect();
      const view = box.getBoundingClientRect();
      const below = line.bottom + 14 - view.bottom;
      const above = line.top - view.top;
      const by = above < 0 ? above - 8 : Math.min(below, above - 8);
      if (by > 0 || above < 0) box.scrollBy({ top: by, behavior: 'smooth' });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [open, wide]);
  const Head = wide ? 'div' : 'button';
  return (
    <section
      ref={node}
      className="nx-sumline"
      data-line={id}
      data-card={`calc:${id}`}
      data-open={open || undefined}
    >
      <h4>
        <Head
          {...(wide
            ? {}
            : {
                type: 'button' as const,
                'aria-expanded': open,
                onClick: onOpen,
              })}
        >
          <span className="nx-sumline-mark">
            {glyph ?? <Icon size={18} strokeWidth={2} aria-hidden />}
          </span>
          <span className="nx-sumline-words">
            <b>{title}</b>
            <small>{says}</small>
          </span>
          {figure && (
            /* The goal's own cards say this number right below, so it is not said twice. */
            <span
              className="nx-sumline-n"
              data-said={(id === 'goal' && open) || undefined}
            >
              {figure}
            </span>
          )}
          {!wide && <ChevronDown size={16} aria-hidden />}
        </Head>
      </h4>
      <Fold open={open}>
        <div className="nx-sumline-in">{drawn && children}</div>
      </Fold>
    </section>
  );
}

function TargetTool({ wide }: { wide: boolean }) {
  const lab = useLabStore();
  const t = useT();
  const calc = useLab((s) => s.calc);
  const loading = useLab((s) => s.profile === undefined);
  const solved = useSolved();
  const { known: k, result, goal, rules, manual, method, missing } = solved;
  const line = calc.line;
  const head = useRef<HTMLDivElement>(null);
  const aim = useLab((s) => days(s.doc)[s.day]?.targets?.kcal ?? null);
  useDeficitWord(
    head,
    result?.deficit ?? null,
    aim !== null && Number(aim) === result?.target,
  );
  const show = (id: Line) => lab.setCalc({ line: line === id ? null : id });
  const plus = (kcal: number) => (
    <bdi dir="ltr">
      {kcal < -0.5 ? '−' : '+'}
      <Roll>{showKcal(Math.abs(kcal))}</Roll>
    </bdi>
  );
  /* Back to what was worked out: only the size of the change goes, the goal and the macros stay as they are. */
  const back = () => {
    if (!manual) return;
    together();
    const { protein, fat } = calc.tweaks[goal] ?? {};
    const rest = {
      ...(protein ? { protein } : {}),
      ...(fat ? { fat } : {}),
    };
    lab.setCalc({
      goal,
      tweaks: {
        ...calc.tweaks,
        [goal]: Object.keys(rest).length ? rest : undefined,
      },
    });
  };
  const setTarget = (kcal: number | null) => {
    if (!result || kcal === null) return;
    if (kcal === result.planned) return back();
    lab.setCalc({
      goal,
      tweaks: {
        ...calc.tweaks,
        [goal]: {
          ...calc.tweaks[goal],
          setting: settingFor(
            rules.setting.mode,
            kcal - result.need,
            result.need,
            result.body.kg,
          ),
        },
      },
    });
  };
  const delta = result ? result.target - result.need : 0;
  const body = [
    k.kg.value !== null && t(`${k.kg.value} كجم`, `${k.kg.value} kg`),
    k.cm.value !== null && t(`${k.cm.value} سم`, `${k.cm.value} cm`),
  ].filter(Boolean);
  const n = k.sessions.value ?? 0;
  return (
    <>
      <div ref={head} className="nx-calc-head">
        {result ? (
          <>
            <div className="nx-calc-n">
              <Scrub
                size="hero"
                grouped
                label={t('هدف السعرات', 'Calorie target')}
                value={result.target}
                unit={t('سعرة', 'kcal')}
                step={10}
                pace={3}
                min={400}
                max={9000}
                onValue={setTarget}
              />
              <Tip
                label={
                  Math.abs(delta) < 6
                    ? t('زي احتياجه', 'Same as the need')
                    : t('الفرق عن احتياجه', 'Change from the need')
                }
              >
                <span
                  className="nx-calc-delta"
                  data-way={
                    Math.abs(delta) < 6 ? 'even' : delta < 0 ? 'less' : 'more'
                  }
                >
                  <bdi dir="ltr">
                    {Math.abs(delta) < 6 ? (
                      '±0'
                    ) : (
                      <>
                        {delta < 0 ? '−' : '+'}
                        <Count value={Math.abs(delta)} show={showKcal} />
                      </>
                    )}
                  </bdi>
                </span>
              </Tip>
            </div>
            {/* Whose number it is. Worked out, it says for what; set by hand, it says so and holds the way back. */}
            <div className="nx-calc-whose" data-manual={manual || undefined}>
              <span aria-hidden={manual || undefined}>
                {t(
                  `محسوبة ${toArabic(GOALS[goal].ar)}`,
                  `Worked out for: ${GOALS[goal].en}`,
                )}
              </span>
              <span inert={!manual}>
                {t('معدّلة بإيدك', 'Set by hand')}
                <Tip
                  side="top"
                  label={t(
                    'أو دبل كليك على المقبض',
                    'Or double-click the handle',
                  )}
                >
                  <button type="button" className="nx-back" onClick={back}>
                    <RotateCcw size={14} strokeWidth={2.4} aria-hidden />
                    {t('المحسوب', 'Calculated')}{' '}
                    <bdi dir="ltr">{showKcal(result.planned)}</bdi>
                  </button>
                </Tip>
              </span>
              <Notes solved={solved} />
            </div>
            <EnergyBar
              energy={result}
              merged={method === 'multiplier'}
              line={line}
              planned={manual ? result.planned : null}
              onTarget={setTarget}
              onBack={back}
              onLine={show}
            />
          </>
        ) : loading ? (
          <div className="nx-calc-wait" aria-busy="true">
            <i /> <i />
          </div>
        ) : (
          <NextMissing missing={missing} />
        )}
      </div>
      <Scroll
        className="nx-sum-lines"
        data-some={(!wide && line !== null) || undefined}
      >
        <div data-stack="a">
          <SumLine
            id="body"
            icon={Scale}
            title={t('الجسم', 'Body')}
            says={
              missing.some((id) => id !== 'life') && !loading ? (
                <em>{t('ناقص بيانات', 'Needs details')}</em>
              ) : (
                body.join(t('، ', ', '))
              )
            }
            figure={result && <Roll>{showKcal(result.resting)}</Roll>}
            wide={wide}
            open={wide || line === 'body'}
            onOpen={() => show('body')}
          >
            <BodyLine solved={solved} />
          </SumLine>
        </div>
        <div data-stack="b">
          <SumLine
            id="life"
            icon={
              LIVES.find((entry) => entry.id === k.life.value)?.icon ??
              Footprints
            }
            title={
              method === 'multiplier'
                ? t('النشاط كله', 'All activity')
                : t('الحركة في اليوم', 'Daily movement')
            }
            says={
              method === 'multiplier' ? (
                <bdi dir="ltr">× {calc.factor}</bdi>
              ) : k.life.value === null ? (
                !loading && <em>{t('اختارها', 'Choose it')}</em>
              ) : (
                t(
                  `${LIVES.find((entry) => entry.id === k.life.value)!.ar}، من غير التمرين`,
                  `${LIVES.find((entry) => entry.id === k.life.value)!.en}, without training`,
                )
              )
            }
            figure={result && plus(result.life)}
            wide={wide}
            open={wide || line === 'life'}
            onOpen={() => show('life')}
          >
            <LifeLine solved={solved} />
          </SumLine>
          {method === 'split' && (
            <SumLine
              id="training"
              icon={Dumbbell}
              title={t('التمرين', 'Training')}
              says={
                n > 0
                  ? t(
                      `${times(n, t)} × ${k.minutes.value} دقيقة`,
                      `${n} × ${k.minutes.value} min`,
                    )
                  : times(0, t)
              }
              figure={result && plus(result.training)}
              wide={wide}
              open={wide || line === 'training'}
              onOpen={() => show('training')}
            >
              <TrainingLine solved={solved} />
            </SumLine>
          )}
          {result && (
            <p className="nx-need-sum" data-card="calc:need">
              <span>{t('احتياجه في اليوم', 'Daily need')}</span>
              <b>
                <Roll>{showKcal(result.need)}</Roll>
              </b>
            </p>
          )}
        </div>
        <div data-stack="c">
          <SumLine
            id="goal"
            icon={Target}
            glyph={<Slope goal={goal} />}
            title={t('الهدف', 'Goal')}
            says={`${t(GOALS[goal].ar, GOALS[goal].en)}${manual ? t('، بإيدك', ', by hand') : ''}`}
            figure={
              result && (Math.abs(delta) < 6 ? <span>±0</span> : plus(delta))
            }
            wide={wide}
            open={wide || line === 'goal'}
            onOpen={() => show('goal')}
          >
            <GoalLine solved={solved} />
          </SumLine>
          <SumLine
            id="macros"
            icon={UtensilsCrossed}
            title={t('الماكروز', 'Macros')}
            says={
              result && (
                <span className="nx-macroline">
                  {MACROS.map((macro) => (
                    <span key={macro.key} data-macro={macro.key}>
                      <i aria-hidden />
                      <span className="sr-only">{t(macro.ar, macro.en)}</span>
                      <bdi dir="ltr">
                        <Roll>
                          {String(Math.max(0, result.macros[macro.key]))}
                        </Roll>
                      </bdi>
                    </span>
                  ))}
                </span>
              )
            }
            figure={
              result && (
                <ShareGlyph
                  grams={{
                    ...result.macros,
                    carbs: Math.max(0, result.macros.carbs),
                  }}
                />
              )
            }
            wide={wide}
            open={wide || line === 'macros'}
            onOpen={() => show('macros')}
          >
            <MacrosLine solved={solved} />
          </SumLine>
        </div>
      </Scroll>
      {result && <Apply solved={solved} />}
    </>
  );
}

type Note = { code: string; level: Guard['level']; text: string };
/** What is worth saying about this target for this goal. A warning that does not fit the goal is noise. */
function notesOf(solved: Solved, t: T): Note[] {
  const result = solved.result!;
  const less = result.target < result.need - 6;
  const fits = (guard: Guard) =>
    guard.code === 'medical'
      ? less
      : guard.code === 'muscle-gain-unlikely'
        ? solved.goal === 'recomp' || solved.goal === 'bulk'
        : true;
  return [
    ...(result.macros.possible
      ? []
      : [
          {
            code: 'over',
            level: 'stop' as const,
            text: t(
              'البروتين والدهون لوحدهم أكتر من الهدف.',
              'Protein and fat alone exceed the target.',
            ),
          },
        ]),
    ...result.guards.filter(fits).map((guard) => ({
      code: guard.code,
      level: guard.level,
      text: guardText(guard, t),
    })),
  ].sort(
    (a, b) =>
      'stop care info'.indexOf(a.level) - 'stop care info'.indexOf(b.level),
  );
}

/** One small mark beside the number. It opens the sentence; only what must stop the coach is written out below. */
function Notes({ solved }: { solved: Solved }) {
  const t = useT();
  const notes = notesOf(solved, t).filter((note) => note.level !== 'stop');
  const first = notes[0];
  return (
    <AnimatePresence initial={false}>
      {first && (
        <motion.span
          key="notes"
          className="nx-notes"
          data-level={first.level}
          initial={{ opacity: 0, scale: 0.6 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.6, transition: leave }}
          transition={handover}
        >
          <Info
            side="bottom"
            align="end"
            label={notes.map((note) => note.text).join(' ')}
            trigger={
              <>
                <TriangleAlert size={15} aria-hidden />
                {notes.length > 1 && <bdi dir="ltr">{notes.length}</bdi>}
              </>
            }
          >
            <span className="nx-notes-list">
              {notes.map((note) => (
                <span key={note.code}>{note.text}</span>
              ))}
            </span>
          </Info>
        </motion.span>
      )}
    </AnimatePresence>
  );
}

/** The one button that touches the plan, and only what stands in its way. */
function Apply({ solved }: { solved: Solved }) {
  const lab = useLabStore();
  const t = useT();
  const day = useDay();
  const list = useDays();
  const result = solved.result!;
  const { macros, target } = result;
  const want = {
    kcal: String(target),
    protein: String(macros.protein),
    carbs: String(Math.max(0, macros.carbs)),
    fat: String(macros.fat),
  };
  const same = (targets: typeof day.targets) =>
    targets !== null &&
    (['kcal', 'protein', 'carbs', 'fat'] as const).every(
      (key) => Number(targets[key]) === Number(want[key]),
    );
  const done = same(day.targets);
  const stops = notesOf(solved, t).filter((note) => note.level === 'stop');
  const apply = (everyDay: boolean) =>
    lab.edit(
      (doc) =>
        (everyDay ? list : [day]).reduce(
          (next, entry) => setTargets(next, entry.index, want, newId),
          doc,
        ),
      {
        label: 'target',
        still: true,
        say: t(
          `الهدف بقى ${showKcal(target)} سعرة.`,
          `Target set to ${showKcal(target)} kcal.`,
        ),
      },
    );
  const now = Number(day.targets?.kcal ?? 0);
  return (
    <footer className="nx-calc-foot">
      <Fold open={stops.length > 0}>
        {stops.map((note) => (
          <p key={note.code} className="nx-guard" data-level="stop">
            <TriangleAlert size={16} aria-hidden />
            <span>{note.text}</span>
          </p>
        ))}
      </Fold>
      <div>
        <button
          type="button"
          className="nx-btn nx-apply"
          data-kind={done ? 'done' : stops.length ? undefined : 'primary'}
          disabled={!macros.possible}
          aria-disabled={done || undefined}
          onClick={() => !done && apply(false)}
        >
          {done ? (
            <>
              <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden>
                <path d="M5 12.5l4.6 4.6L19 7.6" pathLength={1} />
              </svg>
              {t('ده هدف اليوم', 'This is the day’s target')}
            </>
          ) : (
            <>
              {stops.length
                ? t('حطه هدف رغم التنبيه', 'Set it despite the warning')
                : t('حطه هدف لليوم', 'Set as the day’s target')}
              {now > 0 && Math.round(now) !== target && (
                <small>
                  {t('بدل', 'was')} <bdi dir="ltr">{showKcal(now)}</bdi>
                </small>
              )}
            </>
          )}
        </button>
        {list.length > 1 && (
          <Menu
            align="end"
            label={t('أيام تانية', 'Other days')}
            trigger={
              <button
                type="button"
                className="nx-btn"
                disabled={!macros.possible}
                aria-label={t('حطه لأيام أكتر', 'Set for more days')}
              >
                <ChevronDown size={16} aria-hidden />
              </button>
            }
            items={[
              {
                id: 'all',
                label: t(
                  `لكل الأيام (${list.length})`,
                  `For all ${list.length} days`,
                ),
                disabled: list.every((entry) => same(entry.targets)),
                run: () => apply(true),
              },
            ]}
          />
        )}
      </div>
    </footer>
  );
}

/** How the sum is made: rarely touched, so it lives in one small menu. */
function MethodMenu() {
  const lab = useLabStore();
  const t = useT();
  const solved = useSolved();
  const { method, equation, measuredFat, result, known: k } = solved;
  const items: MenuItem[] = [
    { id: 'h1', heading: t('معادلة الراحة', 'Resting equation') },
    ...EQUATIONS.map((entry) => {
      const status = result
        ? equationStatus(
            entry.id,
            result.body,
            ((k.sessions.value ?? 0) * k.minutes.value!) / 60,
            measuredFat,
          )
        : null;
      return {
        id: entry.id,
        label: <bdi>{entry.name}</bdi>,
        hint: t(entry.ar, entry.en),
        checked: entry.id === equation,
        disabled:
          status?.ok === false && status.reason === 'needs-measured-fat',
        run: () => lab.setCalc({ equation: entry.id }),
      };
    }),
    { id: 'l1', line: true },
    { id: 'h2', heading: t('حساب النشاط', 'Counting activity') },
    {
      id: 'split',
      label: t('الحركة لوحدها والتمرين لوحده', 'Movement and training apart'),
      checked: method === 'split',
      run: () => lab.setCalc({ method: 'split' }),
    },
    {
      id: 'multiplier',
      label: t('معامل واحد للكل', 'One multiplier for all'),
      hint: t('من 1.2 لـ 1.9، والتمرين جواه', '1.2 to 1.9, training included'),
      checked: method === 'multiplier',
      run: () => lab.setCalc({ method: 'multiplier', line: 'life' }),
    },
    { id: 'l2', line: true },
    {
      id: 'mine',
      label: t('خليها طريقتي دايمًا', 'Always start with this method'),
      icon: <Pin size={16} />,
      run: () => {
        lab.setMethod({ equation, activityMethod: method });
        lab.notify(
          t(
            'اتحفظت. الخطط الموجودة ما اتغيرتش.',
            'Saved. No existing plan changed.',
          ),
        );
      },
    },
  ];
  return (
    <Menu
      label={t('طريقة الحساب', 'Method')}
      items={items}
      trigger={
        <button
          type="button"
          className="nx-icon"
          aria-label={t('طريقة الحساب', 'Method')}
          title={t('طريقة الحساب', 'Method')}
        >
          <MoreHorizontal size={18} />
        </button>
      }
    />
  );
}

export function CalculatorBody() {
  const lab = useLabStore();
  const t = useT();
  const tab = useLab((s) => s.calc.tab);
  const [box, thumb] = useThumb<HTMLDivElement>(tab);
  const room = useContext(RoomContext);
  const wide = room > 0;
  /* A template has no body to work a target out for. In that place it has its size. */
  const template = useIsTemplate();
  return (
    <div className="nx-calc" data-tab={tab} data-room={room}>
      <div className="nx-calc-tabs">
        <div
          ref={box}
          className="nx-pills"
          role="tablist"
          aria-label={t('الحاسبات', 'Calculators')}
        >
          <span ref={thumb} aria-hidden />
          {(
            [
              [
                'goal',
                template ? 'المقاس' : 'هدف اليوم',
                template ? 'Size' : 'Day target',
              ],
              ['swap', 'يساوي كام', 'Equivalents'],
            ] as const
          ).map(([id, ar, en]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-on={tab === id || undefined}
              onClick={() => lab.setCalc({ tab: id })}
            >
              {t(ar, en)}
            </button>
          ))}
        </div>
        {tab === 'goal' && !template && <MethodMenu />}
      </div>
      {tab === 'swap' ? (
        <EqualTool wide={wide} />
      ) : template ? (
        <SizeTool wide={wide} />
      ) : (
        <TargetTool wide={wide} />
      )}
    </div>
  );
}

const MISSING: Record<Missing, { ar: string; en: string; line: Line }> = {
  kg: { ar: 'اكتب الوزن عشان نحسب', en: 'Add the weight', line: 'body' },
  cm: { ar: 'اكتب الطول عشان نحسب', en: 'Add the height', line: 'body' },
  age: { ar: 'اكتب السن عشان نحسب', en: 'Add the age', line: 'body' },
  sex: { ar: 'اختار النوع عشان نحسب', en: 'Choose the sex', line: 'body' },
  life: {
    ar: 'اختار حركة اليوم عشان نحسب',
    en: 'Choose the daily movement',
    line: 'life',
  },
};
/** The next thing to fill, as a button that opens the calculator on that exact field. */
export function NextMissing({ missing }: { missing: Missing[] }) {
  const lab = useLabStore();
  const t = useT();
  const first = missing[0];
  if (!first) return null;
  const { ar, en, line } = MISSING[first];
  return (
    <button
      type="button"
      className="nx-next"
      onClick={() => {
        lab.setCalc({ tab: 'goal', line });
        const { shape, tool } = lab.get();
        if (shape.plan || tool !== 'calc') showCard(lab, 'calc');
        window.setTimeout(() => {
          const box = [
            ...document.querySelectorAll<HTMLElement>(`[data-need="${first}"]`),
          ].find((node) => !node.closest('[inert], .nx-tool:not([data-here])'));
          box?.scrollIntoView({ block: 'nearest' });
          box?.querySelector<HTMLElement>('input, button')?.focus();
          nudge(box);
        }, 420);
      }}
    >
      <span>
        <b>{t(ar, en)}</b>
        {missing.length > 1 && (
          <small>
            {t(
              `ولسه ${missing.length - 1} كمان`,
              `and ${missing.length - 1} more`,
            )}
          </small>
        )}
      </span>
      <ChevronDown size={16} aria-hidden />
    </button>
  );
}
