/** Days are local calendar days, written as YYYY-MM-DD. All steps go through the calendar, so clock changes can't shift them. */
const two = (n: number) => String(n).padStart(2, '0');

export function dayOf(time: number): string {
  const d = new Date(time);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

/** Midnight at the start of a day, some days later if asked. */
export function midnight(day: string, plus = 0): number {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d + plus).getTime();
}

export const addDays = (day: string, days: number) => dayOf(midnight(day, days));

/** The Monday of the week a day is in. */
export const mondayOf = (day: string) => addDays(day, -((new Date(midnight(day)).getDay() + 6) % 7));

export const showDay = (day: string, options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) =>
  new Date(midnight(day)).toLocaleDateString('en-GB', options);
