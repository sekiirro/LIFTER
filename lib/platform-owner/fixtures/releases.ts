/*
 * Synthetic releases and tours for the Changelog Studio / Tour Builder previews (P10).
 * Never real client data; images are abstract drawings in public/platform-owner/releases.
 */
import type { Block, Bilingual, Release, Tour, TourStep } from '../releases';

const L = (en: string, ar: string): Bilingual => ({ en, ar });
const none = L('', '');

function step(
  id: string,
  path: string,
  anchor: string | null,
  title: Bilingual,
  body: Bilingual,
): TourStep {
  return {
    id,
    path,
    anchor,
    title,
    body,
    placement: 'auto',
    spotlight: anchor !== null,
    waitForClick: false,
    optional: true,
  };
}

export function showcaseTours(): Tour[] {
  return [
    {
      id: 'tour-client-today',
      name: 'Client app: getting around',
      portal: 'client',
      updatedAt: '2026-12-10T09:00:00.000Z',
      steps: [
        step(
          'ts-1',
          '/home',
          null,
          L('Welcome to your new app', 'أهلاً بيك في التطبيق الجديد'),
          L(
            'A quick look at where everything lives.',
            'بصّة سريعة على مكان كل حاجة.',
          ),
        ),
        step(
          'ts-2',
          '/home',
          'tab-workout',
          L('Your workout', 'تمرينك'),
          L(
            'Today’s session and your full plan are here.',
            'تمرين النهارده وخطتك كلها هنا.',
          ),
        ),
        step(
          'ts-3',
          '/home',
          'tab-nutrition',
          L('Your meals', 'أكلك'),
          L(
            'Log meals and see what’s left for today.',
            'سجّل وجباتك وشوف فاضلك قد إيه النهارده.',
          ),
        ),
        step(
          'ts-4',
          '/home',
          'tab-progress',
          L('Your progress', 'تقدّمك'),
          L(
            'Weight, measurements and photos over time.',
            'الوزن والمقاسات والصور مع الوقت.',
          ),
        ),
        step(
          'ts-5',
          '/home',
          'bell',
          L('Updates from your coach', 'تحديثات من الكوتش'),
          L(
            'New plans and replies show up here.',
            'الخطط الجديدة والردود بتظهر هنا.',
          ),
        ),
      ],
    },
    {
      id: 'tour-trainer-priorities',
      name: 'Trainer: priorities',
      portal: 'trainer',
      updatedAt: '2026-12-08T09:00:00.000Z',
      steps: [
        step(
          'tt-1',
          '/priority',
          null,
          L('Priorities, in one list', 'الأولويات في ليستة واحدة'),
          L(
            'Everything that needs you today, most urgent first.',
            'كل حاجة محتاجاك النهارده، الأهم الأول.',
          ),
        ),
      ],
    },
  ];
}

const compare = (id: string): Block => ({
  id,
  type: 'compare',
  before: '/platform-owner/releases/sample-before.svg',
  after: '/platform-owner/releases/sample-after.svg',
  beforeLabel: L('Before', 'قبل'),
  afterLabel: L('After', 'بعد'),
  alt: L('The old and new home screen', 'الشاشة الرئيسية القديمة والجديدة'),
  position: 50,
});

export function showcaseReleases(): Release[] {
  return [
    {
      id: 'rel-client-refresh',
      version: '2.4',
      title: L('A cleaner client app', 'تطبيق العميل بقى أوضح'),
      summary: L(
        'New home, clearer tabs and a short guided tour.',
        'رئيسية جديدة وتابات أوضح وجولة قصيرة.',
      ),
      status: 'published',
      publishAt: '2026-12-10T08:00:00.000Z',
      portals: ['client'],
      contentMode: 'shared',
      screens: [
        {
          id: 'rs-1',
          blocks: [
            {
              id: 'rb-1',
              type: 'heading',
              text: L(
                'Your app got a fresh look',
                'التطبيق بتاعك بقى شكله جديد',
              ),
            },
            {
              id: 'rb-2',
              type: 'text',
              text: L(
                'Drag the handle to compare the old and new home screen.',
                'اسحب العلامة عشان تقارن الرئيسية القديمة بالجديدة.',
              ),
            },
            compare('rb-3'),
            {
              id: 'rb-4',
              type: 'buttons',
              primary: { label: L('Next', 'التالي'), action: { kind: 'next' } },
              secondary: null,
            },
          ],
        },
        {
          id: 'rs-2',
          blocks: [
            {
              id: 'rb-5',
              type: 'heading',
              text: L('What’s new', 'إيه الجديد'),
            },
            {
              id: 'rb-6',
              type: 'highlights',
              items: [
                {
                  id: 'rh-1',
                  icon: 'layout',
                  title: L('One home for today', 'رئيسية واحدة للنهارده'),
                  body: L(
                    'Workout, meals and check-ins together.',
                    'التمرين والأكل والمتابعة مع بعض.',
                  ),
                },
                {
                  id: 'rh-2',
                  icon: 'chart',
                  title: L('Progress at a glance', 'تقدّمك في لمحة'),
                  body: L(
                    'Trends instead of raw numbers.',
                    'اتجاهات بدل أرقام ناشفة.',
                  ),
                },
                {
                  id: 'rh-3',
                  icon: 'bell',
                  title: L('Quieter notifications', 'إشعارات أهدى'),
                  body: none,
                },
              ],
            },
            {
              id: 'rb-7',
              type: 'buttons',
              primary: {
                label: L('Show me around', 'فرّجني'),
                action: { kind: 'tour', tourId: 'tour-client-today' },
              },
              secondary: {
                label: L('Maybe later', 'بعدين'),
                action: { kind: 'close' },
              },
            },
          ],
        },
      ],
      screensByPortal: {},
      audience: { scope: 'all' },
      presentation: 'modal',
      delivery: 'automatic',
      dismissal: 'once',
      tourIds: ['tour-client-today'],
      template: 'redesign',
      updatedAt: '2026-12-10T08:00:00.000Z',
    },
    {
      id: 'rel-trainer-priorities',
      version: '2.5',
      title: L('Priorities for trainers', 'الأولويات للمدربين'),
      summary: L(
        'Everything that needs a trainer today, in one list.',
        'كل اللي محتاج المدرب النهارده في ليستة واحدة.',
      ),
      status: 'scheduled',
      publishAt: '2027-01-05T07:00:00.000Z',
      portals: ['trainer', 'workspace_owner'],
      contentMode: 'shared',
      screens: [
        {
          id: 'rs-3',
          blocks: [
            { id: 'rb-8', type: 'heading', text: L('Priorities', 'الأولويات') },
            {
              id: 'rb-9',
              type: 'text',
              text: L(
                'Check-ins, requests and expiring packages, sorted by urgency.',
                'المتابعات والطلبات والباكدجات اللي قرّبت تخلص، مترتبين حسب الأهمية.',
              ),
            },
            {
              id: 'rb-10',
              type: 'buttons',
              primary: {
                label: L('Open priorities', 'افتح الأولويات'),
                action: { kind: 'open', path: '/priority' },
              },
              secondary: {
                label: L('Got it', 'تمام'),
                action: { kind: 'close' },
              },
            },
          ],
        },
      ],
      screensByPortal: {},
      audience: {
        scope: 'workspaces',
        workspaceIds: ['ws-showcase-1'],
        labels: { 'ws-showcase-1': 'Sample Studio A' },
      },
      presentation: 'sheet',
      delivery: 'automatic',
      dismissal: 'once',
      tourIds: ['tour-trainer-priorities'],
      template: 'feature',
      updatedAt: '2026-12-12T11:00:00.000Z',
    },
    {
      id: 'rel-payments-note',
      version: '',
      title: L('Payment receipts', 'إيصالات الدفع'),
      summary: none,
      status: 'draft',
      publishAt: null,
      portals: ['workspace_owner'],
      contentMode: 'shared',
      screens: [
        {
          id: 'rs-4',
          blocks: [
            {
              id: 'rb-11',
              type: 'heading',
              text: L(
                'Receipts are now attached to payments',
                'الإيصالات بقت متعلّقة بالمدفوعات',
              ),
            },
            {
              id: 'rb-12',
              type: 'buttons',
              primary: {
                label: L('Got it', 'تمام'),
                action: { kind: 'close' },
              },
              secondary: null,
            },
          ],
        },
      ],
      screensByPortal: {},
      audience: { scope: 'all' },
      presentation: 'spotlight',
      delivery: 'history',
      dismissal: 'once',
      tourIds: [],
      template: 'simple',
      updatedAt: '2026-12-13T15:30:00.000Z',
    },
    {
      id: 'rel-maintenance',
      version: '2.3.1',
      title: L('Planned maintenance', 'صيانة متخطط لها'),
      summary: L(
        'Short downtime on Friday morning.',
        'وقفة قصيرة يوم الجمعة الصبح.',
      ),
      status: 'archived',
      publishAt: '2026-11-20T06:00:00.000Z',
      portals: ['trainer', 'workspace_owner', 'sales', 'client'],
      contentMode: 'shared',
      screens: [
        {
          id: 'rs-5',
          blocks: [
            {
              id: 'rb-13',
              type: 'heading',
              text: L('Planned maintenance', 'صيانة متخطط لها'),
            },
            {
              id: 'rb-14',
              type: 'text',
              text: L(
                'LIFTER will be unavailable on Friday from 06:00 to 06:30 Cairo time.',
                'LIFTER هيبقى واقف يوم الجمعة من 06:00 لـ 06:30 بتوقيت القاهرة.',
              ),
            },
            {
              id: 'rb-15',
              type: 'buttons',
              primary: {
                label: L('I understand', 'فهمت'),
                action: { kind: 'close' },
              },
              secondary: null,
            },
          ],
        },
      ],
      screensByPortal: {},
      audience: { scope: 'all' },
      presentation: 'modal',
      delivery: 'automatic',
      dismissal: 'until_finished',
      tourIds: [],
      template: 'important',
      updatedAt: '2026-11-21T10:00:00.000Z',
    },
  ];
}

export const showcaseReleaseWorkspaces = [
  { id: 'ws-showcase-1', label: 'Sample Studio A' },
  { id: 'ws-showcase-2', label: 'Sample Studio B' },
  { id: 'ws-showcase-3', label: 'Sample Coaching Co.' },
];
