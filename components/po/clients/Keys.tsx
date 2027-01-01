'use client';
import { Keyboard } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useDeckContext } from '../deck/context';
import { Ask, useSay } from './kit';
import type { Tab } from './steps';
import { useKeys } from './vis';

/** Every key this page answers to. The button is always there; ? and H open it: the shell's own keys are in the same list. */
export function KeysSheet({
  where,
  exports = true,
  picks = true,
  own = false,
}: {
  where: Tab | 'list';
  /** The list's file with everybody in it: only named where its button is. */
  exports?: boolean;
  /** Rows can be chosen. */
  picks?: boolean;
  /** Some of these clients are the reader's own, and can be asked for alone. */
  own?: boolean;
}) {
  const deck = useDeckContext();
  const { t, ar } = useSay(),
    [on, setOn] = useState(false),
    [off, setOff] = useState(false);
  useEffect(() => {
    if (deck) return;
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- only the browser knows it
      setOff(localStorage.getItem('clients:keys') === 'off');
    } catch {
      /* Storage blocked: leave shortcuts enabled. */
    }
  }, [deck]);
  const enabled = deck ? deck.single : !off;
  useKeys({
    KeyH: () => setOn(true),
    'S+Slash': () => setOn(true),
    '?': () => setOn(true),
  });
  const always: [string[], string][] =
    where === 'list'
      ? [
          [['S', '/'], t('Search clients', 'دوّر على عميل')],
          [['F'], t('Filter', 'فلتر')],
          [['J', 'K'], t('Move between clients', 'اتنقل بين العملاء')],
          [['Enter'], t('Open the client', 'افتح العميل')],
          ...(own
            ? [
                [
                  ['M'],
                  t('My clients or everyone', 'عملائي أو كل العملاء'),
                ] as [string[], string],
              ]
            : []),
          ...(picks
            ? [
                [['X'], t('Select the client', 'علّم على العميل')] as [
                  string[],
                  string,
                ],
              ]
            : []),
          ...(exports
            ? [[['E'], t('Export', 'تصدير')] as [string[], string]]
            : []),
        ]
      : [
          [['1', '…', '7'], t('Go to a section', 'روح لقسم')],
          [['J'], t('Next client', 'العميل التالي')],
          [['K'], t('Previous client', 'العميل السابق')],
          [['N'], t('Write a note', 'اكتب ملاحظة')],
          [['?'], t('This list', 'القايمة دي')],
          [['U'], t('Back to the list', 'ارجع للقايمة')],
        ];
  const here: [string[], string][] =
    (
      {
        progress: [
          [
            [',', '.'],
            t('Previous or next measurement', 'القياس السابق أو التالي'),
          ],
          [['C'], t('Compare two dates', 'قارن تاريخين')],
          [['B'], t('Period before', 'المدة اللي قبلها')],
          [['A'], t('Add a reading', 'ضيف قراءة')],
          [['E'], t('Correct the last reading', 'صحّح آخر قراءة')],
          [['←', '→'], t('Read each point', 'اقرا كل نقطة')],
        ],
        checkins: [
          [[',', '.'], t('Previous or next week', 'الأسبوع السابق أو التالي')],
          [['R'], t('Mark as reviewed', 'علّم إنها اتراجعت')],
        ],
        subscription: [
          [['R'], t('Record a renewal', 'سجّل تجديد')],
          [['F'], t('Freeze', 'جمّد')],
        ],
        notes: [
          [['S'], t('Search notes', 'دوّر في الملاحظات')],
          [['Ctrl', 'Enter'], t('Save the note', 'احفظ الملاحظة')],
        ],
        overview: [
          [['Enter'], t('Do the first thing waiting', 'اعمل أول حاجة مستنية')],
          [['←', '→'], t('Move through the weeks', 'اتنقل بين الأسابيع')],
        ],
      } as { [k: string]: [string[], string][] }
    )[where] ?? [];
  const shell: [string[], string][] = [
    [
      ['Ctrl', 'K'],
      t('Search every page and gym', 'دوّر في كل الصفحات والجيمات'),
    ],
    [['G'], t('Then a letter: go to a page', 'وبعدها حرف: روح لصفحة')],
    [['W'], t('Choose a gym', 'اختار جيم')],
    [['[', ']'], t('Previous or next gym', 'الجيم السابق أو التالي')],
    [['Ctrl', 'B'], t('Fold the sidebar', 'اطوي القايمة الجانبية')],
  ];
  const row = ([k, l]: [string[], string]) => (
    <div key={l}>
      <dt>{l}</dt>
      <dd dir="ltr">
        {k.map((x) =>
          x === '…' ? <span key={x}>–</span> : <kbd key={x}>{x}</kbd>,
        )}
      </dd>
    </div>
  );
  return (
    <>
      <button
        type="button"
        className="cx-round"
        aria-label={t('Keyboard shortcuts', 'اختصارات الكيبورد')}
        title={`${t('Keyboard shortcuts', 'اختصارات الكيبورد')} (?)`}
        data-keys
        onClick={() => setOn(true)}
      >
        <Keyboard size={18} aria-hidden />
      </button>
      <Ask
        open={on}
        close={() => setOn(false)}
        title={t('Keyboard shortcuts', 'اختصارات الكيبورد')}
        tone="wide"
      >
        <div className="keys">
          {here.length > 0 && <dl>{here.map(row)}</dl>}
          <dl>{always.map(row)}</dl>
          <dl>
            <h3>{t('Everywhere in LIFTER', 'في كل LIFTER')}</h3>
            {shell.map(row)}
          </dl>
        </div>
        <label className="keys-off">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => {
              const next = e.target.checked;
              if (deck) deck.setSingle(next);
              else {
                setOff(!next);
                try {
                  localStorage.setItem('clients:keys', next ? 'on' : 'off');
                } catch {
                  /* Storage blocked: keep the choice for this visit. */
                }
              }
            }}
          />
          <span>
            {t('Letters work as shortcuts', 'الحروف تشتغل كاختصارات')}
            <small>
              {ar
                ? 'بتشتغل بنفس المكان على الكيبورد العربي والإنجليزي، وبتقف وإنت بتكتب.'
                : 'The same places on an Arabic and an English keyboard. They stop while you type.'}
            </small>
          </span>
        </label>
      </Ask>
    </>
  );
}
