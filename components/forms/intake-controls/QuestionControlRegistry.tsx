'use client';

import { budgetFoods } from '../../../lib/forms/budget-foods';
import type { Locale } from '../../../lib/design/preferences';
import {
  resolveQuestionPresentation,
  T08_DEFAULT_HELPER,
} from '../../../lib/forms/presentation';
import {
  deriveMealTimingOptions,
  resolveN12ImageSeries,
} from '../../../lib/forms/progression';
import type {
  FormAnswer,
  FormAnswerSet,
  FormQuestion,
} from '../../../lib/forms/validation';
import type { getMessages } from '../../../lib/i18n';
import { Bidi } from '../../ui/Bidi';
import { AmountSlider } from './AmountSlider';
import { AnatomySelector } from './AnatomySelector';
import { BenchoRollingCounter } from './BenchoRollingCounter';
import { BudgetPlanToggle } from './BudgetPlanToggle';
import { ChoiceChips } from './ChoiceChips';
import { DateChoice } from './DateChoice';
import { DynamicGrowInput } from './DynamicGrowInput';
import { ElasticBodyFatGallery } from './ElasticBodyFatGallery';
import { GlassRadioGroup } from './GlassRadioGroup';
import { HeightScrubber } from './HeightScrubber';
import { InfoChoiceCards } from './InfoChoiceCards';
import { MemberSelector } from './MemberSelector';
import { NumberWithUnitInput } from './NumberWithUnitInput';
import { Radio3DGroup } from './Radio3DGroup';
import { RatingScaleGroup } from './RatingScaleGroup';
import { SegmentedChoice } from './SegmentedChoice';
import { StatusPicker } from './StatusPicker';
import { TagPreferenceInput } from './TagPreferenceInput';
import { TimeRuler } from './TimeRuler';
import styles from './IntakeControls.module.css';

export type RegistryQuestion = FormQuestion & {
  title: { en: string; ar: string };
  description?: { en: string; ar: string };
  optionLabels?: readonly { en: string; ar: string }[];
  optionDescriptions?: readonly { en: string; ar: string }[];
};

type RegistryProps = {
  question: RegistryQuestion;
  companionQuestions?: readonly RegistryQuestion[];
  value: FormAnswer | undefined;
  answers: FormAnswerSet;
  profileValue?: string;
  locale: Locale;
  messages: ReturnType<typeof getMessages>;
  disabled: boolean;
  onChange: (value: FormAnswer | undefined) => void;
  onCompanionChange?: (
    questionId: string,
    value: FormAnswer | undefined,
  ) => void;
  onValidityChange?: (valid: boolean) => void;
};

/** "After meal 2", with the number kept in its own direction. */
export function AfterMealLabel({
  messages,
  choice,
}: {
  messages: ReturnType<typeof getMessages>;
  choice: string;
}) {
  const [before, after = ''] =
    messages['forms.afterMealNumber'].split('{number}');
  return (
    <>
      {before}
      <Bidi dir="ltr">{choice.slice(5)}</Bidi>
      {after}
    </>
  );
}

/**
 * The one place a client's answer control is chosen and drawn. Intake, custom forms, check-ins, the staff
 * studio's live phone and every preview render through here, so a control is improved once, for all of them.
 */
export function QuestionControlRegistry(props: RegistryProps) {
  return (
    <div className={styles.space} data-control-space="">
      <QuestionControlFor {...props} />
    </div>
  );
}

function QuestionControlFor({
  question,
  companionQuestions = [],
  value,
  answers,
  profileValue,
  locale,
  messages,
  disabled,
  onChange,
  onCompanionChange,
  onValidityChange,
}: RegistryProps) {
  const pres = resolveQuestionPresentation(question);
  const label = question.title[locale];

  if (question.type === 'displayOnly') {
    return <p role="note">{question.displayText?.[locale] || label}</p>;
  }

  if (question.type === 'profileText' || question.type === 'computedAge') {
    return (
      <output aria-label={label}>
        <Bidi dir={question.type === 'computedAge' ? 'ltr' : 'auto'}>
          {profileValue ?? ''}
        </Bidi>
      </output>
    );
  }

  if (question.type === 'boolean' || pres.renderer === 'statusPicker') {
    return (
      <StatusPicker
        name={question.id}
        label={label}
        value={typeof value === 'boolean' ? value : undefined}
        locale={locale}
        disabled={disabled}
        onChange={(next) => onChange(next)}
      />
    );
  }

  if (question.type === 'shortText' || question.type === 'longText') {
    if (pres.renderer === 'tagInput') {
      return (
        <TagPreferenceInput
          id={question.id}
          label={label}
          labelHidden
          value={
            typeof value === 'string' && value.trim()
              ? value
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean)
              : []
          }
          tone={pres.tone ?? 'neutral'}
          autocompleteSource={pres.autocompleteSource}
          locale={locale}
          disabled={disabled}
          onChange={(next) => onChange(next.join(', '))}
        />
      );
    }
    return (
      <DynamicGrowInput
        id={question.id}
        kind={question.type}
        label={label}
        value={typeof value === 'string' ? value : ''}
        locale={locale}
        disabled={disabled}
        charLimit={question.charLimit}
        placeholder={pres.placeholder?.[locale]}
        onChange={(next) => onChange(next)}
      />
    );
  }

  if (question.type === 'number') {
    if (pres.renderer === 'timeRuler') {
      return (
        <TimeRuler
          label={label}
          value={typeof value === 'number' ? value : undefined}
          min={question.validation?.min ?? 15}
          max={question.validation?.max ?? 180}
          step={question.validation?.step ?? 5}
          presets={pres.presets ?? [45, 60, 90, 120]}
          locale={locale}
          disabled={disabled}
          onChange={(next) => onChange(next)}
        />
      );
    }
    if (pres.renderer === 'heightScrubber') {
      return (
        <HeightScrubber
          label={label}
          value={typeof value === 'number' ? value : undefined}
          min={question.validation?.min ?? 120}
          max={question.validation?.max ?? 230}
          unit={question.unit?.[locale] ?? question.unit?.en ?? 'cm'}
          locale={locale}
          disabled={disabled}
          onChange={(next) => onChange(next)}
        />
      );
    }
    if (pres.renderer === 'weightCounter') {
      return (
        <BenchoRollingCounter
          id={question.id}
          label={label}
          value={typeof value === 'number' ? value : undefined}
          unit={question.unit?.[locale] ?? question.unit?.en ?? 'kg'}
          min={question.validation?.min ?? 1}
          max={question.validation?.max ?? 300}
          step={question.validation?.step ?? 0.1}
          locale={locale}
          disabled={disabled}
          onChange={(next) => onChange(next)}
          onValidityChange={onValidityChange}
        />
      );
    }
    return (
      <NumberWithUnitInput
        id={question.id}
        label={label}
        value={typeof value === 'number' ? value : undefined}
        unit={question.unit?.[locale] ?? question.unit?.en}
        min={question.validation?.min}
        max={question.validation?.max}
        step={question.validation?.step}
        locale={locale}
        disabled={disabled}
        onChange={(next) => onChange(next)}
        onValidityChange={onValidityChange}
      />
    );
  }

  if (question.type === 'slider' || pres.renderer === 'amountSlider') {
    const minL = question.labels?.minimum;
    const maxL = question.labels?.maximum;
    return (
      <AmountSlider
        id={question.id}
        label={label}
        value={typeof value === 'number' ? value : undefined}
        min={question.validation?.min ?? 0}
        max={question.validation?.max ?? 10}
        step={question.validation?.step ?? 1}
        minLabel={typeof minL === 'string' ? minL : minL?.[locale]}
        maxLabel={typeof maxL === 'string' ? maxL : maxL?.[locale]}
        feedbackBands={question.feedbackBands}
        locale={locale}
        disabled={disabled}
        onChange={(next) => onChange(next)}
      />
    );
  }

  if (question.type === 'imageChoice' || pres.renderer === 'elasticGallery') {
    const sourceKey = pres.seriesSource ?? 'B06';
    const rawGender = answers[sourceKey] ?? answers.B06 ?? answers.sex;
    const series = resolveN12ImageSeries(
      typeof rawGender === 'string' ? rawGender : undefined,
    );
    return (
      <ElasticBodyFatGallery
        label={label}
        choices={question.choices ?? []}
        optionLabels={question.optionLabels}
        assetReferences={question.assetReferences}
        series={series}
        value={typeof value === 'string' ? value : undefined}
        disclaimer={pres.disclaimer}
        locale={locale}
        disabled={disabled}
        onConfirm={(next) => onChange(next)}
      />
    );
  }

  if (question.type === 'derivedChoice') {
    const sourceId = question.derivedOptions?.sourceQuestionId ?? '';
    const parentRaw = answers[sourceId];
    const derived = deriveMealTimingOptions(
      typeof parentRaw === 'string' || typeof parentRaw === 'number'
        ? parentRaw
        : '',
    );
    return (
      <ChoiceChips
        label={label}
        choices={derived}
        optionLabels={question.optionLabels}
        value={typeof value === 'string' ? value : undefined}
        deselectable={pres.deselectable ?? true}
        locale={locale}
        disabled={disabled}
        formatLabel={(choice) => {
          if (choice.startsWith('meal-')) {
            return <AfterMealLabel messages={messages} choice={choice} />;
          }
          const idx = question.choices?.indexOf(choice) ?? -1;
          return idx >= 0
            ? (question.optionLabels?.[idx]?.[locale] ?? choice)
            : choice;
        }}
        onChange={(next) => onChange(next)}
      />
    );
  }

  if (question.type === 'mealCount') {
    return (
      <RatingScaleGroup
        label={label}
        value={typeof value === 'string' ? value : undefined}
        choices={question.choices ?? []}
        optionLabels={question.optionLabels}
        locale={locale}
        disabled={disabled}
        onChange={(next) => onChange(next)}
      />
    );
  }

  if (question.type === 'singleChoice') {
    if (pres.renderer === 'memberSelector') {
      return (
        <MemberSelector
          label={label}
          value={typeof value === 'string' ? value : undefined}
          choices={question.choices ?? []}
          optionLabels={question.optionLabels}
          locale={locale}
          disabled={disabled}
          onChange={(next) => onChange(next)}
        />
      );
    }
    if (pres.renderer === 'countScale') {
      return (
        <RatingScaleGroup
          label={label}
          value={typeof value === 'string' ? value : undefined}
          choices={question.choices ?? []}
          optionLabels={question.optionLabels}
          locale={locale}
          disabled={disabled}
          onChange={(next) => onChange(next)}
        />
      );
    }
    if (pres.renderer === 'radio3d') {
      return (
        <Radio3DGroup
          label={label}
          value={typeof value === 'string' ? value : undefined}
          choices={question.choices ?? []}
          optionLabels={question.optionLabels}
          locale={locale}
          disabled={disabled}
          onChange={(next) => onChange(next)}
        />
      );
    }
    if (pres.renderer === 'glassOptions') {
      return (
        <GlassRadioGroup
          label={label}
          choices={question.choices ?? []}
          optionLabels={question.optionLabels}
          value={typeof value === 'string' ? value : undefined}
          locale={locale}
          disabled={disabled}
          onChange={(next) => onChange(next)}
        />
      );
    }
    if (pres.renderer === 'segmented') {
      return (
        <SegmentedChoice
          label={label}
          choices={question.choices ?? []}
          optionLabels={question.optionLabels}
          value={typeof value === 'string' ? value : undefined}
          locale={locale}
          disabled={disabled}
          onChange={(next) => onChange(next)}
        />
      );
    }
    if (pres.renderer === 'budgetCards') {
      const foodsQuestion =
        companionQuestions.find((item) => item.id === 'N08.foods') ??
        companionQuestions.find((item) => item.type === 'multiChoice');
      const rawFoods = foodsQuestion ? answers[foodsQuestion.id] : undefined;
      const selectedFoods = Array.isArray(rawFoods) ? rawFoods : [];
      return (
        <BudgetPlanToggle
          label={label}
          choices={question.choices ?? []}
          optionLabels={question.optionLabels}
          value={typeof value === 'string' ? value : undefined}
          foodsQuestion={foodsQuestion}
          selectedFoods={selectedFoods}
          locale={locale}
          disabled={disabled}
          onSelectBudget={(next) => onChange(next)}
          onToggleFood={(food) => {
            if (!onCompanionChange || !foodsQuestion) return;
            const nextFoods = selectedFoods.includes(food)
              ? selectedFoods.filter((item) => item !== food)
              : [...selectedFoods, food];
            onCompanionChange(foodsQuestion.id, nextFoods);
          }}
        />
      );
    }
    if (
      pres.renderer === 'infoCards' &&
      question.optionDescriptions?.some(
        (description) => description.en.trim() || description.ar.trim(),
      )
    ) {
      return (
        <InfoChoiceCards
          label={label}
          name={question.id}
          choices={question.choices ?? []}
          optionLabels={question.optionLabels}
          optionDescriptions={question.optionDescriptions}
          value={typeof value === 'string' ? value : undefined}
          locale={locale}
          disabled={disabled}
          onChange={(next) => onChange(next)}
        />
      );
    }
    return (
      <ChoiceChips
        label={label}
        choices={question.choices ?? []}
        optionLabels={question.optionLabels}
        optionDescriptions={question.optionDescriptions}
        value={typeof value === 'string' ? value : undefined}
        deselectable={pres.deselectable ?? question.id === 'T08'}
        helperText={
          pres.helperText?.[locale] ??
          (question.id === 'T08' ? T08_DEFAULT_HELPER[locale] : undefined)
        }
        locale={locale}
        disabled={disabled}
        onChange={(next) => onChange(next)}
      />
    );
  }

  if (question.type === 'multiChoice') {
    const selected = Array.isArray(value) ? value : [];
    if (pres.renderer === 'anatomy') {
      const genderKey = pres.anatomyGenderSource ?? 'B06';
      const rawGender = answers[genderKey] ?? answers.B06 ?? answers.sex;
      const gender = rawGender === 'female' ? 'female' : 'male';
      return (
        <AnatomySelector
          label={label}
          value={selected}
          gender={gender}
          locale={locale}
          disabled={disabled}
          onChange={(next) => onChange(next)}
        />
      );
    }
    if (pres.renderer === 'tagInput') {
      const otherCompanion = companionQuestions[0];
      const otherList =
        otherCompanion && Array.isArray(answers[otherCompanion.id])
          ? (answers[otherCompanion.id] as readonly string[])
          : [];
      const freeEntry = pres.freeEntry === true;
      const otherPres = otherCompanion
        ? resolveQuestionPresentation(otherCompanion)
        : undefined;
      const otherFreeEntry = otherPres?.freeEntry === true;
      return (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 18,
            inlineSize: '100%',
          }}
        >
          <TagPreferenceInput
            id={question.id}
            label={label}
            labelHidden={!otherCompanion}
            value={selected}
            otherList={otherList}
            tone={pres.tone ?? 'positive'}
            autocompleteSource={freeEntry ? undefined : pres.autocompleteSource}
            freeEntryOnly={freeEntry}
            locale={locale}
            disabled={disabled}
            onChange={(next) => onChange(next)}
          />
          {otherCompanion && onCompanionChange ? (
            <TagPreferenceInput
              id={otherCompanion.id}
              label={otherCompanion.title[locale]}
              value={otherList}
              otherList={selected}
              tone={otherPres?.tone ?? 'negative'}
              autocompleteSource={
                otherFreeEntry ? undefined : otherPres?.autocompleteSource
              }
              freeEntryOnly={otherFreeEntry}
              locale={locale}
              disabled={disabled}
              onChange={(next) => onCompanionChange(otherCompanion.id, next)}
            />
          ) : null}
        </div>
      );
    }
    const foods =
      question.id === 'N08.foods' && typeof answers.N08 === 'string'
        ? budgetFoods(
            question.choices ?? [],
            question.optionLabels,
            answers.N08,
          )
        : undefined;
    return (
      <ChoiceChips
        label={label}
        choices={foods?.map((food) => food.choice) ?? question.choices ?? []}
        optionLabels={
          foods?.map(
            (food) => food.label ?? { en: food.choice, ar: food.choice },
          ) ?? question.optionLabels
        }
        value={selected}
        multiple
        locale={locale}
        disabled={disabled}
        onChange={(next) => onChange(next)}
      />
    );
  }

  if (question.type === 'date') {
    return (
      <DateChoice
        label={label}
        value={typeof value === 'string' ? value : undefined}
        locale={locale}
        disabled={disabled}
        onChange={(next) => onChange(next)}
      />
    );
  }

  return null;
}
