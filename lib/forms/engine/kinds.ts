/**
 * Shared question registry: one entry per kind of answer a coach can ask for.
 *
 * A kind ties together what the parts of the product need to agree on: the stored type (meaning and
 * answer format), the control that draws it, its defaults, what may be adjusted, and how an answer
 * reads. Intake, custom forms, check-ins, the editors, the preview and the client all go through
 * it. Drawing stays in `QuestionControlRegistry`; replacing a control there changes every form,
 * while stored answers depend only on `type` and never on the renderer.
 */
import { accountField } from '../account-link';
import type { StaffFormQuestion } from '../staff-contracts';
import { resolveQuestionPresentation } from '../presentation';
import type {
  FormAnswer,
  FormAnswerType,
  LocalizedFormText,
  QuestionRendererKey,
} from '../types';

export type KindId =
  | 'yesNo'
  | 'scale'
  | 'one'
  | 'many'
  | 'short'
  | 'long'
  | 'weight'
  | 'measure'
  | 'number'
  | 'days'
  | 'duration'
  | 'height'
  | 'date'
  | 'body'
  | 'tags'
  | 'photos'
  | 'note'
  | 'profile'
  | 'age'
  | 'meals';

export type KindFamily = 'choice' | 'amount' | 'words' | 'special';
/** What the editor offers beside the question, and nothing else. */
export type Adjustable =
  'options' | 'range' | 'unit' | 'ends' | 'limit' | 'source';

type Shape = Pick<
  StaffFormQuestion,
  | 'type'
  | 'validation'
  | 'unit'
  | 'choices'
  | 'optionLabels'
  | 'labels'
  | 'feedbackBands'
  | 'presentation'
  | 'charLimit'
  | 'displayText'
  | 'privacy'
  | 'profileField'
  | 'dateOfBirthField'
>;

export type AnswerKind = {
  id: KindId;
  family: KindFamily;
  label: LocalizedFormText;
  /** What the client does, in their words. */
  hint: LocalizedFormText;
  type: FormAnswerType;
  renderer: QuestionRendererKey;
  adjustable: readonly Adjustable[];
  /** Offered when a coach looks for another way to answer. */
  offered: boolean;
  shape: () => Shape;
  sample: FormAnswer;
};

const bi = (en: string, ar: string): LocalizedFormText => ({ en, ar });

export const SCALE_ENDS = {
  minimum: bi('Very low', 'قليل خالص'),
  middle: bi('Okay', 'متوسط'),
  maximum: bi('Excellent', 'ممتاز'),
};

const define = (
  kind: Omit<AnswerKind, 'shape'> & { shape?: Omit<Shape, 'type'> },
): AnswerKind => {
  const { shape, ...rest } = kind;
  return {
    ...rest,
    shape: () => ({
      ...structuredClone(shape ?? {}),
      type: kind.type,
      presentation: {
        ...structuredClone(shape?.presentation ?? {}),
        renderer: kind.renderer,
      },
    }),
  };
};

export const KINDS: Readonly<Record<KindId, AnswerKind>> = {
  yesNo: define({
    id: 'yesNo',
    family: 'choice',
    label: bi('Yes or no', 'نعم أو لأ'),
    hint: bi('One tap', 'لمسة واحدة'),
    type: 'boolean',
    renderer: 'statusPicker',
    adjustable: [],
    offered: true,
    sample: true,
  }),
  one: define({
    id: 'one',
    family: 'choice',
    label: bi('Pick one', 'يختار واحد'),
    hint: bi('One option from a list', 'اختيار واحد من قايمة'),
    type: 'singleChoice',
    renderer: 'chips',
    adjustable: ['options'],
    offered: true,
    shape: {
      choices: ['option-1', 'option-2'],
      optionLabels: [bi('', ''), bi('', '')],
    },
    sample: 'option-1',
  }),
  many: define({
    id: 'many',
    family: 'choice',
    label: bi('Pick several', 'يختار أكتر من واحد'),
    hint: bi('Any number of options', 'أي عدد من الاختيارات'),
    type: 'multiChoice',
    renderer: 'chips',
    adjustable: ['options'],
    offered: true,
    shape: {
      choices: ['option-1', 'option-2'],
      optionLabels: [bi('', ''), bi('', '')],
    },
    sample: ['option-1'],
  }),
  scale: define({
    id: 'scale',
    family: 'amount',
    label: bi('Rating', 'تقييم'),
    hint: bi('Slide from 0 to 10', 'يحرّك المؤشر من 0 لـ 10'),
    type: 'slider',
    renderer: 'amountSlider',
    adjustable: ['range', 'ends'],
    offered: true,
    shape: {
      validation: { min: 0, max: 10, step: 1 },
      labels: SCALE_ENDS,
      feedbackBands: [{ min: 0, max: 10, text: '\u00a0' }],
    },
    sample: 7,
  }),
  weight: define({
    id: 'weight',
    family: 'amount',
    label: bi('Weight', 'وزن'),
    hint: bi('Counter in kilograms', 'عدّاد بالكيلو'),
    type: 'number',
    renderer: 'weightCounter',
    adjustable: ['range', 'unit'],
    offered: true,
    shape: {
      validation: { min: 30, max: 250, step: 0.1 },
      unit: bi('kg', 'كجم'),
    },
    sample: 82.4,
  }),
  measure: define({
    id: 'measure',
    family: 'amount',
    label: bi('Body measurement', 'مقاس'),
    hint: bi('Number in centimetres', 'رقم بالسنتيمتر'),
    type: 'number',
    renderer: 'numberUnit',
    adjustable: ['range', 'unit'],
    offered: true,
    shape: {
      validation: { min: 20, max: 250, step: 0.5 },
      unit: bi('cm', 'سم'),
    },
    sample: 92,
  }),
  number: define({
    id: 'number',
    family: 'amount',
    label: bi('Number', 'رقم'),
    hint: bi('Type a number', 'يكتب رقم'),
    type: 'number',
    renderer: 'numberUnit',
    adjustable: ['range', 'unit'],
    offered: true,
    shape: { validation: { min: 0, step: 1 } },
    sample: 8000,
  }),
  days: define({
    id: 'days',
    family: 'amount',
    label: bi('Small number', 'عدد صغير'),
    hint: bi('Tap 1, 2, 3…', 'يدوس على 1 أو 2 أو 3'),
    type: 'singleChoice',
    renderer: 'countScale',
    adjustable: ['range'],
    offered: true,
    shape: {
      choices: ['1', '2', '3', '4', '5', '6', '7'],
      optionLabels: ['1', '2', '3', '4', '5', '6', '7'].map((n) => bi(n, n)),
    },
    sample: '4',
  }),
  duration: define({
    id: 'duration',
    family: 'amount',
    label: bi('Length of time', 'مدة'),
    hint: bi('Slide along a time ruler', 'يحرّك على مسطرة الوقت'),
    type: 'number',
    renderer: 'timeRuler',
    adjustable: ['range'],
    offered: true,
    shape: {
      validation: { min: 15, max: 180, step: 5 },
      unit: bi('min', 'دقيقة'),
      presentation: { presets: [45, 60, 90, 120] },
    },
    sample: 75,
  }),
  height: define({
    id: 'height',
    family: 'amount',
    label: bi('Height', 'طول'),
    hint: bi('Slide along a height ruler', 'يحرّك على مسطرة الطول'),
    type: 'number',
    renderer: 'heightScrubber',
    adjustable: [],
    offered: true,
    shape: {
      validation: { min: 120, max: 230, step: 1 },
      unit: bi('cm', 'سم'),
    },
    sample: 176,
  }),
  short: define({
    id: 'short',
    family: 'words',
    label: bi('A few words', 'كلمتين'),
    hint: bi('Writes up to 150 characters', 'يكتب لحد 150 حرف'),
    type: 'shortText',
    renderer: 'dynamicGrow',
    adjustable: ['limit'],
    offered: true,
    shape: { charLimit: 150 },
    sample: '…',
  }),
  long: define({
    id: 'long',
    family: 'words',
    label: bi('In their own words', 'يكتب براحته'),
    hint: bi('Writes up to 1,000 characters', 'يكتب لحد 1000 حرف'),
    type: 'longText',
    renderer: 'dynamicGrow',
    adjustable: ['limit'],
    offered: true,
    shape: { charLimit: 1000 },
    sample: '…',
  }),
  date: define({
    id: 'date',
    family: 'special',
    label: bi('Date', 'تاريخ'),
    hint: bi('Picks a day', 'يختار يوم'),
    type: 'date',
    renderer: 'date',
    adjustable: [],
    offered: true,
    sample: '2026-12-24',
  }),
  body: define({
    id: 'body',
    family: 'special',
    label: bi('Body map', 'خريطة الجسم'),
    hint: bi('Taps muscles on a body', 'يدوس على العضلات على الجسم'),
    type: 'multiChoice',
    renderer: 'anatomy',
    adjustable: [],
    offered: true,
    shape: {
      choices: [
        'chest',
        'front_delts',
        'side_delts',
        'rear_delts',
        'biceps',
        'triceps',
        'forearms',
        'abs',
        'traps',
        'upper_back',
        'lats',
        'spinal_erectors',
        'glutes',
        'abductors',
        'quads',
        'hamstrings',
        'adductors',
        'calves',
      ],
      optionLabels: [
        bi('Chest', 'الصدر'),
        bi('Front Delts', 'الكتف الأمامي'),
        bi('Side Delts', 'الكتف الجانبي'),
        bi('Rear Delts', 'الكتف الخلفي'),
        bi('Biceps', 'البايسيبس'),
        bi('Triceps', 'الترايسيبس'),
        bi('Forearms', 'الساعد'),
        bi('Abs / Core', 'البطن'),
        bi('Traps', 'الترابيس'),
        bi('Upper Back', 'الظهر العلوي'),
        bi('Lats', 'المجنص (اللاتس)'),
        bi('Lower Back', 'أسفل الظهر'),
        bi('Glutes', 'الأرداف'),
        bi('Abductors', 'الجوانب'),
        bi('Quads', 'الأمامية'),
        bi('Hamstrings', 'الخلفية'),
        bi('Adductors', 'الضامة'),
        bi('Calves', 'السمانة'),
      ],
    },
    sample: ['chest', 'quads'],
  }),
  tags: define({
    id: 'tags',
    family: 'special',
    label: bi('List of things', 'قايمة حاجات'),
    hint: bi(
      'Adds foods or exercises one by one',
      'يضيف أكلات أو تمارين واحدة واحدة',
    ),
    type: 'multiChoice',
    renderer: 'tagInput',
    adjustable: ['source'],
    offered: true,
    shape: { presentation: { allowCustom: true, tone: 'neutral' } },
    sample: ['…'],
  }),
  photos: define({
    id: 'photos',
    family: 'special',
    label: bi('Body-fat photos', 'صور نسبة الدهون'),
    hint: bi('Picks the closest body', 'يختار أقرب جسم ليه'),
    type: 'imageChoice',
    renderer: 'elasticGallery',
    adjustable: [],
    offered: false,
    sample: '',
  }),
  note: define({
    id: 'note',
    family: 'words',
    label: bi('Note to read', 'ملحوظة للقراية'),
    hint: bi('No answer needed', 'من غير إجابة'),
    type: 'displayOnly',
    renderer: 'dynamicGrow',
    adjustable: [],
    offered: true,
    shape: { displayText: bi('', '') },
    sample: '',
  }),
  profile: define({
    id: 'profile',
    family: 'special',
    label: bi('Name from their account', 'الاسم من حسابه'),
    hint: bi('Filled in already', 'متسجّل لوحده'),
    type: 'profileText',
    renderer: 'dynamicGrow',
    adjustable: [],
    offered: true,
    shape: { profileField: 'fullName' },
    sample: '',
  }),
  age: define({
    id: 'age',
    family: 'special',
    label: bi('Age from their account', 'السن من حسابه'),
    hint: bi('Worked out already', 'محسوب لوحده'),
    type: 'computedAge',
    renderer: 'dynamicGrow',
    adjustable: [],
    offered: true,
    shape: { dateOfBirthField: 'dateOfBirth' },
    sample: '',
  }),
  meals: define({
    id: 'meals',
    family: 'amount',
    label: bi('Number of meals', 'عدد الوجبات'),
    hint: bi('Tap 2 to 5', 'يدوس من 2 لـ 5'),
    type: 'mealCount',
    renderer: 'countScale',
    adjustable: [],
    offered: false,
    sample: '4',
  }),
};

export const KIND_ORDER: readonly KindId[] = [
  'yesNo',
  'one',
  'many',
  'scale',
  'short',
  'long',
  'number',
  'days',
  'weight',
  'measure',
  'duration',
  'height',
  'date',
  'body',
  'tags',
  'note',
];

/** Answered from the client's registration: nothing to type, so nothing to require. */
export const fromAccount = (id: KindId) => id === 'profile' || id === 'age';

/** The account facts a form shows already. Each has room for one question: a second would only repeat the first. */
export function takenKinds(
  questions: readonly StaffFormQuestion[],
  except?: string,
): ReadonlySet<KindId> {
  const taken = new Set<KindId>();
  for (const q of questions) {
    const field = q.id === except ? null : accountField(q);
    if (field) taken.add(field === 'fullName' ? 'profile' : 'age');
  }
  return taken;
}

/** The kind a stored question belongs to, whichever form or year it came from. */
export function kindOf(
  q: Pick<
    StaffFormQuestion,
    | 'id'
    | 'type'
    | 'unit'
    | 'purpose'
    | 'choices'
    | 'optionDescriptions'
    | 'presentation'
  >,
): AnswerKind {
  const { renderer } = resolveQuestionPresentation(q);
  switch (q.type) {
    case 'boolean':
      return KINDS.yesNo;
    case 'slider':
      return KINDS.scale;
    case 'shortText':
      return renderer === 'tagInput' ? KINDS.tags : KINDS.short;
    case 'longText':
      return KINDS.long;
    case 'date':
      return KINDS.date;
    case 'imageChoice':
      return KINDS.photos;
    case 'displayOnly':
      return KINDS.note;
    case 'profileText':
      return KINDS.profile;
    case 'computedAge':
      return KINDS.age;
    case 'mealCount':
      return KINDS.meals;
    case 'derivedChoice':
      return KINDS.one;
    case 'multiChoice':
      return renderer === 'anatomy'
        ? KINDS.body
        : renderer === 'tagInput'
          ? KINDS.tags
          : KINDS.many;
    case 'singleChoice':
      return renderer === 'countScale' ||
        (q.choices?.length && q.choices.every((c) => /^\d+$/.test(c)))
        ? KINDS.days
        : KINDS.one;
    case 'number':
      return renderer === 'weightCounter'
        ? KINDS.weight
        : renderer === 'timeRuler'
          ? KINDS.duration
          : renderer === 'heightScrubber'
            ? KINDS.height
            : q.unit?.en === 'cm'
              ? KINDS.measure
              : KINDS.number;
  }
}

/**
 * Turn a question into another kind. The words, identity, required mark and condition stay; options
 * survive between the two choice kinds. Everything that belongs only to the old kind goes.
 */
export function withKind(
  q: StaffFormQuestion,
  kindId: KindId,
  patch: Partial<Shape> = {},
): StaffFormQuestion {
  const kind = KINDS[kindId];
  const from = kindOf(q);
  const shape = kind.shape();
  const keepOptions =
    kind.adjustable.includes('options') &&
    from.adjustable.includes('options') &&
    (q.choices?.length ?? 0) > 0;
  const next: StaffFormQuestion = {
    id: q.id,
    sectionId: q.sectionId,
    label: q.label,
    required: kindId === 'note' || fromAccount(kindId) ? false : q.required,
    ...(q.when ? { when: q.when } : {}),
    ...(q.privacy ? { privacy: q.privacy } : {}),
    ...shape,
    ...(keepOptions
      ? {
          choices: q.choices,
          optionLabels: q.optionLabels,
          ...(q.optionDescriptions
            ? { optionDescriptions: q.optionDescriptions }
            : {}),
        }
      : {}),
    ...patch,
  };
  if (kindId === 'note') next.displayText = q.label;
  return next;
}

/** A short factual line about how the question is set up, for quiet display. */
export function describeSetup(
  q: StaffFormQuestion,
  locale: 'en' | 'ar',
): string | null {
  const kind = kindOf(q);
  const unit = q.unit?.[locale];
  const { min, max } = q.validation ?? {};
  // Isolated, so "0–10" keeps its order inside an Arabic line.
  if (kind.id === 'scale') return `\u2066${min ?? 0}–${max ?? 10}\u2069`;
  if (kind.id === 'duration' && max !== undefined)
    return max > 240
      ? locale === 'ar'
        ? `لحد ${max / 60} ساعة`
        : `up to ${max / 60} h`
      : locale === 'ar'
        ? `لحد ${max} دقيقة`
        : `up to ${max} min`;
  if (kind.family === 'amount') return unit ?? null;
  if (kind.id === 'one' || kind.id === 'many') {
    const n = q.choices?.length ?? 0;
    return locale === 'ar'
      ? n === 2
        ? 'اختيارين'
        : `${n} ${n >= 3 && n <= 10 ? 'اختيارات' : 'اختيار'}`
      : `${n} options`;
  }
  return null;
}
