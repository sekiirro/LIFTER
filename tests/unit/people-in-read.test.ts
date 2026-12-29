import { describe, expect, it } from 'vitest';
import {
  faultOf,
  firstName,
  newPassword,
  NOBODY,
  passwordFits,
  spoken,
  usernameFor,
  usernameFits,
} from '../../components/people-in/model';
import {
  broken,
  dayFrom,
  hasHead,
  match,
  orderOf,
  packageFor,
  pieces,
  table,
} from '../../components/people-in/read';
import { OFFERS } from '../../components/po/links/showcase/samples';

const got = (t: string) =>
  Object.fromEntries(pieces(t).map((p) => [p.kind, p.value]));
describe('reading people', () => {
  it('finds four facts in an ordinary message', () => {
    expect(
      got('مريم عادل السيد 01002345678 mariam@gmail.com 3/4/1998'),
    ).toEqual({
      name: 'مريم عادل السيد',
      phone: '01002345678',
      email: 'mariam@gmail.com',
      birth: '3/4/1998',
    });
    expect(
      got(
        'الاسم: مريم عادل السيد\nموبايل: ٠١٠٠ ٢٣٤ ٥٦٧٨\nايميل: mariam@gmail.com\nتاريخ الميلاد: 3-4-1998',
      ),
    ).toEqual({
      name: 'مريم عادل السيد',
      phone: '0100 234 5678',
      email: 'mariam@gmail.com',
      birth: '3-4-1998',
    });
    expect(
      got('Omar Khaled Fathy, +20 100 234 5678, omar.k@outlook.com'),
    ).toEqual({
      name: 'Omar Khaled Fathy',
      phone: '+20 100 234 5678',
      email: 'omar.k@outlook.com',
    });
    expect(got('Mariam Adel Elsayed 0100 234 5678 3/4/1998')).toEqual({
      name: 'Mariam Adel Elsayed',
      phone: '0100 234 5678',
      birth: '3/4/1998',
    });
    expect(
      got(
        'الاسم: مريم عادل السيد موبايل ٠١٠٠ ٢٣٤ ٥٦٧٨ mariam@gmail.com مواليد 3/4/1998',
      ).name,
    ).toBe('مريم عادل السيد');
    expect(got('مريم')).toEqual({});
  });
  it('says one number one way', () => {
    for (const n of [
      '01002345678',
      '+20 100 234 5678',
      '٠١٠٠ ٢٣٤ ٥٦٧٨',
      '0100-234-5678',
      '00201002345678',
    ])
      expect(spoken('EG', n, '20')).toBe('0100 234 5678');
    expect(faultOf({ ...NOBODY, phone: '0100 234' }, 'phone')).toBe('short');
  });
  it('judges names and days as the product does', () => {
    expect(faultOf({ ...NOBODY, name: 'Mariam Adel' }, 'name')).toBe('words');
    expect(faultOf({ ...NOBODY, birth: '1998-02-30' }, 'birth')).toBe('day');
    expect(faultOf({ ...NOBODY, birth: '2031-02-03' }, 'birth')).toBe('future');
    expect(firstName('عبد الرحمن محمد')).toBe('عبد الرحمن');
  });
  it('proposes a sign-in the product accepts', () => {
    for (let i = 0; i < 200; i++)
      expect(passwordFits(newPassword())).toBe(true);
    for (const email of [
      'mariam.elsayed+gym@gmail.com',
      'admin@x.com',
      'a@b.co',
      'a-very-long-address-indeed@gmail.com',
    ])
      expect(
        usernameFits(usernameFor({ ...NOBODY, email, phone: '01002345678' })),
      ).toBe(true);
  });
  it('reads tables, headings and days', () => {
    const t = table(
      'م,الاسم,الموبايل,"الايميل",تاريخ الميلاد,الباقة\n1,"مريم, عادل",0100,a@b.co,25/4/1998,بلس 3 شهور\n',
    );
    expect(hasHead(t)).toBe(true);
    expect(match(t[0]!, t.slice(1))).toEqual({
      name: 1,
      phone: 2,
      email: 3,
      birth: 4,
      package: 5,
    });
    expect(t[1]![1]).toBe('مريم, عادل');
    expect(orderOf(['3/4/1998', '25/4/1998'])).toBe('dmy');
    expect(orderOf(['3/4/1998'])).toBe(null);
    expect(dayFrom('٣/٤/٩٨', 'dmy')).toBe('1998-04-03');
    expect(broken('Ù…Ø±ÙŠÙ…')).toBe(true);
    expect(broken('مريم')).toBe(false);
  });
  it('means one package or none', () => {
    const say = (s: string) => {
      const o = packageFor(s, OFFERS);
      return o && `${o.nameEn} ${o.durationMonths}`;
    };
    expect(say('بلس ٣ شهور')).toBe('Plus 3');
    expect(say('Plus 3m')).toBe('Plus 3');
    expect(say('ايليت سنة')).toBe('Elite 12');
    expect(say('plus نص سنة')).toBe('Plus 6');
    expect(say('VIP')).toBe(null);
    expect(say('plus')).toBe(null);
  });
});

describe('a sheet', async () => {
  const { judge, open, questions } =
    await import('../../components/people-in/sheet');
  const { sheetText } =
    await import('../../components/people-in/showcase/rows');
  it('puts every row in exactly one place: 288, 12 and 3', () => {
    const s = open('x.csv', sheetText());
    if (typeof s === 'string') throw new Error(s);
    const all = judge(s, OFFERS);
    expect([
      all.filter((j) => !j.issues.length && j.repeatOf === null).length,
      all.filter((j) => j.issues.length).length,
      all.filter((j) => j.repeatOf !== null).length,
    ]).toEqual([288, 12, 3]);
    expect(
      all.filter((j) => j.repeatOf).map((j) => [j.row, j.repeatOf]),
    ).toEqual([
      [302, 22],
      [303, 143],
      [304, 252],
    ]);
    expect(questions(s, all)).toEqual({
      day: null,
      packs: [{ key: 'vip', words: 'VIP', rows: [72, 190] }],
    });
  });
  it('asks which number is the day when the file never says', () => {
    const s = open(
      'x.csv',
      sheetText('never')
        .replace('31/2/1999', '3/2/1999')
        .replace(/12\/8\/2027/, '1/8/2027'),
    );
    if (typeof s === 'string') throw new Error(s);
    expect(s.order).toBe(null);
    expect(questions(s, judge(s, OFFERS)).day).toBeTruthy();
  });
  it('refuses with its own reason', () => {
    expect(open('a', 'name,phone\n')).toBe('empty');
    expect(open('a', `name,phone\n${'a b c,01002345678\n'.repeat(501)}`)).toBe(
      'many',
    );
    expect(open('a', 'x'.repeat(1_000_001))).toBe('big');
    expect(open('a', 'PK\u0003\u0004,..\n1,2')).toBe('kind');
  });
});
