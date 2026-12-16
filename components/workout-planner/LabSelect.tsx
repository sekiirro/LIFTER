'use client';

// Lane 2 adapter: the foundation Select (21st @geekles007) with the call shape
// the Lab editors already use (value + onChange(value) + options). Read-only
// state renders the selected label as text, never an inert control.
import { Select, type SelectOption } from '../ui/Select';
import { getMessages } from '../../lib/i18n';
import { dirFor, type Locale } from '../../lib/design/preferences';

export function LabSelect({
  locale,
  label,
  value,
  options,
  onChange,
  disabled,
  dataField,
  name,
  id,
  invalid,
  describedBy,
}: {
  locale: Locale;
  label: string;
  value: string;
  options: readonly SelectOption[];
  onChange?: (value: string) => void;
  disabled?: boolean;
  dataField?: string;
  name?: string;
  id?: string;
  invalid?: boolean;
  describedBy?: string;
}) {
  const selected = options.find((option) => option.value === value);
  if (disabled)
    return (
      <span data-field={dataField} data-readonly>
        {selected?.label ?? value}
      </span>
    );
  return (
    <span data-field={dataField} style={{ display: 'block', minWidth: 0 }}>
      <Select
        name={name}
        id={id}
        invalid={invalid}
        describedBy={describedBy}
        label={label}
        data={options}
        value={value}
        onChange={onChange}
        dir={dirFor(locale)}
        closeLabel={getMessages(locale)['registration.close']}
      />
    </span>
  );
}
