const PATHS = {
  today: 'M4 6h16M4 12h10M4 18h7',
  routines: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  muscles: 'M12 3a2.200 2.200 0 1 0 0 4.400A2.200 2.200 0 0 0 12 3M4 12l4-2h8l4 2M8 10l1 6-1 5M16 10l-1 6 1 5M9 16h6',
  progress: 'M4 4v16h16M8 15l4-5 3 3 5-7',
  exercises: 'M3 12h18M6 8v8M9 6v12M15 6v12M18 8v8',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  star: 'm12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9L3.500 9.700l5.900-.8z',
  check: 'm5 12.500 4.500 4.500L19 7.500',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  up: 'm6 14 6-6 6 6',
  down: 'm6 10 6 6 6-6',
  close: 'M6 6l12 12M18 6 6 18',
  back: 'm14 6-6 6 6 6',
  next: 'm10 6 6 6-6 6',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
} as const;

export function Icon({ name, filled }: { name: keyof typeof PATHS; filled?: boolean }) {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor"
      strokeWidth={name === 'more' ? 3 : 2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
