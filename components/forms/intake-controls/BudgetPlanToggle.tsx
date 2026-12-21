'use client';

/**
 * Source port: 21st.dev @emiralbayrak038/components/pricing-plan-toggle (id 48108)
 * Archived verbatim: components/vendor/emiralbayrak038__pricing-plan-toggle/upstream/mcp-payload.md
 * LIFTER adaptations: food-budget tiers (blue/purple/gold) with NO pricing, NO free trial,
 * NO monthly/yearly toggle, NO discounts, and NO CTA button. Preserves upstream layoutId
 * sliding active border/surface, radio ring indicator dot, spring-rotated icon swap, and
 * animated inline food checklist expansion using Apple/S91 semantic tokens.
 */
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Check, Coins, Crown, Wallet } from 'lucide-react';
import { useId } from 'react';
import type { Locale } from '../../../lib/design/preferences';
import { getBudgetTierTone } from '../../../lib/forms/presentation';
import styles from './IntakeControls.module.css';

function TierIcon({ tone }: { tone: 'blue' | 'purple' | 'gold' }) {
  if (tone === 'gold') return <Crown size={18} aria-hidden />;
  if (tone === 'purple') return <Coins size={18} aria-hidden />;
  return <Wallet size={18} aria-hidden />;
}

export function BudgetPlanToggle({
  label,
  choices,
  optionLabels,
  value,
  foodsQuestion,
  selectedFoods,
  locale,
  disabled = false,
  onSelectBudget,
  onToggleFood,
}: {
  label: string;
  choices: readonly string[];
  optionLabels?: readonly { en: string; ar: string }[];
  value: string | undefined;
  foodsQuestion?: {
    choices?: readonly string[];
    optionLabels?: readonly { en: string; ar: string }[];
  };
  selectedFoods: readonly string[];
  locale: Locale;
  disabled?: boolean;
  onSelectBudget: (next: string) => void;
  onToggleFood: (foodChoice: string) => void;
}) {
  const reduced = useReducedMotion();
  const uid = useId();

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={styles.budgetStack}
      data-control="budget-plan-toggle"
    >
      {choices.map((choice, index) => {
        const selected = value === choice;
        const tone = getBudgetTierTone(choice);
        const title = optionLabels?.[index]?.[locale] ?? choice;
        const prefix = `${choice}:`;
        const foods = (foodsQuestion?.choices ?? [])
          .map((fc, fi) => ({
            choice: fc,
            label: foodsQuestion?.optionLabels?.[fi]?.[locale] ?? fc,
          }))
          .filter((item) => item.choice.startsWith(prefix));

        return (
          <div
            key={choice}
            className={styles.budgetRow}
            data-tone={tone}
            data-selected={selected ? 'true' : undefined}
          >
            {selected ? (
              <motion.span
                layoutId={`${uid}-active-budget`}
                className={styles.budgetActivePlate}
                data-tone={tone}
                transition={
                  reduced
                    ? { duration: 0.01 }
                    : { type: 'spring', stiffness: 420, damping: 34 }
                }
                aria-hidden
              />
            ) : null}

            <button
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={disabled}
              className={styles.budgetHeaderBtn}
              onClick={() => onSelectBudget(choice)}
            >
              <span className={styles.budgetHeadLeft}>
                <span className={styles.budgetIcon}>
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.span
                      key={selected ? `${choice}-on` : `${choice}-off`}
                      initial={
                        reduced
                          ? { opacity: 0 }
                          : { scale: 0.8, opacity: 0, rotate: -14 }
                      }
                      animate={{ scale: 1, opacity: 1, rotate: 0 }}
                      exit={{
                        opacity: 0,
                        scale: 0.8,
                        transition: { duration: 0.1 },
                      }}
                      transition={
                        reduced
                          ? { duration: 0.01 }
                          : { type: 'spring', stiffness: 460, damping: 24 }
                      }
                      style={{ display: 'grid', placeItems: 'center' }}
                    >
                      <TierIcon tone={tone} />
                    </motion.span>
                  </AnimatePresence>
                </span>
                <span className={styles.budgetTitle}>{title}</span>
              </span>

              {/* Upstream radio ring + spring center dot */}
              <span
                className={styles.budgetRadioRing}
                data-selected={selected ? 'true' : undefined}
                aria-hidden
              >
                <AnimatePresence initial={false}>
                  {selected ? (
                    <motion.span
                      key="dot"
                      initial={reduced ? { opacity: 0 } : { scale: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={reduced ? { opacity: 0 } : { scale: 0 }}
                      transition={
                        reduced
                          ? { duration: 0.01 }
                          : { type: 'spring', stiffness: 600, damping: 26 }
                      }
                      className={styles.budgetRadioDot}
                    />
                  ) : null}
                </AnimatePresence>
              </span>
            </button>

            <AnimatePresence initial={false}>
              {selected && foods.length > 0 ? (
                <motion.div
                  initial={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
                  transition={{ duration: reduced ? 0.01 : 0.22 }}
                  style={{
                    overflow: 'hidden',
                    position: 'relative',
                    zIndex: 1,
                  }}
                >
                  <motion.div
                    initial={reduced ? false : 'hidden'}
                    animate="show"
                    variants={{
                      hidden: {},
                      show: {
                        transition: reduced
                          ? undefined
                          : { staggerChildren: 0.03 },
                      },
                    }}
                    className={styles.budgetFoods}
                    role="group"
                    aria-label={
                      locale === 'ar'
                        ? 'اختر الأكلات المناسبة لميزانيتك'
                        : 'Select foods in your budget'
                    }
                  >
                    {foods.map((food) => {
                      const checked = selectedFoods.includes(food.choice);
                      return (
                        <motion.button
                          key={food.choice}
                          type="button"
                          variants={
                            reduced
                              ? undefined
                              : {
                                  hidden: {
                                    opacity: 0,
                                    x: locale === 'ar' ? 6 : -6,
                                  },
                                  show: { opacity: 1, x: 0 },
                                }
                          }
                          disabled={disabled}
                          aria-pressed={checked}
                          className={styles.foodChip}
                          onClick={() => onToggleFood(food.choice)}
                        >
                          <span
                            className={styles.foodChipCheck}
                            data-checked={checked ? 'true' : undefined}
                            aria-hidden
                          >
                            {checked ? (
                              <Check size={11} strokeWidth={3} />
                            ) : null}
                          </span>
                          <span>{food.label}</span>
                        </motion.button>
                      );
                    })}
                  </motion.div>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
}
