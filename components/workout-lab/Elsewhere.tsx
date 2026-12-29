'use client';

/*
 * The plan was changed somewhere else while this coach was writing. What is on the screen is theirs, nothing of it was
 * written over the other one, and it says so until they decide: in the page itself, because a word beside the name is easy
 * to miss and a window would stand between them and their work.
 */
import { useEffect, useState } from 'react';
import { openPlan } from './plans';
import { useLab, useLabStore } from './store';
import { whose } from './whose';
import { changes } from './words';

export function useBehind() {
  const lab = useLabStore();
  return useLab((s) => {
    const live = s.save === 'stale' ? lab.live() : null;
    if (!live) return null;
    if (live.behind(s.planId)) return s.planId;
    return s.shelf.find((p) => live.behind(p.id))?.id ?? null;
  });
}

export function Elsewhere() {
  const lab = useLabStore();
  const t = lab.t;
  const id = useBehind();
  const here = useLab((s) => s.planId === id);
  const name = useLab((s) => s.shelf.find((p) => p.id === id)?.name ?? '');
  const kept = useLab((s) => s.kept !== false);
  const copying = useLab((s) => Boolean(s.copying));
  const [sure, setSure] = useState(false);
  const own = whose(lab);
  useEffect(() => {
    if (!sure) return;
    const timer = setTimeout(() => setSure(false), 6000);
    return () => clearTimeout(timer);
  }, [sure]);
  if (!id) return <div role="status" className="sr-only" />;
  const locale = lab.get().locale;
  const clock = (time: number | null | undefined) =>
    time
      ? new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en', {
          hour: 'numeric',
          minute: '2-digit',
          ...(new Date(time).toDateString() === new Date().toDateString()
            ? {}
            : { day: 'numeric', month: 'long' }),
        }).format(time)
      : '';
  const at = here ? clock(lab.live()?.leftAt(id)) : '',
    other = here ? lab.live()?.newest(id) : null,
    then = clock(other?.at),
    /* Named only while they are few enough to be read at a glance. */
    where =
      other && other.days.length > 0 && other.days.length <= 3
        ? ` ${t('في', 'in')} ${other.days.map((d) => `\u2068${d}\u2069`).join(t('، ', ', '))}`
        : '',
    differs = other?.changes ? changes(other.changes, locale) + where : '';
  return (
    <div role="status" className="ec-elsewhere">
      <p>
        <b>
          {here
            ? own.elsewhere
            : t(
                'خطة تانية اتعدلت من مكان تاني',
                'Another plan was changed somewhere else',
              )}
        </b>
        <span>
          {here
            ? `${
                at
                  ? t(
                      `قدامك نسختك من ${at}.`,
                      `This is your version from ${at}.`,
                    )
                  : t('قدامك نسختك انت.', 'This is your version.')
              }${
                then
                  ? t(
                      ` الأحدث من ${then}${differs && `، وبينهم ${differs}`}.`,
                      ` The newest is from ${then}${differs && `, with ${differs} between them`}.`,
                    )
                  : ''
              } ${
                kept
                  ? t(
                      'تعديلاتك بتفضل على الجهاز ده لحد ما تختار، والنشر واقف.',
                      'Your changes stay on this device until you choose, and publishing waits.',
                    )
                  : t(
                      'ما تقفلش الصفحة قبل ما تختار، والنشر واقف.',
                      'Keep the page open until you choose. Publishing waits.',
                    )
              }`
            : t(
                `«${name || own.untitled}» فيها تعديلات ليك لسه مستنية قرارك.`,
                `“${name || own.untitled}” has changes of yours that wait for your decision.`,
              )}
        </span>
      </p>
      {here ? (
        <div>
          <button
            type="button"
            className="ec-go"
            aria-disabled={copying || undefined}
            onClick={() => lab.live()?.keepMine()}
          >
            {copying ? t('بتتحفظ…', 'Keeping it…') : own.keep}
          </button>
          <button
            type="button"
            className="ec-text"
            disabled={copying}
            data-sure={sure ? '' : undefined}
            onClick={() => (sure ? lab.live()?.openNewest() : setSure(true))}
          >
            <span aria-live="polite">
              {sure
                ? t('دوس تاني: تعديلاتك هتتشال', 'Press again: your changes go')
                : t('سيب بتاعتي وافتح الأحدث', 'Drop mine, open the newest')}
            </span>
          </button>
        </div>
      ) : (
        <div>
          <button
            type="button"
            className="ec-go"
            onClick={() => openPlan(lab, id)}
          >
            {t('افتحها', 'Open it')}
          </button>
        </div>
      )}
    </div>
  );
}
