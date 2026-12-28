import type { Macro } from '../../../lib/food-library/drawing';
import type { FoodGroup } from '../../../lib/nutrition-lab/types';

/** The kinds of food in a coach's words. */
export const KIND: Record<string, [string, string]> = {
  recent: ['آخر اللي فتحته', 'Opened lately'],
  poultry: ['فراخ وطيور', 'Poultry'],
  'red-meat': ['لحوم', 'Red meat'],
  'processed-meat': ['لحوم مصنّعة', 'Processed meat'],
  fish: ['سمك', 'Fish'],
  seafood: ['مأكولات بحرية', 'Seafood'],
  egg: ['بيض', 'Eggs'],
  milk: ['ألبان', 'Milk'],
  yogurt: ['زبادي', 'Yogurt'],
  cheese: ['جبن', 'Cheese'],
  legume: ['بقوليات', 'Legumes'],
  'protein-supplement': ['بروتين ومكملات', 'Protein products'],
  'rice-grain': ['رز وحبوب', 'Rice and grains'],
  pasta: ['مكرونة', 'Pasta'],
  bread: ['عيش', 'Bread'],
  cereal: ['شوفان وسيريال', 'Oats and cereal'],
  'starchy-veg': ['بطاطس ونشويات', 'Starchy veg'],
  vegetable: ['خضار', 'Vegetables'],
  fruit: ['فاكهة', 'Fruit'],
  'dried-fruit': ['فواكه مجففة', 'Dried fruit'],
  'nut-seed': ['مكسرات وبذور', 'Nuts and seeds'],
  'oil-fat': ['زيوت ودهون', 'Oils and fats'],
  snack: ['سناكس', 'Snacks'],
  sweet: ['حلويات', 'Sweets'],
  sauce: ['صوصات', 'Sauces'],
  beverage: ['مشروبات', 'Drinks'],
  dish: ['أكلات جاهزة', 'Dishes'],
};
export const NO_KIND: [string, string] = ['من غير نوع', 'No kind yet'];
export const FREE_OF = [
  ['gluten', 'جلوتين', 'gluten'],
  ['milk', 'لبن', 'milk'],
  ['egg', 'بيض', 'egg'],
  ['peanut', 'سوداني', 'peanut'],
  ['treeNut', 'مكسرات', 'tree nuts'],
  ['soy', 'صويا', 'soy'],
  ['fish', 'سمك', 'fish'],
  ['shellfish', 'محار', 'shellfish'],
  ['sesame', 'سمسم', 'sesame'],
] as const;
export const ORIGIN: Record<string, [string, string]> = {
  usda: ['قاعدة بيانات الأغذية الأمريكية', 'USDA FoodData Central'],
  'egypt-nni': [
    'جداول المعهد القومي للتغذية',
    'Egypt’s National Nutrition Institute',
  ],
  database: ['جداول أغذية منشورة', 'Published food tables'],
  manufacturer: ['موقع الشركة', 'The maker’s website'],
  label: ['ملصق العبوة', 'The label on the pack'],
};
/** What most foods of a kind give most of their calories from. It only colours the kind's drawing in the filter. */
const FROM: Partial<Record<FoodGroup, Macro>> = {
  poultry: 'protein',
  'red-meat': 'protein',
  fish: 'protein',
  seafood: 'protein',
  'protein-supplement': 'protein',
  egg: 'fat',
  'processed-meat': 'fat',
  cheese: 'fat',
  'nut-seed': 'fat',
  'oil-fat': 'fat',
};
export const kindGives = (group: FoodGroup): Macro => FROM[group] ?? 'carbs';
