'use client';

/** Every way of answering, as the thing a client will touch, in its six families. The ones that fit the words come first. */
import { useRef, useState } from 'react';
import { KINDS, type KindId } from '../../lib/forms/engine/kinds';
import { useWords } from './shared/studio';
import { FAMILY, Glyph } from './glyphs';

const GROUPS: { ar: string; en: string; list: readonly KindId[] }[] = [
  { ar: 'اختيار', en: 'Choose', list: ['yesNo', 'one', 'many'] },
  { ar: 'درجة', en: 'Rate', list: ['scale'] },
  { ar: 'وقت', en: 'Time', list: ['duration', 'date'] },
  { ar: 'جسم', en: 'Body', list: ['body'] },
  {
    ar: 'رقم',
    en: 'Number',
    list: ['number', 'days', 'weight', 'measure', 'height'],
  },
  { ar: 'كلام', en: 'Words', list: ['short', 'long', 'tags', 'note'] },
  { ar: 'من حسابه', en: 'From their account', list: ['profile', 'age'] },
];
/** Under "From their account" the rest of the name is already said. */
const SHORT: Partial<Record<KindId, { ar: string; en: string }>> = {
  profile: { ar: 'الاسم', en: 'Name' },
  age: { ar: 'السن', en: 'Age' },
};
const NONE: ReadonlySet<KindId> = new Set();
export function Picker({
  now,
  fits,
  taken = NONE,
  onPick,
  onLook,
}: {
  now?: KindId;
  fits: readonly KindId[];
  /** In the form already, and there is room for one. */
  taken?: ReadonlySet<KindId>;
  onPick: (k: KindId) => void;
  onLook?: (k: KindId | null) => void;
}) {
  const { ar, lang } = useWords();
  const [over, setOver] = useState<KindId | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const best = fits.filter((k) => k !== now).slice(0, 3);
  const look = (k: KindId | null) => {
    setOver(k);
    onLook?.(k);
  };
  const said = over ?? now;
  return (
    <div
      className="fr-pk"
      ref={box}
      role="radiogroup"
      aria-label={ar ? 'العميل هيجاوب إزاي؟' : 'How should clients answer?'}
      onPointerLeave={() => look(null)}
      onKeyDown={(e) => {
        const all = [
          ...(box.current?.querySelectorAll<HTMLElement>(
            '.fr-pk-one:not(:disabled)',
          ) ?? []),
        ];
        const at = all.indexOf(document.activeElement as HTMLElement);
        if (!/^Arrow/.test(e.key) || at < 0) return;
        e.preventDefault();
        e.stopPropagation();
        const r = all[at]!.getBoundingClientRect(),
          cx = r.left + r.width / 2,
          cy = r.top + r.height / 2;
        // The nearest one in that direction, wherever the families break.
        const next = all
          .filter((el) => el !== all[at])
          .map((el) => {
            const b = el.getBoundingClientRect();
            return {
              el,
              dx: b.left + b.width / 2 - cx,
              dy: b.top + b.height / 2 - cy,
            };
          })
          .filter(({ dx, dy }) =>
            e.key === 'ArrowLeft'
              ? dx < -4 && Math.abs(dy) < 30
              : e.key === 'ArrowRight'
                ? dx > 4 && Math.abs(dy) < 30
                : e.key === 'ArrowUp'
                  ? dy < -10
                  : dy > 10,
          )
          .sort(
            (a, b) =>
              Math.hypot(a.dx, a.dy * 1.2) - Math.hypot(b.dx, b.dy * 1.2),
          )[0];
        next?.el.focus();
      }}
    >
      <div className="fr-pk-top">
        <h4 aria-level={2}>
          {ar ? 'العميل هيجاوب إزاي؟' : 'How should clients answer?'}
        </h4>
        {best.length ? (
          <span>
            <small>{ar ? 'تنفع مع كلامك' : 'Fits your words'}</small>
            {best.map((id) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={false}
                className="fr-pk-fit fr-pk-one fr-gl-live"
                data-f={FAMILY[id]}
                onClick={() => onPick(id)}
                onPointerEnter={() => look(id)}
                onFocus={() => look(id)}
              >
                <Glyph kind={id} size={22} />
                {KINDS[id].label[lang]}
              </button>
            ))}
          </span>
        ) : null}
      </div>
      <div className="fr-pk-all">
        {GROUPS.map((g) => (
          <section key={g.en} data-f={FAMILY[g.list[0]!]} aria-label={g[lang]}>
            <h5 aria-level={3}>{g[lang]}</h5>
            <div>
              {g.list.map((id) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={id === now}
                  className="fr-pk-one fr-gl-live"
                  data-f={FAMILY[id]}
                  disabled={taken.has(id)}
                  title={
                    taken.has(id)
                      ? ar
                        ? 'موجود في الاستمارة'
                        : 'Already in this form'
                      : undefined
                  }
                  onClick={() => onPick(id)}
                  onPointerEnter={() => look(id)}
                  onFocus={() => look(id)}
                >
                  <Glyph kind={id} size={34} />
                  <span>{(SHORT[id] ?? KINDS[id].label)[lang]}</span>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
      <p className="fr-pk-say" aria-live="polite">
        {said ? KINDS[said].hint[lang] : '\u00a0'}
      </p>
    </div>
  );
}
