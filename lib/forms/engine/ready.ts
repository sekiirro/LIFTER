/**
 * Ready questions: things coaches ask every week, written in both languages with the right control,
 * unit, limits and a stable identity. The id is what the rest of LIFTER reads (charts, adherence),
 * so a ready question keeps its meaning however it is worded.
 */
import type { StaffFormQuestion } from '../staff-contracts';
import type { LocalizedFormText } from '../types';
import { KINDS, type KindId } from './kinds';

export type Topic =
  'body' | 'training' | 'food' | 'recovery' | 'mind' | 'health' | 'life';

export const TOPICS: Readonly<Record<Topic, LocalizedFormText>> = {
  body: { en: 'Body', ar: 'الجسم' },
  training: { en: 'Training', ar: 'التمرين' },
  food: { en: 'Food', ar: 'الأكل' },
  recovery: { en: 'Sleep and recovery', ar: 'النوم والراحة' },
  mind: { en: 'Mood and energy', ar: 'المزاج والطاقة' },
  health: { en: 'Health', ar: 'الصحة' },
  life: { en: 'Goals and life', ar: 'الأهداف والحياة' },
};
export const TOPIC_ORDER: readonly Topic[] = [
  'body',
  'training',
  'food',
  'recovery',
  'mind',
  'health',
  'life',
];

export type ReadyQuestion = {
  id: string;
  topic: Topic;
  kind: KindId;
  label: LocalizedFormText;
  /** Short name on a shelf or in a list. */
  name: LocalizedFormText;
  /** Words a coach may use for it: Arabic, English, and Arabic in Latin letters. */
  words: string;
  required?: boolean;
  patch?: Partial<StaffFormQuestion>;
  /** Asked next when the answer is yes. */
  followUp?: { id: string; kind: KindId; label: LocalizedFormText };
  use: 'checkin' | 'intake' | 'both';
};

const o = (...pairs: [string, string, string][]) => ({
  choices: pairs.map(([id]) => id),
  optionLabels: pairs.map(([, en, ar]) => ({ en, ar })),
});
const ends = (min: [string, string], max: [string, string]) => ({
  labels: {
    minimum: { en: min[0], ar: min[1] },
    middle: { en: 'Okay', ar: 'متوسط' },
    maximum: { en: max[0], ar: max[1] },
  },
});
const time = (min: number, max: number, step: number, presets: number[]) => ({
  validation: { min, max, step },
  presentation: { renderer: 'timeRuler' as const, presets },
});

export const READY: readonly ReadyQuestion[] = [
  // Check-in backbone. These two ids feed the adherence charts.
  {
    id: 'workoutAdherence',
    topic: 'training',
    kind: 'scale',
    use: 'checkin',
    required: true,
    name: { en: 'Training commitment', ar: 'الالتزام بالتمرين' },
    label: {
      en: 'How well did you stick to your training this week?',
      ar: 'التزمت بالتمرين الأسبوع ده قد إيه؟',
    },
    words:
      'التزام التزمت تمرين تمرينك خطة adherence commitment stick training workout eltezam tamren',
    patch: ends(['Not at all', 'خالص'], ['Fully', 'كله']),
  },
  {
    id: 'dietAdherence',
    topic: 'food',
    kind: 'scale',
    use: 'checkin',
    required: true,
    name: { en: 'Food commitment', ar: 'الالتزام بالأكل' },
    label: {
      en: 'How well did you stick to your food plan this week?',
      ar: 'التزمت بنظام الأكل الأسبوع ده قد إيه؟',
    },
    words:
      'التزام التزمت اكل نظام دايت غذائي adherence commitment stick diet food nutrition plan eltezam akl diet',
    patch: ends(['Not at all', 'خالص'], ['Fully', 'كله']),
  },
  // Body
  {
    id: 'bodyWeight',
    topic: 'body',
    kind: 'weight',
    use: 'both',
    required: true,
    name: { en: 'Weight', ar: 'الوزن' },
    label: { en: 'What is your weight today?', ar: 'وزنك النهارده كام؟' },
    words: 'وزن وزنك ميزان weight weigh kg scale wazn waznak',
  },
  {
    id: 'waist',
    topic: 'body',
    kind: 'measure',
    use: 'both',
    name: { en: 'Waist', ar: 'الوسط' },
    label: { en: 'What is your waist measurement?', ar: 'مقاس وسطك كام؟' },
    words: 'وسط وسطك خصر مقاس waist belly wasat',
  },
  {
    id: 'hips',
    topic: 'body',
    kind: 'measure',
    use: 'both',
    name: { en: 'Hips', ar: 'الهانش' },
    label: { en: 'What is your hip measurement?', ar: 'مقاس الهانش كام؟' },
    words: 'هانش ارداف مقاس hips hip glutes measurement',
  },
  {
    id: 'chest',
    topic: 'body',
    kind: 'measure',
    use: 'both',
    name: { en: 'Chest', ar: 'الصدر' },
    label: { en: 'What is your chest measurement?', ar: 'مقاس صدرك كام؟' },
    words: 'صدر صدرك مقاس chest bust measurement',
  },
  {
    id: 'arm',
    topic: 'body',
    kind: 'measure',
    use: 'both',
    name: { en: 'Arm', ar: 'الدراع' },
    label: { en: 'What is your arm measurement?', ar: 'مقاس دراعك كام؟' },
    words: 'دراع ذراع دراعك مقاس arm bicep measurement',
  },
  {
    id: 'thigh',
    topic: 'body',
    kind: 'measure',
    use: 'both',
    name: { en: 'Thigh', ar: 'الفخد' },
    label: { en: 'What is your thigh measurement?', ar: 'مقاس فخدك كام؟' },
    words: 'فخد فخذ مقاس thigh leg measurement',
  },
  {
    id: 'height',
    topic: 'body',
    kind: 'height',
    use: 'intake',
    required: true,
    name: { en: 'Height', ar: 'الطول' },
    label: { en: 'How tall are you?', ar: 'طولك كام؟' },
    words: 'طول طولك height tall cm toolak',
  },
  {
    id: 'weakPoints',
    topic: 'body',
    kind: 'body',
    use: 'intake',
    name: { en: 'Muscles to focus on', ar: 'عضلات محتاجة تركيز' },
    label: {
      en: 'Which muscles do you want to work on most?',
      ar: 'إيه العضلات اللي حابب نركز عليها؟',
    },
    words: 'عضلات عضله ضعف نقاط تركيز muscles weak points focus body parts',
  },
  {
    id: 'clothes',
    topic: 'body',
    kind: 'one',
    use: 'checkin',
    name: { en: 'How clothes fit', ar: 'اللبس' },
    label: {
      en: 'How do your clothes feel this week?',
      ar: 'حاسس بلبسك إزاي الأسبوع ده؟',
    },
    words: 'لبس هدوم مقاس clothes fit loose tight',
    patch: o(
      ['looser', 'Looser', 'أوسع'],
      ['same', 'The same', 'زي ما هو'],
      ['tighter', 'Tighter', 'أضيق'],
    ),
  },
  // Training
  {
    id: 'sessionsDone',
    topic: 'training',
    kind: 'days',
    use: 'checkin',
    required: true,
    name: { en: 'Workouts done', ar: 'التمارين اللي خلصت' },
    label: {
      en: 'How many workouts did you finish?',
      ar: 'خلصت كام تمرينة الأسبوع ده؟',
    },
    words:
      'كام تمرينه تمارين خلصت عملت workouts sessions many finished done kam tamrena',
  },
  {
    id: 'trainingDays',
    topic: 'training',
    kind: 'days',
    use: 'intake',
    required: true,
    name: { en: 'Days to train', ar: 'أيام التمرين' },
    label: {
      en: 'How many days a week can you train?',
      ar: 'تقدر تتمرن كام يوم في الأسبوع؟',
    },
    words: 'كام يوم اسبوع تتمرن تمرين days week train kam youm',
  },
  {
    id: 'sessionLength',
    topic: 'training',
    kind: 'duration',
    use: 'intake',
    required: true,
    name: { en: 'Time per workout', ar: 'وقت التمرينة' },
    label: {
      en: 'How long can each workout be?',
      ar: 'تقدر تخصص وقت قد إيه للتمرينة؟',
    },
    words:
      'وقت تمرينه مده قد ايه ساعه long time workout session duration minutes',
  },
  {
    id: 'strength',
    topic: 'training',
    kind: 'one',
    use: 'checkin',
    name: { en: 'Strength', ar: 'القوة' },
    label: {
      en: 'How was your strength compared to last week?',
      ar: 'قوتك في التمرين عاملة إيه عن الأسبوع اللي فات؟',
    },
    words: 'قوه قوتك اوزان strength stronger weaker lifts',
    patch: o(
      ['up', 'Stronger', 'زادت'],
      ['same', 'The same', 'زي ما هي'],
      ['down', 'Weaker', 'قلّت'],
    ),
  },
  {
    id: 'hardSessions',
    topic: 'training',
    kind: 'scale',
    use: 'checkin',
    name: { en: 'Workout difficulty', ar: 'صعوبة التمرين' },
    label: {
      en: 'How hard were your workouts?',
      ar: 'التمرين كان صعب عليك قد إيه؟',
    },
    words: 'صعب صعوبه تمرين شده hard difficulty intensity rpe',
    patch: ends(['Very easy', 'سهل خالص'], ['Very hard', 'صعب جدًا']),
  },
  {
    id: 'pain',
    topic: 'training',
    kind: 'yesNo',
    use: 'checkin',
    required: true,
    name: { en: 'Pain while training', ar: 'ألم في التمرين' },
    label: {
      en: 'Did you feel any pain while training?',
      ar: 'حسيت بأي ألم وإنت بتتمرن؟',
    },
    words: 'الم وجع وجعك بيوجعك pain hurt ache sore waga3',
    followUp: {
      id: 'painWhere',
      kind: 'body',
      label: { en: 'Where was the pain?', ar: 'الألم كان فين؟' },
    },
  },
  {
    id: 'injuries',
    topic: 'health',
    kind: 'yesNo',
    use: 'intake',
    required: true,
    name: { en: 'Injuries', ar: 'الإصابات' },
    label: { en: 'Do you have any injuries?', ar: 'عندك أي إصابات؟' },
    words: 'اصابه اصابات اصابتك injury injuries injured esaba esabat',
    followUp: {
      id: 'injuriesDetails',
      kind: 'long',
      label: { en: 'Tell us about the injury.', ar: 'احكيلنا عن الإصابة.' },
    },
  },
  {
    id: 'trainingPlace',
    topic: 'training',
    kind: 'one',
    use: 'intake',
    name: { en: 'Where they train', ar: 'مكان التمرين' },
    label: { en: 'Where will you train?', ar: 'هتتمرن فين؟' },
    words: 'فين مكان جيم بيت where gym home place',
    patch: o(
      ['gym', 'Gym', 'جيم'],
      ['home', 'Home', 'البيت'],
      ['both', 'Both', 'الاتنين'],
    ),
  },
  {
    id: 'equipment',
    topic: 'training',
    kind: 'many',
    use: 'intake',
    name: { en: 'Equipment', ar: 'الأدوات' },
    label: { en: 'What equipment do you have?', ar: 'إيه الأدوات اللي عندك؟' },
    words: 'ادوات اجهزه معدات دمبلز equipment dumbbells machines',
    patch: o(
      ['dumbbells', 'Dumbbells', 'دمبلز'],
      ['barbell', 'Barbell', 'بار'],
      ['bands', 'Bands', 'أساتك'],
      ['machines', 'Machines', 'أجهزة'],
      ['none', 'Nothing', 'مفيش'],
    ),
  },
  {
    id: 'experience',
    topic: 'training',
    kind: 'one',
    use: 'intake',
    name: { en: 'Training experience', ar: 'خبرة التمرين' },
    label: {
      en: 'How long have you been training?',
      ar: 'بقالك قد إيه بتتمرن؟',
    },
    words: 'خبره بقالك بتتمرن من امتى experience long training beginner',
    patch: o(
      ['new', 'Just starting', 'لسه بادئ'],
      ['under-1', 'Less than a year', 'أقل من سنة'],
      ['1-3', '1 to 3 years', 'من سنة لـ 3'],
      ['over-3', 'More than 3 years', 'أكتر من 3 سنين'],
    ),
  },
  {
    id: 'favouriteExercises',
    topic: 'training',
    kind: 'tags',
    use: 'intake',
    name: { en: 'Exercises they like', ar: 'تمارين بيحبها' },
    label: {
      en: 'Which exercises do you enjoy?',
      ar: 'إيه التمارين اللي بتحبها؟',
    },
    words: 'تمارين بتحبها مفضله exercises like enjoy favourite favorite',
    patch: {
      presentation: {
        renderer: 'tagInput',
        autocompleteSource: 'exercises',
        allowCustom: true,
        tone: 'positive',
      },
    },
  },
  // Food
  {
    id: 'hunger',
    topic: 'food',
    kind: 'scale',
    use: 'both',
    name: { en: 'Hunger', ar: 'الجوع' },
    label: {
      en: 'How hungry were you this week?',
      ar: 'كنت بتجوع قد إيه الأسبوع ده؟',
    },
    words: 'جوع بتجوع جعان hunger hungry appetite go3',
    patch: ends(['Not hungry', 'مش بجوع'], ['Very hungry', 'جوع شديد']),
  },
  {
    id: 'water',
    topic: 'food',
    kind: 'number',
    use: 'both',
    name: { en: 'Water', ar: 'المياه' },
    label: {
      en: 'How many litres of water do you drink a day?',
      ar: 'بتشرب كام لتر مياه في اليوم؟',
    },
    words: 'مياه ميه مايه لتر بتشرب water litres liters drink mayya',
    patch: {
      validation: { min: 0, max: 10, step: 0.5 },
      unit: { en: 'L', ar: 'لتر' },
    },
  },
  {
    id: 'mealsOut',
    topic: 'food',
    kind: 'days',
    use: 'checkin',
    name: { en: 'Meals off plan', ar: 'وجبات بره النظام' },
    label: {
      en: 'How many meals were off your plan?',
      ar: 'كام وجبة كانت بره النظام؟',
    },
    words: 'وجبه وجبات بره النظام غلط cheat meals off plan outside free',
  },
  {
    id: 'digestion',
    topic: 'food',
    kind: 'one',
    use: 'checkin',
    name: { en: 'Digestion', ar: 'الهضم' },
    label: { en: 'How was your digestion?', ar: 'هضمك كان عامل إيه؟' },
    words: 'هضم معده انتفاخ قولون digestion stomach bloating gut',
    patch: o(
      ['good', 'Good', 'كويس'],
      ['bloated', 'Bloated', 'انتفاخ'],
      ['constipated', 'Constipated', 'إمساك'],
      ['upset', 'Upset stomach', 'معدتي تعباني'],
    ),
  },
  {
    id: 'foodAllergy',
    topic: 'food',
    kind: 'yesNo',
    use: 'intake',
    required: true,
    name: { en: 'Food allergies', ar: 'حساسية الأكل' },
    label: {
      en: 'Are you allergic to any foods?',
      ar: 'عندك حساسية من أي أكل؟',
    },
    words: 'حساسيه اكل allergy allergic allergies food intolerance 7asaseya',
    followUp: {
      id: 'foodAllergyDetails',
      kind: 'long',
      label: { en: 'Which foods?', ar: 'من إيه بالظبط؟' },
    },
  },
  {
    id: 'favouriteFoods',
    topic: 'food',
    kind: 'tags',
    use: 'intake',
    name: { en: 'Foods they like', ar: 'أكلات بيحبها' },
    label: { en: 'Which foods do you like?', ar: 'إيه الأكلات اللي بتحبها؟' },
    words: 'اكلات بتحبها مفضله foods like favourite favorite',
    patch: {
      presentation: {
        renderer: 'tagInput',
        autocompleteSource: 'foods',
        allowCustom: true,
        tone: 'positive',
      },
    },
  },
  {
    id: 'avoidFoods',
    topic: 'food',
    kind: 'tags',
    use: 'intake',
    name: { en: 'Foods to avoid', ar: 'أكلات مش بيحبها' },
    label: {
      en: 'Which foods do you dislike?',
      ar: 'إيه الأكلات اللي مش بتحبها؟',
    },
    words: 'اكلات مش بتحبها بتكرهها foods dislike avoid hate',
    patch: {
      presentation: {
        renderer: 'tagInput',
        autocompleteSource: 'foods',
        allowCustom: true,
        tone: 'negative',
      },
    },
  },
  {
    id: 'typicalDay',
    topic: 'food',
    kind: 'long',
    use: 'intake',
    name: { en: 'A normal day of eating', ar: 'يوم أكل عادي' },
    label: {
      en: 'Tell us what you eat on a normal day.',
      ar: 'احكيلنا بتاكل إيه في يوم عادي.',
    },
    words: 'يوم اكلك بتاكل عادي معتاد typical day eating normal eat',
  },
  {
    id: 'cooks',
    topic: 'food',
    kind: 'one',
    use: 'intake',
    name: { en: 'Who cooks', ar: 'مين بيطبخ' },
    label: { en: 'Who prepares your food?', ar: 'مين بيجهز أكلك؟' },
    words: 'مين بيطبخ بيجهز طبخ cook cooks prepares who',
    patch: o(
      ['me', 'I do', 'أنا'],
      ['family', 'Someone at home', 'حد في البيت'],
      ['out', 'I buy it', 'بشتريه'],
    ),
  },
  {
    id: 'supplements',
    topic: 'food',
    kind: 'yesNo',
    use: 'both',
    name: { en: 'Supplements', ar: 'المكملات' },
    label: { en: 'Do you take any supplements?', ar: 'بتاخد أي مكملات؟' },
    words:
      'مكملات بروتين كرياتين supplements protein creatine vitamins mokamelat',
    followUp: {
      id: 'supplementsWhich',
      kind: 'short',
      label: { en: 'Which ones?', ar: 'بتاخد إيه؟' },
    },
  },
  // Sleep and recovery
  {
    id: 'sleepHours',
    topic: 'recovery',
    kind: 'duration',
    use: 'both',
    required: true,
    name: { en: 'Hours of sleep', ar: 'ساعات النوم' },
    label: {
      en: 'How many hours do you sleep a night?',
      ar: 'بتنام كام ساعة في اليوم؟',
    },
    words: 'نوم بتنام نمت كام ساعه ساعات sleep hours night slept nom bnam sa3a',
    patch: time(0, 720, 15, [360, 420, 480, 540]),
  },
  {
    id: 'sleepQuality',
    topic: 'recovery',
    kind: 'scale',
    use: 'checkin',
    name: { en: 'Sleep quality', ar: 'جودة النوم' },
    label: {
      en: 'How well did you sleep this week?',
      ar: 'نومك كان كويس قد إيه الأسبوع ده؟',
    },
    words: 'جوده نوم نومك sleep quality well rested',
    patch: ends(['Very badly', 'وحش خالص'], ['Very well', 'ممتاز']),
  },
  {
    id: 'soreness',
    topic: 'recovery',
    kind: 'scale',
    use: 'checkin',
    name: { en: 'Muscle soreness', ar: 'تكسير العضلات' },
    label: { en: 'How sore are your muscles?', ar: 'جسمك مكسّر قد إيه؟' },
    words: 'تكسير مكسر عضلات وجع soreness sore recovery doms',
    patch: ends(['Not at all', 'خالص'], ['Very sore', 'جدًا']),
  },
  {
    id: 'steps',
    topic: 'recovery',
    kind: 'number',
    use: 'checkin',
    name: { en: 'Daily steps', ar: 'الخطوات' },
    label: {
      en: 'How many steps do you walk a day?',
      ar: 'بتمشي كام خطوة في اليوم؟',
    },
    words: 'خطوه خطوات بتمشي مشي steps walk walking khatwa',
    patch: {
      validation: { min: 0, max: 60000, step: 1 },
      unit: { en: 'steps', ar: 'خطوة' },
    },
  },
  // Mood and energy
  {
    id: 'energy',
    topic: 'mind',
    kind: 'scale',
    use: 'checkin',
    name: { en: 'Energy', ar: 'الطاقة' },
    label: {
      en: 'How was your energy this week?',
      ar: 'طاقتك كانت عاملة إزاي الأسبوع ده؟',
    },
    words: 'طاقه طاقتك نشاط energy energetic tired fatigue ta2a',
    patch: ends(['Drained', 'تعبان'], ['Full of energy', 'طاقة عالية']),
  },
  {
    id: 'mood',
    topic: 'mind',
    kind: 'scale',
    use: 'checkin',
    name: { en: 'Mood', ar: 'المزاج' },
    label: {
      en: 'How was your mood this week?',
      ar: 'مزاجك كان عامل إيه الأسبوع ده؟',
    },
    words: 'مزاج مزاجك نفسيه mood feeling happy mazag',
    patch: ends(['Low', 'وحش'], ['Great', 'رايق']),
  },
  {
    id: 'stress',
    topic: 'mind',
    kind: 'scale',
    use: 'both',
    name: { en: 'Stress', ar: 'الضغط' },
    label: {
      en: 'How stressed were you this week?',
      ar: 'كنت مضغوط قد إيه الأسبوع ده؟',
    },
    words: 'ضغط مضغوط توتر قلق stress stressed anxiety daght',
    patch: ends(['Relaxed', 'مرتاح'], ['Very stressed', 'مضغوط جدًا']),
  },
  {
    id: 'motivation',
    topic: 'mind',
    kind: 'scale',
    use: 'checkin',
    name: { en: 'Motivation', ar: 'الحماس' },
    label: { en: 'How motivated do you feel?', ar: 'متحمس قد إيه تكمّل؟' },
    words: 'حماس متحمس motivation motivated 7amas',
    patch: ends(['Not much', 'مش أوي'], ['Very', 'جدًا']),
  },
  // Health
  {
    id: 'conditions',
    topic: 'health',
    kind: 'yesNo',
    use: 'intake',
    required: true,
    name: { en: 'Medical conditions', ar: 'أمراض مزمنة' },
    label: {
      en: 'Do you have any medical conditions?',
      ar: 'عندك أي أمراض مزمنة؟',
    },
    words:
      'امراض مزمنه مرض سكر ضغط medical conditions chronic disease health amrad',
    followUp: {
      id: 'conditionsDetails',
      kind: 'long',
      label: { en: 'Please describe them.', ar: 'اكتبلنا التفاصيل.' },
    },
  },
  {
    id: 'medications',
    topic: 'health',
    kind: 'yesNo',
    use: 'intake',
    required: true,
    name: { en: 'Medication', ar: 'الأدوية' },
    label: { en: 'Do you take any medication?', ar: 'بتاخد أي أدوية؟' },
    words: 'ادويه دوا علاج medication medicine drugs adweya',
    followUp: {
      id: 'medicationsWhich',
      kind: 'long',
      label: {
        en: 'Which medication, and how much?',
        ar: 'إيه هي وبتاخد قد إيه؟',
      },
    },
  },
  {
    id: 'smoking',
    topic: 'health',
    kind: 'yesNo',
    use: 'intake',
    name: { en: 'Smoking', ar: 'التدخين' },
    label: { en: 'Do you smoke?', ar: 'بتدخن؟' },
    words: 'تدخين بتدخن سجاير smoke smoking cigarettes',
  },
  {
    id: 'cycle',
    topic: 'health',
    kind: 'one',
    use: 'both',
    name: { en: 'Menstrual cycle', ar: 'الدورة الشهرية' },
    label: { en: 'Is your cycle regular?', ar: 'الدورة الشهرية منتظمة؟' },
    words: 'دوره شهريه منتظمه cycle period menstrual regular',
    patch: o(
      ['regular', 'Regular', 'منتظمة'],
      ['irregular', 'Irregular', 'مش منتظمة'],
      ['na', 'Does not apply', 'مش بتنطبق عليا'],
    ),
  },
  {
    id: 'doctorCleared',
    topic: 'health',
    kind: 'yesNo',
    use: 'intake',
    name: { en: 'Cleared by a doctor', ar: 'موافقة الدكتور' },
    label: {
      en: 'Has a doctor cleared you to train?',
      ar: 'الدكتور سمحلك بالتمرين؟',
    },
    words: 'دكتور طبيب سمح موافقه doctor cleared allowed',
  },
  // Goals and life
  {
    id: 'goal',
    topic: 'life',
    kind: 'one',
    use: 'intake',
    required: true,
    name: { en: 'Main goal', ar: 'الهدف' },
    label: { en: 'What is your main goal?', ar: 'إيه هدفك الأساسي؟' },
    words: 'هدف هدفك goal aim target objective hadaf',
    patch: o(
      ['lose', 'Lose fat', 'نزول دهون'],
      ['gain', 'Build muscle', 'زيادة عضل'],
      ['strength', 'Get stronger', 'زيادة قوة'],
      ['health', 'Feel healthier', 'صحة أحسن'],
    ),
  },
  {
    id: 'goalDate',
    topic: 'life',
    kind: 'date',
    use: 'intake',
    name: { en: 'Goal date', ar: 'ميعاد الهدف' },
    label: {
      en: 'Is there a date you are working towards?',
      ar: 'فيه ميعاد معين عايز توصل قبله؟',
    },
    words: 'ميعاد تاريخ امتى مناسبه date when deadline event wedding',
  },
  {
    id: 'job',
    topic: 'life',
    kind: 'short',
    use: 'intake',
    name: { en: 'Job', ar: 'الشغل' },
    label: { en: 'What do you do for work?', ar: 'بتشتغل إيه؟' },
    words: 'شغل بتشتغل وظيفه وظيفتك job work occupation shoghl',
  },
  {
    id: 'activity',
    topic: 'life',
    kind: 'one',
    use: 'intake',
    name: { en: 'Daily activity', ar: 'الحركة اليومية' },
    label: {
      en: 'How active is your day outside the gym?',
      ar: 'بتتحرك قد إيه في يومك بعيد عن التمرين؟',
    },
    words: 'نشاط حركه بتتحرك يومك active activity daily movement',
    patch: o(
      ['sitting', 'Mostly sitting', 'قاعد أغلب اليوم'],
      ['light', 'Some walking', 'بمشي شوية'],
      ['active', 'On my feet', 'واقف كتير'],
      ['very', 'Physical work', 'شغل بدني'],
    ),
  },
  {
    id: 'win',
    topic: 'life',
    kind: 'long',
    use: 'checkin',
    name: { en: 'Win of the week', ar: 'أحلى حاجة في الأسبوع' },
    label: {
      en: 'What went well this week?',
      ar: 'إيه أحلى حاجة حصلت الأسبوع ده؟',
    },
    words: 'احلى حاجه انجاز كويس win went well proud achievement',
  },
  {
    id: 'struggle',
    topic: 'life',
    kind: 'long',
    use: 'checkin',
    name: { en: 'Hardest part', ar: 'أصعب حاجة' },
    label: {
      en: 'What was hardest this week?',
      ar: 'إيه أصعب حاجة واجهتك الأسبوع ده؟',
    },
    words: 'اصعب صعب مشكله واجهتك hardest struggle difficult challenge problem',
  },
  {
    id: 'askCoach',
    topic: 'life',
    kind: 'long',
    use: 'checkin',
    name: { en: 'Question for the coach', ar: 'سؤال للكوتش' },
    label: {
      en: 'Anything you want to ask or tell me?',
      ar: 'فيه حاجة حابب تقولهالي أو تسأل عنها؟',
    },
    words:
      'سؤال تسال تقول حابب ملاحظات ask tell notes questions anything comments',
  },
];

export const READY_BY_ID: ReadonlyMap<string, ReadyQuestion> = new Map(
  READY.map((r) => [r.id, r]),
);

/** Build the stored question for a ready one. `id` differs only when the form already has it. */
export function fromReady(
  ready: Pick<ReadyQuestion, 'id' | 'kind' | 'label'> &
    Partial<Pick<ReadyQuestion, 'patch' | 'required'>>,
  sectionId: string,
  id: string = ready.id,
): StaffFormQuestion {
  const shape = KINDS[ready.kind].shape();
  return {
    id,
    sectionId,
    label: { ...ready.label },
    required: ready.required ?? false,
    ...shape,
    ...structuredClone(ready.patch ?? {}),
    presentation: {
      ...shape.presentation,
      ...(ready.patch?.presentation ?? {}),
    },
  };
}
