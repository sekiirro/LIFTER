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
    expect(questions(s, all, OFFERS)).toEqual({
      day: null,
      packs: [{ key: 'vip', words: 'VIP', rows: [72, 190], name: null }],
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
    expect(questions(s, judge(s, OFFERS), OFFERS).day).toBeTruthy();
  });
  it('refuses with its own reason', () => {
    expect(open('a', 'name,phone\n')).toBe('empty');
    expect(open('a', `name,phone\n${'a b c,01002345678\n'.repeat(501)}`)).toBe(
      'many',
    );
    expect(open('a', 'x'.repeat(1_000_001))).toBe('big');
    expect(open('a', 'PK\u0003\u0004,..\n1,2')).toBe('kind');
  });

  it('tells a brother on one number from the same person twice', () => {
    const s = open(
      'a.csv',
      'name,mobile,email,birthday,package\nأحمد محمد السيد,01002345678,a@example.com,13/4/2010,Plus 3 months\nمنى محمد السيد,01002345678,a@example.com,14/4/2012,Plus 3 months\nاحمد  محمد السيد,01002345678,b@example.com,13/4/2010,Plus 3 months\n',
    );
    if (typeof s === 'string') throw new Error(s);
    const [first, sister, again] = judge(s, OFFERS);
    expect(first!.issues).toEqual([]);
    expect(sister!.issues).toEqual([
      { col: 'phone', issue: 'shared', of: 2 },
      { col: 'email', issue: 'shared', of: 2 },
    ]);
    expect(sister!.repeatOf).toBeNull();
    expect(again!.repeatOf).toBe(2);
  });
  it('takes 500 rows and a full megabyte, not one more', () => {
    const line = (i: number) =>
      `عميل رقم ${i},0100${String(i).padStart(7, '0')},m${i}@example.com,13/4/1990,Plus 3 months`;
    const of = (n: number) =>
      [
        'name,mobile,email,birthday,package',
        ...Array.from({ length: n }, (_, i) => line(i)),
      ].join('\n');
    const full = open('a.csv', of(500));
    expect(typeof full === 'string' ? full : full.rows.length).toBe(500);
    expect(open('a.csv', of(501))).toBe('many');
    const short = `${of(10)}\n`;
    const room = 1_000_000 - new TextEncoder().encode(short).length;
    const note = (n: number) => short + `x,,,,${'a'.repeat(n - 5)}`;
    expect(typeof open('a.csv', note(room))).toBe('object');
    expect(open('a.csv', note(room + 1))).toBe('big');
  });

  it('still reads the file the product asked for until now', () => {
    const o = OFFERS.find(
      (x) => x.nameEn === 'Plus' && x.durationMonths === 3,
    )!;
    const half = (BigInt(o.priceMinor) / 2n).toString();
    const plan = (a: string) =>
      `"${JSON.stringify([
        { seq: 1, amountMinor: a, dueOffsetDays: 0 },
        { seq: 2, amountMinor: half, dueOffsetDays: 30 },
      ]).replaceAll('"', '""')}"`;
    const s = open(
      'clients-template.csv',
      [
        'packageVersionId,name,dateOfBirth,username,telegramUsername,email,phone,password,installments',
        `${o.versionId},منى محمد السيد,1998-04-13,mona.m,@mona_m,mona@example.com,01002345678,Mona-2026x,${plan(half)}`,
        `${o.versionId},سارة محمد السيد,1998-04-13,س,,sara@example.com,01002345679,1,${plan('1')}`,
      ].join('\n'),
    );
    if (typeof s === 'string') throw new Error(s);
    const [a, b] = judge(s, OFFERS);
    expect(a!.issues).toEqual([]);
    expect([a!.person.username, a!.person.telegram, a!.password]).toEqual([
      'mona.m',
      'mona_m',
      'Mona-2026x',
    ]);
    expect(a!.parts).toHaveLength(2);
    expect(b!.odd).toBe(true);
    expect(b!.issues).toEqual([{ col: 'package', issue: 'parts' }]);
    /* Choosing the package again never drops payments in silence: only somebody's word does. */
    const chosen = {
      ...s,
      means: { [`#${o.versionId}`.toLowerCase()]: o.versionId },
      edits: { 1: { package: `#${o.versionId}` } },
    };
    expect(judge(chosen, OFFERS)[1]!.issues).toEqual(b!.issues);
    const again = judge({ ...chosen, whole: { 1: true } }, OFFERS)[1]!;
    expect([again.issues, again.parts]).toEqual([[], null]);
  });

  const sheetOf = (cells: string[]) => {
    const s = open(
      'x.csv',
      [
        'name,mobile,email,birthday,package',
        ...cells.map(
          (c, i) =>
            `عميل عادل السيد,"${c.replaceAll('"', '""')}",m${i}@example.com,13/4/1998,Plus 3 months`,
        ),
      ].join('\n'),
    );
    if (typeof s === 'string') throw new Error(s);
    return s;
  };
  it('reads a number of another country, in the old template’s way too', () => {
    const got = judge(
      sheetOf([
        '{"country":"US","nationalNumber":"2025550123"}',
        '+1 202 555 0124',
        '00971 50 123 4567',
        '+20 100 234 5678',
        '01002345679',
      ]),
      OFFERS,
    ).map((j) => [j.person.country, j.person.phone, j.issues.length]);
    expect(got).toEqual([
      ['US', '2025550123', 0],
      ['', '+1 202 555 0124', 0],
      ['', '00971 50 123 4567', 0],
      ['EG', '+20 100 234 5678', 0],
      ['EG', '01002345679', 0],
    ]);
  });
  it('says who is on LIFTER already: the same person, or only the number', () => {
    const s = sheetOf(['01002345671', '01002345672', '01002345673']);
    const used = new Map<string, 'here' | 'taken'>([
      ['pEG1002345671', 'here'],
      ['em0@example.com', 'here'],
      ['pEG1002345672', 'taken'],
    ]);
    const got = judge(s, OFFERS, used);
    expect(got.map((j) => j.already)).toEqual([true, false, false]);
    expect(got.map((j) => j.issues)).toEqual([
      [],
      [{ col: 'phone', issue: 'taken' }],
      [],
    ]);
  });
  it('does not take a sum for a name', () => {
    const s = open(
      'x.csv',
      'name,mobile,email,birthday,package\n=1+1,01002345671,a@example.com,13/4/1998,Plus 3 months',
    );
    if (typeof s === 'string') throw new Error(s);
    expect(judge(s, OFFERS)[0]!.issues).toEqual([
      { col: 'name', issue: 'words' },
    ]);
  });

  it('knows the packages of any gym by their own names, and says when only the length is missing', () => {
    const own = (
      nameEn: string,
      nameAr: string,
      months: number,
      currency = 'EGP',
    ) => ({
      ...OFFERS[0]!,
      versionId: `${nameEn}-${months}`,
      nameEn,
      nameAr,
      currency,
      durationMonths: months,
      durationDays: months * 30,
    });
    const gym = [
      own('Move Better Starter', 'بداية الحركة', 1),
      own('Move Better Starter', 'بداية الحركة', 3),
      own('Fit 12', 'فيت 12', 1),
      own('Fit 12', 'فيت 12', 6),
      own('Daily Balance Plan', 'خطة توازن يومية', 1, 'USD'),
      own('Steady', 'ثبات', 1),
    ];
    const id = (x: string) => packageFor(x, gym)?.versionId ?? null;
    expect(
      [
        'Move Better Starter 3 months',
        'move better starter - 90 days',
        'بداية الحركة شهر',
        'Fit 12, 6 months',
        'fit 12 (1 month)',
        'Daily Balance Plan 1 month',
        'Steady',
      ].map(id),
    ).toEqual([
      'Move Better Starter-3',
      'Move Better Starter-3',
      'Move Better Starter-1',
      'Fit 12-6',
      'Fit 12-1',
      'Daily Balance Plan-1',
      'Steady-1',
    ]);
    expect(
      ['Move Better Starter', 'Fit 12', 'VIP', 'Better 3 months'].map(id),
    ).toEqual([null, null, null, null]);
    const s = open(
      'x.csv',
      'name,mobile,email,birthday,package\nمنى عادل السيد,01002345671,a@example.com,13/4/1998,Move Better Starter\nهدى عادل السيد,01002345672,b@example.com,13/4/1998,VIP',
    );
    if (typeof s === 'string') throw new Error(s);
    const all = judge(s, gym);
    expect(all.map((j) => j.issues[0]!.issue)).toEqual(['length', 'unknown']);
    expect(questions(s, all, gym).packs.map((q) => q.name)).toEqual([
      'Move Better Starter',
      null,
    ]);
  });
});
