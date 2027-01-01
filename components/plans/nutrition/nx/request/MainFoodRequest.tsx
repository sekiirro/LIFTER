'use client';
/**
 * A coach who came from the food requests: the client's words, the same choice as on that page, and the way back. Shown only
 * for `from=requests`, which no owner's page sets; without it the lab is as it always was.
 */
import { ArrowLeft, ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { loadMainFoodAction } from '../../../../../lib/progress-coaching/food-replacement/main-food-actions';
import { isUuidV4 } from '../../../../../lib/progress-coaching/food-replacement/validation';
import { Change } from '../../../../tp/desk/Change';
import { liveFood } from '../../../../tp/desk/live-food';
import { useSay } from '../../../../tp/desk/say';
import type { Detail, Pick } from '../../../../tp/desk/port';
import { loadDraft } from '../actions';
import { useLab, useLabStore } from '../store';
import '../../../../tp/desk/desk.css';
import '../../../../tp/desk/review.css';
import '../../../../tp/desk/food.css';

/** The only places the lab may send somebody back to. Anything else in the address is ignored. */
const BACK = { requests: '/requests' } as const;
export type From = keyof typeof BACK;
export const fromOf = (search: string): From | null => {
  const from = new URLSearchParams(search).get('from');
  return from !== null && Object.hasOwn(BACK, from) ? (from as From) : null;
};

export function MainFoodRequest({ id, from }: { id: string; from: From }) {
  const s = useSay(),
    { t, say, ar } = s,
    lab = useLabStore(),
    { workspaceId, clientName } = lab.get().init,
    planId = useLab((x) => x.planId),
    save = useLab((x) => x.save),
    list = useLab((x) => x.index.list),
    number = useLab((x) => x.revisions[0]?.number ?? 0),
    [port] = useState(() => liveFood(workspaceId)),
    [d, setD] = useState<Detail | 'closed' | 'unread' | null>(null),
    [text, setText] = useState(''),
    [choosing, setChoosing] = useState(false),
    /* A new version while the lab is open: the request is asked about again. */
    [came] = useState(number),
    name = clientName.split(' ')[0] ?? '';
  const load = async () =>
    setD(await port.open(id).catch(() => 'unread' as const));
  useEffect(() => {
    let live = true;
    void loadMainFoodAction({ workspaceId, requestId: id }).then((x) => {
      if (live && x.status === 'ok') {
        setText(x.request.text);
        lab.set({
          day: x.day.index,
          mealId: x.meal.id,
          cursor: x.request.itemId,
        });
      }
    });
    port.open(id).then(
      (x) => live && setD(x),
      () => live && setD('unread'),
    );
    return () => {
      live = false;
    };
  }, [id, lab, port, workspaceId, number]);
  const back = `${BACK[from]}?${new URLSearchParams({ workspace: workspaceId, item: id })}`,
    ready = d && typeof d === 'object' && d.draft && d.draft !== 'unknown',
    settled = save === 'saved';
  const keep = async (p: Pick) => {
    /* What stands on the screen must be what is saved, or the change would be made to another draft. */
    if (lab.get().save !== 'saved') return 'stale' as const;
    try {
      await port.open(id);
      const got = await port.prepare(id, p);
      if (got.status !== 'prepared') {
        await load();
        return got.status === 'out' ? ('out' as const) : ('stale' as const);
      }
      const draft = planId ? await loadDraft(workspaceId, planId) : null;
      if (draft) lab.adopt(draft.doc, draft.version);
      await load();
      setChoosing(false);
      return 'done' as const;
    } catch {
      return 'lost' as const;
    }
  };
  if (!isUuidV4(id)) return null;
  const Back = ar ? ArrowRight : ArrowLeft;
  return (
    <section
      className="tdk tdk-in-lab"
      aria-label={t('طلب العميل', 'The client’s request')}
    >
      <header>
        <Link href={back} className="tdk-btn tdk-quiet">
          <Back size={18} aria-hidden />
          {t('ارجع للطلبات', 'Back to requests')}
        </Link>
        <p>
          <b>
            <bdi>{clientName}</bdi>
          </b>{' '}
          <span dir="auto">{text}</span>
        </p>
        {d === 'closed' ? (
          <p role="status">
            {number > came
              ? t(
                  `اتنشر ووصل لـ ${name}. الطلب اتقفل.`,
                  `Published, and ${name} sees it now. The request is closed.`,
                )
              : t('الطلب اتقفل خلاص.', 'The request is closed.')}
          </p>
        ) : d === 'unread' ? (
          <p>{t('الطلب ما اتقرتش.', 'The request could not be read.')}</p>
        ) : d && d.now && d.draft !== 'unknown' ? (
          <button
            type="button"
            className="tdk-btn tdk-plain"
            aria-expanded={choosing}
            aria-disabled={!settled || undefined}
            onClick={() => settled && setChoosing(!choosing)}
          >
            {!settled
              ? t('بنحفظ المسودة', 'Saving the draft')
              : ready
                ? t('غيّر الاختيار', 'Choose again')
                : t('اختار الأكلة الأساسية', 'Choose the main food')}
          </button>
        ) : null}
      </header>
      {ready && !choosing && (
        <p>
          {t(
            `${say((d.draft as { main: { food: { names: { ar: string; en: string } } } }).main.food.names)} جاهز في المسودة. لما تنشر الخطة التغيير يوصل لـ ${name} والطلب يتقفل.`,
            `${say((d.draft as { main: { food: { names: { ar: string; en: string } } } }).main.food.names)} is ready in the draft. Publishing the plan closes the request, and ${name} sees the change.`,
          )}
        </p>
      )}
      {choosing && d && typeof d === 'object' && d.now && (
        <Change
          now={d.now}
          name={name}
          library={list}
          noValues={d.noValues}
          note={d.note ?? undefined}
          total={d.total}
          start={d.draft === 'unknown' ? null : d.draft}
          save={keep}
          close={() => setChoosing(false)}
        />
      )}
    </section>
  );
}
