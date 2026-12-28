'use client';

import { Search } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { useMemo, useState } from 'react';
import { searchFoods } from '../../../lib/nutrition-lab/search';
import type { LibraryFood } from '../../../lib/food-library/ask';
import { FoodDrawing } from './Food';
import { basisWord, Btn, kcal, nameOf, Num, useWeighed } from './parts';
import { useFl, useLocale, useT, type State } from './store';

function Frame({
  title,
  onClose,
  children,
  wide,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  const locale = useLocale();
  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="gm gm-veil" />
        <Dialog.Content
          className="gm gm-dialog"
          data-wide={wide || undefined}
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          lang={locale}
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            // The safe answer is the one under the hand, never the one that loses something.
            const first = (
              event.currentTarget as HTMLElement
            ).querySelector<HTMLElement>('[data-first]');
            if (!first) return;
            event.preventDefault();
            first.focus();
          }}
        >
          <Dialog.Title>{title}</Dialog.Title>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function LeaveDialog({
  onStay,
  onLeave,
}: {
  onStay: () => void;
  onLeave: () => void;
}) {
  const t = useT();
  return (
    <Frame
      title={t('اللي كتبته لسه متحفظش', 'What you wrote is not saved')}
      onClose={onStay}
    >
      <p>{t('لو سبته دلوقتي هيضيع.', 'If you leave now, it is lost.')}</p>
      <div className="gm-dialog-foot">
        <Btn kind="danger" onClick={onLeave}>
          {t('سيبه', 'Leave it')}
        </Btn>
        <Btn kind="main" data-first="" onClick={onStay}>
          {t('كمّل كتابة', 'Keep writing')}
        </Btn>
      </div>
    </Frame>
  );
}

export function RemoveDialog({
  food,
  used,
  busy,
  failed,
  onClose,
  onRemove,
  onHide,
}: {
  food: LibraryFood;
  used: number | null;
  busy: boolean;
  failed: boolean;
  onClose: () => void;
  onRemove: () => void;
  onHide: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const name = nameOf(food.names, locale);
  return (
    <Frame
      title={t(`تشيل ${name} من المكتبة؟`, `Remove ${name} from the library?`)}
      onClose={onClose}
    >
      <p>
        {t(
          'محدش هيقدر يختارها تاني، ومش هترجع من هنا.',
          'Nobody can choose it again, and it cannot come back from here.',
        )}{' '}
        {used === null
          ? t(
              'الخطط اللي فيها هتفضل زي ما هي.',
              'Plans that use it stay as they are.',
            )
          : used > 0
            ? t(
                `${used} خطة وقالب فيها هيفضلوا زي ما هم.`,
                `${used} plans and templates that use it stay as they are.`,
              )
            : t('مش مستخدمة في أي خطة.', 'No plan uses it.')}
      </p>
      {failed && (
        <p className="gm-warn" role="alert">
          {t('ماتشالتش. جرّب تاني.', 'It was not removed. Try again.')}
        </p>
      )}
      <div className="gm-dialog-foot">
        <Btn kind="danger" disabled={busy} onClick={onRemove}>
          {t('شيلها', 'Remove it')}
        </Btn>
        {!food.hidden && (
          <Btn disabled={busy} onClick={onHide}>
            {t('اخفيها بس', 'Only hide it')}
          </Btn>
        )}
        <Btn kind="bare" data-first="" onClick={onClose}>
          {t('سيبها', 'Keep it')}
        </Btn>
      </div>
    </Frame>
  );
}

const indexOf = (s: State) => s.index;
/** "It is the same as…": the other one is chosen by name, and both are seen before anything happens. */
export function SameDialog({
  food,
  busy,
  failed,
  onClose,
  onSame,
}: {
  food: LibraryFood;
  busy: boolean;
  failed: boolean;
  onClose: () => void;
  onSame: (id: string) => void;
}) {
  const t = useT();
  const locale = useLocale();
  const index = useFl(indexOf);
  const [text, setText] = useState(nameOf(food.names, locale));
  const [chosen, setChosen] = useState<string | null>(null);
  const found = useMemo(
    () =>
      searchFoods(index, text, {}, 40)
        .map((hit) => hit.food as LibraryFood)
        .filter((one) => one.id !== food.id && one.basis === food.basis)
        .slice(0, 7),
    [index, text, food],
  );
  const other = found.find((one) => one.id === chosen);
  return (
    <Frame
      title={t(
        `${nameOf(food.names, locale)} هي هي…`,
        `${nameOf(food.names, locale)} is the same as…`,
      )}
      onClose={onClose}
      wide
    >
      <label className="gm-pick-find">
        <Search size={18} aria-hidden />
        <input
          className="gm-input"
          type="search"
          dir="auto"
          value={text}
          data-first=""
          aria-label={t('دوّر على الأكلة التانية', 'Find the other food')}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => {
            setText(event.target.value);
            setChosen(null);
          }}
        />
      </label>
      <ul className="gm-pick">
        {found.map((one) => (
          <Pick
            key={one.id}
            food={one}
            on={one.id === chosen}
            against={food}
            onPick={() => setChosen(one.id)}
          />
        ))}
        {!found.length && (
          <li className="gm-quiet">
            {t('مفيش أكلة بالاسم ده.', 'No food with that name.')}
          </li>
        )}
      </ul>
      {failed && (
        <p className="gm-warn" role="alert">
          {t('ماتمتش. جرّب تاني.', 'It did not work. Try again.')}
        </p>
      )}
      <div className="gm-dialog-foot">
        <Btn
          kind="main"
          disabled={!other || busy}
          onClick={() => other && onSame(other.id)}
        >
          {other
            ? t(
                `خليهم ${nameOf(other.names, locale)}`,
                `Keep ${nameOf(other.names, locale)}`,
              )
            : t('اختار واحدة', 'Choose one')}
        </Btn>
        <Btn kind="bare" onClick={onClose}>
          {t('إلغاء', 'Cancel')}
        </Btn>
      </div>
      <p className="gm-quiet">
        {t(
          'اللي بتتشال مابتتمسحش من الخطط اللي فيها.',
          'The one that goes stays in the plans that already use it.',
        )}
      </p>
    </Frame>
  );
}

function Pick({
  food,
  against,
  on,
  onPick,
}: {
  food: LibraryFood;
  against: LibraryFood;
  on: boolean;
  onPick: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const weighed = useWeighed(food);
  const differs = food.state !== against.state;
  return (
    <li>
      <button
        type="button"
        className="gm-pick-row"
        aria-pressed={on}
        onClick={onPick}
      >
        <FoodDrawing food={food} />
        <span>
          <bdi>{nameOf(food.names, locale)}</bdi>
          <small data-warn={differs || undefined}>
            {weighed ?? t('جاهزة', 'ready')}
            {differs && t('، وزنها مختلف', ', weighed differently')}
          </small>
        </span>
        <span>
          <Num>{kcal(food.per100.kcal)}</Num>
          <small>
            {t('لكل 100', 'per 100')} {basisWord(food, locale)}
          </small>
        </span>
      </button>
    </li>
  );
}
