'use client';

/* The keys, and the way to change each of them: press one, then press the key you want instead. */
import { RotateCcw, X } from 'lucide-react';
import { useState } from 'react';
import {
  give,
  isSingle,
  judge,
  keyFor,
  pressOf,
  type Chosen,
  type Command,
  type Verdict,
} from '../../../../lib/nutrition-lab/shortcuts';

import { comboOf, KEYS, RESERVED, STAY, wordsOf } from './keys';
import { useIsTemplate, useLab, useLabStore, useT } from './store';
import { KeyCaps, Switch } from './ui';
import { Window } from './Window';

const GROUPS = [
  ['food', 'الأكل', 'Foods'],
  ['meal', 'الوجبات', 'Meals'],
  ['plan', 'الخطة', 'Plan'],
  ['look', 'العرض', 'View'],
] as const;
const NONE: Chosen = {};
type No = {
  id: string;
  key: string;
  verdict: Exclude<Verdict<Command>, { ok: true }>;
};

export function ShortcutsWindow({ onClose }: { onClose: () => void }) {
  const lab = useLabStore();
  const t = useT();
  const { locale } = lab.get().init;
  const template = useIsTemplate();
  const single = useLab((s) => s.settings.singleKeys);
  const mine = useLab((s) => s.settings.keys ?? NONE);
  /* The one that is waiting for its new key, and why the last one that was pressed cannot be it. */
  const [asking, setAsking] = useState<string | null>(null);
  const [no, setNo] = useState<No | null>(null);
  const rest = () => {
    setAsking(null);
    setNo(null);
  };
  const keep = (keys: Chosen) =>
    lab.changeSettings((settings) => ({ ...settings, keys }));
  const put = (id: string, key: string | null) => {
    keep(give(id, key, KEYS, lab.get().settings.keys ?? {}));
    rest();
  };
  const heard = (event: React.KeyboardEvent, id: string) => {
    if (asking !== id || event.key === 'Escape') return;
    if (event.key === 'Tab') return rest();
    event.preventDefault();
    event.stopPropagation();
    const key = pressOf(event.nativeEvent);
    if (!key) return;
    const verdict = judge(id, key, KEYS, mine, RESERVED);
    if (verdict.ok) put(id, key);
    else setNo({ id, key, verdict });
  };
  return (
    <Window
      wide
      title={t('اختصارات الكيبورد', 'Keyboard shortcuts')}
      description={t(
        'دوس على أي اختصار وغيّره. شغالة على الكيبورد العربي كمان، وبتقف لوحدها وإنت بتكتب.',
        'Press a key here to change it. They also work on an Arabic keyboard, and pause while you type.',
      )}
      onClose={onClose}
      onEscape={() => {
        if (!asking) return false;
        rest();
        return true;
      }}
      footer={
        <>
          <Switch
            checked={single}
            onChange={(singleKeys) =>
              lab.changeSettings((settings) => ({ ...settings, singleKeys }))
            }
          >
            {t('اختصارات الحرف الواحد', 'Single-letter shortcuts')}
          </Switch>
          {Object.keys(mine).length > 0 && (
            <button type="button" className="nx-btn" onClick={() => keep({})}>
              {t('رجّع كل المفاتيح', 'Put all keys back')}
            </button>
          )}
        </>
      }
    >
      <div className="nx-shortcuts">
        {GROUPS.map(([group, ar, en]) => (
          <section key={group}>
            <h4>{t(ar, en)}</h4>
            <ul>
              {KEYS.filter((entry) => entry.group === group).map((entry) => {
                const key = keyFor(entry, mine);
                const on = asking === entry.id;
                const bad = no?.id === entry.id ? no : null;
                const name = wordsOf(entry, template)[locale];
                return (
                  <li key={entry.id} data-asking={on || undefined}>
                    <p>
                      <span>{name}</span>
                      {entry.id in mine && !on && (
                        <button
                          type="button"
                          className="nx-icon"
                          aria-label={t(
                            `رجّع مفتاح «${name}» زي ما كان`,
                            `Put back the usual key for ${name}`,
                          )}
                          onClick={() => put(entry.id, entry.key)}
                        >
                          <RotateCcw size={13} aria-hidden />
                        </button>
                      )}
                      {on && key && (
                        <button
                          type="button"
                          className="nx-icon"
                          aria-label={t(
                            `شيل مفتاح «${name}»`,
                            `Remove the key for ${name}`,
                          )}
                          onPointerDown={(event) => event.preventDefault()}
                          onClick={() => put(entry.id, null)}
                        >
                          <X size={13} aria-hidden />
                        </button>
                      )}
                      <button
                        type="button"
                        className="nx-key"
                        data-rests={
                          (key && isSingle(key) && !single) || undefined
                        }
                        aria-label={t(
                          `${name}: ${key ?? 'من غير مفتاح'}. دوس وغيّره`,
                          `${name}: ${key ?? 'no key'}. Press to change it`,
                        )}
                        onClick={(event) => {
                          setNo(null);
                          event.currentTarget.focus();
                          setAsking(on ? null : entry.id);
                        }}
                        onKeyDown={(event) => heard(event, entry.id)}
                        onBlur={(event) => {
                          if (
                            on &&
                            !event.currentTarget
                              .closest('li')
                              ?.contains(event.relatedTarget)
                          )
                            rest();
                        }}
                      >
                        {on ? (
                          bad ? (
                            <KeyCaps combo={comboOf(bad.key)} />
                          ) : (
                            <em>{t('دوس المفتاح', 'Press a key')}</em>
                          )
                        ) : key ? (
                          <KeyCaps combo={comboOf(key)} />
                        ) : (
                          <em>{t('من غير', 'none')}</em>
                        )}
                      </button>
                    </p>
                    {bad && (
                      <p className="nx-key-no" role="alert">
                        {bad.verdict.why === 'reserved' ? (
                          t(
                            `المفتاح ده بتاع ${bad.verdict.by.ar}. جرّب غيره.`,
                            `That key belongs to ${bad.verdict.by.en}. Try another.`,
                          )
                        ) : (
                          <>
                            {t(
                              `المفتاح ده بتاع «${wordsOf(bad.verdict.by, template).ar}».`,
                              `“${wordsOf(bad.verdict.by, template).en}” has that key.`,
                            )}{' '}
                            <button
                              type="button"
                              className="nx-link"
                              onPointerDown={(event) => event.preventDefault()}
                              onClick={() => put(entry.id, bad.key)}
                            >
                              {t('خده منها', 'Take it')}
                            </button>
                          </>
                        )}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        <section>
          <h4>{t('الحركة، ومبتتغيرش', 'Moving, and these stay')}</h4>
          <ul>
            {[
              ...(template
                ? [['mod+s', 'احفظ القالب', 'Save the template'] as const]
                : []),
              ...STAY,
            ].map(([combo, ar, en]) => (
              <li key={combo}>
                <p>
                  <span>{t(ar, en)}</span>
                  <KeyCaps combo={combo} />
                </p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </Window>
  );
}
