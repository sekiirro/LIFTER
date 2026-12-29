/** Invented people for /showcase/wo-add. No name, number or address here is a client's. */
const FIRST = [
  'أحمد',
  'مريم',
  'عمر',
  'سلمى',
  'يوسف',
  'نور',
  'كريم',
  'هنا',
  'محمود',
  'ليلى',
  'طارق',
  'دينا',
  'مصطفى',
  'فريدة',
  'شريف',
  'Omar',
  'Mariam',
  'Youssef',
  'Salma',
  'Hassan',
];
const MID = ['محمد', 'عادل', 'خالد', 'سمير', 'فتحي', 'نبيل', 'إبراهيم', 'حسن'];
const LAST = [
  'السيد',
  'الشرقاوي',
  'عبدالفتاح',
  'منصور',
  'الشناوي',
  'فاروق',
  'رمضان',
  'زكي',
  'حلمي',
  'البنا',
];
const EN = ['Adel', 'Khaled', 'Nabil', 'Samir'];
const EL = ['Mansour', 'Elsayed', 'Farouk', 'Zaki', 'Helmy'];
const PACK = [
  'بلس ٣ شهور',
  'Plus 3m',
  'plus 3 شهور',
  'ايليت 6 شهور',
  'Essential 1m',
  'اسنشيال شهر',
  'Plus 6 شهور',
];
const two = (n: number) => String(n).padStart(2, '0');

/** 300 people, 12 of them wrong, and three lines that repeat earlier ones. */
export function sheetText(day: 'told' | 'never' = 'told') {
  const rows = Array.from({ length: 300 }, (_, i) => {
    const en = i % 20 > 14;
    const name = en
      ? `${FIRST[i % 20]} ${EN[i % 4]} ${EL[(i * 3) % 5]}`
      : `${FIRST[i % 20]} ${MID[(i * 3) % 8]} ${LAST[(i * 7) % 10]}`;
    const d = day === 'never' ? 1 + (i % 12) : 1 + ((i * 5) % 28);
    return [
      String(i + 1),
      name,
      `010${String(10000000 + i * 26113).slice(-8)}`,
      `member${i + 1}@example.com`,
      `${d}/${1 + ((i * 7) % 12)}/${1975 + (i % 30)}`,
      PACK[i % 7]!,
      i % 3 ? 'كابتن كريم' : 'كابتن ياسمين',
      i % 9 ? '' : 'إصابة قديمة',
    ];
  });
  rows[13]![2] = '';
  rows[57]![2] = '';
  rows[88]![2] = '0100 234';
  rows[121]![2] = '01012';
  rows[34]![4] = '3/4/2031';
  rows[96]![4] = '31/2/1999';
  rows[140]![4] = '12/8/2027';
  rows[72]![5] = 'VIP';
  rows[190]![5] = 'VIP';
  rows[205]![1] = 'مروان';
  rows[233]![3] = 'nour.hassan.gmail.com';
  rows[260]![1] = 'Ù…Ø±ÙŠÙ… Ø¹Ø§Ø¯Ù„ Ø­Ø³Ù†';
  rows.push(
    ['301', ...rows[20]!.slice(1)],
    ['302', ...rows[141]!.slice(1)],
    ['303', ...rows[250]!.slice(1)],
  );
  return [
    [
      'م',
      'اسم العميل',
      'الموبايل',
      'الإيميل',
      'تاريخ الميلاد',
      'نوع الاشتراك',
      'المدرب',
      'ملاحظات',
    ],
    ...rows,
  ]
    .map((r) => r.join(','))
    .join('\r\n');
}
