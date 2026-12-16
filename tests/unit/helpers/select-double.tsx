// Test double for the foundation Select (Radix listbox needs pointer APIs jsdom
// lacks). Renders a native select so unit tests can drive onChange/value;
// production always renders components/ui/Select.tsx.
import { createElement } from 'react';

type Option = { value: string; label: string };

export function Select(props: {
  label: string;
  data: readonly Option[];
  value?: string;
  defaultValue?: string;
  name?: string;
  id?: string;
  invalid?: boolean;
  describedBy?: string;
  onChange?: (value: string) => void;
}) {
  const common = {
    name: props.name,
    id: props.id,
    'aria-invalid': props.invalid ? true : undefined,
    'aria-describedby': props.describedBy,
    'aria-label': props.label,
    onChange: (event: { currentTarget: { value: string } }) =>
      props.onChange?.(event.currentTarget.value),
  };
  return createElement(
    'select',
    props.value !== undefined
      ? { ...common, value: props.value }
      : { ...common, defaultValue: props.defaultValue },
    props.data.map((option) =>
      createElement(
        'option',
        { key: option.value, value: option.value },
        option.label,
      ),
    ),
  );
}
export default Select;
