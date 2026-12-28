export type LocalizedFormText = { en: string; ar: string };

export function resolveFormLabel(
  label: string | LocalizedFormText,
  locale: 'en' | 'ar',
): string {
  return typeof label === 'string' ? label : label[locale];
}

export type FormAnswerType =
  | 'shortText'
  | 'longText'
  | 'number'
  | 'singleChoice'
  | 'multiChoice'
  | 'boolean'
  | 'date'
  | 'slider'
  | 'imageChoice'
  | 'mealCount'
  | 'derivedChoice'
  | 'displayOnly'
  | 'profileText'
  | 'computedAge';

export type AnswerableFormType = Exclude<
  FormAnswerType,
  'displayOnly' | 'profileText' | 'computedAge'
>;

export type FormAnswer = string | number | boolean | readonly string[];
export type FormAnswerSet = Readonly<Record<string, FormAnswer>>;
export type ConditionValue = string | number | boolean;

export type ApplicabilityCondition =
  | {
      questionId: string;
      operator: 'equals' | 'notEquals';
      value: ConditionValue;
    }
  | { questionId: string; operator: 'contains'; value: string }
  | { questionId: string; operator: 'isAnswered' };

export type ApplicabilityGroup = {
  mode: 'all' | 'any';
  conditions: readonly ApplicabilityCondition[];
  groups?: readonly ApplicabilityGroup[];
};

/** Legacy flat rules remain assignable and load without normalization. */
export type ApplicabilityRule = ApplicabilityGroup;

export type FormValidationRules = {
  minLength?: number;
  maxLength?: number;
  min?: number;
  max?: number;
  step?: number;
};

export type FormFeedbackBand = {
  min: number;
  max: number;
  text: string;
};

export type QuestionRendererKey =
  | 'statusPicker'
  | 'dynamicGrow'
  | 'numberUnit'
  | 'memberSelector'
  | 'radio3d'
  | 'timeRuler'
  | 'anatomy'
  | 'tagInput'
  | 'chips'
  | 'infoCards'
  | 'heightScrubber'
  | 'budgetCards'
  | 'segmented'
  | 'amountSlider'
  | 'elasticGallery'
  | 'date'
  | 'weightCounter'
  | 'countScale'
  | 'glassOptions';

export type QuestionPresentation = {
  renderer?: QuestionRendererKey;
  autocompleteSource?: 'exercises' | 'foods';
  tone?: 'neutral' | 'positive' | 'negative';
  pairRole?: 'liked' | 'disliked';
  pairKey?: string;
  allowCustom?: boolean;
  deselectable?: boolean;
  presets?: readonly number[];
  showInfoPopover?: boolean;
  showImages?: boolean;
  anatomyGenderSource?: string;
  seriesSource?: string;
  budgetStyle?: boolean;
  disclaimer?: LocalizedFormText;
  placeholder?: LocalizedFormText;
  helperText?: LocalizedFormText;
};

export type FormQuestion = {
  id: string;
  sectionId: string;
  type: FormAnswerType;
  required: boolean;
  charLimit?: number;
  choices?: readonly string[];
  optionLabels?: readonly LocalizedFormText[];
  /** Optional per-choice supporting copy, aligned by index with choices. */
  optionDescriptions?: readonly LocalizedFormText[];
  validation?: FormValidationRules;
  when?: ApplicabilityRule;
  privacy?: 'personal' | 'health';
  purpose?: 'n12-series';
  unit?: LocalizedFormText;
  labels?: {
    minimum: string | LocalizedFormText;
    middle: string | LocalizedFormText;
    maximum: string | LocalizedFormText;
  };
  feedbackBands?: readonly FormFeedbackBand[];
  assetReferences?: readonly string[];
  displayText?: LocalizedFormText;
  profileField?: 'fullName';
  dateOfBirthField?: 'dateOfBirth';
  presentation?: QuestionPresentation;
  derivedOptions?: {
    sourceQuestionId: string;
    /** Legacy N07 choices appended to the count-derived meal options. */
    fixedChoices?: readonly string[];
    /** Per-source-answer option fixtures, used for dynamic/budget-derived sets. */
    optionSets?: Readonly<Record<string, readonly string[]>>;
  };
};
