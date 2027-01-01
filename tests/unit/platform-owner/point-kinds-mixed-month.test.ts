import { describe, expect, it } from 'vitest';
import { pointsFrom } from '../../../lib/platform-owner/finance';
import { readBook } from '../../../lib/platform-owner/performance';
import { kindOf, sayFor } from '../../../components/po/finance/words';
import { moreFor, tell } from '../../../components/po/people/words';
import {
  partName,
  say as perfSay,
} from '../../../components/po/people/work/words';

describe('mixed month with legacy +1 activation and new +0.5 kinds (W5 / WORDS-LAB1)', () => {
  it('keeps legacy +1 activation separate and named properly in Finance alongside new kinds, with none falling back to hand', () => {
    const pts = pointsFrom(
      {
        net: '2.50',
        own: '2.50',
        incentive_minor: 25000,
        value_minor: '10000',
        currency: 'EGP',
        waits: [],
        older: [],
      },
      [
        { kind: 'activation', from: '2026-12', c: 100, n: 1 },
        { kind: 'plan_nutrition', from: '2026-12', c: 50, n: 1 },
        { kind: 'plan_workout', from: '2026-12', c: 50, n: 1 },
        { kind: 'checkin_coverage', from: '2026-12', c: 50, n: 1 },
        { kind: 'coverage_clawback', from: '2026-12', c: -50, n: 1 },
        { kind: 'coverage_restore', from: '2026-12', c: 50, n: 1 },
        { kind: 'checkin_delay', from: '2026-12', c: -50, n: 1 },
      ],
      '2027-01',
    );

    expect(pts).not.toBeNull();
    const byId = Object.fromEntries(pts!.groups.map((g) => [g.id, g]));

    // None of the new kinds fall back to 'hand'
    expect(byId.hand).toBeUndefined();

    // Old +1 keeps its own group, value (100 hundredths = +1), and name
    expect(byId.start).toEqual({ id: 'start', c: 100, n: 1 });
    expect(kindOf('en', 'start', 1)).toBe('client started');
    expect(kindOf('ar', 'start', 1)).toBe('عميل بدأ');

    // New kinds preserve their own +0.5/-0.5 values and exact EN/AR words
    expect(byId.planNutrition).toEqual({ id: 'planNutrition', c: 50, n: 1 });
    expect(byId.planWorkout).toEqual({ id: 'planWorkout', c: 50, n: 1 });
    expect(byId.cover).toEqual({ id: 'cover', c: 50, n: 1 });
    expect(byId.coverBack).toEqual({ id: 'coverBack', c: -50, n: 1 });
    expect(byId.coverRestore).toEqual({ id: 'coverRestore', c: 50, n: 1 });
    expect(byId.lateCheck).toEqual({ id: 'lateCheck', c: -50, n: 1 });

    expect(kindOf('en', 'planNutrition', 1)).toBe('first nutrition plan');
    expect(kindOf('en', 'planNutrition', 2)).toBe('first nutrition plans');
    expect(kindOf('ar', 'planNutrition', 1)).toBe('خطة تغذية أولى');
    expect(kindOf('ar', 'planNutrition', 3)).toBe('خطط تغذية أولى');
    expect(kindOf('ar', 'planNutrition', 11)).toBe('خطة تغذية أولى');

    expect(kindOf('en', 'planWorkout', 1)).toBe('first workout plan');
    expect(kindOf('ar', 'planWorkout', 1)).toBe('خطة تمرين أولى');
    expect(kindOf('en', 'cover', 1)).toBe('check-in covered');
    expect(kindOf('ar', 'cover', 1)).toBe('متابعة اتغطّت');
    expect(kindOf('en', 'coverBack', 1)).toBe('covered check-in refused');
    expect(kindOf('ar', 'coverBack', 1)).toBe('متابعة تغطية اترفضت');
    expect(kindOf('en', 'coverRestore', 1)).toBe('cover reward given back');
    expect(kindOf('ar', 'coverRestore', 1)).toBe('مكافأة تغطية رجعت');

    // Refused reviews are not called late alone
    expect(kindOf('en', 'lateCheck', 1)).toBe('late or refused check-in');
    expect(kindOf('en', 'lateCheck', 2)).toBe('late or refused check-ins');
    expect(kindOf('ar', 'lateCheck', 1)).toBe('متابعة اتأخرت أو اترفضت');
    expect(kindOf('ar', 'lateCheck', 3)).toBe('متابعات اتأخرت أو اترفضت');
    expect(sayFor('en').closeReview).toContain('check-in deduction');
    expect(sayFor('ar').closeReview).toContain('خصم متابعة');
  });

  it('keeps legacy +1 and new +0.5 wording distinct on a person’s points page', () => {
    expect(tell('start', 1, 'en')).toBe('1 new client started');
    expect(tell('start', 1, 'ar')).toBe('عميل جديد بدأ');

    expect(tell('planNutrition', 1, 'en')).toBe('1 first nutrition plan');
    expect(tell('planNutrition', 1, 'ar')).toBe('أول خطة تغذية لعميل واحد');
    expect(tell('planNutrition', 2, 'ar')).toBe('أول خطة تغذية لعميلين');
    expect(tell('planNutrition', 3, 'ar')).toBe('أول خطة تغذية لـ 3 عملاء');
    expect(tell('planNutrition', 11, 'ar')).toBe('أول خطة تغذية لـ 11 عميل');

    expect(tell('planWorkout', 2, 'ar')).toBe('أول خطة تمرين لعميلين');
    expect(tell('cover', 1, 'ar')).toBe('متابعة واحدة اتغطّت لزميل');
    expect(tell('coverBack', 1, 'ar')).toBe('مكافأة تغطية واحدة اتسحبت');
    expect(tell('heldCover', 2, 'ar')).toBe('متابعتين تغطية مستنيين مراجعتك');
    expect(tell('check', 1, 'en', 2)).toBe('1 of 2 check-ins late or refused');
    expect(tell('check', 1, 'ar', 2)).toBe('1 من 2 متابعة اتأخرت أو اترفضت');

    expect(moreFor('en').pCoverBack).toBe(
      'Cover reward given back after a check',
    );
    expect(moreFor('ar').pCoverBack).toBe('مكافأة التغطية رجعت بعد المراجعة');
    expect(moreFor('ar').hCheck).toContain('الـ 24 ساعة بتاعة المدرب');
    expect(moreFor('en').hCheck).toContain('coach’s 24 hours');
  });

  it('keeps legacy +1 activation and new +0.5 kinds separate on Performance', () => {
    const book = readBook({
      status: 'ok',
      now: '2026-12-27T10:00:00Z',
      ws: 'w',
      month: '2026-12',
      this_month: '2026-12',
      trend_from: '2026-12',
      trend_until: '2026-12',
      workspaces: { w: { first: '2026-12', open: 0 } },
      checkins: [],
      trend: [],
      strikes: [],
      results: [],
      weights: [],
      points: [{ person: 'karim', month: '2026-12', c: 150 }],
      parts: [
        { person: 'karim', kind: 'activation', n: 1, c: 100 },
        { person: 'karim', kind: 'plan_nutrition', n: 1, c: 50 },
      ],
      funnel: [],
      closed: {},
      refunds: [],
      held_covers: [],
      coverage_pairs: [],
    });

    expect(book).not.toBeNull();
    if (!book) return;
    expect(book.parts.karim).toEqual([
      { kind: 'activation', n: 1, c: 100 },
      { kind: 'plan_nutrition', n: 1, c: 50 },
    ]);
    expect(partName('activation', 'en')).toBe('New clients who started');
    expect(partName('activation', 'ar')).toBe('عملاء جداد بدأوا');
    expect(partName('plan_nutrition', 'en')).toBe('First nutrition plans');
    expect(partName('plan_nutrition', 'ar')).toBe('خطط تغذية أولى');
    expect(partName('checkin_coverage', 'ar')).toBe('تشيك إنز اتغطّت');
    expect(partName('checkin_delay', 'en')).toBe(
      'Late, missing or refused follow-ups',
    );
    expect(partName('checkin_delay', 'ar')).toBe(
      'متابعات متأخرة أو ناقصة أو مرفوضة',
    );
    expect(perfSay('en').h2).toContain('once');
    expect(perfSay('ar').h2).toContain('مرة واحدة');
  });
});
