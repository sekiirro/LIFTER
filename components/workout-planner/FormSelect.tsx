'use client';

// Lane 2 adapter: the foundation Select as an uncontrolled form field (posts
// through its hidden input) usable from server-rendered filter forms.
import { Select, type SelectOption } from '../ui/Select';
import { getMessages } from '../../lib/i18n';
import { dirFor, type Locale } from '../../lib/design/preferences';

export function FormSelect({
  locale,
  label,
  name,
  defaultValue,
  options,
}: {
  locale: Locale;
  label: string;
  name: string;
  defaultValue: string;
  options: readonly SelectOption[];
}) {
  return (
    <Select
      name={name}
      label={label}
      data={options}
      defaultValue={defaultValue}
      dir={dirFor(locale)}
      closeLabel={getMessages(locale)['registration.close']}
    />
  );
}
