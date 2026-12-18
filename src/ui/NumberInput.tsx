import { useEffect, useRef, useState, type InputHTMLAttributes } from 'react';

/**
 * Keeps what is being typed, so "62." isn't turned into "62" halfway through.
 * Accepts a comma as the decimal mark, which many European keyboards show.
 */
export function NumberInput({ value, onValue, min = 0, max = 9999, decimal = false, commitOnBlur = false, ...rest }: {
  value: number | null;
  onValue: (value: number | null) => void;
  min?: number;
  max?: number;
  decimal?: boolean;
  /** Wait until typing is done, for values where a half-typed number has side effects ("1" on the way to "12"). */
  commitOnBlur?: boolean;
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'min' | 'max'>) {
  const [text, setText] = useState(value?.toString() ?? '');
  const typing = useRef(false);
  /** Values this field reported that haven't come back as `value` yet. */
  const sent = useRef<(number | null)[]>([]);

  const parse = (raw: string) => {
    const clean = raw.trim().replace(',', '.');
    if (clean === '') return null;
    const n = Number(clean);
    return Number.isFinite(n) && n >= min && n <= max && (decimal || Number.isInteger(n)) ? n : undefined;
  };
  const commit = (raw: string) => {
    const next = parse(raw);
    if (next !== undefined && next !== (sent.current.length ? sent.current.at(-1) : value)) {
      sent.current.push(next);
      onValue(next);
    }
    return next;
  };

  useEffect(() => {
    // Saving takes a moment, so an older value of our own may arrive after more was typed. Ignore it.
    const own = sent.current.lastIndexOf(value);
    sent.current = own < 0 ? [] : sent.current.slice(own + 1);
    if (own >= 0 && typing.current) return;
    // A cleared field that is stored as 0 stays empty while typing.
    if (typing.current && text.trim() === '' && !value) return;
    // Everything else comes from outside, such as the + and − buttons.
    setText(value?.toString() ?? '');
  }, [value]);

  return (
    <input {...rest} type="text" inputMode={decimal ? 'decimal' : 'numeric'} autoComplete="off" value={text}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        typing.current = true;
        setText(e.target.value);
        if (!commitOnBlur) commit(e.target.value);
      }}
      onBlur={(e) => {
        typing.current = false;
        const next = commit(e.target.value);
        // Anything invalid goes back to the saved value. A cleared field stays cleared only if that was accepted.
        setText((next ?? value)?.toString() ?? '');
      }} />
  );
}
