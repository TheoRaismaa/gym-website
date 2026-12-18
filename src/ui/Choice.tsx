import { useEffect, useId, useState } from 'react';

/** A row of options where one is chosen. Real radio buttons, so arrow keys and screen readers work. */
export function Choice<T extends string>({ legend, options, value, onChange }: {
  legend: string; options: [value: T, text: string][]; value: T; onChange: (value: T) => void;
}) {
  const name = useId();
  // Shown right away, because some choices only come back as `value` after they are saved. The color
  // comes from a class: Safari can miss a redraw when it depends on :checked.
  const [chosen, setChosen] = useState(value);
  useEffect(() => setChosen(value), [value]);
  return (
    <fieldset className="choice">
      <legend className="sr">{legend}</legend>
      {options.map(([id, text]) => (
        <label key={id} className={chosen === id ? 'chosen' : undefined}><input type="radio" name={name} checked={chosen === id}
          onChange={() => { setChosen(id); onChange(id); }} /><span>{text}</span></label>
      ))}
    </fieldset>
  );
}
