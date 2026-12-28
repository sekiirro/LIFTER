'use client';

/** The names of the three levels, each beside a small piece of its own band that takes the name as it is typed. */
import { AlertCircle } from 'lucide-react';
import { useState } from 'react';
import { Both } from './Fields';
import { LEVELS, now, type Level, type Shop } from './model';
import type { LevelName } from './port';
import { Btn, Light, Sheet, useSay } from './ui';
import { major } from './words';

export function Levels({
  open,
  shop,
  onClose,
  onSave,
}: {
  open: boolean;
  shop: Shop;
  onClose: () => void;
  /** What went wrong, or null. Only the names that changed. */ onSave: (
    names: LevelName[],
  ) => Promise<string | null>;
}) {
  const { l, t } = useSay();
  const [names, setNames] = useState(shop.levels);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [on, setOn] = useState<Level | null>(null);
  const bad = (s: string) => !s.trim() || [...s.trim()].length > 120;
  const why = (s: string) =>
    tried && bad(s) ? (s.trim() ? t.wrong.en : t.nameEmpty) : false;
  const changed = LEVELS.some(
    (n) =>
      names[n].en.trim() !== shop.levels[n].en ||
      names[n].ar.trim() !== shop.levels[n].ar,
  );
  const save = async (root: HTMLElement) => {
    setTried(true);
    if (LEVELS.some((n) => bad(names[n].en) || bad(names[n].ar))) {
      requestAnimationFrame(() =>
        root.querySelector<HTMLElement>('[aria-invalid]')?.focus(),
      );
      return;
    }
    if (!changed) return onClose();
    setBusy(true);
    setFailed(null);
    const list = LEVELS.flatMap((tier) =>
      (['en', 'ar'] as const)
        .map((locale) => ({ tier, locale, name: names[tier][locale].trim() }))
        .filter((n) => n.name !== shop.levels[tier][n.locale]),
    );
    const why = await onSave(list);
    setBusy(false);
    setFailed(why);
  };
  return (
    <Sheet open={open} title={t.levels} onClose={onClose} wide>
      <p className="pk-dbody">{t.levelsBody}</p>
      <form
        className="pk-tiers"
        data-water=""
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) void save(e.currentTarget);
        }}
      >
        {LEVELS.map((n) => {
          const some = shop.packs
            .filter(
              (p) =>
                p.level === n &&
                p.market === shop.packs[0]?.market &&
                p.kind === shop.packs[0]?.kind,
            )
            .sort((a, b) => a.days - b.days)
            .slice(0, 3);
          const [mine, other] =
            l === 'ar'
              ? [names[n].ar, names[n].en]
              : [names[n].en, names[n].ar];
          return (
            <div
              className="pk-tier"
              key={n}
              data-lv={n}
              data-on={on === n || undefined}
              onFocus={() => setOn(n)}
              onBlur={(e) =>
                !e.currentTarget.contains(e.relatedTarget) && setOn(null)
              }
            >
              <div className="pk-tile" aria-hidden>
                <Light />
                <strong data-none={!mine.trim() || undefined}>
                  <bdi>{mine.trim() || t.noName}</bdi>
                </strong>
                <span>
                  <bdi>{other.trim()}</bdi>
                </span>
                <p>
                  {(some.length
                    ? some.map((p) => major(now(p).minor))
                    : ['', '', '']
                  ).map((x, i) => (
                    <i key={i}>{x}</i>
                  ))}
                </p>
              </div>
              <Both
                first={n === 1}
                names={{ en: `${n}en`, ar: `${n}ar` }}
                labels={{ en: t.levelN(n, 'en'), ar: t.levelN(n, 'ar') }}
                value={names[n]}
                onChange={(k, v) =>
                  setNames((x) => ({ ...x, [n]: { ...x[n], [k]: v } }))
                }
                wrong={{ en: why(names[n].en), ar: why(names[n].ar) }}
                was={{
                  en:
                    names[n].en.trim() !== shop.levels[n].en
                      ? shop.levels[n].en
                      : null,
                  ar:
                    names[n].ar.trim() !== shop.levels[n].ar
                      ? shop.levels[n].ar
                      : null,
                }}
                onReset={(k) =>
                  setNames((x) => ({
                    ...x,
                    [n]: { ...x[n], [k]: shop.levels[n][k] },
                  }))
                }
              />
            </div>
          );
        })}
        <p className="pk-said" role="alert" data-on={failed || undefined}>
          {failed ? (
            <>
              <AlertCircle size={17} aria-hidden />
              {failed}
            </>
          ) : null}
        </p>
        <footer className="pk-dend">
          <Btn onClick={onClose} disabled={busy}>
            {t.cancel}
          </Btn>
          <Btn main type="submit" busy={busy}>
            {busy ? t.saving : t.saveNames}
          </Btn>
        </footer>
      </form>
    </Sheet>
  );
}
