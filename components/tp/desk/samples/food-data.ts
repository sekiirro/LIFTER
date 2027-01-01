/** Invented food requests. The client's words exactly as written; nothing is concluded from them. */
import type { LabFood } from '../../../../lib/nutrition-lab/types';
import { lib } from './library';
import type { Next, Place, Slot } from '../order';
import type { Person } from '../port';
import { LOOKS } from './people';
import type { Bi } from '../say';

export type Ask = Omit<Person, 'phone'> & {
  phone: string | null;
  age: number;
  meal: Bi;
  day: Bi;
  text: string;
  /** As the client saw it when asking. */
  asked: Place;
  /** A note the coach once wrote for the food that is asked about. */
  note?: string;
  /** The whole day of the plan as it is now. */
  total: { kcal: number; protein: number };
  /** The plan was published again since. null in it: the food is no longer there. */
  since?: { now: Place | null };
  /** Prepared before today. */
  draft?: Next;
  /** What else stands in the draft and would go out with it. */
  others?: number;
  /** The catalogue has no values for this food. */
  noValues?: boolean;
  edge?: boolean;
};
let n = 0;
export const slot = (food: LabFood, amount: number, piece?: boolean): Slot => ({
  id: `5${String(++n).padStart(7, '0')}-0000-4000-8000-000000000000`,
  food,
  q: piece
    ? { value: String(amount), unit: { kind: 'serving', unitKey: 'piece' } }
    : { value: String(amount), unit: { kind: 'basis', value: 'g' } },
});
const s = (id: string, amount: number, piece?: boolean) =>
  slot(lib(id), amount, piece);
const place = (main: Slot, ...options: Slot[]): Place => ({ main, options });
const MEAL = {
  morning: { ar: 'الفطار', en: 'Breakfast' },
  noon: { ar: 'الغدا', en: 'Lunch' },
  snack: { ar: 'سناك', en: 'Snack' },
  night: { ar: 'العشا', en: 'Dinner' },
};
const DAY = {
  all: { ar: 'كل يوم', en: 'every day' },
  train: { ar: 'يوم التمرين', en: 'training day' },
};
const who = (
  id: keyof typeof LOOKS,
  name: string,
  mine: boolean,
  telegram: string | null = `${id}_demo`,
) => ({
  id,
  name,
  mine,
  look: LOOKS[id],
  telegram,
  phone: '+20 100 1000 4821',
});
const H = 60;
const tuna = s('tuna', 120),
  turkey = s('turkey', 210);
export const ASKS: Ask[] = [
  {
    ...who('abdo', 'عبدالرحمن محمد عبدالفتاح الشرقاوي', false),
    age: 3 * 1440,
    meal: MEAL.snack,
    day: DAY.all,
    text: 'زهقت من زبدة الفول السوداني كل يوم، عايز طعم تاني على التوست.',
    asked: place(
      s('peanut-butter', 30),
      s('almond-butter', 30),
      s('cashews', 30),
      s('walnuts', 25),
    ),
    note: 'معلقتين كبار على توست',
    total: { kcal: 2140, protein: 158 },
  },
  {
    ...who('basem', 'باسم فتحي', false),
    age: 31 * H,
    meal: MEAL.morning,
    day: DAY.all,
    text: 'طلع عندي حساسية من البيض، ينفع جبنة بداله؟',
    asked: place(s('eggs', 3, true), s('foul', 200)),
    total: { kcal: 1980, protein: 151 },
  },
  {
    ...who('laila', 'ليلى حمدي', true),
    age: 26 * H,
    meal: MEAL.morning,
    day: DAY.all,
    text: 'الشوفان بيعملي انتفاخ كل يوم الصبح، ممكن حاجة تانية تشبّع؟',
    asked: place(s('oats', 80)),
    total: { kcal: 1620, protein: 112 },
  },
  {
    ...who('jana', 'جنى طارق', false),
    age: 9 * H,
    meal: MEAL.night,
    day: DAY.all,
    text: 'التونة ريحتها بتضايقني بالليل.',
    asked: { main: tuna, options: [turkey] },
    total: { kcal: 1540, protein: 124 },
    draft: {
      main: { id: tuna.id, food: lib('cottage'), q: s('cottage', 200).q },
      options: [tuna, turkey],
      out: null,
    },
    others: 2,
  },
  {
    ...who('nadine', 'نادين فؤاد', true),
    age: 5 * H,
    meal: MEAL.noon,
    day: DAY.train,
    text: 'زهقت من الفراخ في الغدا، ومش بحب اللحمة.',
    asked: place(s('chicken', 200), s('beef', 180), s('turkey', 210)),
    total: { kcal: 1710, protein: 139 },
  },
  {
    ...who('hana', 'هنا مصطفى', false),
    age: 4 * H,
    meal: MEAL.snack,
    day: DAY.all,
    text: 'الزبادي اليوناني مش موجود عندنا.',
    asked: place(s('greek', 200), s('yogurt', 250)),
    total: { kcal: 1480, protein: 102 },
  },
  {
    ...who('shady', 'شادي فؤاد', true, null),
    age: 2 * H,
    meal: MEAL.noon,
    day: DAY.train,
    text: 'مسافر أسبوع ومش هعرف أطبخ رز.',
    asked: place(s('rice', 250), s('pasta', 220)),
    total: { kcal: 2460, protein: 171 },
  },
  /* Only in the cases that ask for them. */
  {
    ...who('mona', 'منى رأفت', true),
    age: 6 * 1440,
    meal: MEAL.noon,
    day: DAY.all,
    edge: true,
    text: 'عايزة بديل للسلمون عشان غالي.',
    asked: place(s('salmon', 180)),
    total: { kcal: 1690, protein: 121 },
    since: { now: place(s('mackerel', 170)) },
  },
  {
    ...who('karim', 'كريم مصطفى', true, null),
    age: 5 * 1440,
    meal: MEAL.night,
    day: DAY.all,
    edge: true,
    noValues: true,
    text: '',
    asked: place(
      slot(
        {
          ...lib('quinoa'),
          id: 'f0000000-0000-4000-8000-000000000999',
          slug: null,
          names: {
            ar: 'سلطة كينوا بالخضار المشوية وزيت الزيتون البكر الممتاز',
            en: 'Quinoa salad with grilled vegetables and extra virgin olive oil',
          },
        },
        350,
      ),
    ),
    total: { kcal: 2010, protein: 140 },
  },
  {
    ...who('dina', 'Alexandra-Marie Papadopoulos', false),
    age: 90,
    meal: MEAL.snack,
    day: DAY.all,
    edge: true,
    text: 'I am travelling for two weeks and the hotel has no kitchen, so anything that needs cooking is not possible. Something I can buy ready would really help, and please nothing with sesame because it gives me a rash.',
    asked: place(s('sweet-potato', 200)),
    total: { kcal: 1830, protein: 118 },
    since: { now: null },
  },
];
