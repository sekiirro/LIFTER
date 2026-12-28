import { notFound } from 'next/navigation';
import { isShowcaseEnabled } from '../../../../lib/design/showcase';

/** Every state of the Exercise Library, one press away. Dev only: 404 unless LIFTER_SHOWCASE=1. */
const at = (scene: string, q = '') =>
  `/showcase/exercise-library/${scene}/exercise-library${q}`;
const LINKS: [string, [string, string][]][] = [
  [
    'The page',
    [
      ['Library', at('seed')],
      ['Numbers', at('seed', '?show=numbers')],
      ['One exercise', at('seed', '?exercise=cable-lateral-raise')],
      ['One muscle', at('seed', '?muscle=lats')],
      ['A search', at('seed', '?q=صدر علوي')],
      ['A misspelled search', at('seed', '?q=latral raise')],
      ['To settle', at('seed', '?show=settle')],
      ['New exercise', at('seed', '?show=new')],
    ],
  ],
  [
    'Other people',
    [
      ['Workspace', at('seed', '?workspace=ws-nile')],
      [
        'A value of its own',
        at('seed', '?workspace=ws-nile&exercise=dumbbell-lateral-raise'),
      ],
      ['Coach', at('coach')],
    ],
  ],
  [
    'When things go wrong',
    [
      ['Saving fails once', at('failing', '?show=numbers')],
      ['Someone else changed it', at('conflict', '?show=numbers')],
      ['Slow connection', at('slow')],
      ['Loading fails once', at('down')],
      ['Address that leads nowhere', at('seed', '?exercise=nope')],
    ],
  ],
  [
    'Other amounts of data',
    [
      ['Empty', at('empty')],
      ['One exercise', at('one')],
      ['1,000 exercises', at('thousand')],
      ['Worst case names and numbers', at('worst')],
      [
        'Worst case, one exercise',
        at('worst', '?exercise=seated-dumbbell-lateral-raise'),
      ],
    ],
  ],
];
export default function Page() {
  if (!isShowcaseEnabled(process.env)) notFound();
  return (
    <main
      style={{
        maxInlineSize: 760,
        marginInline: 'auto',
        padding: '56px 24px',
        font: '400 17px/28px var(--font-sans)',
        color: 'var(--label)',
      }}
    >
      <h1 style={{ font: '700 32px/40px var(--font-sans)', margin: 0 }}>
        Exercise Library, every state
      </h1>
      {LINKS.map(([title, links]) => (
        <section key={title} style={{ marginBlockStart: 32 }}>
          <h2 style={{ font: '600 17px/28px var(--font-sans)', margin: 0 }}>
            {title}
          </h2>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {links.map(([name, href]) => (
              <li key={href}>
                <a
                  href={href}
                  style={{
                    color: 'var(--tint-text)',
                    display: 'inline-block',
                    paddingBlock: 6,
                  }}
                >
                  {name}
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
