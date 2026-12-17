/**
 * Workspace feature registry (P5-5, prompt3 §14, policy draft PC-FEAT-1). Typed, closed list.
 *
 * Rules encoded here:
 *  - A feature switch can only RESTRICT a workspace: turning a feature on never grants a capability
 *    beyond the role matrix in lib/auth/capabilities.ts (`restricts` lists what it gates).
 *  - Authentication, tenancy, RLS, audit, money integrity and security controls are not features
 *    and are deliberately absent — they can never be switched off.
 *  - Feature-specific entry points guard new use; shared `coaching_work` stays enabled. Turning a
 *    feature off hides and blocks only that feature's actions; it deletes no data.
 *  - `requires` lists features that must stay on for this one to work (turning them off turns this
 *    one off too — the UI states the consequence before saving).
 */
import type { Capability } from '../auth/capabilities';

export type FeatureGroup = 'sales' | 'money' | 'coaching' | 'client';

export type FeatureId =
  | 'registration_links'
  | 'installments'
  | 'freezes'
  | 'refunds'
  | 'intake_forms'
  | 'nutrition_planner'
  | 'workout_planner'
  | 'check_ins'
  | 'progress_tracking'
  | 'leaderboard'
  | 'client_tours';

export type FeatureDefinition = {
  id: FeatureId;
  group: FeatureGroup;
  /** Capabilities this switch can gate (never adds any). */
  restricts: readonly Capability[];
  requires: readonly FeatureId[];
  defaultOn: true;
  copy: {
    en: { name: string; body: string; whenOff: string };
    ar: { name: string; body: string; whenOff: string };
  };
};

export const FEATURE_GROUPS: readonly FeatureGroup[] = [
  'sales',
  'money',
  'coaching',
  'client',
];

/** Runtime guards by feature; planner/check-in actions stay separate from shared capabilities. */
export const FEATURE_GUARDED_ENTRY_POINTS: Readonly<
  Record<FeatureId, readonly string[]>
> = {
  registration_links: [
    'issue_registration_link',
    'issue_registration_link_once',
    'registration_link_open',
  ],
  installments: [
    'configure_installment_schedule RPCs (configure_installment_schedule capability)',
  ],
  freezes: ['subscription_freeze_operation'],
  refunds: ['record_refund'],
  intake_forms: [
    'workspace form authoring RPCs',
    'form assignment RPCs',
    'form answer read RPCs',
  ],
  nutrition_planner: [
    'plan_roots',
    'plan_drafts',
    'plan_revisions',
    'plan_deliveries where plan_kind = nutrition',
  ],
  workout_planner: [
    'plan_roots',
    'plan_drafts',
    'plan_revisions',
    'plan_deliveries where plan_kind = workout',
  ],
  check_ins: ['form_assignment_policies where trigger_kind = weekly_checkin'],
  progress_tracking: [
    'f23_client_progress_visible',
    'progress_measurements writes',
  ],
  leaderboard: ['f24_current_view', 'leaderboard_publications writes'],
  client_tours: [],
};

export const FEATURES: readonly FeatureDefinition[] = [
  {
    id: 'registration_links',
    group: 'sales',
    restricts: ['generate_registration_link'],
    requires: [],
    defaultOn: true,
    copy: {
      en: {
        name: 'Registration links',
        body: 'Staff send sign-up links tied to a package and price.',
        whenOff:
          'Existing links stop accepting sign-ups. Clients who already joined keep their accounts.',
      },
      ar: {
        name: 'لينكات التسجيل',
        body: 'الفريق يبعت لينكات تسجيل مربوطة بباقة وسعر.',
        whenOff:
          'اللينكات الموجودة هتبطّل تقبل تسجيل. العملاء اللي سجّلوا قبل كده حساباتهم زي ما هي.',
      },
    },
  },
  {
    id: 'installments',
    group: 'money',
    restricts: ['configure_installment_schedule'],
    requires: ['registration_links'],
    defaultOn: true,
    copy: {
      en: {
        name: 'Installment plans',
        body: 'Split a package price into scheduled payments.',
        whenOff:
          'No new installment plans. Existing schedules and their payments stay as they are.',
      },
      ar: {
        name: 'التقسيط',
        body: 'تقسيم سعر الباقة على دفعات بمواعيد.',
        whenOff: 'مفيش خطط تقسيط جديدة. الأقساط الموجودة ودفعاتها زي ما هي.',
      },
    },
  },
  {
    id: 'freezes',
    group: 'money',
    restricts: ['manage_freeze'],
    requires: [],
    defaultOn: true,
    copy: {
      en: {
        name: 'Subscription freezes',
        body: 'Pause a subscription and extend its end date.',
        whenOff:
          'No new freezes. Active freezes run to their end; history stays.',
      },
      ar: {
        name: 'تجميد الاشتراك',
        body: 'إيقاف الاشتراك مؤقتًا ومدّ تاريخ نهايته.',
        whenOff: 'مفيش تجميد جديد. التجميد الشغّال يكمّل لآخره، والسجل محفوظ.',
      },
    },
  },
  {
    id: 'refunds',
    group: 'money',
    restricts: ['record_refund'],
    requires: [],
    defaultOn: true,
    copy: {
      en: {
        name: 'Refunds',
        body: 'Record refunds against collected payments.',
        whenOff:
          'No new refunds can be recorded. Recorded refunds stay in reports.',
      },
      ar: {
        name: 'المرتجعات',
        body: 'تسجيل مرتجعات على الدفعات اللي اتحصّلت.',
        whenOff:
          'مش هينفع تسجيل مرتجعات جديدة. المرتجعات المسجّلة فاضلة في التقارير.',
      },
    },
  },
  {
    id: 'intake_forms',
    group: 'coaching',
    restricts: ['author_forms', 'assign_intake_form'],
    requires: [],
    defaultOn: true,
    copy: {
      en: {
        name: 'Forms',
        body: 'Build intake and check-in forms and assign them to clients.',
        whenOff:
          'No new forms or assignments. Submitted answers stay readable.',
      },
      ar: {
        name: 'الاستمارات',
        body: 'عمل استمارات للبداية والمتابعة وإرسالها للعملاء.',
        whenOff: 'مفيش استمارات أو إرسال جديد. الإجابات المتسجّلة تفضل متاحة.',
      },
    },
  },
  {
    id: 'nutrition_planner',
    group: 'coaching',
    restricts: [],
    requires: [],
    defaultOn: true,
    copy: {
      en: {
        name: 'Nutrition planner',
        body: 'Trainers write and publish nutrition plans.',
        whenOff:
          'Trainers can’t publish new nutrition plans. Clients keep their current plan.',
      },
      ar: {
        name: 'خطط التغذية',
        body: 'المدربين يكتبوا وينشروا خطط التغذية.',
        whenOff:
          'المدربين مش هيقدروا ينشروا خطط تغذية جديدة. العملاء خطتهم الحالية معاهم.',
      },
    },
  },
  {
    id: 'workout_planner',
    group: 'coaching',
    restricts: [],
    requires: [],
    defaultOn: true,
    copy: {
      en: {
        name: 'Workout planner',
        body: 'Trainers write and publish workout programs.',
        whenOff:
          'Trainers can’t publish new programs. Clients keep their current program.',
      },
      ar: {
        name: 'برامج التمرين',
        body: 'المدربين يكتبوا وينشروا برامج التمرين.',
        whenOff:
          'المدربين مش هيقدروا ينشروا برامج جديدة. العملاء برنامجهم الحالي معاهم.',
      },
    },
  },
  {
    id: 'check_ins',
    group: 'coaching',
    restricts: [],
    requires: ['intake_forms'],
    defaultOn: true,
    copy: {
      en: {
        name: 'Weekly check-ins',
        body: 'Clients submit weekly check-ins for trainer review.',
        whenOff:
          'Clients stop getting new check-ins. Past check-ins and reviews stay.',
      },
      ar: {
        name: 'المتابعة الأسبوعية',
        body: 'العملاء يبعتوا متابعة كل أسبوع والمدرب يراجعها.',
        whenOff:
          'العملاء مش هيوصلهم متابعات جديدة. المتابعات والمراجعات القديمة محفوظة.',
      },
    },
  },
  {
    id: 'progress_tracking',
    group: 'client',
    restricts: [],
    requires: [],
    defaultOn: true,
    copy: {
      en: {
        name: 'Progress tracking',
        body: 'Clients log measurements and see their progress.',
        whenOff: 'Logging is hidden. Logged measurements stay.',
      },
      ar: {
        name: 'متابعة التقدّم',
        body: 'العملاء يسجّلوا قياساتهم ويشوفوا تقدّمهم.',
        whenOff: 'التسجيل بيختفي. القياسات المتسجّلة محفوظة.',
      },
    },
  },
  {
    id: 'leaderboard',
    group: 'client',
    restricts: [],
    requires: ['progress_tracking'],
    defaultOn: true,
    copy: {
      en: {
        name: 'Leaderboard',
        body: 'A workspace ranking clients can opt into.',
        whenOff: 'The leaderboard is hidden from clients and staff.',
      },
      ar: {
        name: 'لوحة الترتيب',
        body: 'ترتيب للعملاء جوه مساحة العمل لو حبّوا يشاركوا.',
        whenOff: 'لوحة الترتيب بتختفي عن العملاء والفريق.',
      },
    },
  },
  {
    id: 'client_tours',
    group: 'client',
    restricts: [],
    requires: [],
    defaultOn: true,
    copy: {
      en: {
        name: 'Product tours and What’s new',
        body: 'Guided tours and release announcements in the client portal.',
        whenOff: 'Clients stop seeing tours and announcements.',
      },
      ar: {
        name: 'الجولات والجديد',
        body: 'جولات تعريفية وإعلانات التحديثات في بوابة العميل.',
        whenOff: 'العملاء مش هيشوفوا جولات أو إعلانات.',
      },
    },
  },
];

export type FeatureState = Record<FeatureId, boolean>;

/** Fail closed only for an explicit off value; missing keys preserve historical defaults. */
export function isFeatureEnabled(
  state: Partial<FeatureState>,
  id: FeatureId,
): boolean {
  return state[id] !== false;
}

export function defaultFeatureState(): FeatureState {
  return Object.fromEntries(
    FEATURES.map((feature) => [feature.id, feature.defaultOn]),
  ) as FeatureState;
}

/** Features that switch off with `id` because they require it (transitively). */
export function dependents(id: FeatureId): FeatureId[] {
  const out = new Set<FeatureId>();
  const visit = (target: FeatureId) => {
    for (const feature of FEATURES)
      if (feature.requires.includes(target) && !out.has(feature.id)) {
        out.add(feature.id);
        visit(feature.id);
      }
  };
  visit(id);
  return [...out];
}

/** Features that must switch on for `id` to work (transitively). */
export function prerequisites(id: FeatureId): FeatureId[] {
  const out = new Set<FeatureId>();
  const visit = (target: FeatureId) => {
    const feature = FEATURES.find((entry) => entry.id === target);
    for (const required of feature?.requires ?? [])
      if (!out.has(required)) {
        out.add(required);
        visit(required);
      }
  };
  visit(id);
  return [...out];
}

/** Apply one toggle with dependency propagation; returns the new state. */
export function toggleFeature(
  state: FeatureState,
  id: FeatureId,
  on: boolean,
): FeatureState {
  const next = { ...state, [id]: on };
  for (const other of on ? prerequisites(id) : dependents(id)) next[other] = on;
  return next;
}
