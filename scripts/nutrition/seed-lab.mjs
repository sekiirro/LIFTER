#!/usr/bin/env node
/**
 * Idempotent synthetic data seeder for Nutrition Lab (local Lab databases only).
 *
 * Hard guard: writes only to a local container that is named in TARGETS and bound to its own port.
 *
 * HOLD COMPLIANCE:
 *   Reads ONLY the 12 fixture slugs defined in `scripts/nutrition/fixtures/foods.json`
 *   and NEVER inserts, updates, or deletes any food row. To swap food choices later,
 *   update the `FIXTURE_FOOD_SLUGS` mapping below and re-run.
 *
 * Seeds 4 approved clients of workspace `1e3577c0-c6c0-47fa-82c5-c1331fbe5b14`
 * (coach `s89_coach_01` = `575f6dac-3a6c-432b-9b98-4090711a6f41`):
 *   1. Complete man on a cut (published single-day plan incl. trainingOnly meal + draft edit)
 *   2. Complete woman (empty single-day plan using neutral "Every day / كل يوم")
 *   3. Gaining client (7-day cycle plan with training/rest day types)
 *   4. Client with several missing intake answers (long day: 8 meals, 12+ foods)
 *
 * Usage:
 *   node scripts/nutrition/seed-lab.mjs [--target nutri|lab|clone]
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/* Local databases only, each by its own container and port. A hosted database cannot be named here. */
const TARGETS = {
  nutri: { port: '28461', container: 'supabase_db_lifter-stack-nutri' },
  lab: { port: '26461', container: 'supabase_db_lifter-stack-lab' },
  clone: { port: '30501', container: 'lifter-nlb-db' },
};
const asked = process.argv.indexOf('--target');
const target = TARGETS[asked > 0 ? process.argv[asked + 1] : 'nutri'];
if (!target)
  throw new Error(`--target must be one of ${Object.keys(TARGETS).join(', ')}`);
const ALLOWED_PORT = target.port;
const CONTAINER_NAME = target.container;
const WORKSPACE_ID = '1e3577c0-c6c0-47fa-82c5-c1331fbe5b14';
const COACH_ID = '575f6dac-3a6c-432b-9b98-4090711a6f41'; // p9-s89-coach-01@example.test
const LAB_INTAKE_FORM_ID = '11111111-2222-4333-8444-000000000099';
const MASTER_TEMPLATE_FORM_ID = 'e3155759-ddd2-42e4-a723-8ed97507aa20';

// Swap food choices here once the owner approves the full catalogue.
const FIXTURE_FOOD_SLUGS = {
  chickenRaw: 'chicken-breast-raw',
  chickenRoast: 'chicken-breast-roasted',
  egg: 'egg-whole-raw',
  tilapia: 'tilapia-raw',
  mozzarella: 'cheese-mozzarella',
  yogurt: 'yogurt-plain',
  oats: 'oats-dry',
  rice: 'rice-egyptian-dry',
  banana: 'banana',
  oliveOil: 'oil-olive',
  almonds: 'almonds',
  whiteCheese: 'cheese-white-full',
};

// Existing approved clients with eligible subscriptions and no prior nutrition plans.
const SEEDED_CLIENTS = {
  cutMan: 'a6219d6a-c28d-492f-8419-498ff80ceddb', // إياد سامي إبراهيم
  completeWoman: '2d73383d-aeaa-4d8c-bddb-5203c96735a2', // لارا حسني محمد
  gainingMan: 'b170e4db-ee87-4386-b69a-9174ec910263', // سيف أحمد رجب
  partialAnswers: '403d79b5-57dd-44de-83c1-3dd02843c43c', // فرح تامر سعيد
};

// Deterministic UUIDv4-valid IDs for idempotency.
const IDS = {
  intakeAssignment: {
    cutMan: '11111111-2222-4333-8444-000000000101',
    completeWoman: '11111111-2222-4333-8444-000000000102',
    gainingMan: '11111111-2222-4333-8444-000000000103',
    partialAnswers: '11111111-2222-4333-8444-000000000104',
  },
  opCreate: {
    cutMan: '11111111-2222-4333-8444-000000000201',
    completeWoman: '11111111-2222-4333-8444-000000000202',
    gainingMan: '11111111-2222-4333-8444-000000000203',
    partialAnswers: '11111111-2222-4333-8444-000000000204',
  },
  opPublishCut: '11111111-2222-4333-8444-000000000301',
  opDraftCut: '11111111-2222-4333-8444-000000000302',
  // Item/alt UUIDv4s (required lowercase UUIDv4 by validateNutritionDocument)
  item: (n) => `11111111-3333-4444-8555-${String(n).padStart(12, '0')}`,
};

function parsePort(argv) {
  if (asked > 0) return ALLOWED_PORT;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--port' && argv[i + 1]) return String(argv[i + 1]);
  }
  if (process.env.DATABASE_URL) {
    try {
      const u = new URL(process.env.DATABASE_URL);
      if (u.port) return u.port;
    } catch {
      // fall through
    }
  }
  if (process.env.PGPORT) return String(process.env.PGPORT);
  const envPath = resolve(process.cwd(), '.env.local');
  if (existsSync(envPath)) {
    const envText = readFileSync(envPath, 'utf8');
    const apiMatch = /^(?:NEXT_PUBLIC_)?SUPABASE_URL=(.+)$/m.exec(envText);
    if (apiMatch && apiMatch[1].includes('28460')) return ALLOWED_PORT;
  }
  return null;
}

function runPsql(sql) {
  return execFileSync(
    'docker',
    [
      'exec',
      '-i',
      CONTAINER_NAME,
      'psql',
      '-U',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
      '-t',
      '-A',
    ],
    {
      input: sql,
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
      stdio: ['pipe', 'pipe', 'pipe'],
    },
  );
}

function sq(value) {
  const json = JSON.stringify(value);
  const tag = `J${Math.abs(json.length)}X${Math.floor(Math.random() * 100000)}`;
  return `$${tag}$${json}$${tag}$::jsonb`;
}

function foodRef(foods, key, labelAr) {
  const f = foods[FIXTURE_FOOD_SLUGS[key]];
  return `ref:${f.id}:${labelAr}`;
}

function makeItem(n, foods, key, grams, note = null, alternatives = []) {
  const f = foods[FIXTURE_FOOD_SLUGS[key]];
  return {
    id: IDS.item(n),
    foodId: f.id,
    foodVersion: f.version,
    quantity: { value: String(grams), unit: { kind: 'basis', value: f.basis } },
    note,
    alternatives,
  };
}

function buildCutManDoc(foods, withDraftEdit) {
  const meals = [
    {
      id: 'cut-m1',
      name: { ar: 'فطار', en: 'Breakfast' },
      note: 'ممكن تضيف خيار وطماطم براحتك',
      recipeUrl: null,
      items: [
        makeItem(1, foods, 'egg', 150, 'مسلوق أو أومليت'),
        makeItem(2, foods, 'oats', 50),
        makeItem(3, foods, 'banana', 100),
      ],
    },
    {
      id: 'cut-m2',
      name: { ar: 'غدا', en: 'Lunch' },
      note: null,
      recipeUrl: null,
      items: [
        makeItem(
          4,
          foods,
          'chickenRoast',
          withDraftEdit ? 180 : 150,
          'وزن بعد الشوي',
        ),
        makeItem(5, foods, 'rice', 70, 'وزن قبل السلق'),
        makeItem(6, foods, 'oliveOil', 10),
      ],
    },
    {
      id: 'cut-m3',
      name: { ar: 'وجبة بعد التمرين', en: 'Post-workout meal' },
      note: 'في أيام التمرين بس',
      recipeUrl: null,
      trainingOnly: true,
      items: [
        makeItem(7, foods, 'yogurt', 210),
        makeItem(8, foods, 'banana', 100),
      ],
    },
    {
      id: 'cut-m4',
      name: { ar: 'عشا', en: 'Dinner' },
      note: null,
      recipeUrl: null,
      items: [
        makeItem(9, foods, 'whiteCheese', 60),
        makeItem(10, foods, 'almonds', 20),
      ],
    },
  ];
  return {
    schemaVersion: 1,
    structure: 'single_day',
    implicitDayTypeId: 'dt-every',
    dayTypes: [
      {
        id: 'dt-every',
        name: { ar: 'كل يوم', en: 'Every day' },
        trainingDay: false,
        targets: { kcal: '2050', protein: '165', carbs: '190', fat: '65' },
      },
    ],
    meals,
    title: { ar: 'خطة تنشيف متوازنة', en: 'Balanced Cut Plan' },
    notes: withDraftEdit
      ? 'تعديل المسودة: زودنا الفراخ في الغدا 30 جم.'
      : 'اشرب 3 لتر مية يوميًا والتزم بمواعيد الوجبات.',
  };
}

function buildEmptyWomanDoc() {
  return {
    schemaVersion: 1,
    structure: 'single_day',
    implicitDayTypeId: 'dt-every',
    dayTypes: [
      {
        id: 'dt-every',
        name: { ar: 'كل يوم', en: 'Every day' },
        trainingDay: false,
        targets: null,
      },
    ],
    meals: [],
    title: null,
    notes: null,
  };
}

function buildGainingCycleDoc(foods) {
  let seq = 100;
  const days = [];
  for (let d = 0; d < 7; d++) {
    const isTraining = d !== 2 && d !== 6;
    days.push({
      dayIndex: d,
      dayTypeId: isTraining ? 'dt-train' : 'dt-rest',
      meals: [
        {
          id: `gain-d${d}-m1`,
          name: { ar: 'فطار', en: 'Breakfast' },
          note: null,
          recipeUrl: null,
          items: [
            makeItem(++seq, foods, 'oats', isTraining ? 90 : 70),
            makeItem(++seq, foods, 'egg', 200),
            makeItem(++seq, foods, 'banana', 120),
          ],
        },
        {
          id: `gain-d${d}-m2`,
          name: { ar: 'غدا', en: 'Lunch' },
          note: null,
          recipeUrl: null,
          items: [
            makeItem(++seq, foods, 'chickenRaw', 220),
            makeItem(++seq, foods, 'rice', isTraining ? 120 : 80),
            makeItem(++seq, foods, 'oliveOil', 10),
          ],
        },
        {
          id: `gain-d${d}-m3`,
          name: { ar: 'عشا', en: 'Dinner' },
          note: null,
          recipeUrl: null,
          items: [
            makeItem(
              ++seq,
              foods,
              d % 2 === 0 ? 'tilapia' : 'whiteCheese',
              d % 2 === 0 ? 220 : 80,
            ),
            makeItem(++seq, foods, 'yogurt', 210),
            makeItem(++seq, foods, 'almonds', 30),
          ],
        },
      ],
    });
  }
  return {
    schemaVersion: 1,
    structure: 'cycle',
    dayTypes: [
      {
        id: 'dt-train',
        name: { ar: 'يوم تمرين', en: 'Training day' },
        trainingDay: true,
        targets: { kcal: '3100', protein: '185', carbs: '390', fat: '85' },
      },
      {
        id: 'dt-rest',
        name: { ar: 'يوم راحة', en: 'Rest day' },
        trainingDay: false,
        targets: { kcal: '2700', protein: '180', carbs: '290', fat: '85' },
      },
    ],
    days,
    title: { ar: 'دورة تضخيم 7 أيام', en: '7-Day Lean Gain Cycle' },
    notes: 'زود الكارب في أيام التمرين حسب الأداء في الجيم.',
  };
}

function buildLongDayDoc(foods) {
  let seq = 400;
  const defs = [
    [
      'فطار بدري',
      'Early breakfast',
      [
        ['egg', 100],
        ['whiteCheese', 40],
      ],
    ],
    [
      'فطار تاني',
      'Second breakfast',
      [
        ['oats', 50],
        ['banana', 100],
      ],
    ],
    [
      'سناك صباحي',
      'Mid-morning snack',
      [
        ['almonds', 20],
        ['yogurt', 105],
      ],
    ],
    [
      'غدا',
      'Lunch',
      [
        ['chickenRoast', 150],
        ['rice', 80],
      ],
    ],
    ['قبل التمرين', 'Pre-workout', [['banana', 100]]],
    [
      'بعد التمرين',
      'Post-workout',
      [
        ['yogurt', 210],
        ['oats', 40],
      ],
    ],
    [
      'عشا',
      'Dinner',
      [
        ['tilapia', 180],
        ['oliveOil', 10],
      ],
    ],
    [
      'قبل النوم',
      'Before bed',
      [
        ['mozzarella', 30],
        ['almonds', 15],
      ],
    ],
  ];
  const meals = defs.map(([ar, en, items], idx) => ({
    id: `long-m${idx + 1}`,
    name: { ar, en },
    note: idx === 5 ? 'لأيام التمرين بس' : null,
    recipeUrl: null,
    ...(idx === 5 ? { trainingOnly: true } : {}),
    items: items.map(([k, g]) => makeItem(++seq, foods, k, g)),
  }));
  return {
    schemaVersion: 1,
    structure: 'single_day',
    implicitDayTypeId: 'dt-every',
    dayTypes: [
      {
        id: 'dt-every',
        name: { ar: 'كل يوم', en: 'Every day' },
        trainingDay: false,
        targets: { kcal: '2350', protein: '175', carbs: '220', fat: '80' },
      },
    ],
    meals,
    title: { ar: 'يوم طويل — 8 وجبات', en: 'Long Day — 8 Meals' },
    notes: 'تقسيم الوجبات على 8 وجبات خفيفة عشان الشهية والشغل.',
  };
}

function main() {
  const port = parsePort(process.argv.slice(2));
  if (port !== ALLOWED_PORT) {
    throw new Error(
      `Refusing to run: target port must be ${ALLOWED_PORT}, got ${port ?? 'unknown'}.`,
    );
  }
  const portCheck = execFileSync(
    'docker',
    ['port', CONTAINER_NAME, '5432/tcp'],
    { encoding: 'utf8' },
  ).trim();
  if (!portCheck.includes(`:${ALLOWED_PORT}`)) {
    throw new Error(
      `Refusing to run: container ${CONTAINER_NAME} is not bound to port ${ALLOWED_PORT} (got "${portCheck}").`,
    );
  }

  // Load the 12 fixture foods read-only (never touch or modify food rows).
  const slugs = Object.values(FIXTURE_FOOD_SLUGS);
  const slugList = slugs.map((s) => `'${s}'`).join(',');
  const foodRows = runPsql(`
    SELECT jsonb_agg(jsonb_build_object(
      'slug', d.slug,
      'id', f.id,
      'version', f.current_version,
      'basis', v.basis
    ))::text
    FROM public.food_catalogue_details d
    JOIN public.foods f ON f.id = d.food_id
    JOIN public.food_versions v ON v.food_id = f.id AND v.version = f.current_version
    WHERE d.slug IN (${slugList});
  `).trim();

  const parsedFoods = JSON.parse(foodRows || '[]');
  const foods = {};
  for (const row of parsedFoods) foods[row.slug] = row;
  for (const slug of slugs) {
    if (!foods[slug]) {
      throw new Error(
        `Missing fixture food slug "${slug}" in disposable DB. Import scripts/nutrition/fixtures/foods.json first.`,
      );
    }
  }

  // Fetch the master intake version_snapshot & active terms policy version for this workspace.
  const termsPolicyVersion = runPsql(`
    SELECT fv.terms_policy_version
    FROM public.form_versions fv
    WHERE fv.workspace_id = '${WORKSPACE_ID}'
      AND fv.status = 'published'
    LIMIT 1;
  `).trim();
  if (!termsPolicyVersion) {
    throw new Error(
      'Could not resolve a published terms_policy_version for workspace.',
    );
  }

  const snapshotRaw = runPsql(`
    SELECT fv.definition::text
    FROM public.form_versions fv
    WHERE fv.form_id = '${MASTER_TEMPLATE_FORM_ID}'
    ORDER BY fv.version_number DESC
    LIMIT 1;
  `).trim();
  if (!snapshotRaw) {
    throw new Error('Master intake template form definition not found.');
  }
  const rawSnapshot = JSON.parse(snapshotRaw);
  // Upgrade N09 -> N09.liked + N09.disliked so tagInput food refs pass snapshot key checks.
  const upgradedQuestions = [];
  for (const q of rawSnapshot.questions ?? []) {
    if (q.id === 'N09') {
      upgradedQuestions.push({
        id: 'N09.liked',
        type: 'shortText',
        required: false,
        label: { ar: 'الأكلات اللي بتحبها', en: 'Liked foods' },
        presentation: {
          renderer: 'tagInput',
          autocompleteSource: 'foods',
          tone: 'positive',
          pairRole: 'liked',
          pairKey: 'N09',
          allowCustom: true,
        },
      });
      upgradedQuestions.push({
        id: 'N09.disliked',
        type: 'shortText',
        required: false,
        label: { ar: 'الأكلات اللي مش بتحبها', en: 'Disliked foods' },
        presentation: {
          renderer: 'tagInput',
          autocompleteSource: 'foods',
          tone: 'negative',
          pairRole: 'disliked',
          pairKey: 'N09',
          allowCustom: true,
        },
      });
    } else {
      upgradedQuestions.push(q);
    }
  }
  const masterSnapshot = { ...rawSnapshot, questions: upgradedQuestions };

  // Synthetic Egyptian Arabic master-intake answers referencing real fixture food IDs.
  const intakeEntries = [
    {
      clientId: SEEDED_CLIENTS.cutMan,
      assignmentId: IDS.intakeAssignment.cutMan,
      submittedAt: '2026-12-20T10:00:00.000Z',
      goalType: 'fat_loss',
      answers: {
        B02: 29,
        B03: false,
        B04: 88.5,
        B05: 'مهندس برمجيات - شغل مكتبي معظم اليوم',
        B06: 'male',
        N01: 'cut',
        N02: 178,
        N03: 'light',
        N04: false,
        N05: false,
        N06: 'بصحى الساعة 8 بفطر فول وعيش، الغدا متأخر في الشغل الساعة 4، والعشا خفيف بالليل.',
        'N07.meal_count': '4',
        'N07.training_timing': 'meal-2',
        N08: 'medium',
        'N08.foods': ['medium:eggs', 'medium:chicken', 'medium:fish'],
        'N09.liked': [
          foodRef(foods, 'chickenRoast', 'صدور فراخ مشوية'),
          foodRef(foods, 'rice', 'رز'),
          foodRef(foods, 'banana', 'موز'),
        ],
        'N09.disliked': [foodRef(foods, 'whiteCheese', 'جبنة بيضا')],
        N10: 'raw',
        N11: 6,
        N12: 'male-22',
        T01: 'cutting',
        T03: '4',
        T04: 60,
        T05: 'بجري خفيف يوم الجمعة',
      },
    },
    {
      clientId: SEEDED_CLIENTS.completeWoman,
      assignmentId: IDS.intakeAssignment.completeWoman,
      submittedAt: '2026-12-21T09:30:00.000Z',
      goalType: 'maintenance',
      answers: {
        B02: 26,
        B03: { value: true, detail: 'غدة درقية خفيفة ومظبطاها مع الدكتور' },
        B04: 62,
        B05: 'دكتورة أسنان',
        B06: 'female',
        N01: 'recomposition',
        N02: 164,
        N03: 'moderate',
        N04: { value: true, detail: 'حساسية خفيفة من المكسرات النيئة' },
        N05: false,
        N06: 'بفطر زبادي وفاكهة قبل العيادة، باكل وجبة رئيسية الساعة 3، وسناك خفيف الساعة 7.',
        'N07.meal_count': '3',
        'N07.training_timing': 'meal-2',
        N08: 'high',
        'N08.foods': ['high:salmon', 'high:smoked-turkey', 'high:steak'],
        'N09.liked': [
          foodRef(foods, 'yogurt', 'زبادي'),
          foodRef(foods, 'oats', 'شوفان'),
          foodRef(foods, 'tilapia', 'بلطي'),
        ],
        'N09.disliked': [foodRef(foods, 'almonds', 'لوز')],
        N10: 'cooked',
        N11: 4,
        N12: 'female-25',
        T01: 'recomposition',
        T03: '4',
        T04: 50,
        T05: false,
      },
    },
    {
      clientId: SEEDED_CLIENTS.gainingMan,
      assignmentId: IDS.intakeAssignment.gainingMan,
      submittedAt: '2026-12-21T15:00:00.000Z',
      goalType: 'muscle_gain',
      answers: {
        B02: 23,
        B03: false,
        B04: 69,
        B05: 'طالب جامعي وبيشتغل بارت تايم',
        B06: 'male',
        N01: 'bulk',
        N02: 181,
        N03: 'high',
        N04: false,
        N05: false,
        N06: 'بفطر متأخر وبنسى وجبات في الجامعة، نفسي أزيد عضل بس صعب أخلص أكل كتير.',
        'N07.meal_count': '4',
        'N07.training_timing': 'meal-2',
        N08: 'medium',
        'N08.foods': ['medium:eggs', 'medium:chicken', 'medium:toast'],
        'N09.liked': [
          foodRef(foods, 'oats', 'شوفان'),
          foodRef(foods, 'chickenRaw', 'صدور فراخ'),
          foodRef(foods, 'oliveOil', 'زيت زيتون'),
        ],
        'N09.disliked': [foodRef(foods, 'mozzarella', 'جبنة موتزاريلا')],
        N10: 'raw',
        N11: 8,
        N12: 'male-12',
        T01: 'muscle_gain',
        T03: '5',
        T04: 75,
        T05: 'بلعب كورة مرة في الأسبوع',
      },
    },
    {
      clientId: SEEDED_CLIENTS.partialAnswers,
      assignmentId: IDS.intakeAssignment.partialAnswers,
      submittedAt: '2026-12-22T11:00:00.000Z',
      goalType: 'fat_loss',
      answers: {
        B04: 74,
        B06: 'female',
        N02: 168,
        'N07.meal_count': '5',
        'N09.liked': [foodRef(foods, 'banana', 'موز')],
        'N09.disliked': [],
        N06: 'يومي مش منتظم وباكل وجبات صغيرة كتير على مدار اليوم.',
        T01: 'cutting',
      },
    },
  ];

  // Build idempotent SQL transaction.
  const lines = ['BEGIN;'];

  // 0. Ensure a dedicated published master-intake form exists in this workspace
  // (leaves existing S89 Onboarding form completely untouched).
  lines.push(`
    INSERT INTO public.forms (id, workspace_id, name)
    VALUES (
      '${LAB_INTAKE_FORM_ID}'::uuid,
      '${WORKSPACE_ID}'::uuid,
      'Nutrition Lab Master Intake'
    ) ON CONFLICT (workspace_id, id) DO NOTHING;

    INSERT INTO public.form_versions (
      workspace_id, form_id, version_number, terms_policy_version,
      policy_kind, definition, status, published_at
    ) VALUES (
      '${WORKSPACE_ID}'::uuid,
      '${LAB_INTAKE_FORM_ID}'::uuid,
      1,
      '${termsPolicyVersion}',
      'terms',
      ${sq(masterSnapshot)},
      'published',
      '2026-12-20T08:00:00.000Z'::timestamptz
    ) ON CONFLICT (workspace_id, form_id, version_number) DO NOTHING;
  `);

  // 1. Seed master-intake submissions + client_goal_types (idempotent via ON CONFLICT).
  for (const entry of intakeEntries) {
    lines.push(`
      INSERT INTO public.form_assignments (
        id, workspace_id, client_id, form_id, version_number,
        terms_policy_version, policy_kind, version_snapshot,
        occurrence_key
      ) VALUES (
        '${entry.assignmentId}'::uuid,
        '${WORKSPACE_ID}'::uuid,
        '${entry.clientId}'::uuid,
        '${LAB_INTAKE_FORM_ID}'::uuid,
        1,
        '${termsPolicyVersion}',
        'terms',
        ${sq(masterSnapshot)},
        'nutrition-lab-seed:${entry.clientId}'
      ) ON CONFLICT (workspace_id, id) DO NOTHING;

      INSERT INTO public.form_answer_revisions (
        workspace_id, assignment_id, revision, answer_values, created_at
      ) VALUES (
        '${WORKSPACE_ID}'::uuid,
        '${entry.assignmentId}'::uuid,
        1,
        ${sq(entry.answers)},
        '${entry.submittedAt}'::timestamptz
      ) ON CONFLICT (workspace_id, assignment_id, revision) DO NOTHING;

      INSERT INTO app_private.form_submissions (
        workspace_id, assignment_id, revision, submitted_at
      ) VALUES (
        '${WORKSPACE_ID}'::uuid,
        '${entry.assignmentId}'::uuid,
        1,
        '${entry.submittedAt}'::timestamptz
      ) ON CONFLICT (workspace_id, assignment_id) DO NOTHING;

      INSERT INTO public.client_goal_types (
        workspace_id, client_id, goal_type, updated_by, updated_at
      ) VALUES (
        '${WORKSPACE_ID}'::uuid,
        '${entry.clientId}'::uuid,
        '${entry.goalType}',
        '${COACH_ID}'::uuid,
        '${entry.submittedAt}'::timestamptz
      ) ON CONFLICT (workspace_id, client_id) DO UPDATE
        SET goal_type = EXCLUDED.goal_type,
            updated_by = EXCLUDED.updated_by,
            updated_at = EXCLUDED.updated_at;
    `);
  }

  // 2. Create/update plans using the product's own RPCs as s89_coach_01.
  // Check existing plan_roots for these 4 clients so re-runs are 100% idempotent.
  const existingPlansRaw = runPsql(`
    SELECT coalesce(jsonb_object_agg(client_id::text, id::text), '{}'::jsonb)::text
    FROM public.plan_roots
    WHERE workspace_id = '${WORKSPACE_ID}'
      AND plan_kind = 'nutrition'
      AND client_id IN (${Object.values(SEEDED_CLIENTS)
        .map((id) => `'${id}'`)
        .join(',')});
  `).trim();
  const existingPlans = JSON.parse(existingPlansRaw || '{}');

  const cutPublishedDoc = buildCutManDoc(foods, false);
  const cutDraftDoc = buildCutManDoc(foods, true);
  const emptyDoc = buildEmptyWomanDoc();
  const gainingDoc = buildGainingCycleDoc(foods);
  const longDoc = buildLongDayDoc(foods);

  lines.push(`SET LOCAL ROLE authenticated;`);
  lines.push(
    `SELECT set_config('request.jwt.claims', '{"sub":"${COACH_ID}","role":"authenticated"}', true);`,
  );

  // Client 1: cutMan — create -> publish rev 1 -> save draft v2 (later draft edit)
  if (!existingPlans[SEEDED_CLIENTS.cutMan]) {
    lines.push(`
      DO $$
      DECLARE
        v_plan_id uuid;
        v_pub jsonb;
        v_draft bigint;
      BEGIN
        v_plan_id := public.create_plan_draft(
          '${WORKSPACE_ID}'::uuid,
          '${SEEDED_CLIENTS.cutMan}'::uuid,
          'nutrition',
          ${sq(cutPublishedDoc)},
          '${IDS.opCreate.cutMan}'::uuid
        );
        v_pub := public.publish_nutrition_revision(
          v_plan_id, 1, 0, '${IDS.opPublishCut}'::uuid, null
        );
        IF coalesce(v_pub->>'status', '') <> 'ok' THEN
          RAISE NOTICE 'cutMan publish returned: %', v_pub;
        END IF;
        v_draft := public.save_plan_draft(
          v_plan_id, 1, ${sq(cutDraftDoc)}, '${IDS.opDraftCut}'::uuid
        );
      END $$;
    `);
  }

  // Client 2: completeWoman — empty plan
  if (!existingPlans[SEEDED_CLIENTS.completeWoman]) {
    lines.push(`
      SELECT public.create_plan_draft(
        '${WORKSPACE_ID}'::uuid,
        '${SEEDED_CLIENTS.completeWoman}'::uuid,
        'nutrition',
        ${sq(emptyDoc)},
        '${IDS.opCreate.completeWoman}'::uuid
      );
    `);
  }

  // Client 3: gainingMan — 7-day cycle plan
  if (!existingPlans[SEEDED_CLIENTS.gainingMan]) {
    lines.push(`
      SELECT public.create_plan_draft(
        '${WORKSPACE_ID}'::uuid,
        '${SEEDED_CLIENTS.gainingMan}'::uuid,
        'nutrition',
        ${sq(gainingDoc)},
        '${IDS.opCreate.gainingMan}'::uuid
      );
    `);
  }

  // Client 4: partialAnswers — long day (8 meals, 15 foods)
  if (!existingPlans[SEEDED_CLIENTS.partialAnswers]) {
    lines.push(`
      SELECT public.create_plan_draft(
        '${WORKSPACE_ID}'::uuid,
        '${SEEDED_CLIENTS.partialAnswers}'::uuid,
        'nutrition',
        ${sq(longDoc)},
        '${IDS.opCreate.partialAnswers}'::uuid
      );
    `);
  }

  lines.push('COMMIT;');
  runPsql(lines.join('\n'));

  // Print verification summary.
  const verify = runPsql(`
    SELECT jsonb_agg(jsonb_build_object(
      'clientId', c.id,
      'name', c.name,
      'planId', p.id,
      'draftVersion', d.draft_version,
      'publishedRevisions', (SELECT count(*) FROM public.plan_revisions r WHERE r.plan_id = p.id),
      'structure', d.content->>'structure',
      'hasIntake', EXISTS (SELECT 1 FROM app_private.form_submissions s JOIN public.form_assignments a ON a.id=s.assignment_id WHERE a.workspace_id=c.workspace_id AND a.client_id=c.id AND a.occurrence_key='nutrition-lab-seed:'||c.id::text)
    ) ORDER BY c.id)::text
    FROM public.clients c
    LEFT JOIN public.plan_roots p ON p.workspace_id=c.workspace_id AND p.client_id=c.id AND p.plan_kind='nutrition'
    LEFT JOIN public.plan_drafts d ON d.plan_id=p.id
    WHERE c.id IN (${Object.values(SEEDED_CLIENTS)
      .map((id) => `'${id}'`)
      .join(',')});
  `).trim();

  console.log(
    JSON.stringify(
      {
        status: 'ok',
        workspaceId: WORKSPACE_ID,
        coachId: COACH_ID,
        port: Number(port),
        fixtureFoodsUsed: slugs.length,
        clients: JSON.parse(verify || '[]'),
      },
      null,
      2,
    ),
  );
}

try {
  main();
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
}
