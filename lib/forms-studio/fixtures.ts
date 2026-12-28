/**
 * Synthetic data for the isolated showcases. No real person, workspace or answer appears here.
 * Dates are relative to the day the page is opened, so schedules always look alive.
 */
import master from '../forms/master-intake-definition.json';
import type {
  StaffFormDraft,
  StaffFormQuestion,
} from '../forms/staff-contracts';
import type { FormAnswerSet, LocalizedFormText } from '../forms/types';
import { fromReady, READY_BY_ID } from '../forms/engine/ready';
import { KINDS, kindOf } from '../forms/engine/kinds';
import { range, ruleFor } from '../forms/engine/tree';
import { addDays, nextWeekday, type Day } from './dates';
import type { DeliveryClient, Rule } from './delivery';
import type { StudioForm } from './model';
import { applicable, type Entry, type EntryState } from './review';

const bi = (ar: string, en: string): LocalizedFormText => ({ ar, en });
const R = (
  id: string,
  sectionId: string,
  over: Partial<StaffFormQuestion> = {},
): StaffFormQuestion => ({
  ...fromReady(READY_BY_ID.get(id)!, sectionId),
  ...over,
});
const custom = (
  id: string,
  sectionId: string,
  kind: keyof typeof KINDS,
  label: LocalizedFormText,
  over: Partial<StaffFormQuestion> = {},
): StaffFormQuestion => ({
  id,
  sectionId,
  label,
  required: false,
  ...KINDS[kind].shape(),
  ...over,
});
const opts = (...labels: LocalizedFormText[]) => ({
  choices: labels.map((_, i) => `option-${i + 1}`),
  optionLabels: labels,
});
const under = (
  q: StaffFormQuestion,
  source: StaffFormQuestion,
  values: readonly (string | number | boolean)[],
): StaffFormQuestion => ({
  ...q,
  when: ruleFor(source, { type: 'values', values }),
});
const form = (
  id: string,
  title: LocalizedFormText,
  sections: StaffFormDraft['sections'],
  questions: StaffFormQuestion[],
  more: Partial<StaffFormDraft> = {},
): StaffFormDraft => ({
  id,
  title,
  sections,
  questions,
  deadlineDays: 3,
  status: 'draft',
  revision: 1,
  ...more,
});

function checkinForm(): StaffFormDraft {
  const pain = R('pain', 'training');
  const painWhere = under(
    custom(
      'painWhere',
      'training',
      'body',
      bi('الألم كان فين؟', 'Where was the pain?'),
      { required: true },
    ),
    pain,
    [true],
  );
  const painLevel = under(
    custom(
      'painLevel',
      'training',
      'scale',
      bi('الألم كان شديد قد إيه؟', 'How strong was it?'),
      {
        labels: {
          minimum: bi('خفيف', 'Mild'),
          middle: bi('متوسط', 'Okay'),
          maximum: bi('شديد', 'Severe'),
        },
      },
    ),
    pain,
    [true],
  );
  const diet = R('dietAdherence', 'food');
  const why = under(
    custom(
      'dietWhy',
      'food',
      'long',
      bi('إيه اللي صعّب عليك الأكل؟', 'What made the food hard to follow?'),
    ),
    diet,
    range(0, 5),
  );
  const sleep = R('sleepHours', 'recovery');
  const energy = R('energy', 'recovery');
  return form(
    'checkin',
    bi('المتابعة الأسبوعية', 'Weekly check-in'),
    [
      { id: 'training', title: bi('التمرين', 'Training') },
      { id: 'food', title: bi('الأكل والجسم', 'Food and body') },
      { id: 'recovery', title: bi('الراحة', 'Recovery') },
    ],
    [
      R('workoutAdherence', 'training'),
      R('sessionsDone', 'training'),
      pain,
      painWhere,
      painLevel,
      diet,
      why,
      R('bodyWeight', 'food'),
      R('waist', 'food'),
      sleep,
      energy,
      R('stress', 'recovery'),
      R('askCoach', 'recovery'),
    ],
  );
}

function monthlyForm(): StaffFormDraft {
  return form(
    'monthly',
    bi('مراجعة الشهر', 'Monthly review'),
    [
      { id: 'body', title: bi('المقاسات', 'Measurements') },
      { id: 'look', title: bi('الشهر اللي فات', 'The past month') },
    ],
    [
      R('bodyWeight', 'body'),
      R('waist', 'body'),
      R('hips', 'body'),
      R('chest', 'body'),
      R('arm', 'body'),
      R('thigh', 'body'),
      R('strength', 'look'),
      R('motivation', 'look'),
      R('win', 'look', {
        label: bi('إيه أحلى حاجة حصلت الشهر ده؟', 'What went well this month?'),
      }),
      R('struggle', 'look', {
        label: bi(
          'إيه أصعب حاجة واجهتك الشهر ده؟',
          'What was hardest this month?',
        ),
      }),
    ],
  );
}

function injuryForm(): StaffFormDraft {
  const cleared = R('doctorCleared', 'now', { required: true });
  const pain = custom(
    'painToday',
    'now',
    'scale',
    bi(
      'الألم النهارده كام من 10؟',
      'How much pain do you have today, out of 10?',
    ),
    {
      required: true,
      labels: {
        minimum: bi('مفيش', 'None'),
        middle: bi('متوسط', 'Okay'),
        maximum: bi('شديد', 'Severe'),
      },
    },
  );
  const when = under(
    custom(
      'painWhen',
      'now',
      'many',
      bi('الألم بيظهر إمتى؟', 'When does it hurt?'),
      opts(
        bi('وأنا بتمرن', 'While training'),
        bi('بعد التمرين', 'After training'),
        bi('وأنا نايم', 'At night'),
        bi('طول الوقت', 'All the time'),
      ),
    ),
    pain,
    range(4, 10),
  );
  const night = under(
    custom(
      'painNight',
      'now',
      'yesNo',
      bi('بيصحيك من النوم؟', 'Does it wake you up?'),
    ),
    when,
    ['option-3', 'option-4'],
  );
  const physio = R('experience', 'plan', {
    id: 'physio',
    label: bi(
      'ماشي مع أخصائي علاج طبيعي؟',
      'Are you seeing a physiotherapist?',
    ),
    ...KINDS.yesNo.shape(),
    choices: undefined,
    optionLabels: undefined,
  });
  const share = custom(
    'physioNotes',
    'plan',
    'long',
    bi(
      'الأخصائي قالك تتجنب إيه؟',
      'What did the physiotherapist tell you to avoid?',
    ),
    {
      when: {
        mode: 'all',
        conditions: [
          { questionId: 'physio', operator: 'equals', value: true },
          { questionId: 'doctorCleared', operator: 'equals', value: false },
        ],
      },
    },
  );
  return form(
    'injury',
    bi('الرجوع بعد الإصابة', 'Back from injury'),
    [
      { id: 'now', title: bi('حالتك دلوقتي', 'How you are now') },
      { id: 'plan', title: bi('خطة الرجوع', 'The way back') },
    ],
    [
      cleared,
      custom(
        'injured',
        'now',
        'body',
        bi('الإصابة فين؟', 'Where is the injury?'),
        { required: true },
      ),
      pain,
      when,
      night,
      physio,
      share,
      R('trainingDays', 'plan'),
      R('sessionLength', 'plan'),
      R('equipment', 'plan'),
    ],
  );
}

function ramadanForm(): StaffFormDraft {
  return form(
    'ramadan',
    bi('خطة رمضان', ''),
    [{ id: 'one', title: bi('مواعيدك', '') }],
    [
      custom('train-when', 'one', 'one', bi('تحب تتمرن إمتى؟', ''), {
        required: true,
        ...opts(
          bi('قبل الفطار', ''),
          bi('بعد الفطار', ''),
          bi('بعد التراويح', ''),
          bi('قبل السحور', ''),
        ),
      }),
      custom('suhoor', 'one', 'yesNo', bi('بتتسحر كل يوم؟', '')),
      R('sleepHours', 'one', { label: bi('بتنام كام ساعة في رمضان؟', '') }),
      custom('iftar', 'one', 'long', bi('بتفطر على إيه في العادي؟', '')),
      custom('empty-options', 'one', 'one', bi('أصعب وقت في اليوم؟', '')),
    ],
  );
}

function extremeForm(): StaffFormDraft {
  const long = bi(
    'لو عندك أي إصابة قديمة أو جديدة في الضهر أو الركبة أو الكتف، أو عملت عملية جراحية في آخر سنتين، أو بتاخد علاج بشكل منتظم، احكيلنا بالتفصيل عن كل ده وعن أي تعليمات قالها الدكتور قبل ما نبدأ مع بعض',
    'If you have any old or new injury in your back, knee or shoulder, have had surgery in the last two years, or take medication regularly, tell us about all of it and any instructions your doctor gave before we start working together',
  );
  const many = Array.from({ length: 14 }, (_, i) =>
    bi(
      `اختيار طويل جدًا رقم ${i + 1} عشان نشوف السطر بيتكسر إزاي`,
      `A deliberately long option number ${i + 1} to see how the line wraps`,
    ),
  );
  return form(
    'extreme',
    bi(
      'استمارة التقييم الشامل قبل بداية برنامج التحول الكامل لمدة 12 أسبوع مع كوتش Nadine',
      'The complete pre-programme assessment for the 12-week full transformation with Coach Nadine',
    ),
    [
      {
        id: 'x1',
        title: bi(
          'أسئلة طويلة جدًا علشان نجرّب الشكل',
          'Very long questions, to test the layout',
        ),
      },
      { id: 'x2', title: bi('نص مختلط mixed text', 'Mixed نص مختلط') },
    ],
    [
      custom('x-long', 'x1', 'long', long, { required: true }),
      custom(
        'x-many',
        'x1',
        'many',
        bi('اختار كل اللي ينطبق عليك', 'Choose everything that applies'),
        opts(...many),
      ),
      custom(
        'x-word',
        'x1',
        'short',
        bi(
          'Supercalifragilisticexpialidocious_without_any_spaces_at_all_in_this_word',
          'Supercalifragilisticexpialidocious_without_any_spaces_at_all_in_this_word',
        ),
      ),
      R('bodyWeight', 'x2', {
        label: bi(
          'وزنك كام kg على ميزان InBody 770؟',
          'Your weight in kg on the InBody 770 (الميزان)?',
        ),
      }),
      custom('x-emoji', 'x2', 'yesNo', bi('جاهز؟ 💪🏽', 'Ready? 💪🏽')),
      R('sleepHours', 'x2'),
    ],
  );
}

const firstStep = (): StaffFormDraft => {
  const m = master as unknown as Pick<
    StaffFormDraft,
    'title' | 'sections' | 'questions'
  >;
  return form(
    'first-step',
    { ...m.title, en: 'Your first step' },
    structuredClone(m.sections),
    structuredClone(m.questions) as StaffFormQuestion[],
  );
};

const NAMES: [string, string][] = [
  ['سلمى حسن', 'Salma Hassan'],
  ['عمر شريف', 'Omar Sherif'],
  ['مريم عادل', 'Mariam Adel'],
  ['يوسف كمال', 'Youssef Kamal'],
  ['نور الدين علي', 'Nour Eldin Ali'],
  ['هنا مصطفى', 'Hana Mostafa'],
  ['كريم فؤاد', 'Karim Fouad'],
  ['فرح سامي', 'Farah Samy'],
  ['أحمد Samir', 'Ahmed Samir'],
  ['ليلى إبراهيم', 'Laila Ibrahim'],
  ['محمود رضا', 'Mahmoud Reda'],
  ['جنى خالد', 'Jana Khaled'],
  ['طارق نبيل', 'Tarek Nabil'],
  ['آية منصور', 'Aya Mansour'],
  ['زياد وليد', 'Ziad Walid'],
  ['ملك أشرف', 'Malak Ashraf'],
  ['حسام جمال', 'Hossam Gamal'],
  ['ياسمين عمرو', 'Yasmin Amr'],
  ['سيف الدين طه', 'Seif Eldin Taha'],
  ['رنا فتحي', 'Rana Fathy'],
  ['مازن أيمن', 'Mazen Ayman'],
  ['دينا عاطف', 'Dina Atef'],
  ['خالد بدر', 'Khaled Badr'],
  ['سارة محسن', 'Sara Mohsen'],
  ['إسلام حمدي', 'Eslam Hamdy'],
  ['نادية رمزي', 'Nadia Ramzy'],
  ['باسم شوقي', 'Bassem Shawky'],
  ['روان طلعت', 'Rawan Talaat'],
  ['علي حازم', 'Ali Hazem'],
  ['هاجر سعيد', 'Hagar Saeed'],
  ['مصطفى لطفي', 'Mostafa Lotfy'],
  ['لمى زكي', 'Lama Zaki'],
  ['أنس مجدي', 'Anas Magdy'],
  ['شهد عصام', 'Shahd Essam'],
  ['وائل صبري', 'Wael Sabry'],
  ['مي توفيق', 'Mai Tawfik'],
];

/** Small deterministic generator: the same data on the server, in the browser and in films. */
const rng = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};

/** `rich` gives round two more varied people; round one keeps the exact data it was reviewed with. */
export function sampleClients(today: Day, rich = false): DeliveryClient[] {
  const r = rng(7);
  return NAMES.map(([ar, en], i) => ({
    id: `client-${i + 1}`,
    name: { ar: rich ? ar.replace('Samir', 'سمير') : ar, en },
    activeSince: addDays(today, -(8 + Math.floor(r() * 180))),
    status:
      i === 10 || i === 21
        ? ('frozen' as const)
        : i === 26
          ? ('ended' as const)
          : ('active' as const),
    ...(i % 7 === 3 ? { renewsOn: addDays(today, 3 + i) } : {}),
  }));
}

const ASK: [string, string][] = [
  [
    'ينفع أبدّل السكوات بحاجة تانية؟ ركبتي بتطقطق شوية وأنا نازل.',
    'Can I swap squats for something else? My knee clicks a little on the way down.',
  ],
  [
    'مسافر يومين الأسبوع الجاي، أعمل إيه في التمرين؟',
    'I am travelling for two days next week. What should I do about training?',
  ],
  [
    'الأسبوع ده كان أحسن بكتير، شكرًا يا كوتش.',
    'This week was much better. Thank you, coach.',
  ],
  [
    'عايز أزود الكارب شوية قبل التمرين.',
    'I would like a little more carbs before training.',
  ],
];
const WHY: [string, string][] = [
  [
    'كان عندي عزومتين في نهاية الأسبوع وما عرفتش أظبط الأكل.',
    'I had two family dinners at the weekend and could not keep to the plan.',
  ],
  [
    'الشغل كان طويل ومكنتش بلحق أجهز الأكل.',
    'Work ran late and I had no time to prepare food.',
  ],
  [
    'زهقت من الفراخ، محتاج بدايل.',
    'I am bored of chicken and need alternatives.',
  ],
];

const MORE_ASK: [string, string][] = [
  [
    'الضغط على البنش واقف معايا على نفس الوزن من أسبوعين، نغيّر حاجة؟',
    'My bench has been stuck at the same weight for two weeks. Should we change something?',
  ],
  [
    'ممكن نقلل الكارديو الأسبوع ده؟ حاسس إني مجهد.',
    'Can we cut the cardio this week? I feel worn out.',
  ],
  [
    'عندي فرح يوم الجمعة، آكل إيه قبلها؟',
    'I have a wedding on Friday. What should I eat before it?',
  ],
  [
    'خلصت أول أسبوع من غير ما أفوّت ولا تمرينة!',
    'I finished my first week without missing a session!',
  ],
];
const MORE_WHY: [string, string][] = [
  [
    'كنت مسافر وأكلت كله من برّه.',
    'I was travelling and ate out the whole time.',
  ],
  [
    'بجوع بالليل جدًا ومش بقدر أمسك نفسي.',
    'I get very hungry at night and cannot hold back.',
  ],
  ['الأكل كتير عليا، مش بعرف أخلصه.', 'It is too much food for me to finish.'],
];

export function sampleEntries(
  clients: readonly DeliveryClient[],
  today: Day,
  lang: 'ar' | 'en',
  rich = false,
): Entry[] {
  const out: Entry[] = [];
  const pickText = (list: [string, string][], n: number) =>
    list[n % list.length]![lang === 'ar' ? 0 : 1];
  const ask = rich ? [...ASK, ...MORE_ASK] : ASK,
    whyNot = rich ? [...WHY, ...MORE_WHY] : WHY;
  clients
    .filter((c) => c.status === 'active')
    .slice(0, 16)
    .forEach((client, ci) => {
      const r = rng(100 + ci * 13);
      let weight = 62 + r() * 38,
        waist = 74 + r() * 26;
      const drift = -0.55 + r() * 0.75;
      const weeks = 9;
      for (let w = weeks - 1; w >= 0; w -= 1) {
        const sentOn = addDays(
          today,
          -(w * 7) -
            (ci % 5 === 4
              ? 1
              : ci % 5 === 3 && ci !== 13
                ? 3
                : ci === 13
                  ? 4
                  : 1 + (ci % 5)),
        );
        weight += drift + (r() - 0.5) * 0.7;
        waist += drift * 0.7 + (r() - 0.5) * 0.6;
        const missed = w > 0 && r() < 0.08;
        const waiting = w === 0 && ci % 5 === 4;
        const late = w === 0 && ci === 13;
        const state: EntryState =
          missed || late
            ? 'missed'
            : waiting
              ? 'waiting'
              : w === 0
                ? ci % 4 === 3
                  ? 'seen'
                  : 'new'
                : 'seen';
        const base: Entry = {
          id: `e-${ci}-${w}`,
          formId: 'checkin',
          clientId: client.id,
          sentOn,
          dueOn: addDays(sentOn, 3),
          state,
          answers: {},
        };
        if (missed || waiting || late) {
          out.push(base);
          continue;
        }
        const dip = w === 0 && ci % 3 === 0;
        const s = (mid: number, spread = 3) =>
          Math.max(0, Math.min(10, Math.round(mid + (r() - 0.5) * spread)));
        const hurt = w === 0 ? ci % 6 === 1 : r() < 0.08;
        const diet = dip ? (rich ? 2 + ((ci * 5) % 4) : 3 + (ci % 3)) : s(7.6);
        const answers: Record<string, FormAnswerSet[string]> = {
          workoutAdherence: s(8.2),
          sessionsDone: String(
            Math.max(1, Math.min(6, Math.round(4 + (r() - 0.5) * 2))),
          ),
          pain: hurt,
          dietAdherence: diet,
          bodyWeight: Math.round(weight * 10) / 10,
          waist: Math.round(waist * 2) / 2,
          sleepHours:
            Math.round((390 + (r() - 0.5) * 150 - (dip ? 60 : 0)) / 15) * 15,
          energy: dip ? (rich ? 3 + (ci % 2) : 4) : s(7),
          stress: dip ? (rich ? 7 + (ci % 3) : 8) : s(4.5),
        };
        if (hurt) {
          answers.painWhere = ci % 2 ? ['quads'] : ['rear_delts', 'traps'];
          answers.painLevel = 4 + (ci % 4);
        }
        if (diet <= 5)
          answers.dietWhy = pickText(
            whyNot,
            rich ? Math.floor(ci / 3) + w : ci + w,
          );
        if (w === 0 ? ci % 2 === 0 : r() < 0.25)
          answers.askCoach = pickText(ask, rich ? (ci >> 1) + w : ci + w);
        if (w === 0 && ci === 6) delete answers.bodyWeight;
        out.push({
          ...base,
          answeredOn: [
            addDays(sentOn, Math.floor(r() * 2.4)),
            today,
          ].sort()[0]!,
          answers,
        });
      }
    });
  return out;
}

/** What a person loves is not what they avoid, and no two people list the same things. */
const TAGS: Record<
  'foods' | 'exercises',
  { yes: [string, string][]; no: [string, string][] }
> = {
  foods: {
    yes: [
      ['فراخ', 'Chicken'],
      ['رز', 'Rice'],
      ['بيض', 'Eggs'],
      ['بطاطس', 'Potatoes'],
      ['زبادي', 'Yoghurt'],
      ['موز', 'Bananas'],
    ],
    no: [
      ['سمك', 'Fish'],
      ['بامية', 'Okra'],
      ['كبدة', 'Liver'],
      ['قرنبيط', 'Cauliflower'],
      ['تونة', 'Tuna'],
      ['سبانخ', 'Spinach'],
    ],
  },
  exercises: {
    yes: [
      ['سكوات', 'Squat'],
      ['بنش', 'Bench press'],
      ['عقلة', 'Pull-up'],
      ['ديدليفت', 'Deadlift'],
      ['ضغط كتف', 'Shoulder press'],
      ['رو', 'Row'],
    ],
    no: [
      ['بيربي', 'Burpee'],
      ['لانجز', 'Lunges'],
      ['بلانك', 'Plank'],
      ['جري', 'Running'],
      ['نط الحبل', 'Skipping'],
      ['بولغاري', 'Split squat'],
    ],
  },
};
function tagsFor(q: StaffFormQuestion, ci: number, L: 0 | 1): string[] {
  const p = q.presentation as
    { autocompleteSource?: string; tone?: string } | undefined;
  const words = `${q.label.ar} ${q.label.en}`;
  const set =
    TAGS[
      p?.autocompleteSource === 'exercises' ||
      /تمارين|تمرين|exercise/i.test(words)
        ? 'exercises'
        : 'foods'
    ];
  const list =
    p?.tone === 'negative' ||
    /مش بت|بتكره|ما بتحبش|dislike|hate|avoid/i.test(words)
      ? set.no
      : set.yes;
  return [0, 1].map((n) => list[(ci * 2 + n) % list.length]![L]);
}

/** First-form answers from a few new clients: one long read each, with nothing to compare against. */
export function sampleFirstAnswers(
  clients: readonly DeliveryClient[],
  today: Day,
  lang: 'ar' | 'en',
  rich = false,
): Entry[] {
  const L = lang === 'ar' ? 0 : 1;
  const words: Record<string, [string, string][]> = {
    'B03.details': [
      [
        'سكر من النوع التاني، ومتابع مع دكتور.',
        'Type 2 diabetes, followed by a doctor.',
      ],
      ['ضغط عالي من سنة.', 'High blood pressure for a year.'],
    ],
    B05: [
      ['محاسب', 'Accountant'],
      ['مهندسة', 'Engineer'],
      ['مدرس', 'Teacher'],
      ['صيدلانية', 'Pharmacist'],
      ['طالب', 'Student'],
    ],
    'T02.details': [
      [
        'ركبتي اليمين بتوجعني في السكوات من بعد خشونة قديمة. بعرف أمشي عادي بس النزول العميق صعب.',
        'My right knee hurts when I squat, from an old injury. Walking is fine, but going deep is hard.',
      ],
    ],
    'T05.sport': [
      ['كورة مرة في الأسبوع', 'Football once a week'],
      ['سباحة', 'Swimming'],
    ],
    'N04.details': [
      ['مكسرات', 'Nuts'],
      ['لبن', 'Milk'],
    ],
    'N05.medications': [['فيتامين د وأوميجا 3', 'Vitamin D and omega 3']],
    N06: [
      [
        'باصحى 7 وباكل فول وعيش، وبعد الشغل على 5 غدا أرز وفراخ، وعشا خفيف قبل النوم. بعدّي وجبات لما الشغل يزيد.',
        'Up at 7 for beans and bread, rice and chicken after work around 5, and a light dinner before bed. I skip meals when work is busy.',
      ],
      [
        'قهوة الصبح من غير فطار، غدا كبير، وبالليل حاجات خفيفة كتير.',
        'Coffee without breakfast, a big lunch, and a lot of snacks at night.',
      ],
    ],
  };
  const { questions } = firstStep();
  return clients.slice(16, 21).map((client, ci) => {
    const r = rng(900 + ci * 31);
    const answers: Record<string, FormAnswerSet[string]> = {};
    for (const q of questions) {
      if (['displayOnly', 'profileText', 'computedAge'].includes(q.type))
        continue;
      const kind = kindOf(q).id;
      const { min = 0, max = 10, step = 1 } = q.validation ?? {};
      // Picked by position, never by a random sort: browsers and servers compare in a different order.
      const against = /مش بت|بتكره|ما بتحبش|dislike|hate|avoid/i.test(
        `${q.label.ar} ${q.label.en}`,
      );
      const some = (list: readonly string[], n: number) => {
        const from = Math.floor(r() * list.length);
        return Array.from(
          { length: Math.min(n, list.length) },
          (_, k) =>
            list[
              (from + k * 3 + (against ? Math.floor(list.length / 2) : 0)) %
                list.length
            ]!,
        ).filter((x, k, all) => all.indexOf(x) === k);
      };
      if (q.type === 'boolean') answers[q.id] = r() < 0.4;
      else if (kind === 'weight')
        answers[q.id] = Math.round((62 + r() * 40) * 10) / 10;
      else if (kind === 'height') answers[q.id] = Math.round(158 + r() * 30);
      else if (q.type === 'number' || q.type === 'slider')
        answers[q.id] =
          min + Math.round((r() * 0.6 + 0.2) * ((max - min) / step)) * step;
      else if (kind === 'body') answers[q.id] = ['quads', 'rear_delts'];
      else if (q.type === 'multiChoice' && q.choices?.length)
        answers[q.id] = some(q.choices, 2);
      else if (
        rich &&
        q.choices?.length === 2 &&
        q.optionLabels?.[0]?.ar === 'ذكر'
      )
        answers[q.id] =
          q.choices[
            /^(ياسمين|رنا|سلمى|هنا|مريم|جنى|ليلى|آية|فرح|نور|مي|لمى|شهد|ملك|داليا|سارة|منة|ندى)(\s|$)/.test(
              client.name.ar,
            )
              ? 1
              : 0
          ]!;
      else if (q.choices?.length)
        answers[q.id] = q.choices[Math.floor(r() * q.choices.length)]!;
      else if (rich && kind === 'tags') answers[q.id] = tagsFor(q, ci, L);
      else if (q.type === 'multiChoice' || kind === 'tags')
        answers[q.id] = lang === 'ar' ? ['سكوات', 'ضغط'] : ['Squat', 'Push-up'];
      else if (words[q.id])
        answers[q.id] = words[q.id]![(ci + 1) % words[q.id]!.length]![L];
    }
    const shown = applicable(questions, answers);
    for (const id of Object.keys(answers))
      if (!shown.has(id)) delete answers[id];
    const sentOn = addDays(today, -1 - ci);
    return {
      id: `f-${ci}`,
      formId: 'first-step',
      clientId: client.id,
      sentOn,
      dueOn: addDays(sentOn, 3),
      answeredOn: addDays(sentOn, ci % 2),
      state: ci < 3 ? ('new' as const) : ('seen' as const),
      answers,
    };
  });
}

export function sampleForms(today: Day, scene: string): StudioForm[] {
  if (scene === 'empty') return [];
  const live = (
    draft: StaffFormDraft,
    days: number,
    rest: Omit<StudioForm, 'draft' | 'live' | 'publishedOn' | 'editedOn'>,
  ): StudioForm => ({
    draft,
    live: structuredClone(draft),
    publishedOn: addDays(today, -days),
    editedOn: addDays(today, -days),
    ...rest,
  });
  const base: Rule = {
    moment: 'checkin',
    who: 'everyone',
    clientIds: [],
    every: 7,
    startsOn: today,
    answerIn: 3,
  };
  const list: StudioForm[] = [
    live(checkinForm(), 24, { role: 'checkin', rule: { ...base } }),
    live(firstStep(), 61, {
      role: 'onboarding',
      rule: { ...base, moment: 'join', who: 'new' },
    }),
    live(monthlyForm(), 12, {
      rule: {
        ...base,
        moment: 'repeat',
        every: 28,
        startsOn: nextWeekday(addDays(today, 2), 5),
        answerIn: 5,
      },
    }),
    live(injuryForm(), 40, {
      rule: {
        ...base,
        moment: 'hand',
        who: 'some',
        clientIds: ['client-3', 'client-9'],
        answerIn: 2,
      },
    }),
    {
      draft: ramadanForm(),
      live: null,
      publishedOn: null,
      editedOn: addDays(today, -1),
      rule: null,
    },
    {
      ...live(
        form(
          'old',
          bi('مقاسات 2025', 'Measurements 2025'),
          [{ id: 's', title: bi('المقاسات', 'Measurements') }],
          [R('waist', 's'), R('hips', 's'), R('arm', 's')],
        ),
        300,
        { rule: null },
      ),
      archived: true,
    },
  ];
  if (scene === 'extreme')
    list.unshift({
      draft: extremeForm(),
      live: null,
      publishedOn: null,
      editedOn: today,
      rule: null,
    });
  return list;
}
