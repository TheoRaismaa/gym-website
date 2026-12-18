import { useId } from 'react';

/** A row of options where one is chosen. Real radio buttons, so arrow keys and screen readers work. */
export function Choice<T extends string>({ legend, options, value, onChange }: {
  legend: string; options: [value: T, text: string][]; value: T; onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset className="choice">
      <legend className="sr">{legend}</legend>
      {options.map(([id, text]) => (
        <label key={id}><input type="radio" name={name} checked={value === id} onChange={() => onChange(id)} /><span>{text}</span></label>
      ))}
    </fieldset>
  );
}
