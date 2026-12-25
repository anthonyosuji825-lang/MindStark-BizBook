const PATHS = {
  expense: 'M12 3v18M17 7H9.5a3 3 0 000 6h5a3 3 0 010 6H6',
  stock: 'M3 7l9-4 9 4-9 4-9-4zm0 0v10l9 4 9-4V7M12 11v10',
  debt: 'M16 11a4 4 0 10-8 0M4 21c1-4 4-6 8-6s7 2 8 6',
  job: 'M4 8h16v12H4zM9 8V5h6v3',
  items: 'M4 6h16M4 12h16M4 18h10',
  chart: 'M4 20V10m6 10V4m6 16v-7m4 7H2',
  summary: 'M6 3h12v18H6zM9 8h6M9 12h6M9 16h3',
  folder: 'M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z',
  chevron: 'M9 6l6 6-6 6',
  alert: 'M12 8v5m0 4h.01M10.3 3.9L2.4 18a2 2 0 001.7 3h15.8a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z',
  search: 'M11 19a8 8 0 100-16 8 8 0 000 16zm10 2l-4.3-4.3',
  back: 'M15 6l-6 6 6 6',
  minus: 'M5 12h14',
  plus: 'M12 5v14M5 12h14',
  user: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c1-4 4-6 8-6s7 2 8 6',
  team: 'M9 11a3 3 0 100-6 3 3 0 000 6zM3 20c0-3 3-5 6-5s6 2 6 5M17 11a3 3 0 100-6M21 20c0-2-1-4-3-5',
  menu: 'M4 7h16M4 12h16M4 17h16',
  download: 'M12 3v12m0 0l-4-4m4 4l4-4M5 21h14',
  lock: 'M6 11h12v9H6zM9 11V8a3 3 0 016 0v3',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  chat: 'M21 12a8 8 0 01-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1121 12z',
  help: 'M12 21a9 9 0 100-18 9 9 0 000 18zM9.6 9.6a2.5 2.5 0 114.2 1.8c-.9.7-1.8 1.2-1.8 2.4M12 17h.01',
  archive: 'M3 4h18v4H3zM5 8v11h14V8M10 12h4',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  note: 'M5 3h14v14l-4 4H5zM15 21v-4h4M8 8h8M8 12h5',
  bolt: 'M13 2L4 14h7l-1 8 9-12h-7z',
  drop: 'M12 3s6 6.5 6 11a6 6 0 01-12 0c0-4.5 6-11 6-11z',
  bell: 'M6 17v-6a6 6 0 0112 0v6l1.5 2h-15zM10 21h4',
  close: 'M6 6l12 12M18 6L6 18',
  clock: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3',
} as const;

export type IconName = keyof typeof PATHS;

export default function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={PATHS[name]} />
    </svg>
  );
}
