'use client';

/**
 * The one thing registration can be missing. When a form asks for the client's age and their registration has no birth
 * date, it is asked for here, before the questions, and kept with the registration. The same stage, date control and
 * button as every other question of the form.
 */
import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { Locale } from '../../../lib/design/preferences';
import { cpCopy } from '../../../lib/client-portal/copy';
import { getMessages } from '../../../lib/i18n';
import type {
  FormsClientAdapter,
  LabeledQuestion,
} from '../../forms/QuestionFlow';
import { NextSendButton } from '../../forms/intake-controls/NextSendButton';
import { QuestionControlRegistry } from '../../forms/intake-controls/QuestionControlRegistry';
import { Bidi } from '../../ui/Bidi';
import { IntakeSmokeBackdrop } from './IntakeSmokeBackdrop';
import styles from './CpQuestionnaire.module.css';

type Trouble = 'pick' | 'past' | 'save';

/** An ordinary date question, drawn by the registry like every other one. It is never part of the form's answers. */
const QUESTION: LabeledQuestion = {
  id: 'birth-date',
  sectionId: 'registration',
  type: 'date',
  required: true,
  title: {
    en: getMessages('en')['clientSignup.dateOfBirth'],
    ar: getMessages('ar')['clientSignup.dateOfBirth'],
  },
};
const NOTHING = {};
const todayInCairo = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(
    new Date(),
  );

export function BirthDateStep({
  assignmentId,
  locale,
  title,
  clientName,
  header,
  give,
  onGiven,
}: {
  assignmentId: string;
  locale: Locale;
  title: string;
  /** Known from registration, shown the way the questions show it. */
  clientName?: string;
  header?: ReactNode;
  give: NonNullable<FormsClientAdapter['giveBirthDate']>;
  /** The date that counts from now on. */
  onGiven: (dateOfBirth: string) => void;
}) {
  const t = cpCopy(locale);
  const messages = getMessages(locale);
  const [date, setDate] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const sending = useRef(false);
  const id = useId();

  const send = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sending.current) return;
    // The rule of registration, said before anything is sent. The database applies it again.
    if (!date || date >= todayInCairo()) {
      setTrouble(date ? 'past' : 'pick');
      return;
    }
    sending.current = true;
    setBusy(true);
    setTrouble(null);
    try {
      const result = await give({ assignmentId, dateOfBirth: date });
      if (result.status === 'saved') {
        onGiven(result.dateOfBirth);
        return;
      }
      setTrouble(result.status === 'invalid' ? 'past' : 'save');
    } catch {
      setTrouble('save');
    }
    sending.current = false;
    setBusy(false);
  };

  return (
    <div className={styles.page}>
      <IntakeSmokeBackdrop />
      {header}
      <main className={styles.main} data-width="reading">
        <form
          className={styles.flow}
          onSubmit={(event) => void send(event)}
          noValidate
          aria-busy={busy}
          data-step="birth-date"
        >
          <div className={styles.stageGroup}>
            <div className={styles.stageHeader}>
              <div className={styles.stageHeaderInfo}>
                <h1 className={styles.h1}>{title}</h1>
                {clientName ? (
                  <p className={styles.profileInline}>
                    <Bidi dir="auto">{clientName}</Bidi>
                  </p>
                ) : null}
              </div>
            </div>
            <section className={styles.question} aria-labelledby={`${id}-q`}>
              <div className={styles.metaRow}>
                <div className={styles.metaStart}>
                  <span className={styles.requiredText}>
                    {messages['forms.required']}
                  </span>
                </div>
              </div>
              <h2 id={`${id}-q`} className={styles.title}>
                {t('form.birthTitle')}
              </h2>
              <p className={styles.description}>{t('form.birthBody')}</p>
              <div className={styles.control}>
                <QuestionControlRegistry
                  question={QUESTION}
                  value={date}
                  answers={NOTHING}
                  locale={locale}
                  messages={messages}
                  disabled={busy}
                  onChange={(next) => {
                    setDate(typeof next === 'string' ? next : undefined);
                    setTrouble(null);
                  }}
                />
              </div>
              {trouble ? (
                <p role="alert" className={styles.fieldError}>
                  {t(
                    trouble === 'pick'
                      ? 'form.birthPick'
                      : trouble === 'past'
                        ? 'form.birthPast'
                        : 'form.birthFailed',
                  )}
                </p>
              ) : null}
            </section>
            <div className={styles.stageFooter}>
              <div className={styles.footerStart} />
              <div className={styles.footerEnd}>
                <NextSendButton
                  label={messages['forms.next']}
                  disabled={busy}
                />
              </div>
            </div>
          </div>
        </form>
      </main>
    </div>
  );
}
