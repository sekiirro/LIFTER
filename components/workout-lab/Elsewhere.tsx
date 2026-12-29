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
  const other = useLab((s) => s.shelf.find((p) => p.id === id)?.name ?? '');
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
  const left = here ? lab.live()?.leftAt(id) : null,
    at = left
      ? new Intl.DateTimeFormat(
          lab.get().locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en',
          {
            hour: 'numeric',
            minute: '2-digit',
            ...(new Date(left).toDateString() === new Date().toDateString()
              ? {}
              : { day: 'numeric', month: 'long' }),
          },
        ).format(left)
      : '';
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
                `«${other || own.untitled}» فيها تعديلات ليك لسه مستنية قرارك.`,
                `“${other || own.untitled}” has changes of yours that wait for your decision.`,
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
