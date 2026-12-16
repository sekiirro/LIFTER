'use client';

/* Keyboard shortcut reference ("?"), prompt2 §33. Rows come from lib/trainer-portal/shortcuts. */
import { Sheet } from '../../ui/sheet-c25/Sheet';
import type { ShortcutGroup } from '../../../lib/trainer-portal/shortcuts';

export function ShortcutList({
  groups,
  then,
}: {
  groups: ShortcutGroup[];
  then: string;
}) {
  return (
    // Focusable so keyboard users can scroll the sheet body on short screens.
    <div className="tp-shortcuts" tabIndex={0}>
      {groups.map((group) => (
        <section key={group.title} aria-label={group.title}>
          <h3 className="tp-shortcuts-title">{group.title}</h3>
          <dl className="tp-shortcuts-list">
            {group.rows.map((row) => (
              <div key={row.label + row.keys.join('')} className="tp-shortcut">
                <dt>{row.label}</dt>
                <dd dir="ltr">
                  {row.keys.map((key, index) => (
                    <span key={key + index} className="tp-shortcut-keys">
                      {index > 0 && row.sequence ? (
                        <span className="tp-shortcut-then">{then}</span>
                      ) : null}
                      <kbd className="tp-kbd">{key}</kbd>
                    </span>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}

export function ShortcutSheet({
  open,
  onOpenChange,
  title,
  hint,
  closeLabel,
  dir,
  groups,
  then,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  hint: string;
  closeLabel: string;
  dir: 'ltr' | 'rtl';
  groups: ShortcutGroup[];
  then: string;
}) {
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={hint}
      closeLabel={closeLabel}
      size="md"
      dir={dir}
    >
      <ShortcutList groups={groups} then={then} />
    </Sheet>
  );
}
