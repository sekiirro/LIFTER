/** Invented people and check-ins of one day (T02-F-checkins). Own ones and their numbers as in the accepted Today. */
import type { Look } from '../../../../lib/platform-owner/look';
import type { Person, Row } from '../port';

const L = (
  head: string,
  face: string,
  body: string,
  ground: number,
  beard?: string,
  glasses?: string,
): Look => ({
  head,
  face,
  body,
  ...(beard ? { beard } : {}),
  ...(glasses ? { glasses } : {}),
  skin: 1,
  hair: 0,
  wear: 0,
  ground,
});
export const LOOKS = {
  abdo: L('Short 2', 'Calm', 'Tee 1', 6, 'Full 2'),
  mahmoud: L('Short 4', 'Smile', 'Hoodie', 0, 'Full'),
  jana: L('Bangs', 'Cute', 'Sweater', 4),
  heba: L('Hijab', 'Smile Big', 'Striped Tee', 2),
  basem: L('Shaved 1', 'Smile', 'Hoodie', 8, 'Full 3'),
  salma: L('Long', 'Cute', 'Sweater Dots', 5),
  youssef: L('Pomp', 'Smile', 'Tee Arms Crossed', 8, 'Moustache 1'),
  mariam: L('Long Curly', 'Smile Big', 'Striped Pocket Tee', 10),
  karim: L('Flat Top', 'Cheeky', 'Button Shirt 1', 1),
  nadine: L('Bun', 'Smile', 'Turtleneck', 4, '', 'Glasses 2'),
  hana: L('Medium Bangs 2', 'Calm', 'Sweater', 7),
  mazen: L('Twists', 'Smile Teeth Gap', 'Hoodie', 10, 'Goatee 1'),
  sherif: L('Short 5', 'Calm', 'Tee 1', 3),
  tarek: L('Shaved 2', 'Driven', 'jacket', 6, 'Full 2', 'Glasses'),
  mona: L('Medium Bangs', 'Cute', 'Tee 2', 2),
  dina: L('Long Curly', 'Smile Big', 'Striped Pocket Tee', 9),
  ahmed: L('Short 1', 'Smile', 'Polo and Sweater', 0),
  laila: L('Medium Straight', 'Calm', 'Tee 2', 6),
  shady: L('hat-hip', 'Cheeky', 'Striped Tee', 8, 'Goatee 2'),
} as const;
const looks = Object.values(LOOKS);
const H = 60,
  DAY = 24 * H;
let phone = 10_000_000;
const who = (
  id: string,
  name: string,
  mine: boolean,
  look?: Look,
  telegram: string | null = `${id}_demo`,
): Person => ({
  id,
  name,
  mine,
  look: look ?? looks[id.length % looks.length]!,
  telegram,
  phone: `+20 100 ${String((phone += 137)).slice(0, 4)} ${String(phone).slice(4)}`,
});
const row = (
  p: Person,
  week: number,
  waited: number,
  left: number | null,
  silent = 0,
  more: Partial<Row> = {},
): Row => ({
  ...p,
  week,
  sent: -waited,
  began: -waited,
  due: left,
  /* The invented day is 13:40: midnight is 620 minutes away. */
  band:
    left === null
      ? 'none'
      : left < 0
        ? 'late'
        : left <= 620
          ? 'today'
          : 'later',
  silent,
  first: week === 1,
  cover: !p.mine && left !== null,
  ...more,
});
export const BUSY: Row[] = [
  row(
    who('abdo', 'عبدالرحمن محمد عبدالفتاح الشرقاوي', false, LOOKS.abdo),
    12,
    55 * H,
    -31 * H,
  ),
  row(who('mahmoud', 'محمود سعيد', true, LOOKS.mahmoud), 6, 50 * H, -26 * H),
  row(who('jana', 'جنى طارق', false, LOOKS.jana), 4, 33 * H, -9 * H, 1),
  row(who('heba', 'هبة عادل', true, LOOKS.heba), 3, 27 * H, -3 * H, 2),
  row(who('basem', 'باسم فتحي', false, LOOKS.basem), 9, 25 * H, -1 * H),
  row(who('salma', 'سلمى الشريف', true, LOOKS.salma), 11, 23 * H + 10, 50),
  row(who('youssef', 'يوسف رمضان', true, LOOKS.youssef), 9, 21 * H + 40, 140),
  row(who('mariam', 'Mariam Adel', false, LOOKS.mariam), 2, 20 * H + 30, 210),
  row(
    { ...who('karim', 'كريم مصطفى', true, LOOKS.karim, null), phone: null },
    5,
    19 * H + 55,
    245,
  ),
  row(who('nadine', 'نادين فؤاد', true, LOOKS.nadine), 4, 18 * H + 10, 350),
  row(who('hana', 'هنا مصطفى', false, LOOKS.hana), 1, 17 * H, 420),
  row(who('mazen', 'مازن حلمي', true, LOOKS.mazen), 2, 15 * H + 30, 510, 1),
  row(who('sherif', 'شريف نبيل', false, LOOKS.sherif), 7, 14 * H, 600),
  row(who('omar', 'Omar Khaled', false, LOOKS.karim), 8, 13 * H + 45, 615),
  row(who('farida', 'فريدة لطفي', false, LOOKS.salma), 5, 6 * H, 18 * H),
  row(who('tarek', 'طارق منصور', true, LOOKS.tarek), 7, 52 * H + 40, 1160, 0, {
    began: -280,
  }),
  row(who('ziad', 'زياد منصور', false, LOOKS.sherif), 10, 4 * H + 20, 1180),
  row(who('mona', 'منى رأفت', true, LOOKS.mona), 3, 220, 1220),
  row(
    who('alexandra', 'Alexandra-Marie Papadopoulos', false, LOOKS.dina),
    6,
    170,
    1270,
  ),
  row(who('malak', 'ملك إبراهيم', false, LOOKS.hana), 2, 130, 1310),
  row(who('dina', 'دينا أشرف', true, LOOKS.dina), 8, 100, 1340),
  row(who('adam', 'آدم رضا', false, LOOKS.youssef), 13, 55, 1385),
  row(who('ahmed', 'أحمد فؤاد', true, LOOKS.ahmed), 14, 20, 1420),
];
/** Everything that breaks a drawing, side by side. */
export const EDGE: Row[] = [
  row(who('old', 'مروان الجندي', true, LOOKS.basem), 9, 13 * DAY, -12 * DAY),
  row(BUSY[1]!, 6, 50 * H, -26 * H, 0, {
    refused: {
      reason: {
        ar: 'الرد ما اتكلمش عن ألم الكتف',
        en: 'The reply did not address the shoulder pain',
      },
      mine: true,
    },
  }),
  row(BUSY[5]!, 11, 23 * H + 10, 50),
  row(who('one', 'م', false, LOOKS.sherif), 1, 23 * H + 58, 2),
  row(BUSY[15]!, 7, 6 * DAY, 20 * H, 0, { began: -4 * H }),
  row(BUSY[18]!, 6, 170, 1270),
  row(who('nobody', 'لينا وجدي', false, LOOKS.mona), 5, 30 * H, null),
  row(who('ended', 'رامي حسن', true, LOOKS.sherif), 0, 21 * H, 3 * H, 0, {
    week: null,
    on: '2026-12-30',
    left: true,
  }),
  row(
    who(
      'longest',
      'عبدالرحمن محمد عبدالفتاح إبراهيم الشرقاوي الحسيني',
      true,
      LOOKS.abdo,
    ),
    22,
    9 * H,
    15 * H,
  ),
];
const FIRST = [
  'نور',
  'Hassan',
  'ياسمين',
  'Seif',
  'عمر',
  'Farah',
  'مريم',
  'Adham',
  'رنا',
  'حسين',
];
const LAST = [
  'الجندي',
  'Lotfy',
  'منير',
  'Reda',
  'عبدالله',
  'Samir',
  'البدري',
  'Nassar',
];
export const crowd = (n: number, late: boolean): Row[] =>
  Array.from({ length: n }, (_, i) => {
    const left = late ? -(n - i) * 34 - 5 : 40 + i * 6;
    return row(
      who(
        `c${i}`,
        `${FIRST[i % FIRST.length]} ${LAST[(i * 3) % LAST.length]}`,
        i % 3 === 0,
        looks[i % looks.length],
      ),
      (i % 14) + 1,
      DAY - left,
      left,
      i % 9 === 4 ? 1 : 0,
    );
  });
