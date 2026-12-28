'use client';

/* A food as a mark: the drawing says what kind of food it is, the colour says what it mostly gives. */
import {
  Apple,
  Bean,
  Beef,
  Candy,
  Carrot,
  CookingPot,
  Croissant,
  CupSoda,
  Droplet,
  Drumstick,
  Dumbbell,
  Egg,
  Fish,
  Grape,
  Ham,
  Milk,
  Nut,
  Popcorn,
  Shrimp,
  Soup,
  Sprout,
  Utensils,
  Wheat,
  type LucideIcon,
} from 'lucide-react';
import type { FoodGroup, LabFood } from '../../../../lib/nutrition-lab/types';
import { mainMacro } from './split';

const MARK: Record<FoodGroup, LucideIcon> = {
  poultry: Drumstick,
  'red-meat': Beef,
  'processed-meat': Ham,
  fish: Fish,
  seafood: Shrimp,
  egg: Egg,
  milk: Milk,
  yogurt: Milk,
  cheese: Milk,
  legume: Bean,
  'protein-supplement': Dumbbell,
  'rice-grain': Wheat,
  pasta: Wheat,
  bread: Croissant,
  cereal: Wheat,
  'starchy-veg': Sprout,
  vegetable: Carrot,
  fruit: Apple,
  'dried-fruit': Grape,
  'nut-seed': Nut,
  'oil-fat': Droplet,
  snack: Popcorn,
  sweet: Candy,
  sauce: Soup,
  beverage: CupSoda,
  dish: CookingPot,
};

export function FoodMark({
  food,
  size = 32,
}: {
  food: LabFood | undefined;
  size?: number;
}) {
  const Icon = (food?.group && MARK[food.group]) || Utensils;
  return (
    <span
      className="nx-foodmark"
      data-macro={food ? (mainMacro(food.per100) ?? undefined) : undefined}
      style={{ inlineSize: size, blockSize: size }}
      aria-hidden
    >
      <Icon size={Math.round(size * 0.54)} strokeWidth={2} />
    </span>
  );
}
