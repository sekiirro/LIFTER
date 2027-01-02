'use client';

/** Today on an invented day: the same page behind a sample server, with a stand-in where the shared review opens. */
import { Check } from 'lucide-react';
import { useState } from 'react';
import { personOf, useToday, useWords } from './ctx';
import type { Item } from './model';
import { Face, Said, Telegram } from './parts';
import { samplePort } from './sample-port';
import { ANSWERS, ANSWERS_ELSE, CASES, type CaseName } from './samples';
import { Sheet } from './Sheets';
import { TodayPage } from './TodayPage';
import { task } from './words';

/** A closing sheet still shows what it was about. */
function useLast<T>(value: T | null): T | null {
  const [last, setLast] = useState(value);
  if (value !== null && value !== last) setLast(value);
  return value ?? last;
}

/** Stand-in for the shared review, so the whole journey can be walked. The real one is not redrawn here. */
function ReviewStandIn({
  item: given,
  onClose,
  onDone,
}: {
  item: Item | null;
  onClose: () => void;
  onDone: (item: Item) => void;
}) {
  const item = useLast(given);
  const { day, l } = useToday();
  const w = useWords();
  const [busy, setBusy] = useState<string | null>(null);
  if (!item) return null;
  return (
    <Sheet
      open={!!given}
      title={personOf(day, item.who).name}
      sub={task(item, l)}
      lead={<Face who={item.who} />}
      onClose={onClose}
      foot={
        <>
          <button
            type="button"
            className="tdy-btn tdy-go"
            disabled={busy === item.id}
            onClick={() => {
              setBusy(item.id);
              setTimeout(() => {
                setBusy(null);
                onDone(item);
              }, 450);
            }}
          >
            <Check aria-hidden />
            {w('mark')}
          </button>
          <Telegram who={item.who} />
        </>
      }
    >
      <p className="tdy-standin">{w('standIn')}</p>
      <div className="tdy-answers">
        {(ANSWERS[item.who] ?? ANSWERS_ELSE).map((x) => (
          <div key={x.q.en}>
            <span>{x.q[l]}</span>
            <Said>{x.a}</Said>
          </div>
        ))}
      </div>
    </Sheet>
  );
}

export function TodayShowcase({ kind }: { kind: CaseName }) {
  const [first] = useState(() => CASES[kind]());
  return <TodayPage first={first} port={samplePort} Review={ReviewStandIn} />;
}
