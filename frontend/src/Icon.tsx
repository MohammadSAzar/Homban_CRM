const paths = {
  home: 'M3 10 12 3l9 7v11h-7v-7h-4v7H3Z',
  folder: 'M2 7V5a1 1 0 0 1 1-1h6l3 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7Zm0 3h20',
  people: 'M2 20v-1a6 5 0 0 1 12 0v1M8 4a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7Zm8 0a3.5 3.5 0 0 1 0 7m1 3q5 1 5 6',
  pin: 'M12 22S4 15 4 10a8 8 0 0 1 16 0c0 5-8 12-8 12Zm0-15a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
  chat: 'M6 4h12a4 4 0 0 1 4 4v6a4 4 0 0 1-4 4h-8l-6 4v-5q-2-1-2-3V8a4 4 0 0 1 4-4Z',
  user: 'M12 3a4 4 0 1 0 0 8 4 4 0 1 0 0-8ZM4 21a8 7 0 0 1 16 0Z',
  task: 'M4 5h16v16H4ZM8 3v4m8-4v4M8 14l3 3 5-6',
  plus: 'M12 4v16M4 12h16',
  exit: 'M14 8V4H4v16h10v-4m-5-4h13m-4-4 4 4-4 4',
  refresh: 'M21 4v6h-6M3 20v-6h6M4 9a8.5 8.5 0 0 1 17 1M3 14a8.5 8.5 0 0 0 17 1',
  clear: 'M3 4h18l-7 8v3l-4 4v-7L3 4Zm14 12 5 5m0-5-5 5',
  star: 'm12 2 3 6.5 7 1-5 5 1.2 7-6.2-3.4-6.2 3.4 1.2-7-5-5 7-1Z',
  previous: 'm9 6 6 6-6 6',
  next: 'm15 6-6 6 6 6',
  building: 'M2 21h20M4 21V5l10-3v19m0-13 6 2v11M8 8h2m-2 4h2m-2 4h2m7-3h.1m-.1 4h.1',
  order: 'M6 3v18m-4-4 4 4 4-4m2-12h10M12 10h7m-7 5h4',
};

export function Icon({ name }: { name: keyof typeof paths }) {
  return <svg className="icon" aria-hidden="true" focusable="false" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]}/>
  </svg>;
}
