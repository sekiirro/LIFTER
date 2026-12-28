import type {
  FormAnswerType,
  FormQuestion,
  LocalizedFormText,
  QuestionPresentation,
  QuestionRendererKey,
} from './types';

export const COMPATIBLE_RENDERERS_BY_TYPE: Readonly<
  Record<FormAnswerType, readonly QuestionRendererKey[]>
> = {
  boolean: ['statusPicker'],
  shortText: ['dynamicGrow', 'tagInput'],
  longText: ['dynamicGrow'],
  number: ['numberUnit', 'weightCounter', 'timeRuler', 'heightScrubber'],
  singleChoice: [
    'infoCards',
    'chips',
    'segmented',
    'glassOptions',
    'countScale',
    'radio3d',
    'memberSelector',
    'budgetCards',
  ],
  multiChoice: ['chips', 'tagInput', 'anatomy'],
  mealCount: ['countScale', 'radio3d', 'chips', 'segmented'],
  derivedChoice: ['chips', 'segmented', 'infoCards'],
  slider: ['amountSlider'],
  imageChoice: ['elasticGallery'],
  date: ['date'],
  displayOnly: ['dynamicGrow'],
  profileText: ['dynamicGrow'],
  computedAge: ['dynamicGrow'],
};

export function defaultRendererForType(
  type: FormAnswerType,
): QuestionRendererKey {
  switch (type) {
    case 'boolean':
      return 'statusPicker';
    case 'shortText':
    case 'longText':
      return 'dynamicGrow';
    case 'number':
      return 'numberUnit';
    case 'singleChoice':
      return 'chips';
    case 'multiChoice':
      return 'chips';
    case 'mealCount':
      return 'radio3d';
    case 'derivedChoice':
      return 'chips';
    case 'slider':
      return 'amountSlider';
    case 'imageChoice':
      return 'elasticGallery';
    case 'date':
      return 'date';
    default:
      return 'dynamicGrow';
  }
}

export const RENDERER_LABELS: Readonly<
  Record<QuestionRendererKey, LocalizedFormText>
> = {
  statusPicker: {
    en: 'Status Picker (Yes / No)',
    ar: 'اختيار ثنائي (أيوه / لأ)',
  },
  dynamicGrow: { en: 'Dynamic Grow Input', ar: 'حقل نص متمدد' },
  numberUnit: { en: 'Number with Unit', ar: 'رقم مع وحدة' },
  memberSelector: { en: 'Avatar Selector', ar: 'اختيار بالأفاتار' },
  radio3d: { en: '3D Radio Group', ar: 'اختيار ثلاثي الأبعاد' },
  timeRuler: { en: 'Time Ruler (minutes)', ar: 'مسطرة الوقت (دقائق)' },
  anatomy: { en: 'Interactive Anatomy Map', ar: 'خريطة العضلات التفاعلية' },
  tagInput: { en: 'Tag Input', ar: 'حقل وسوم مع إكمال تلقائي' },
  chips: { en: 'Selectable Chips', ar: 'شرائح قابلة للاختيار' },
  infoCards: { en: 'Cards with Info Popover', ar: 'بطاقات مع نافذة شرح' },
  heightScrubber: { en: 'Height Scrubber (cm)', ar: 'مسطرة الطول (سم)' },
  budgetCards: {
    en: 'Budget Rows with Foods',
    ar: 'صفوف الميزانية مع الأكلات',
  },
  segmented: { en: 'Segmented Control', ar: 'مفتاح مقسّم' },
  amountSlider: { en: 'Amount Slider (0–10)', ar: 'مؤشر قياس (0–10)' },
  elasticGallery: { en: 'Elastic Gallery + Scrubber', ar: 'معرض مرن مع مسطرة' },
  date: { en: 'Date Picker', ar: 'اختيار تاريخ' },
  weightCounter: { en: 'Weight Counter', ar: 'عدّاد الوزن' },
  countScale: { en: 'Number Keys', ar: 'أزرار أرقام' },
  glassOptions: { en: 'Stacked Options', ar: 'اختيارات تحت بعض' },
};

export const T08_DEFAULT_HELPER: LocalizedFormText = {
  en: 'If you have no preference, leave this blank.',
  ar: 'لو مش فارق معاك نظام التمرين، سيب السؤال من غير اختيار.',
};

export const N12_DEFAULT_DISCLAIMER: LocalizedFormText = {
  en: 'This percentage is an estimate and is not a substitute for a body-fat measurement.',
  ar: 'النسبة دي تقديرية ومش بديل عن قياس نسبة الدهون.',
};

/**
 * Legacy compatibility defaults keyed strictly by stable question IDs so old
 * published snapshots render nicely without mutating stored definitions.
 * New Studio questions always use `question.presentation` or type defaults.
 */
function legacyPresetForQuestion(
  question: Pick<
    FormQuestion,
    'id' | 'type' | 'purpose' | 'optionDescriptions' | 'choices'
  >,
): Partial<QuestionPresentation> {
  if (
    question.purpose === 'n12-series' ||
    (question.id === 'B06' &&
      question.type === 'singleChoice' &&
      question.choices?.length === 2)
  ) {
    return { renderer: 'memberSelector' };
  }
  if (question.id === 'T01' && question.type === 'singleChoice') {
    return { renderer: 'infoCards', showInfoPopover: true };
  }
  if (question.id === 'N01' && question.type === 'singleChoice') {
    return { renderer: 'infoCards', showInfoPopover: true };
  }
  if (question.id === 'T03' && question.type === 'singleChoice') {
    return { renderer: 'radio3d' };
  }
  if (question.id === 'T04' && question.type === 'number') {
    return { renderer: 'timeRuler', presets: [45, 60, 90, 120] };
  }
  if (question.id === 'T06' && question.type === 'multiChoice') {
    return { renderer: 'anatomy', anatomyGenderSource: 'B06' };
  }
  if (question.id === 'T07.liked') {
    return {
      renderer: 'tagInput',
      autocompleteSource: 'exercises',
      tone: 'positive',
      pairRole: 'liked',
      pairKey: 'T07',
      allowCustom: true,
    };
  }
  if (question.id === 'T07.disliked') {
    return {
      renderer: 'tagInput',
      autocompleteSource: 'exercises',
      tone: 'negative',
      pairRole: 'disliked',
      pairKey: 'T07',
      allowCustom: true,
    };
  }
  if (question.id === 'T08' && question.type === 'singleChoice') {
    return {
      renderer: 'chips',
      deselectable: true,
      helperText: T08_DEFAULT_HELPER,
    };
  }
  if (question.id === 'N02' && question.type === 'number') {
    return { renderer: 'heightScrubber' };
  }
  if (question.id === 'N03' && question.type === 'singleChoice') {
    return { renderer: 'infoCards', showInfoPopover: true, showImages: true };
  }
  if (question.id === 'N07.meal_count') {
    return { renderer: 'radio3d' };
  }
  if (question.id === 'N07.training_timing') {
    return { renderer: 'chips', deselectable: true };
  }
  if (question.id === 'N08' && question.type === 'singleChoice') {
    return { renderer: 'budgetCards', budgetStyle: true };
  }
  if (question.id === 'N09.liked') {
    return {
      renderer: 'tagInput',
      autocompleteSource: 'foods',
      tone: 'positive',
      pairRole: 'liked',
      pairKey: 'N09',
      allowCustom: true,
    };
  }
  if (question.id === 'N09.disliked') {
    return {
      renderer: 'tagInput',
      autocompleteSource: 'foods',
      tone: 'negative',
      pairRole: 'disliked',
      pairKey: 'N09',
      allowCustom: true,
    };
  }
  if (question.id === 'N10' && question.type === 'singleChoice') {
    return { renderer: 'segmented' };
  }
  if (question.id === 'N11' && question.type === 'slider') {
    return { renderer: 'amountSlider' };
  }
  if (question.id === 'N12' && question.type === 'imageChoice') {
    return {
      renderer: 'elasticGallery',
      seriesSource: 'B06',
      disclaimer: N12_DEFAULT_DISCLAIMER,
    };
  }
  if (
    question.type === 'singleChoice' &&
    question.optionDescriptions?.some(
      (d) => d.en.trim().length > 0 || d.ar.trim().length > 0,
    )
  ) {
    return { renderer: 'infoCards', showInfoPopover: true };
  }
  return {};
}

export type ResolvedQuestionPresentation = QuestionPresentation & {
  renderer: QuestionRendererKey;
  /** Tags are typed by the client instead of picked from a catalogue. */
  freeEntry?: boolean;
};

/**
 * The only place where a stored question id changes how a question looks.
 *
 * Published intake snapshots name a general renderer and relied on the registry recognising their
 * ids to draw a more specific control. Those controls now have their own renderer keys, so any form
 * can ask for them; this table keeps every historical snapshot looking exactly as it did.
 */
const INTAKE_UPGRADES: Readonly<
  Record<
    string,
    { from: QuestionRendererKey; to: QuestionRendererKey; type: FormAnswerType }
  >
> = {
  B04: { from: 'numberUnit', to: 'weightCounter', type: 'number' },
  T03: { from: 'radio3d', to: 'countScale', type: 'singleChoice' },
  N10: { from: 'segmented', to: 'glassOptions', type: 'singleChoice' },
};
const INTAKE_FREE_ENTRY = new Set(['T07.liked', 'T07.disliked']);

function upgradeIntakeRenderer(
  question: Pick<FormQuestion, 'id' | 'type'>,
  renderer: QuestionRendererKey,
): QuestionRendererKey {
  // Meal count has always been drawn as number keys, whatever the snapshot named.
  if (question.type === 'mealCount') return 'countScale';
  const upgrade = INTAKE_UPGRADES[question.id];
  return upgrade?.from === renderer && upgrade.type === question.type
    ? upgrade.to
    : renderer;
}

/**
 * Single resolution path for Client Portal, Studio Preview, and Read-Only views.
 * Explicit `question.presentation` takes precedence, then legacy ID defaults
 * (for historical snapshots), then the question type's automatic default.
 */
export function resolveQuestionPresentation(
  question: Pick<
    FormQuestion,
    | 'id'
    | 'type'
    | 'purpose'
    | 'optionDescriptions'
    | 'choices'
    | 'presentation'
  >,
): ResolvedQuestionPresentation {
  const compatible = COMPATIBLE_RENDERERS_BY_TYPE[question.type] ?? [
    defaultRendererForType(question.type),
  ];
  const fallback = legacyPresetForQuestion(question);
  const explicit = question.presentation ?? {};
  const candidate = explicit.renderer ?? fallback.renderer;
  const renderer =
    candidate && compatible.includes(candidate)
      ? candidate
      : defaultRendererForType(question.type);

  const merged = { ...fallback, ...explicit };
  return {
    ...merged,
    renderer: upgradeIntakeRenderer(question, renderer),
    ...(INTAKE_FREE_ENTRY.has(question.id) ? { freeEntry: true } : {}),
  };
}

/**
 * Groups paired questions (e.g., T07.liked + T07.disliked, N09.liked + N09.disliked)
 * into a single visual step while keeping each question's own ID and answer key.
 */
export function getStepGroupKey(
  question: Pick<FormQuestion, 'id' | 'type' | 'presentation'>,
): string | null {
  if (question.id === 'N08' || question.id === 'N08.foods') return 'N08';
  if (question.presentation?.pairKey)
    return `pair:${question.presentation.pairKey}`;
  if (question.id === 'T07.liked' || question.id === 'T07.disliked') {
    return 'pair:T07';
  }
  if (question.id === 'N09.liked' || question.id === 'N09.disliked') {
    return 'pair:N09';
  }
  return null;
}

export function isSecondaryGroupedQuestion(
  question: Pick<FormQuestion, 'id' | 'type' | 'presentation'>,
  allQuestions: readonly Pick<FormQuestion, 'id' | 'type' | 'presentation'>[],
): boolean {
  if (question.id === 'N08.foods') return true;
  const groupKey = getStepGroupKey(question);
  if (!groupKey) return false;
  const firstInGroup = allQuestions.find(
    (item) => getStepGroupKey(item) === groupKey,
  );
  return firstInGroup !== undefined && firstInGroup.id !== question.id;
}

export function getGroupedCompanionQuestions<
  T extends Pick<FormQuestion, 'id' | 'type' | 'presentation'>,
>(primary: T, applicableQuestions: readonly T[]): readonly T[] {
  const groupKey = getStepGroupKey(primary);
  if (!groupKey) return [];
  return applicableQuestions.filter(
    (item) => item.id !== primary.id && getStepGroupKey(item) === groupKey,
  );
}

/**
 * Default budget row palette for N08 / budgetCards (semantic identity colors).
 */
export const BUDGET_TIER_TONES = {
  low: 'blue',
  medium: 'purple',
  high: 'gold',
} as const;

export function getBudgetTierTone(choice: string): 'blue' | 'purple' | 'gold' {
  const lower = choice.toLowerCase();
  if (lower.includes('high') || lower.includes('premium')) return 'gold';
  if (lower.includes('med') || lower.includes('mid')) return 'purple';
  return 'blue';
}

export const ANATOMY_MUSCLE_OPTIONS: readonly {
  code: string;
  label: LocalizedFormText;
  group: 'front' | 'back' | 'both';
}[] = [
  { code: 'chest', label: { en: 'Chest', ar: 'الصدر' }, group: 'front' },
  {
    code: 'front_delts',
    label: { en: 'Front Delts', ar: 'الكتف الأمامي' },
    group: 'front',
  },
  {
    code: 'side_delts',
    label: { en: 'Side Delts', ar: 'الكتف الجانبي' },
    group: 'both',
  },
  {
    code: 'rear_delts',
    label: { en: 'Rear Delts', ar: 'الكتف الخلفي' },
    group: 'back',
  },
  { code: 'biceps', label: { en: 'Biceps', ar: 'البايسيبس' }, group: 'front' },
  {
    code: 'triceps',
    label: { en: 'Triceps', ar: 'الترايسيبس' },
    group: 'back',
  },
  { code: 'forearms', label: { en: 'Forearms', ar: 'الساعد' }, group: 'both' },
  { code: 'abs', label: { en: 'Abs / Core', ar: 'البطن' }, group: 'front' },
  { code: 'traps', label: { en: 'Traps', ar: 'الترابيس' }, group: 'back' },
  {
    code: 'upper_back',
    label: { en: 'Upper Back', ar: 'الظهر العلوي' },
    group: 'back',
  },
  { code: 'lats', label: { en: 'Lats', ar: 'المجنص (اللاتس)' }, group: 'back' },
  {
    code: 'spinal_erectors',
    label: { en: 'Lower Back', ar: 'أسفل الظهر' },
    group: 'back',
  },
  { code: 'glutes', label: { en: 'Glutes', ar: 'الأرداف' }, group: 'back' },
  {
    code: 'abductors',
    label: { en: 'Abductors / Outer Glutes', ar: 'الجوانب / أعلى الأرداف' },
    group: 'back',
  },
  {
    code: 'quads',
    label: { en: 'Quads', ar: 'الأمامية (الفخذ)' },
    group: 'front',
  },
  {
    code: 'hamstrings',
    label: { en: 'Hamstrings', ar: 'الخلفية (الفخذ)' },
    group: 'back',
  },
  {
    code: 'adductors',
    label: { en: 'Adductors / Inner Thigh', ar: 'الضامة' },
    group: 'front',
  },
  { code: 'calves', label: { en: 'Calves', ar: 'السمانة' }, group: 'both' },
];
